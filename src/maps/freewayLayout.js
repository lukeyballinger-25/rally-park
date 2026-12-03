// Unfinished Freeway layout: all the shape data for the map. No rendering in here, so it can
// also run in Node for testing.
//
// One long freeway runs west to east across a city, 2 km of gentle bends. It's five separate
// carriageways side by side, each one a LINE at its own height, and none of them finished:
// whole spans are missing, so you jump the gaps. Each line starts at the plaza in the west,
// climbs an on-ramp, and (except Dead End) comes back down an off-ramp at the east end.
//
//   Express Lane   lowest deck, 30-40 m gaps             (easy)
//   Missing Span   whole spans missing, a step-down      (medium)
//   Overpass       higher, bigger spans                  (hard)
//   Flyover        way up, big step-downs                (hard)
//   Dead End       the top deck, and it just stops: send it off the end onto a dirt landing  (pro)
//
// Decks are solid shapes (not part of the ground), so the city and its traffic run underneath.
// Gap sizes in GAPS are tuned by simulating the cars (tools/freewaytune.mjs).

import { fbm, smoothstep, lerp } from '../noise.js';
import { LineIndex, smoothLine } from './shapes.js';
import { turtle } from './lines.js';

export const SIZE = 2560;
export const HALF = SIZE / 2;
export const N = SIZE + 1;
export const TILE = 256;

export const DECK = { W: 7, thick: 1.6, barrier: 1.1, minDeck: 4.5 };   // below minDeck the "deck" is an earth embankment
export const CITY = 1040;                                               // city radius (square-ish); hills beyond
// the freeway's centre line: west to east with three gentle bends
export const CORRIDOR = { x: -1010, z: 170, heading: Math.PI / 2, R: 800, ops: [{ s: 330 }, { t: 18 }, { s: 320 }, { t: -30 }, { s: 320 }, { t: 12 }, { s: 330 }] };
export const OFFSETS = { express: 44, missing: 22, overpass: 0, flyover: -22, deadend: -60 };   // + = right of travel (south)
export const AVENUES = [-960, -720, -480, -240, 0, 240, 480, 720, 960];   // north-south roads (x)
export const STREETS = [-900, -700, -500, -300, -100, 100, 300, 500, 700, 900]; // east-west roads (z)
export const ROAD_W = 7;                                                  // avenue half width

// lip to landing edge (m), tuned by simulation: each gap sized so its target car just clears it
export const GAPS = {
  'ex-1': 30, 'ex-2': 39, 'ex-3': 38, 'ex-4': 41.5, 'ex-5': 39.5,
  'ms-1': 56, 'ms-2': 64.5, 'ms-3': 70.5, 'ms-4': 65, 'ms-5': 59,
  'op-1': 67, 'op-2': 80, 'op-3': 87.5, 'op-4': 78.5, 'op-5': 74.5,
  'fo-1': 88, 'fo-2': 103, 'fo-3': 88, 'fo-4': 100, 'fo-5': 85,
  'de-1': 97, 'de-2': 101, 'de-3': 94.5, 'de-send': 137,
};
const G = (k) => (globalThis.__GAPS && globalThis.__GAPS[k]) ?? GAPS[k];

// Per line: the on-ramp ([straight, metres in, height] points, eased between), the off-ramp
// (off: [straight, from, to] eases the deck down to the ground), and jumps placed on the straights:
// h = kicker height, step = the deck after the gap is this much higher/lower (it stays there),
// land = landing ramp length. send: the deck ends (Dead End) and you land on a dirt ramp below.
// Straights: 0..3 (the corridor's four straight bits).
export const LINE_SPECS = [
  {
    key: 'express', name: 'Express Lane', level: 'easy', W: 7,
    desc: 'The low deck. Five missing spans to jump. Start here.',
    base: [[0, 0, 0], [0, 25, 0], [0, 195, 8]], off: [3, 90, 270],
    jumps: [
      { name: 'ex-1', at: [0, 255], h: 1.2 },
      { name: 'ex-2', at: [1, 90], h: 1.4 },
      { name: 'ex-3', at: [1, 240], h: 1.5 },
      { name: 'ex-4', at: [2, 100], h: 1.6 },
      { name: 'ex-5', at: [2, 245], h: 1.7 },
    ],
  },
  {
    key: 'missing', name: 'Missing Span', level: 'medium', W: 7,
    desc: 'Bigger gaps, and one drops you down a level.',
    base: [[0, 0, 0], [0, 25, 0], [0, 215, 12]], off: [3, 110, 285],
    jumps: [
      { name: 'ms-1', at: [0, 268], h: 2 },
      { name: 'ms-2', at: [1, 80], h: 2.2 },
      { name: 'ms-3', at: [1, 235], h: 2.4, step: -3 },
      { name: 'ms-4', at: [2, 90], h: 2.5 },
      { name: 'ms-5', at: [2, 240], h: 2.6 },
    ],
  },
  {
    key: 'overpass', name: 'Overpass', level: 'hard', W: 7,
    desc: 'High over the city. Huge spans missing, one big drop.',
    base: [[0, 0, 0], [0, 25, 0], [0, 230, 18]], off: [3, 110, 290],
    jumps: [
      { name: 'op-1', at: [0, 272], h: 2.6 },
      { name: 'op-2', at: [1, 75], h: 2.8 },
      { name: 'op-3', at: [1, 225], h: 3, step: -5 },
      { name: 'op-4', at: [2, 80], h: 3 },
      { name: 'op-5', at: [2, 235], h: 3.2 },
    ],
  },
  {
    key: 'flyover', name: 'Flyover', level: 'hard', W: 7,
    desc: 'Way up. 100 m gaps and two big step-downs.',
    base: [[0, 0, 0], [0, 25, 0], [0, 255, 26]], off: [3, 110, 295],
    jumps: [
      { name: 'fo-1', at: [1, 40], h: 3 },
      { name: 'fo-2', at: [1, 200], h: 3.2, step: -8 },
      { name: 'fo-3', at: [2, 60], h: 3.4 },
      { name: 'fo-4', at: [2, 215], h: 3.6, step: -6 },
      { name: 'fo-5', at: [3, 50], h: 3 },
    ],
  },
  {
    key: 'deadend', name: 'Dead End', level: 'pro', W: 7,
    desc: 'The top deck just stops. Send it off the end onto the dirt.',
    base: [[0, 0, 0], [0, 25, 0], [0, 300, 34]],
    jumps: [
      { name: 'de-1', at: [1, 90], h: 3.6 },
      { name: 'de-2', at: [1, 225], h: 4, step: -6 },
      { name: 'de-3', at: [2, 150], h: 4 },
      { name: 'de-send', at: [3, 55], h: 4.5, send: { mound: 14, land: 110 } },
    ],
  },
];
export const PLAZA = { x: -1080, z: 170, hw: 70, hd: 80 };      // the start plaza (all on-ramps start here)

const superR = (x, z) => Math.cbrt(Math.abs(x) ** 3 + Math.abs(z) ** 3);
const cube = (x, z) => { const ax = Math.abs(x), az = Math.abs(z); return ax * ax * ax + az * az * az; };

// ---------------------------------------------------------------- the decks
// One line: its path (offset from the corridor), and its deck height and solidity along it.
function buildLine(spec) {
  const d = OFFSETS[spec.key], C = CORRIDOR, h = C.heading;
  // offset start, and turn radii adjusted so the carriageways stay parallel
  const x0 = C.x - Math.cos(h) * d, z0 = C.z + Math.sin(h) * d;
  const ops = C.ops.map((o) => (o.t ? { t: o.t, r: C.R - Math.sign(o.t) * d } : o));
  const t = turtle(x0, z0, h, ops);
  const { pts } = smoothLine(t.pts, false, 2);
  const idx = new LineIndex(pts, false, spec.W + 30, SIZE);
  const L = idx.length;
  // where the straights are, in s along this line
  const straights = [];
  let s = 0;
  for (const o of ops) {
    const len = o.s ?? Math.abs(o.t) * Math.PI / 180 * o.r;
    if (o.s) straights.push([s, s + len]);
    s += len;
  }
  const at = ([k, m]) => straights[k][0] + m;
  const pointAt = (s) => {
    s = Math.max(0, Math.min(L, s));
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (idx.s[mid] <= s) lo = mid; else hi = mid; }
    const A = pts[lo], B = pts[hi], seg = idx.s[hi] - idx.s[lo] || 1, f = (s - idx.s[lo]) / seg;
    return { x: A[0] + (B[0] - A[0]) * f, z: A[1] + (B[1] - A[1]) * f, heading: Math.atan2(B[0] - A[0], B[1] - A[1]) };
  };

  // base height: eased between control points, plus every step-down already landed
  const ctrl = spec.base.map(([k, m, y]) => [at([k, m]), y]);
  const easeBase = (s) => {
    if (s <= ctrl[0][0]) return ctrl[0][1];
    for (let i = 0; i < ctrl.length - 1; i++) {
      const [a, ya] = ctrl[i], [b, yb] = ctrl[i + 1];
      if (s <= b) return lerp(ya, yb, smoothstep(a, b, s));
    }
    return ctrl.at(-1)[1];
  };
  const jumps = spec.jumps.map((j) => {
    const lip = at(j.at), k = Math.max(9, j.h * 6.5), gap = G(j.name);
    return { ...j, lip, k, gap, edge: lip + gap, land: j.land ?? Math.max(24, j.h * 10), step: j.step ?? 0 };
  });
  // a step lands with the deck: from that landing edge on, the whole deck is that much lower
  const stepAt = (s) => jumps.reduce((a, j) => a + (s >= j.edge ? j.step : 0), 0);
  const off = spec.off ? [at([spec.off[0], spec.off[1]]), at([spec.off[0], spec.off[2]])] : null;
  const res = 1, n = Math.ceil(L / res) + 1;
  const y = new Float32Array(n), solid = new Uint8Array(n), ground = new Uint8Array(n);
  let sendFrom = Infinity;
  for (let i = 0; i < n; i++) {
    const s = i * res;
    let yy = easeBase(s) + stepAt(s);
    if (off) yy *= 1 - smoothstep(off[0], off[1], s);
    let sol = 1;
    for (const j of jumps) {
      const u = s - (j.lip - j.k);
      if (u >= 0 && u < j.k) yy += j.h * (u / j.k) ** 2;                    // kicker
      else if (s >= j.lip && s < j.edge) { sol = 0; yy = lerp(yy + j.h, yy + j.h + j.step, (s - j.lip) / j.gap); }   // missing span
      else if (!j.send && s >= j.edge && s < j.edge + j.land) yy += j.h * (1 - smoothstep(0, 1, (s - j.edge) / j.land));   // landing ramp
      if (j.send && s >= j.lip) sendFrom = Math.min(sendFrom, j.lip);
    }
    y[i] = yy; solid[i] = sol;
  }
  // past the end of Dead End the line is on the ground (the landing mound is part of the terrain)
  const send = jumps.find((j) => j.send);
  if (send) for (let i = 0; i < n; i++) if (i * res >= send.lip) { solid[i] = 0; ground[i] = 2; }   // 2: plain ground (no embankment)
  // low bits are earth embankments, not deck (and anything at ground level is just road)
  for (let i = 0; i < n; i++) if (solid[i] && y[i] < DECK.minDeck) { solid[i] = 0; ground[i] = 1; }

  const yAt = (s) => { const f = Math.max(0, Math.min(n - 1.001, s / res)), i = Math.floor(f), t = f - i; return y[i] * (1 - t) + y[i + 1] * t; };
  const solidAt = (s) => { const i = Math.round(s / res); return i >= 0 && i < n && solid[i] === 1; };
  const feats = jumps.map((j) => ({ s0: j.lip - j.k, end: j.send ? j.edge + j.send.land : j.edge + j.land, p: { jumps: 1 }, name: j.name }));
  return {
    ...spec, closed: false, pts, idx, L, straights, pointAt, y, solid, ground, res, yAt, solidAt, jumps, feats,
    start: pointAt(4), startAt: 4, deck: true, send,
  };
}

// ---------------------------------------------------------------- generate
export function generate() {
  const t0 = performance.now();
  const heights = new Float32Array(N * N);
  const road = new Float32Array(N * N);      // asphalt
  const pave = new Float32Array(N * N);      // concrete (pavement, plaza, verges)
  const idx = (j, i) => i * N + j;
  const area = (x0, z0, x1, z1, fn) => {
    const j0 = Math.max(0, Math.floor(x0 + HALF)), j1 = Math.min(N - 1, Math.ceil(x1 + HALF));
    const i0 = Math.max(0, Math.floor(z0 + HALF)), i1 = Math.min(N - 1, Math.ceil(z1 + HALF));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) fn(-HALF + j, -HALF + i, idx(j, i));
  };

  // --- 1. ground: a flat city, hills round the edge
  area(-HALF, -HALF, HALF, HALF, (x, z, k) => {
    if (cube(x, z) < (CITY - 60) ** 3) return;                     // the city's flat: no noise to work out
    const r0 = superR(x, z);
    const r = r0 + fbm(x * 0.004, z * 0.004, 3, 21) * 50;
    heights[k] = smoothstep(CITY, CITY + 150, r) * (60 + fbm(x * 0.008, z * 0.008, 3, 22) * 45);
  });

  const lines = LINE_SPECS.map(buildLine);

  // --- 2. roads. Avenues run north-south; the traffic ones go right under the freeway.
  const C6 = (CITY - 6) ** 3, inCity = (x, z) => cube(x, z) < C6;
  // (the grid is regular: avenues every 240 m from x = 0, streets every 200 m from z = 100)
  const avD = (x) => { const m = ((x % 240) + 240) % 240; return Math.min(m, 240 - m); };
  const stD = (z) => { const m = (((z - 100) % 200) + 200) % 200; return Math.min(m, 200 - m); };
  area(-CITY, -CITY, CITY, CITY, (x, z, k) => {
    if (!inCity(x, z)) return;
    const da = avD(x), ds = stD(z);
    road[k] = Math.max(1 - smoothstep(ROAD_W - 0.5, ROAD_W + 0.5, da), 1 - smoothstep(5.5, 6.5, ds));
    // footpaths either side
    if ((da > ROAD_W && da < ROAD_W + 4) || (ds > 6 && ds < 10)) pave[k] = 1;
  });

  // --- 3. the freeway corridor: embankments and on/off ramps in the ground, a verge under the decks
  const corridor = new LineIndex(lines[2].pts.filter((_, i, a) => i % 5 === 0 || i === a.length - 1), false, 100, SIZE);
  const band = (x, z) => (corridor.near(x, z) ? corridor.hit.d : Infinity);
  let cx0 = Infinity, cx1 = -Infinity, cz0 = Infinity, cz1 = -Infinity;
  for (const [x, z] of lines[2].pts) { cx0 = Math.min(cx0, x); cx1 = Math.max(cx1, x); cz0 = Math.min(cz0, z); cz1 = Math.max(cz1, z); }
  area(cx0 - 120, cz0 - 120, cx1 + 120, cz1 + 120, (x, z, k) => {
    const d = band(x, z);
    if (d > 115) return;
    heights[k] *= smoothstep(48, 115, d);                       // a valley through the hills for it
    if (!inCity(x, z)) { pave[k] = Math.max(pave[k], (1 - smoothstep(40, 60, d)) * 0.6); return; }
    // under the freeway: rough concrete and dirt (no streets through it, except the avenues)
    const v = 1 - smoothstep(68, 78, d);
    pave[k] = Math.max(pave[k], v * 0.75);
    road[k] *= 1 - v * (1 - avenueMask(x));
  });
  function avenueMask(x) { let a = 0; for (const X of AVENUES) a = Math.max(a, 1 - smoothstep(ROAD_W - 0.5, ROAD_W + 0.5, Math.abs(x - X))); return a; }

  for (const L of lines) {
    const { idx: li, W } = L;
    // only where the line is an embankment (the on- and off-ramps), one box per stretch
    const boxes = [];
    let box = null;
    for (let i = 0; i <= L.y.length; i += 4) {
      if (i < L.y.length && L.ground[i] === 1) {
        const p = L.pointAt(i * L.res);
        if (!box) boxes.push(box = [Infinity, Infinity, -Infinity, -Infinity]);
        box[0] = Math.min(box[0], p.x); box[1] = Math.min(box[1], p.z); box[2] = Math.max(box[2], p.x); box[3] = Math.max(box[3], p.z);
      } else box = null;
    }
    for (const [X0, Z0, X1, Z1] of boxes) area(X0 - W - 30, Z0 - W - 30, X1 + W + 30, Z1 + W + 30, (x, z, k) => {
      if (!li.near(x, z)) return;
      const H = li.hit, i = Math.round(H.s / L.res);
      if (i < 0 || i >= L.y.length || L.ground[i] !== 1) return;
      const yy = L.y[i];
      // embankment: flat on top, a steep retaining wall down at the sides
      if (H.d < W + 0.6) { heights[k] = Math.max(heights[k], yy); road[k] = 1; pave[k] = 0; }
      else if (yy > 0.2 && H.d < W + 0.6 + 2.5) heights[k] = Math.max(heights[k], yy * (1 - (H.d - W - 0.6) / 2.5));
    });
  }

  // --- 4. Dead End's landing: a big dirt ramp in the corridor below the end of the deck
  const DE = lines.find((l) => l.key === 'deadend');
  const send = DE.send, mound = [];
  {
    const S = send.send, kn = send.edge, top = S.mound, face = 14;
    area(-HALF, -HALF, HALF, HALF, () => {});
    const { idx: li, W } = DE;
    for (const L2 of [DE]) {
      let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity;
      for (let s = kn - face - 30; s < kn + S.land + 30; s += 4) { const p = L2.pointAt(s); X0 = Math.min(X0, p.x); X1 = Math.max(X1, p.x); Z0 = Math.min(Z0, p.z); Z1 = Math.max(Z1, p.z); }
      area(X0 - 40, Z0 - 40, X1 + 40, Z1 + 40, (x, z, k) => {
        if (!li.near(x, z)) return;
        const H = li.hit, u = H.s - kn;
        let mh;
        if (u < -face) return;
        if (u < 0) mh = top * smoothstep(-face, 0, u);
        else if (u < 4) mh = top;
        else if (u < S.land) mh = top * (1 - smoothstep(0, 1, (u - 4) / (S.land - 4)));
        else return;
        // wide, with gentle sides: it's a dirt pile
        const side = 1 - smoothstep(W + 3, W + 3 + mh * 1.0, H.d);
        if (side <= 0) return;
        heights[k] = Math.max(heights[k], mh * side);
        pave[k] = 0; road[k] = 0;
      });
    }
    mound.push({ s: kn, top });
  }
  // past the send, Dead End follows the ground (for the menu fly-through and the line timer)
  for (let i = 0; i < DE.y.length; i++) if (DE.ground[i] === 2) { const p = DE.pointAt(i * DE.res); DE.y[i] = heights[idx(Math.round(p.x + HALF), Math.round(p.z + HALF))]; }

  // --- 5. the start plaza: all five on-ramps start here
  area(PLAZA.x - PLAZA.hw - 20, PLAZA.z - PLAZA.hd - 20, PLAZA.x + PLAZA.hw + 60, PLAZA.z + PLAZA.hd + 20, (x, z, k) => {
    const dx = Math.max(0, Math.abs(x - PLAZA.x) - PLAZA.hw), dz = Math.max(0, Math.abs(z - PLAZA.z) - PLAZA.hd);
    const w = 1 - smoothstep(0, 8, Math.hypot(dx, dz));
    if (w <= 0) return;
    heights[k] = lerp(heights[k], 0, w);
    road[k] = Math.max(road[k], w);
  });

  const heightAt = (x, z) => {
    const fx = Math.min(Math.max(x + HALF, 0), SIZE - 1e-4), fz = Math.min(Math.max(z + HALF, 0), SIZE - 1e-4);
    const j = Math.floor(fx), i = Math.floor(fz), tx = fx - j, tz = fz - i, k = i * N + j;
    return (heights[k] * (1 - tx) + heights[k + 1] * tx) * (1 - tz) + (heights[k + N] * (1 - tx) + heights[k + N + 1] * tx) * tz;
  };
  const gridIndex = (x, z) => { const j = Math.round(x + HALF), i = Math.round(z + HALF); return i < 0 || j < 0 || i >= N || j >= N ? -1 : i * N + j; };

  // the top of whatever's under (x, z) at or below height y: a deck if there's one, else the ground
  const surfaceAt = (x, z, y = Infinity) => {
    let best = heightAt(x, z);
    for (const L of lines) {
      if (!L.idx.near(x, z) || L.idx.hit.d > L.W + 0.8) continue;
      const s = L.idx.hit.s;
      if (!L.solidAt(s)) continue;
      const dy = L.yAt(s);
      if (dy <= y + 1.5 && dy > best) best = dy;
    }
    return best;
  };

  // --- 6. what's on the decks: barriers, pillars (and the bare ones standing in the gaps)
  const pillars = [], barriers = [];
  const nearAvenue = (x) => AVENUES.some((X) => Math.abs(x - X) < ROAD_W + 5);
  for (const L of lines) {
    for (let s = 12; s < L.L - 4; s += 30) {
      const i = Math.round(s / L.res);
      const p = L.pointAt(s), top = L.y[i];
      if (top < DECK.minDeck + 0.5 || L.ground[i]) continue;
      if (nearAvenue(p.x)) continue;
      // in a missing span the pillar stands alone, its top a bit below the decks either side
      const bare = !L.solid[i];
      const yTop = bare ? Math.min(top, ...L.jumps.filter((j) => s > j.lip && s < j.edge).map((j) => L.yAt(j.lip - j.k) )) - 3 : top - DECK.thick;
      pillars.push({ x: p.x, z: p.z, heading: p.heading, y0: heightAt(p.x, p.z) - 0.5, y1: yTop, w: L.W * 2 + 1, bare });
    }
    // barrier runs: one per side per stretch of solid deck
    let run = null;
    for (let i = 0; i <= L.y.length; i++) {
      const on = i < L.y.length && (L.solid[i] || (L.ground[i] && L.y[i] > 1.5 && !(L.send && i * L.res > L.send.lip)));
      if (on && !run) run = { a: i * L.res };
      if (!on && run) { run.b = (i - 1) * L.res; if (run.b - run.a > 3) barriers.push({ line: L.key, a: run.a, b: run.b }); run = null; }
    }
  }

  // --- 7. buildings: blocks between the roads, kept off the freeway, the plaza and the roads
  const buildings = [];
  {
    let seed = 99;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const xs = [-HALF, ...AVENUES, HALF], zs = [-HALF, ...STREETS, HALF];
    for (let a = 0; a < xs.length - 1; a++) for (let b = 0; b < zs.length - 1; b++) {
      const bx0 = xs[a] + ROAD_W + 6, bx1 = xs[a + 1] - ROAD_W - 6, bz0 = zs[b] + 12, bz1 = zs[b + 1] - 12;
      if (bx1 - bx0 < 20 || bz1 - bz0 < 20) continue;
      // split the block into lots
      const nx = Math.max(1, Math.round((bx1 - bx0) / 46)), nz = Math.max(1, Math.round((bz1 - bz0) / 46));
      const lw = (bx1 - bx0) / nx, ld = (bz1 - bz0) / nz;
      for (let u = 0; u < nx; u++) for (let v = 0; v < nz; v++) {
        if (rnd() < 0.12) continue;                                 // the odd empty lot
        const cx = bx0 + (u + 0.5) * lw, cz = bz0 + (v + 0.5) * ld;
        const w = lw - 6 - rnd() * 8, d = ld - 6 - rnd() * 8;
        const corners = [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx - w / 2, cz + d / 2], [cx + w / 2, cz + d / 2], [cx, cz]];
        if (corners.some(([x, z]) => superR(x, z) > CITY - 30 || band(x, z) < 92)) continue;
        if (Math.abs(cx - PLAZA.x) < PLAZA.hw + 60 && Math.abs(cz - PLAZA.z) < PLAZA.hd + 60) continue;
        // downtown (north-east) gets the towers
        const down = Math.exp(-((cx - 330) ** 2 + (cz + 430) ** 2) / (2 * 330 ** 2));
        const hgt = 10 + rnd() * 18 + down * (40 + rnd() * 110) + (rnd() < 0.08 ? 30 : 0);
        buildings.push({ x: cx, z: cz, w, d, h: Math.round(hgt), y: heightAt(cx, cz) - 0.5, tone: rnd() });
      }
    }
  }

  // --- 8. traffic: two lanes on every avenue that isn't blocked by a ramp, into tunnels in the hills
  const lanes = [], tunnels = [];
  for (const X of AVENUES) {
    // blocked where an embankment or a too-low deck crosses it
    let blocked = false;
    for (const L of lines) {
      if (!L.idx.near(X, findZ(L, X))) continue;
      const i = Math.round(L.idx.hit.s / L.res);
      if (i < 0 || i >= L.y.length) continue;
      if (L.ground[i] && L.y[i] > 0.3) blocked = true;
      if (L.solid[i] && L.y[i] - DECK.thick < 5) blocked = true;
    }
    if (blocked) continue;
    // each end runs out of the city in a cutting and into a tunnel in the hills
    const ends = [-1, 1].map((sg) => {
      const zEnd = Math.cbrt(Math.max(0, CITY ** 3 - Math.abs(X) ** 3));
      let zp = zEnd;
      while (zp < zEnd + 160 && heightAt(X, sg * zp) < 12) zp += 2;
      zp += 6;
      const za = Math.min(sg * (zEnd - 30), sg * (zp + 2)), zb = Math.max(sg * (zEnd - 30), sg * (zp + 2));
      area(X - 16, za, X + 16, zb, (x, z, k) => {
        const d = Math.abs(x - X), w = 1 - smoothstep(9.5, 11, d);
        heights[k] *= 1 - w;                                    // steep retaining walls each side
        if (d < ROAD_W + 0.5) road[k] = 1; else if (d < 12) pave[k] = Math.max(pave[k], 1);
      });
      tunnels.push({ x: X, z: sg * zp, facing: sg < 0 ? 0 : Math.PI });
      return sg * (zp + 16);                                  // cars drive 16 m into the dark, then vanish
    });
    lanes.push({ x: X - 3.5, dir: -1, z0: ends[0], z1: ends[1] }, { x: X + 3.5, dir: 1, z0: ends[0], z1: ends[1] });
  }
  function findZ(L, X) { for (let i = 0; i < L.pts.length - 1; i++) { const a = L.pts[i], b = L.pts[i + 1]; if ((a[0] - X) * (b[0] - X) <= 0) return a[1]; } return 1e9; }

  const spawn = { x: PLAZA.x - 20, z: PLAZA.z, heading: Math.PI / 2 };
  return {
    heights, road, pave, heightAt, surfaceAt, gridIndex, lines, pillars, barriers, buildings, lanes, tunnels, mound,
    spawn: { ...spawn, y: heightAt(spawn.x, spawn.z) + 1 }, corridorBand: band, time: performance.now() - t0,
  };
}

// ---------------------------------------------------------------- shared geometry (render + physics)
// stretches of solid deck along a line: [[s0, s1], ...]
export function deckRuns(L) {
  const runs = [];
  let a = null;
  for (let i = 0; i <= L.solid.length; i++) {
    const on = i < L.solid.length && L.solid[i];
    if (on && a === null) a = i * L.res;
    if (!on && a !== null) { runs.push([a, (i - 1) * L.res]); a = null; }
  }
  return runs;
}
// the deck's top surface for one run: a ribbon, 1 m steps, a little wider than the track
export function deckRibbon(L, [s0, s1], half = L.W + 1.2) {
  const pos = [], idx = [], along = [];
  const n = Math.max(1, Math.ceil(s1 - s0));
  for (let k = 0; k <= n; k++) {
    const s = s0 + (s1 - s0) * k / n, p = L.pointAt(s), y = L.yAt(s);
    const rx = -Math.cos(p.heading), rz = Math.sin(p.heading);          // right of travel
    pos.push(p.x - rx * half, y, p.z - rz * half, p.x + rx * half, y, p.z + rz * half);
    along.push(s);
    if (k) { const a = (k - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx), along };
}
// barrier blocks along both edges of a stretch (for physics): centre, half sizes, yaw, pitch
export function barrierBlocks(L, s0, s1, len = 4) {
  const out = [];
  for (let s = s0; s < s1 - 0.5; s += len) {
    const e = Math.min(s1, s + len), m = (s + e) / 2, p = L.pointAt(m), y0 = L.yAt(s), y1 = L.yAt(e);
    const pitch = Math.atan2(y1 - y0, e - s), rx = -Math.cos(p.heading), rz = Math.sin(p.heading);
    for (const side of [-1, 1]) {
      const off = side * (L.W + 1.45);
      out.push({ x: p.x + rx * off, y: (y0 + y1) / 2 + DECK.barrier / 2, z: p.z + rz * off, hx: 0.3, hy: DECK.barrier / 2, hz: (e - s) / 2 + 0.05, yaw: p.heading, pitch });
    }
  }
  return out;
}
