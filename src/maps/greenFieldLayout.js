// Green Field layout: all the shape data for the map. No rendering in here, so it can also
// run in Node for testing.
//
// A 2.5 km meadow built around five long LINES (like a bike park). Each line zig-zags out through
// high bermed turns, swings round at the far end and comes back home. Lots of tables (come up short
// and you land on the top), plus big/small SPLITS: two jumps side by side. Left is the big side, a
// real gap with a pit (low, fast and scary), right is the small side, a table with a few rollers
// after it (safe but slower). You always ride up to a split in the middle, so you pick each time.
//
//   Hub (spawn) in the middle, dirt paths out to every line start
//   Meadow Flow  south-east  rollers, whoops and tables round big berms   (easy)
//   Gap Run      north       tables, a step-up, first big/small splits     (medium)
//   Ridge Line   south-west  tight berms, a built ridge, splits             (hard)
//   The Gauntlet west        eight splits in a row on the flat              (hard)
//   Send It      mesa        off the mesa over the mega gap, then splits    (pro)
//
// Gap sizes in GAPS were tuned by simulating every car on every line.

import { fbm, smoothstep, lerp } from '../noise.js';
import { ease, Seq, LineIndex, smoothLine } from './shapes.js';
import { makeLine, rasterLine, turtle } from './lines.js';

export const SIZE = 2560;          // metres across
export const HALF = SIZE / 2;
export const N = SIZE + 1;         // 1 m height grid (physics + placement)
export const TILE = 256;           // terrain tile size
export const SCALE = HALF / 768;   // this map is this much bigger than the old 1.5 km one

export const HUB = { x: 0, z: 0, r: 32 };
export const MESA = { x: 840 * Math.sin(124 * Math.PI / 180), z: 840 * Math.cos(124 * Math.PI / 180), top: 150, slope: 170, h: 46 };

// Jump sizes (metres), tuned by driving every car over them in a simulation. Gaps: lip to landing
// edge. Tables (names ending in a letter s, or plain table names): length of the flat top.
// Big/small splits: '-b' is the big real gap (left lane), '-s' the small table (right lane).
export const GAPS = {
  'mf-1': 31, 'mf-2': 32.5, 'mf-3': 32.5, 'mf-4': 40, 'mf-5': 34.5, 'mf-6': 34.5, 'mf-7': 34.5, 'mf-8': 43.5, 'mf-9': 46,
  'gr-1': 25.5, 'gr-2b': 32.5, 'gr-2s': 32, 'gr-up': 30.5, 'gr-3': 26, 'gr-4b': 32, 'gr-4s': 31.5, 'gr-5': 32, 'gr-6b': 43, 'gr-6s': 45, 'gr-7': 46.5, 'gr-8': 46,
  'rl-1': 32, 'rl-2b': 34.5, 'rl-2s': 37.5, 'rl-up': 22, 'rl-top': 57, 'rl-tops': 47.5, 'rl-drop': 67, 'rl-3b': 34.5, 'rl-3s': 38, 'rl-4': 29.5, 'rl-5b': 36, 'rl-5s': 37, 'rl-6b': 49, 'rl-6s': 57, 'rl-7': 62.5,
  'ga-1b': 28, 'ga-1s': 32.5, 'ga-2b': 32, 'ga-2s': 33.5, 'ga-3b': 32, 'ga-3s': 37, 'ga-4b': 33, 'ga-4s': 36.5, 'ga-5b': 32.5, 'ga-5s': 36.5, 'ga-6b': 33.5, 'ga-6s': 36, 'ga-7b': 52.5, 'ga-7s': 61, 'ga-8b': 52, 'ga-8s': 66,
  'si-mega': 71, 'si-1b': 33, 'si-1s': 40, 'si-down': 46, 'si-downs': 36, 'si-2b': 33.5, 'si-2s': 37.5, 'si-3b': 36, 'si-3s': 38.5,
};
const G = (k) => (globalThis.__GAPS && globalThis.__GAPS[k]) ?? GAPS[k];
// gaps land straight onto the down-slope (no flat deck to slap into). Big-side gaps (names ending in b)
// get a long, flat kicker: low and fast over a scary pit, so sending the big side is quicker
const gap = (name, o) => ({ deck: 0.5, ...(/\db$/.test(name) ? { k: 8.5 * o.h } : {}), ...o, name, gap: G(name) });
// tables: poppy kicker, long gentle landing. On a split the table is the small side: safe but floaty
const tbl = (name, o) => ({ land: Math.max(32, 12 * o.h), ...o, name, top: G(name) });

// ---------------------------------------------------------------- the lines
// Each line is a winding trail laid out like a turtle walk: straights with jumps on them, joined by
// tight turns with proper berms. Mostly tables (everyone gets over, faster cars carry it further);
// the harder lines have big/small splits: a real gap on the left, a table on the right.
const D = Math.PI / 180;
const T = (t, r) => ({ t, r });                      // turn (degrees, + = right), radius
const S = (s) => ({ s });                            // straight
const J = (seq) => ({ j: seq.profile() });
// the small side ends in a few rollers: safer, but a bit slower than sending the big side
const split = (big, small) => ({ j: big.profile(), jB: small.run(4).rollers(3, 10, 0.5).profile() });
const hdg = (deg) => deg * D;                        // heading in degrees: 0 = south (+z), 90 = east, 180 = north

// pads a list of ops with straight to a set length
const opLen = (ops) => ops.reduce((a, o) => a + (o.s ?? 0) + (o.j ? Math.max(o.j.length, o.jB ? o.jB.length : 0) : 0), 0);
const leg = (len, ops) => [...ops, S(Math.max(6, len - opLen(ops)))];

// A trail: out from the start in a zig-zag (legs swinging `swing` degrees either side of the
// heading `axis`, joined by bermed turns of radius R), across the far end (two 90° berms with `end`
// between), then back along a faster lane `back` on the other side, until `toR` from the centre.
// side: which way the far end turns (+1 right, -1 left).
function trail({ x, z, axis, swing, R, legs, end, endR = R, back, side = 1, home = [0, 0], homeR = 90, pre = [], heading = axis }) {
  const ops = [...pre];
  let dir = -side;                                  // the first leg swings away from the side we come back on
  ops.push(T(dir * swing, R));
  legs.forEach((l, i) => {
    ops.push(...l);
    if (i < legs.length - 1) { dir = -dir; ops.push(T(dir * 2 * swing, R)); }
  });
  // square off to the axis, then the far end
  ops.push(T(-dir * swing + side * 90, endR), ...end, { aim: home, r: homeR }, ...back, { aim: home, r: homeR }, { until: home, within: 10 });
  return turtle(x, z, heading * D, ops);
}

// start point: r metres out from the hub at angle a (degrees)
const at = (a, r) => [HUB.x + Math.sin(a * D) * r, HUB.z + Math.cos(a * D) * r];
const sq = () => new Seq();

function lineDefs() {
  const defs = [];

  // Meadow Flow (easy, south-east): rollers, whoops and tables round big berms. Everything's a table.
  {
    const a0 = 36, [x, z] = at(a0 + 14, 250);
    const t = trail({ x, z, axis: a0, swing: 62, R: 46, side: 1, home: at(a0 - 18, 190), legs: [
      leg(170, [S(20), J(sq().rollers(3, 16, 0.6).run(25).table(tbl('mf-1', { h: 1.8 })))]),
      leg(170, [S(25), J(sq().table(tbl('mf-2', { h: 2.2 })).run(25).rollers(6, 9, 0.45))]),
      leg(175, [S(25), J(sq().table(tbl('mf-3', { h: 2.4 })).run(30).table(tbl('mf-4', { h: 2.4 })))]),
      leg(170, [S(25), J(sq().rollers(4, 16, 0.7).run(20).table(tbl('mf-5', { h: 2.6 })))]),
      leg(170, [S(25), J(sq().table(tbl('mf-6', { h: 2.8 })).run(25).rollers(6, 9, 0.5))]),
    ], end: leg(220, [S(30), J(sq().table(tbl('mf-7', { h: 3 })).run(40).table(tbl('mf-8', { h: 3.2 })))]),
    back: [S(60), J(sq().table(tbl('mf-9', { h: 3.4 })).run(30).rollers(4, 18, 0.8)), S(40), T(30, 90), S(40), T(-30, 90)] });
    defs.push({ name: 'Meadow Flow', level: 'easy', desc: 'Rollers, whoops and tables round big berms. Everything clears. Start here.', W: 8, bermH: 3.2, ...t });
  }

  // Gap Run (medium, north): tables, a step-up, whoops, and your first big/small splits
  {
    const a0 = 188, [x, z] = at(a0 - 14, 190);
    const t = trail({ x, z, axis: a0, swing: 60, R: 40, side: -1, home: at(a0 + 16, 170), legs: [
      leg(155, [S(25), J(sq().table(tbl('gr-1', { h: 2.4 })))]),
      leg(150, [S(30), split(sq().gap(gap('gr-2b', { h: 3, pit: 3 })), sq().table(tbl('gr-2s', { h: 2.2 })))]),
      leg(155, [S(25), J(sq().table(tbl('gr-up', { h: 2.6, after: 2.2 })).run(30).to(24, 0))]),
      leg(150, [S(20), J(sq().rollers(6, 9, 0.5).run(20).table(tbl('gr-3', { h: 2.8 })))]),
      leg(155, [S(30), split(sq().gap(gap('gr-4b', { h: 3.2, pit: 3 })), sq().table(tbl('gr-4s', { h: 2.4 })))]),
      leg(155, [S(25), J(sq().table(tbl('gr-5', { h: 3 })))]),
    ], end: leg(180, [S(40), split(sq().gap(gap('gr-6b', { h: 3.4, pit: 4 })), sq().table(tbl('gr-6s', { h: 2.6 })))]),
    back: [S(60), J(sq().table(tbl('gr-7', { h: 3.6 })).run(60).table(tbl('gr-8', { h: 4 }))), S(40), T(-30, 100)] });
    defs.push({ name: 'Gap Run', level: 'medium', desc: 'Tables, a step-up and whoops, then your first splits: left is a real gap (faster), right is a safe table.', W: 8.5, bermH: 3.8, ...t });
  }

  // Ridge Line (hard, south-west): tight berms, a built ridge (step up, along the top, drop off), splits
  {
    const a0 = 318, [x, z] = at(a0 - 14, 190);
    const ridgeBig = sq().gap(gap('rl-up', { h: 2.6, up: 2.4, after: 5, pit: 2 })).run(25).gap(gap('rl-top', { h: 2.6, pit: 6 })).run(20)
      .gap(gap('rl-drop', { h: 1.4, up: -2.6, after: 0, pit: 2, land: 44 }));
    const ridgeSmall = sq().run(10).to(40, 5).run(15).table(tbl('rl-tops', { h: 2 })).run(20).to(36, 0);
    const t = trail({ x, z, axis: a0, swing: 60, R: 34, side: -1, home: at(a0 + 16, 170), legs: [
      leg(170, [S(25), J(sq().table(tbl('rl-1', { h: 2.8 })))]),
      leg(190, [S(30), split(sq().gap(gap('rl-2b', { h: 3.4, pit: 4 })), sq().table(tbl('rl-2s', { h: 2.6 })))]),
      leg(260, [S(25), split(ridgeBig, ridgeSmall)]),
      leg(190, [S(30), split(sq().gap(gap('rl-3b', { h: 3.6, pit: 4 })), sq().table(tbl('rl-3s', { h: 2.8 })))]),
      leg(180, [S(20), J(sq().rollers(7, 8, 0.55).run(20).table(tbl('rl-4', { h: 3 })))]),
      leg(190, [S(30), split(sq().gap(gap('rl-5b', { h: 3.8, pit: 4 })), sq().table(tbl('rl-5s', { h: 2.8 })))]),
    ], end: leg(260, [S(40), split(sq().gap(gap('rl-6b', { h: 4.2, pit: 5 })), sq().table(tbl('rl-6s', { h: 3.2 })))]),
    back: [S(60), J(sq().table(tbl('rl-7', { h: 4 }))), S(40), T(35, 70), S(30), T(-35, 70)] });
    defs.push({ name: 'Ridge Line', level: 'hard', desc: 'Tight berms and a built ridge. Splits all the way: real gaps on the left, tables on the right.', W: 8.5, bermH: 4.2, smooth: 6, ...t });
  }

  // The Gauntlet (hard, west): switchbacks with high berms, a split on every leg
  {
    const a0 = 252, [x, z] = at(a0 - 12, 250);
    const sp = (n, hb, hs, pit = 4) => split(sq().gap(gap(`ga-${n}b`, { h: hb, pit })), sq().table(tbl(`ga-${n}s`, { h: hs })));
    const t = trail({ x, z, axis: a0, swing: 66, R: 30, side: -1, home: at(a0 + 16, 170), legs: [
      leg(170, [S(30), sp(1, 3.2, 2.4)]),
      leg(180, [S(30), sp(2, 3.4, 2.6)]),
      leg(180, [S(30), sp(3, 3.6, 2.6)]),
      leg(180, [S(30), sp(4, 3.6, 2.8)]),
      leg(180, [S(30), sp(5, 3.8, 2.8)]),
      leg(180, [S(30), sp(6, 4, 3)]),
    ], end: leg(240, [S(40), sp(7, 4.4, 3.2, 5)]),
    back: [S(70), sp(8, 4.6, 3.4, 5), S(40), T(-30, 90)] });
    defs.push({ name: 'The Gauntlet', level: 'hard', desc: 'Switchbacks with high berms and a split on every straight. Pick big or small each time.', W: 9, bermH: 4.6, smooth: 6, ...t });
  }

  // Send It (pro, east): across the mesa top heading south, off the edge and over the mega gap,
  // then west towards the hub through tight berms and big splits
  {
    const hs = 345 * D, sx = MESA.x - Math.sin(hs) * (MESA.top - 12), sz = MESA.z - Math.cos(hs) * (MESA.top - 12);
    const toLip = 2 * MESA.top - 12 - 6 - 20;                             // metres on the mesa top before the lip
    const top = sq().run(toLip - 16).seg(16, 2.6, 'q').seg(4, 0, 'e');   // kicker at the edge: the mesa side is the landing
    const mega = sq().gap(gap('si-mega', { h: 6, pit: 9, land: 70 })).run(10);
    const spl = (n, hb, hs, pit = 5) => split(sq().gap(gap(`si-${n}b`, { h: hb, pit })), sq().table(tbl(`si-${n}s`, { h: hs })));
    // west along z ≈ 0 to the hub: alternate bermed turns of 2 x 48° between straights
    // then west to the hub: straights swinging 50° either side, joined by bermed turns
    const t = turtle(sx, sz, hs, [S(20), J(top), S(MESA.slope + 10), J(mega), S(15), T(135, 34),
      ...leg(150, [S(25), spl(1, 4, 3)]), T(-120, 32),
      ...leg(160, [S(25), split(sq().gap(gap('si-down', { h: 2.6, up: -4, after: -2, pit: 3 })).to(30, 0), sq().table(tbl('si-downs', { h: 2.4 })))]), T(120, 32),
      ...leg(150, [S(25), spl(2, 4.4, 3.2)]), T(-120, 32),
      ...leg(170, [S(30), spl(3, 4.8, 3.4, 6)]), S(10)]);
    defs.push({ name: 'Send It', level: 'pro', desc: 'Off the mesa and over the mega gap, then tight berms and big splits all the way back.', W: 9, bermH: 4.6, smooth: 3, blend: 14, ...t });
  }
  return defs;
}
export const LINE_DEFS = lineDefs();

// Big smooth hills between the lines (x, z, radius, height)
const HILLS = [[-660, -800, 150, 24], [80, 760, 140, 20]].map(([x, z, r, h]) => ({ x, z, r, h }));

export const WOOD_RAMPS = [
  { x: -22, z: 50, a: Math.PI * 0.75, L: 6, W: 4, H: 1.6 },
  { x: 24, z: -52, a: -Math.PI * 0.25, L: 6, W: 4, H: 1.6 },
  { x: 320, z: 790, a: 0.6, L: 8, W: 4.5, H: 2.8 },
  { x: -560, z: 150, a: 2.4, L: 8, W: 4.5, H: 2.6 },
];

// Dirt paths from the hub out to the line starts (the line starts are right by the hub),
// plus the road up the mesa to Send It
const PATHS = [
  [[0, 0], [150, -260], [300, -520], [420, -560], [520, -520], [600, -480]],
];

const superR = (x, z) => Math.cbrt(Math.abs(x) ** 3 + Math.abs(z) ** 3);

function mesaH(x, z) {
  const d = Math.hypot(x - MESA.x, z - MESA.z);
  return MESA.h * (1 - ease(Math.min(1, Math.max(0, (d - MESA.top) / MESA.slope))));
}

function baseHeight(x, z, calm) {
  const rn = superR(x, z) + fbm(x * 0.0024 + 5, z * 0.0024 - 3, 3, 7) * 40 * SCALE;
  const edge = smoothstep(650 * SCALE, 810 * SCALE, rn);
  const mount = edge * (40 + fbm(x * 0.0036, z * 0.0036, 4, 3) * 40) + edge * edge * 60;
  const roll = (fbm(x * 0.003, z * 0.003, 4, 1) * 10 + fbm(x * 0.018, z * 0.018, 2, 11) * 0.9) * (1 - calm);
  let h = roll + mount;
  for (const b of HILLS) {
    const d = Math.hypot(x - b.x, z - b.z);
    if (d < b.r) h += b.h * ease(1 - d / b.r);
  }
  return h + mesaH(x, z);
}

// ---------------------------------------------------------------- generate
export function generate() {
  const t0 = performance.now();
  const heights = new Float32Array(N * N);
  const dirt = new Float32Array(N * N);
  const lines = LINE_DEFS.map((d) => makeLine(d, SIZE));

  // calm ground (no rolling noise) round the lines, the hub and the mesa, so jumps sit level
  const CS = 4, CN = SIZE / CS + 1;
  const calmIdx = lines.map((L) => new LineIndex(L.pts.filter((_, i) => i % 4 === 0), false, 170, SIZE));
  const calmAt = (x, z) => {
    let c = 1 - smoothstep(90, 200, Math.hypot(x - HUB.x, z - HUB.z));
    for (const I of calmIdx) if (I.near(x, z)) c = Math.max(c, 1 - smoothstep(50, 160, I.hit.d));
    return c;
  };
  const coarse = new Float32Array(CN * CN);
  for (let i = 0; i < CN; i++) for (let j = 0; j < CN; j++) { const x = -HALF + j * CS, z = -HALF + i * CS; coarse[i * CN + j] = baseHeight(x, z, calmAt(x, z)); }
  const baseAt = (x, z) => {
    const fx = Math.min(Math.max((x + HALF) / CS, 0), CN - 1.0001), fz = Math.min(Math.max((z + HALF) / CS, 0), CN - 1.0001);
    const j = Math.floor(fx), i = Math.floor(fz), tx = fx - j, tz = fz - i, k = i * CN + j;
    return (coarse[k] * (1 - tx) + coarse[k + 1] * tx) * (1 - tz) + (coarse[k + CN] * (1 - tx) + coarse[k + CN + 1] * tx) * tz;
  };
  const RS = 4, RN = SIZE / RS;
  const reserved = new Uint8Array(RN * RN);
  const reserve = (x0, z0, x1, z1) => {
    for (let i = Math.max(0, Math.floor((z0 + HALF) / RS)); i <= Math.min(RN - 1, Math.floor((z1 + HALF) / RS)); i++)
      for (let j = Math.max(0, Math.floor((x0 + HALF) / RS)); j <= Math.min(RN - 1, Math.floor((x1 + HALF) / RS)); j++) reserved[i * RN + j] = 1;
  };
  const heightAt = (x, z) => {
    const fx = Math.min(Math.max(x + HALF, 0), SIZE - 1e-4), fz = Math.min(Math.max(z + HALF, 0), SIZE - 1e-4);
    const j = Math.floor(fx), i = Math.floor(fz), tx = fx - j, tz = fz - i, k = i * N + j;
    return (heights[k] * (1 - tx) + heights[k + 1] * tx) * (1 - tz) + (heights[k + N] * (1 - tx) + heights[k + N + 1] * tx) * tz;
  };

  // --- 1. base ground
  for (let i = 0; i < N; i++) {
    const z = -HALF + i;
    for (let j = 0; j < N; j++) { const x = -HALF + j; heights[i * N + j] = baseAt(x, z) + fbm(x * 0.09, z * 0.09, 2, 9) * 0.1; }
  }

  // --- 2. paths (dirt, barely sunk)
  const paths = PATHS.map((c) => new LineIndex(smoothLine(c, false, 2).pts, false, 9, SIZE));
  for (const p of paths) {
    for (const [x, z] of p.pts) reserve(x - 7, z - 7, x + 7, z + 7);
    let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity;
    for (const [x, z] of p.pts) { X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
    for (let i = Math.floor(Z0 - 10 + HALF); i <= Math.ceil(Z1 + 10 + HALF); i++)
      for (let j = Math.floor(X0 - 10 + HALF); j <= Math.ceil(X1 + 10 + HALF); j++) {
        const x = -HALF + j, z = -HALF + i;
        if (!p.near(x, z)) continue;
        const k = i * N + j, w = 1 - smoothstep(2.6, 4.6, p.hit.d + fbm(x * 0.25, z * 0.25, 2, 35) * 1.2);
        heights[k] -= 0.08 * w;
        dirt[k] = Math.max(dirt[k], w * 0.9);
      }
  }

  // --- 3. the lines
  const g = { heights, road: dirt, N, half: HALF, reserve };
  for (const L of lines) rasterLine(L, g, heightAt);

  // --- 4. hub pad
  {
    const r1 = HUB.r + 14, hb = baseAt(HUB.x, HUB.z);
    reserve(HUB.x - r1 - 10, HUB.z - r1 - 10, HUB.x + r1 + 10, HUB.z + r1 + 10);
    for (let i = Math.floor(HUB.z - r1 + HALF); i <= Math.ceil(HUB.z + r1 + HALF); i++)
      for (let j = Math.floor(HUB.x - r1 + HALF); j <= Math.ceil(HUB.x + r1 + HALF); j++) {
        const x = -HALF + j, z = -HALF + i, k = i * N + j;
        const r = Math.hypot(x - HUB.x, z - HUB.z) + fbm(x * 0.08, z * 0.08, 2, 37) * 4;
        heights[k] = lerp(heights[k], hb - 0.1, 1 - smoothstep(HUB.r, r1, r));
        dirt[k] = Math.max(dirt[k], 1 - smoothstep(HUB.r - 2, HUB.r + 2, r));
      }
  }

  // --- 5. wooden ramp pads
  for (const r of WOOD_RAMPS) {
    const c = Math.cos(r.a), s = Math.sin(r.a);
    reserve(r.x - 16, r.z - 16, r.x + 16, r.z + 16);
    for (let i = Math.floor(r.z - 14 + HALF); i <= Math.ceil(r.z + 14 + HALF); i++)
      for (let j = Math.floor(r.x - 14 + HALF); j <= Math.ceil(r.x + 14 + HALF); j++) {
        const x = -HALF + j, z = -HALF + i, k = i * N + j;
        const dx = x - r.x, dz = z - r.z, u = dx * c + dz * s, v = Math.abs(-dx * s + dz * c);
        const du = u < -4 ? -4 - u : u > r.L + 3 ? u - r.L - 3 : 0;
        const w = 1 - smoothstep(1, 4, Math.hypot(du, Math.max(0, v - r.W / 2)) + fbm(x * 0.3, z * 0.3, 2, 36));
        dirt[k] = Math.max(dirt[k], w * 0.85);
      }
  }
  // the mesa top stays clear
  reserve(MESA.x - MESA.top, MESA.z - MESA.top, MESA.x + MESA.top, MESA.z + MESA.top);

  const gridIndex = (x, z) => {
    const j = Math.round(x + HALF), i = Math.round(z + HALF);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : i * N + j;
  };
  const isReserved = (x, z) => {
    const j = Math.floor((x + HALF) / RS), i = Math.floor((z + HALF) / RS);
    return i < 0 || j < 0 || i >= RN || j >= RN || reserved[i * RN + j] === 1;
  };
  const spawn = { x: HUB.x, z: HUB.z + 10, heading: Math.PI };       // facing north
  spawn.y = heightAt(spawn.x, spawn.z) + 1;

  return { heights, dirt, heightAt, gridIndex, isReserved, lines, paths, spawn, baseAt, time: performance.now() - t0 };
}

