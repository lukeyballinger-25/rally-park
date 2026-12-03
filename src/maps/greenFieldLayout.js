// Green Field layout: all the shape data for the map. No rendering in here, so it can also
// run in Node for testing.
//
// A 2.5 km meadow built around five long LINES (like a bike park). Each line is a dirt track
// with big jumps: real gaps with a pit underneath (come up short and you're in it), step-ups,
// step-downs, hips and a drop off the mesa. The big gaps are sized so only the fast cars
// clear them, so the car you pick matters.
//
//   Hub (spawn) in the middle, dirt paths out to every line start
//   Meadow Flow  east     rollers, tables, a first small gap        (easy)
//   Gap Run      north    first real gaps, a step-up and a hip       (medium)
//   Ridge Line   south-west  up onto a built ridge, gaps along the top, drop off the end  (hard)
//   The Gauntlet west     back-to-back huge gaps on the flat      (hard)
//   Send It      mesa     drop off the mesa into the biggest gap on the map  (pro)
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

// Gap sizes (lip to landing edge, metres), tuned by driving every car over them in a simulation:
// each gap is sized so its target car clears it by a few metres at full throttle and slower ones don't.
export const GAPS = {
  'mf-gap': 25.5,
  'gr-1': 31, 'gr-2': 43.5, 'gr-up': 35, 'gr-down': 54, 'gr-hip': 48.5, 'gr-3': 63.5, 'gr-4': 74,
  'rl-up1': 21.5, 'rl-up2': 42, 'rl-top': 65, 'rl-drop': 92, 'rl-1': 68, 'rl-hip': 65, 'rl-2': 72,
  'ga-1': 53, 'ga-2': 85, 'ga-hip': 87, 'ga-3': 76.5, 'ga-4': 86.5,
  'si-mega': 85.5, 'si-down': 79, 'si-2': 79, 'si-hip': 87.5,
};
const G = (k) => (globalThis.__GAPS && globalThis.__GAPS[k]) ?? GAPS[k];
const gap = (name, o) => ({ ...o, name, gap: G(name) });

// ---------------------------------------------------------------- the lines
// Each line is a "petal": out from the hub along one straight lane, a long sweeping turn at the
// far end, and back in along a second lane, finishing near the hub. Jumps sit on the straights.
const D = Math.PI / 180;
const dirOf = (deg) => [Math.sin(deg * D), Math.cos(deg * D)];
const len = (ops) => ops.reduce((a, o) => a + (o.s ?? 0) + (o.j ? o.j.length : 0), 0);
// a straight lane of a set length: the ops, then a plain straight to make up the rest
const lane = (total, ops) => [...ops, { s: Math.max(4, total - len(ops)) }];
// petal: out along angle-12°, a long left turn at the far end, back along angle+12° towards the hub.
// The turn radius is worked out so the way back lines up with the hub, however long the out lane is.
function petal(angle, r0, out, back, turn = 204) {
  const h = (angle - 12) * D, [dx, dz] = dirOf(angle - 12), x0 = HUB.x + dx * r0, z0 = HUB.z + dz * r0;
  const e = turtle(x0, z0, h, out).end;
  const h0 = e.heading, h1 = h + turn * D, dl = h1 - h0;
  const v = [Math.cos(h0) - Math.cos(h1), Math.sin(h1) - Math.sin(h0)], d = [Math.sin(h1), Math.cos(h1)];
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const R = Math.min(400, Math.max(80, -cross(d, [e.x - HUB.x, e.z - HUB.z]) / cross(d, v)));
  return turtle(x0, z0, h, [...out, { t: -dl / D, r: R }, ...back]);
}

function lineDefs() {
  const defs = [];

  // Meadow Flow (easy, south-east): rollers, tables, one small gap to try
  {
    const a = new Seq().rollers(4, 18, 0.6).run(40).table({ h: 2 }).run(50).table({ h: 2.6 }).run(30);
    const b = new Seq().table({ h: 3 }).run(45).rollers(3, 20, 0.8).run(30).table({ h: 3.6 });
    const c = new Seq().gap(gap('mf-gap', { h: 1.6, pit: 1.5 })).run(60).table({ h: 4 });
    const d = new Seq().table({ h: 3.2 }).run(40).table({ h: 4.6, top: 26 });
    const t = petal(36, 60, lane(560, [{ s: 40 }, { j: a.profile() }, { s: 40 }, { j: b.profile() }]),
      [{ s: 30 }, { j: c.profile() }, { s: 40 }, { j: d.profile() }, { toR: 170 }]);
    defs.push({ name: 'Meadow Flow', level: 'easy', desc: 'Rollers, tables and your first gap. Start here.', W: 7, ...t });
  }

  // Gap Run (medium, north): proper gaps, a step-up onto a deck and off again, a hip into the turn
  {
    const a = new Seq().gap(gap('gr-1', { h: 3, pit: 3 })).run(90).gap(gap('gr-2', { h: 3.4, pit: 3 })).run(30);
    const b = new Seq().gap(gap('gr-up', { h: 3, up: 2, after: 5, pit: 2 })).run(70)
      .gap(gap('gr-down', { h: 2, up: -5, after: 0, pit: 2 })).run(30);
    const hip = new Seq().gap(gap('gr-hip', { h: 3, pit: 3, land: 34 })).run(10);
    const c = new Seq().gap(gap('gr-3', { h: 3.6, pit: 4 })).run(90).gap(gap('gr-4', { h: 4, pit: 4 })).run(30);
    const out = lane(700, [{ s: 100 }, { j: a.profile() }, { s: 60 }, { j: b.profile() }]);
    const t = petal(180, 60, [...out, { s: 30 }, { j: hip.profile(), hip: -40, r: 110 }],
      [{ s: 120 }, { j: c.profile() }, { toR: 170 }]);
    defs.push({ name: 'Gap Run', level: 'medium', desc: 'Real gaps, a step-up deck and a hip. The last one needs a fast car.', W: 8, ...t });
  }

  // Ridge Line (hard, south-west): step up onto a built ridge, gap along the top, drop off the end, then big gaps
  {
    const a = new Seq()
      .gap(gap('rl-up1', { h: 3, up: 2, after: 5, pit: 2 })).run(30)
      .gap(gap('rl-up2', { h: 3, up: 2, after: 9, pit: 2 })).run(40)
      .gap(gap('rl-top', { h: 3, pit: 7 })).run(30)
      .gap(gap('rl-drop', { h: 2, up: -12, after: 0, pit: 4 })).run(20);
    const b = new Seq().gap(gap('rl-1', { h: 4.4, pit: 5 })).run(30);
    const hip = new Seq().gap(gap('rl-hip', { h: 4, pit: 4, land: 44 })).run(10);
    const c = new Seq().gap(gap('rl-2', { h: 5, pit: 6 })).run(20);
    const t = petal(324, 60, lane(920, [{ s: 70 }, { j: a.profile() }]),
      [{ s: 40 }, { j: b.profile() }, { s: 30 }, { j: hip.profile(), hip: -30, r: 110 }, { s: 30 }, { t: 30, r: 160 }, { s: 30 }, { j: c.profile() }, { toR: 200 }]);
    defs.push({ name: 'Ridge Line', level: 'hard', desc: 'Step up onto the ridge, gap along the top, drop off the end. Then it gets big.', W: 9, smooth: 6, ...t });
  }

  // The Gauntlet (hard, west): back-to-back huge gaps on the flat, long run-ups between
  {
    const a = new Seq().gap(gap('ga-1', { h: 4, pit: 5 })).run(120).gap(gap('ga-2', { h: 4.4, pit: 5 })).run(40);
    const hip = new Seq().gap(gap('ga-hip', { h: 4.4, pit: 5, land: 46 })).run(10);
    const b = new Seq().gap(gap('ga-3', { h: 4.8, pit: 6 })).run(110).gap(gap('ga-4', { h: 5, pit: 6 })).run(30);
    const t = petal(252, 60, [...lane(640, [{ s: 110 }, { j: a.profile() }]), { s: 50 }, { j: hip.profile(), hip: -40, r: 130 }],
      [{ s: 60 }, { j: b.profile() }, { toR: 200 }]);
    defs.push({ name: 'The Gauntlet', level: 'hard', desc: 'Huge gaps back to back. Bring a fast car and keep it pinned.', W: 9, smooth: 6, ...t });
  }

  // Send It (pro, east): across the mesa top, drop off the edge, the mega gap, a hairpin, then back out
  {
    const [mx, mz] = [MESA.x, MESA.z], r = Math.hypot(mx, mz), ang = Math.atan2(mx, mz);
    const startR = r + MESA.top - 12, sx = Math.sin(ang) * startR, sz = Math.cos(ang) * startR;
    const toLip = startR - (r - MESA.top + 6) - 20;                      // metres on the mesa top before the lip
    const top = new Seq().run(toLip - 16).seg(16, 2.6, 'q').seg(4, 0, 'e');   // kicker at the edge: the mesa side is the landing
    const mega = new Seq().gap(gap('si-mega', { h: 6, pit: 9, land: 70 })).run(20);
    const b = new Seq().gap(gap('si-down', { h: 3, up: -9, after: -4, pit: 3 })).run(30).to(30, 0).run(70)
      .gap(gap('si-2', { h: 5, pit: 6 })).run(20);
    const hip = new Seq().gap(gap('si-hip', { h: 4.6, pit: 5, land: 42 })).run(10);
    const t = turtle(sx, sz, ang + Math.PI, [
      { s: 20 }, { j: top.profile() }, { s: MESA.slope + 70 }, { j: mega.profile() }, { s: 20 },
      { t: -148, r: 85 }, ...lane(470, [{ s: 70 }, { j: b.profile() }]), { j: hip.profile(), hip: 45, r: 90 }, { s: 40 },
    ]);
    defs.push({ name: 'Send It', level: 'pro', desc: 'Off the mesa and into the biggest gap on the map. Fastest cars only.', W: 10, smooth: 3, blend: 14, ...t });
  }
  return defs;
}
export const LINE_DEFS = lineDefs();

// Big smooth hills between the lines (x, z, radius, height)
const HILLS = [[216, 700, 150, 24], [288, 640, 140, 20], [0, 760, 160, 22], [60, 820, 130, 16]].map(([a, r, rad, h]) => (
  { x: Math.sin(a * Math.PI / 180) * r, z: Math.cos(a * Math.PI / 180) * r, r: rad, h }));

export const WOOD_RAMPS = [
  { x: -22, z: 50, a: Math.PI * 0.75, L: 6, W: 4, H: 1.6 },
  { x: 24, z: -52, a: -Math.PI * 0.25, L: 6, W: 4, H: 1.6 },
  { x: 420, z: 120, a: 0.6, L: 8, W: 4.5, H: 2.8 },
  { x: -380, z: -330, a: 2.4, L: 8, W: 4.5, H: 2.6 },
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

