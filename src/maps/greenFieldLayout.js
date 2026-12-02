// Green Field layout: all the shape data for the map (heights, dirt, jumps, zones).
// No rendering in here, so it can also run in Node for testing.
//
//   Hub (spawn) in the middle, dirt paths out to each zone
//   NE  Mega ramps: a big start ridge with three drop-in lanes of huge jumps
//   NW  Jump park: five lines of doubles, tables, step-ups and rollers
//   S   Hills (west) and the Bowl (east)
//   All round: a 3 km dirt loop with berms, plus loose jumps out in the meadows

import * as THREE from 'three';
import { fbm, smoothstep, lerp, makeRng } from '../noise.js';

export const SIZE = 1536;          // metres across
export const HALF = SIZE / 2;
export const N = SIZE + 1;         // 1 m height grid (physics + placement)

const ease = (t) => t * t * (3 - 2 * t);
const CURVE = {
  q: (t) => t * t,                          // kicker: steepens towards the lip
  e: ease,                                  // smooth S
  l: (t) => t,                              // straight
  r: (t) => 0.5 * t + 0.5 * ease(t),        // straight with rounded ends (landings)
};

// A jump profile along its direction of travel: segments of [length, height at end, curve].
export function profile(segs, h0 = 0) {
  const us = [0], hs = [h0], ks = [];
  let u = 0;
  for (const [len, h, k = 'e'] of segs) { u += len; us.push(u); hs.push(h); ks.push(CURVE[k]); }
  const n = ks.length;
  return {
    length: u, h: Math.max(...hs),
    f(x) {
      if (x <= 0) return hs[0];
      if (x >= u) return hs[n];
      let i = 0;
      while (us[i + 1] < x) i++;
      return hs[i] + (hs[i + 1] - hs[i]) * ks[i]((x - us[i]) / (us[i + 1] - us[i]));
    },
  };
}

// segment builders
const flat = (len, h = 0) => [[len, h, 'l']];
const kick = (len, h) => [[len, h, 'q']];
const table = (len, h, top, down) => [[len, h, 'q'], [top, h, 'l'], [down, 0, 'r']];
const double = (len, h, gap, landH = h * 0.95, top = 2, down = landH * 4) => [
  [len, h, 'q'], [Math.max(2.5, h * 0.8), 0, 'e'], [gap, 0, 'l'],
  [Math.max(2.5, landH * 0.9), landH, 'e'], [top, landH, 'l'], [down, 0, 'r'],
];
// sized for full-throttle speeds (~90 km/h): mellow lips, long landings. k = kicker length per metre of height
const dbl = (h, gap = 3 * h, k = 6.5, landH = h * 1.05) => double(k * h, h, gap, landH, 2 + h, 12 * h);
const tbl = (h, k = 6.5) => table(k * h, h, 5 * h, 12 * h);
const rollers = (n, w, h) => Array.from({ length: n }, () => [[w / 2, h, 'e'], [w / 2, 0, 'e']]).flat();
const P = (...parts) => profile(parts.flat());

// ---------------------------------------------------------------- zones
export const HUB = { x: 0, z: 40, r: 30 };

const MEGA_X = 120;                       // where the mega lanes leave the ridge
const MEGA_LANES = [
  { z: -170, name: 'Mega table', p: P(flat(45), table(34, 6, 30, 90), flat(30)) },
  { z: -245, name: 'Mega gap', p: P(flat(45), double(34, 6.5, 24, 9, 6, 90), flat(30)) },
  { z: -320, name: 'Send it', p: P(flat(45), double(30, 8, 22, 12, 10, 110), flat(30)) },
];

const RIDGE = { x: -40, z0: -370, z1: -120, up: 80, top: 16, h: 20, down: 80 };

const PARK_Z = -55;                       // park lines start here and run north
const PARK_LINES = [
  { x: -350, p: P(flat(30), dbl(2.2), flat(18), dbl(2.2), flat(18), dbl(2.6), flat(20)) },
  { x: -300, p: P(flat(30), tbl(2.6), flat(18), [[17, 2.6, 'q'], [2.5, 0, 'e'], [8, 0, 'l'], [4, 4, 'e'], [12, 4, 'l'], [44, 0, 'r']], flat(18), tbl(3.2), flat(20)) },
  { x: -250, p: P(flat(25), rollers(6, 18, 0.7), flat(10), rollers(8, 10, 0.4), flat(18), dbl(3), flat(20)) },
  { x: -200, p: P(flat(30), dbl(3.6), flat(20), tbl(4), flat(20)) },
  { x: -150, p: P(flat(30), tbl(1.8), flat(14), tbl(1.8), flat(14), tbl(2.2), flat(14), tbl(2.2), flat(20)) },
];

export const BOWL = { x: 160, z: 330, floor: 22, wall: 70, rim: 77, out: 104, depth: 12, lip: 3 };

// Big smooth hills (south-west). r = radius, h = height
const HILLS = [
  { x: -330, z: 300, r: 95, h: 22 }, { x: -200, z: 390, r: 80, h: 15 }, { x: -260, z: 215, r: 65, h: 10 },
  { x: -120, z: 300, r: 55, h: 8 }, { x: -310, z: 480, r: 90, h: 26 }, { x: -90, z: 420, r: 70, h: 13 },
  { x: 330, z: 120, r: 70, h: 9 },
];

// Loose jumps out in the meadows: x, z, heading (radians, 0 = +x)
const SCATTER = [
  { x: 210, z: -20, a: 0.4, p: P(tbl(2.6)) },
  { x: 380, z: -90, a: 2.2, p: P(dbl(2.8)) },
  { x: 300, z: 230, a: -1.9, p: P(tbl(3)) },
  { x: -60, z: -150, a: 1.2, p: P(tbl(2)) },
  { x: -420, z: 60, a: -0.6, p: P(dbl(3.2)) },
  { x: -150, z: 120, a: 2.6, p: P(rollers(5, 18, 0.7)) },
  { x: 60, z: 210, a: 0.9, p: P(tbl(2.2)) },
  { x: 380, z: 290, a: -2.7, p: P(dbl(2.6)) },
  { x: -450, z: -120, a: -2.0, p: P(tbl(3.2)) },
  { x: 470, z: -170, a: 2.9, p: P(tbl(2.8)) },
  { x: 120, z: 440, a: 3.1, p: P(dbl(2.8)) },
];

// Lips on hill tops: launch off the crest, land on the downhill side
const CRESTS = [
  { x: -352, z: 300, a: 0, p: P(kick(14, 2.6), [[4, 0, 'e']]) },
  { x: -200, z: 402, a: -Math.PI / 2, p: P(kick(12, 2.2), [[4, 0, 'e']]) },
  { x: -321, z: 491.5, a: -0.8, p: P(kick(16, 3), [[5, 0, 'e']]) },
];

export const WOOD_RAMPS = [
  { x: 18, z: 26, a: Math.PI / 2, L: 6, W: 4, H: 1.6 },          // hub
  { x: -20, z: 50, a: -Math.PI / 2, L: 6, W: 4, H: 1.6 },
  { x: -395, z: -200, a: -Math.PI / 2, L: 9, W: 5, H: 3.4 },      // park
  { x: -110, z: -260, a: -Math.PI / 2, L: 8, W: 4.5, H: 2.8 },
  { x: -100, z: -60, a: Math.PI, L: 7, W: 4, H: 2.2 },
  { x: 230, z: 90, a: 0.2, L: 7, W: 4, H: 2.4 },                  // meadows
  { x: -330, z: 140, a: 2.0, L: 7, W: 4, H: 2.2 },
  { x: 330, z: -230, a: 1.6, L: 8, W: 4.5, H: 2.8 },
];

// Dirt paths from the hub out to the zones
const PATHS = [
  [[0, 40], [0, -40], [-25, -140], [-55, -245]],                 // mega ridge
  [[0, 40], [-80, 20], [-160, -10], [-245, -35]],                 // jump park
  [[0, 40], [50, 140], [100, 220], [120, 250]],                  // bowl
  [[0, 40], [-80, 130], [-150, 200], [-205, 230]],               // hills
];

// Dirt loop round the outside. Polar control points: angle (deg), radius
const LOOP = [
  [0, 545], [14, 510], [26, 535], [40, 585], [55, 560], [68, 510], [80, 530], [95, 570], [110, 560],
  [124, 535], [136, 565], [150, 590], [165, 555], [180, 535], [196, 570], [212, 590], [228, 550],
  [243, 525], [258, 560], [272, 575], [288, 545], [303, 515], [318, 545], [333, 590], [347, 570],
];
const LOOP_W = 6;              // half width
const LOOP_FEATURES = [        // at = fraction of the lap
  { at: 0.02, p: P(rollers(6, 18, 0.6)) },
  { at: 0.08, p: P(dbl(2.6, 9, 8)) },
  { at: 0.15, p: P(tbl(3, 8)) },
  { at: 0.22, p: P(dbl(3, 10, 8)) },
  { at: 0.29, p: P(dbl(3.6, 12, 8)) },
  { at: 0.37, p: P(tbl(2.2, 8)) },
  { at: 0.45, p: P(dbl(2.8, 9, 8)) },
  { at: 0.52, p: P(rollers(5, 20, 0.8)) },
  { at: 0.60, p: P(tbl(4, 8)) },
  { at: 0.68, p: P(dbl(2.4, 8, 8)) },
  { at: 0.75, p: P(tbl(3.4, 8)) },
  { at: 0.82, p: P(dbl(4, 14, 8)) },
  { at: 0.91, p: P(tbl(2.6, 8)) },
];

// Areas kept calm (no rolling noise) so jumps sit on level ground
const CALM = [
  { kind: 'circle', x: HUB.x, z: HUB.z, r0: 60, r1: 120 },
  { kind: 'rect', x0: -400, x1: -120, z0: -440, z1: -40, m: 50 },            // park
  { kind: 'rect', x0: -90, x1: 400, z0: -390, z1: -100, m: 50 },             // mega
  { kind: 'circle', x: BOWL.x, z: BOWL.z, r0: 110, r1: 170 },
];

// superellipse "radius", so the playable area fills the square map
const superR = (x, z) => Math.cbrt(Math.abs(x) ** 3 + Math.abs(z) ** 3);

function calmAt(x, z) {
  let c = 0;
  for (const a of CALM) {
    if (a.kind === 'circle') c = Math.max(c, 1 - smoothstep(a.r0, a.r1, Math.hypot(x - a.x, z - a.z)));
    else {
      const dx = Math.max(a.x0 - x, 0, x - a.x1), dz = Math.max(a.z0 - z, 0, z - a.z1);
      c = Math.max(c, 1 - smoothstep(0, a.m, Math.hypot(dx, dz)));
    }
  }
  return c;
}

function baseHeight(x, z) {
  const rn = superR(x, z) + fbm(x * 0.004 + 5, z * 0.004 - 3, 3, 7) * 40;
  const edge = smoothstep(650, 810, rn);
  const mount = edge * (34 + fbm(x * 0.006, z * 0.006, 4, 3) * 30) + edge * edge * 40;
  const calm = calmAt(x, z);
  const roll = (fbm(x * 0.0045, z * 0.0045, 4, 1) * 8 + fbm(x * 0.018, z * 0.018, 2, 11) * 0.9) * (1 - calm);
  let h = roll + mount;
  for (const b of HILLS) {
    const d = Math.hypot(x - b.x, z - b.z);
    if (d < b.r) h += b.h * ease(1 - d / b.r);
  }
  return h;
}

function bowlProfile(r) {        // height relative to the ground at the bowl centre
  const B = BOWL;
  if (r < B.floor) return -B.depth;
  if (r < B.wall) return -B.depth + (B.depth + B.lip) * ((r - B.floor) / (B.wall - B.floor)) ** 2;
  if (r < B.rim) return B.lip;
  return B.lip * (1 - ease(Math.min(1, (r - B.rim) / (B.out - B.rim))));
}

// ---------------------------------------------------------------- polylines (loop + paths)
class LineIndex {
  constructor(pts, closed, reach) {
    this.pts = pts; this.reach = reach;
    const n = pts.length - (closed ? 0 : 1);
    this.n = n;
    this.s = new Float32Array(pts.length + 1);
    for (let i = 1; i <= pts.length; i++) this.s[i] = this.s[i - 1] + Math.hypot(...sub(pts[i % pts.length], pts[i - 1]));
    this.length = this.s[n];
    this.CELL = 16; this.GB = Math.ceil(SIZE / this.CELL);
    this.buckets = new Map();
    for (let i = 0; i < n; i++) {
      const A = pts[i], B = pts[(i + 1) % pts.length];
      const x0 = this.cell(Math.min(A[0], B[0]) - reach), x1 = this.cell(Math.max(A[0], B[0]) + reach);
      const z0 = this.cell(Math.min(A[1], B[1]) - reach), z1 = this.cell(Math.max(A[1], B[1]) + reach);
      for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
        const key = bz * this.GB + bx;
        if (!this.buckets.has(key)) this.buckets.set(key, []);
        this.buckets.get(key).push(i);
      }
    }
    this.hit = { d: 0, s: 0, px: 0, pz: 0, lat: 0, i: 0 };
  }
  cell(v) { return Math.floor((v + HALF) / this.CELL); }
  near(x, z) {
    const list = this.buckets.get(this.cell(z) * this.GB + this.cell(x));
    if (!list) return false;
    let best = Infinity;
    const P = this.pts, h = this.hit;
    for (const i of list) {
      const A = P[i], B = P[(i + 1) % P.length];
      const ex = B[0] - A[0], ez = B[1] - A[1], len2 = ex * ex + ez * ez;
      let t = ((x - A[0]) * ex + (z - A[1]) * ez) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = A[0] + ex * t, pz = A[1] + ez * t;
      const d2 = (x - px) ** 2 + (z - pz) ** 2;
      if (d2 < best) {
        best = d2; h.i = i; h.px = px; h.pz = pz;
        h.s = this.s[i] + t * Math.sqrt(len2);
        h.lat = (ex * (z - pz) - ez * (x - px)) / Math.sqrt(len2);
      }
    }
    h.d = Math.sqrt(best);
    return best < this.reach * this.reach;
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];

function smoothLine(ctrl, closed, spacing) {
  const curve = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed, 'centripetal');
  const n = Math.round(curve.getLength() / spacing);
  const pts = curve.getSpacedPoints(n).map((v) => [v.x, v.z]);
  if (closed) pts.pop();
  return { curve, pts };
}

// ---------------------------------------------------------------- generate
export function generate() {
  const t0 = performance.now();
  const heights = new Float32Array(N * N);
  const dirt = new Float32Array(N * N);
  const CS = 4, CN = SIZE / CS + 1;                      // coarse grid for the expensive base noise
  const coarse = new Float32Array(CN * CN);
  for (let i = 0; i < CN; i++) for (let j = 0; j < CN; j++) coarse[i * CN + j] = baseHeight(-HALF + j * CS, -HALF + i * CS);
  const baseAt = (x, z) => {
    const fx = Math.min(Math.max((x + HALF) / CS, 0), CN - 1.0001), fz = Math.min(Math.max((z + HALF) / CS, 0), CN - 1.0001);
    const j = Math.floor(fx), i = Math.floor(fz), tx = fx - j, tz = fz - i, k = i * CN + j;
    return (coarse[k] * (1 - tx) + coarse[k + 1] * tx) * (1 - tz) + (coarse[k + CN] * (1 - tx) + coarse[k + CN + 1] * tx) * tz;
  };
  // reserved: 4 m grid marking places trees and rocks must stay out of
  const RS = 4, RN = SIZE / RS;
  const reserved = new Uint8Array(RN * RN);
  const reserve = (x0, z0, x1, z1) => {
    for (let i = Math.max(0, Math.floor((z0 + HALF) / RS)); i <= Math.min(RN - 1, Math.floor((z1 + HALF) / RS)); i++)
      for (let j = Math.max(0, Math.floor((x0 + HALF) / RS)); j <= Math.min(RN - 1, Math.floor((x1 + HALF) / RS)); j++) reserved[i * RN + j] = 1;
  };

  // --- loop + paths
  const loopLine = smoothLine(LOOP.map(([a, r]) => [Math.cos(a * Math.PI / 180) * r, Math.sin(a * Math.PI / 180) * r]), true, 2);
  const loop = new LineIndex(loopLine.pts, true, LOOP_W + 16);
  const LAP = loop.length;
  // signed curvature along the loop, smoothed, for berms
  const LP = loop.pts, nL = LP.length;
  const curv = new Float32Array(nL);
  for (let i = 0; i < nL; i++) {
    const a = LP[(i - 6 + nL) % nL], b = LP[i], c = LP[(i + 6) % nL];
    const t1 = sub(b, a), t2 = sub(c, b);
    const ang = Math.atan2(t1[0] * t2[1] - t1[1] * t2[0], t1[0] * t2[0] + t1[1] * t2[1]);
    curv[i] = ang / (Math.hypot(...t1) + Math.hypot(...t2)) * 2;
  }
  const curvS = new Float32Array(nL);
  for (let i = 0; i < nL; i++) { let s = 0; for (let o = -10; o <= 10; o++) s += curv[(i + o + nL) % nL]; curvS[i] = s / 21; }
  // jumps go on the straightest bit near where they're asked for (a kicker on a berm throws you sideways)
  const idxAt = (s) => Math.floor((((s % LAP) + LAP) % LAP) / LAP * nL) % nL;
  let lastEnd = -1e9;
  const loopFeat = LOOP_FEATURES.map((f) => {
    let best = f.at * LAP, bestScore = Infinity;
    for (let s0 = (f.at - 0.035) * LAP; s0 <= (f.at + 0.035) * LAP; s0 += 4) {
      if (s0 < lastEnd + 40) continue;
      let worst = 0;
      for (let u = -20; u < f.p.length + 20; u += 4) worst = Math.max(worst, Math.abs(curvS[idxAt(s0 + u)]));
      const score = worst + Math.abs(s0 / LAP - f.at) * 0.01;
      if (score < bestScore) { bestScore = score; best = s0; }
    }
    lastEnd = best + f.p.length;
    return { s0: best, p: f.p, curve: bestScore };
  });
  const loopProfile = (s) => {
    s = ((s % LAP) + LAP) % LAP;
    for (const f of loopFeat) { const u = s - f.s0; if (u > 0 && u < f.p.length) return f.p.f(u); }
    return 0;
  };
  const flatBank = (s) => {             // no banking on the jumps themselves
    for (const f of loopFeat) { const u = s - f.s0; if (u > -15 && u < f.p.length + 15) return 0; }
    return 1;
  };
  for (const [x, z] of LP) reserve(x - LOOP_W - 10, z - LOOP_W - 10, x + LOOP_W + 10, z + LOOP_W + 10);
  // track bed follows the ground, smoothed over ~60 m so crests don't throw you off
  const rawBed = LP.map(([x, z]) => baseHeight(x, z));
  const bed = new Float32Array(nL);
  for (let i = 0; i < nL; i++) { let s = 0; for (let o = -15; o <= 15; o++) s += rawBed[(i + o + nL) % nL]; bed[i] = s / 31 - 0.2; }

  const paths = PATHS.map((c) => new LineIndex(smoothLine(c, false, 2).pts, false, 9));
  for (const p of paths) for (const [x, z] of p.pts) reserve(x - 7, z - 7, x + 7, z + 7);

  // --- base terrain + loop + paths, per cell
  for (let i = 0; i < N; i++) {
    const z = -HALF + i;
    for (let j = 0; j < N; j++) {
      const x = -HALF + j, k = i * N + j;
      let h = baseAt(x, z) + fbm(x * 0.09, z * 0.09, 2, 9) * 0.1;
      let d = 0;
      if (loop.near(x, z)) {
        const L = loop.hit;
        const seg = Math.hypot(...sub(LP[(L.i + 1) % nL], LP[L.i])), tt = Math.min(1, Math.max(0, (L.s - loop.s[L.i]) / seg));
        const bedH = bed[L.i] * (1 - tt) + bed[(L.i + 1) % nL] * tt;
        const bank = Math.min(0.3, Math.abs(curvS[L.i]) * 22) * flatBank(L.s);
        const out = -Math.sign(curvS[L.i]) * L.lat;                  // + on the outside of the turn
        const berm = bank * Math.max(0, Math.min(out + LOOP_W, 2 * LOOP_W + 2)) * (1 - smoothstep(LOOP_W + 2, LOOP_W + 9, out));
        h = lerp(h, bedH + berm, 1 - smoothstep(LOOP_W + 1, LOOP_W + 12, L.d));
        h += loopProfile(L.s) * (1 - smoothstep(LOOP_W - 0.5, LOOP_W + 2.5, L.d));
        d = 1 - smoothstep(LOOP_W, LOOP_W + 2.5, L.d + fbm(x * 0.3, z * 0.3, 2, 33) * 1.4);
      }
      for (const p of paths) {
        if (!p.near(x, z)) continue;
        const w = 1 - smoothstep(2.6, 4.6, p.hit.d + fbm(x * 0.25, z * 0.25, 2, 35) * 1.2);
        h -= 0.08 * w;
        d = Math.max(d, w * 0.9);
      }
      heights[k] = h; dirt[k] = d;
    }
  }

  // --- jump features (rasterised by bounding box, max-combined)
  const feat = new Float32Array(N * N);
  const features = [];
  const addFeature = ({ x, z, a, w, p, side, dirtBefore = 4, dirtAfter = 6, dirtW, dirtOnly = false }) => {
    side = side ?? Math.max(3, p.h * 1.2);
    dirtW = dirtW ?? w + side * 0.5;
    const c = Math.cos(a), s = Math.sin(a);
    const u0 = Math.min(0, -dirtBefore) - 4, u1 = Math.max(p.length, p.length + dirtAfter) + 4, vMax = Math.max(w + side, dirtW + 3) + 2;
    const cx = [], cz = [];
    for (const [u, v] of [[u0, -vMax], [u0, vMax], [u1, -vMax], [u1, vMax]]) { cx.push(x + c * u - s * v); cz.push(z + s * u + c * v); }
    const X0 = Math.min(...cx), X1 = Math.max(...cx), Z0 = Math.min(...cz), Z1 = Math.max(...cz);
    reserve(X0 - 8, Z0 - 8, X1 + 8, Z1 + 8);
    features.push({ x, z, a, w, p, X0, X1, Z0, Z1 });
    for (let i = Math.max(0, Math.floor(Z0 + HALF)); i <= Math.min(N - 1, Math.ceil(Z1 + HALF)); i++) {
      const zz = -HALF + i;
      for (let j = Math.max(0, Math.floor(X0 + HALF)); j <= Math.min(N - 1, Math.ceil(X1 + HALF)); j++) {
        const xx = -HALF + j, k = i * N + j;
        const dx = xx - x, dz = zz - z;
        const u = dx * c + dz * s, v = Math.abs(-dx * s + dz * c);
        if (!dirtOnly && u > 0 && u < p.length) {
          const hh = p.f(u) * (1 - smoothstep(w, w + side, v));
          if (hh > feat[k]) feat[k] = hh;
        }
        const du = u < -dirtBefore ? -dirtBefore - u : u > p.length + dirtAfter ? u - p.length - dirtAfter : 0;
        const dd = 1 - smoothstep(dirtW - 1, dirtW + 2, v + du * 1.5 + fbm(xx * 0.3, zz * 0.3, 2, 34) * 1.3);
        if (dd > dirt[k]) dirt[k] = dd;
      }
    }
  };

  // mega ridge (runs north-south) + lanes off its east side
  const ridgeP = P([[RIDGE.up, RIDGE.h, 'e']], flat(RIDGE.top, RIDGE.h), [[RIDGE.down, 0, 'e']]);
  addFeature({ x: RIDGE.x, z: (RIDGE.z0 + RIDGE.z1) / 2, a: 0, w: (RIDGE.z1 - RIDGE.z0) / 2, p: ridgeP, side: 40, dirtW: 0, dirtBefore: -999, dirtAfter: -999 });
  const ridgeEnd = RIDGE.x + RIDGE.up + RIDGE.top + RIDGE.down;
  for (const L of MEGA_LANES) {
    addFeature({ x: ridgeEnd, z: L.z, a: 0, w: 9, p: L.p, side: 9, dirtW: 12 });
    // dirt over the ridge for each lane (start line on top)
    addFeature({ x: RIDGE.x + RIDGE.up * 0.4, z: L.z, a: 0, w: 0, p: P(flat(ridgeEnd - RIDGE.x - RIDGE.up * 0.4)), dirtW: 10, dirtOnly: true, dirtBefore: 0, dirtAfter: 0 });
  }
  for (const L of PARK_LINES) addFeature({ x: L.x, z: PARK_Z, a: -Math.PI / 2, w: 6, p: L.p, dirtW: 9 });
  for (const f of SCATTER) addFeature({ ...f, w: 5 });
  for (const f of CRESTS) addFeature({ ...f, w: 5, side: 6, dirtBefore: 20, dirtAfter: 3, dirtW: 7 });

  for (let k = 0; k < N * N; k++) heights[k] += feat[k];
  // keep the whole mega and park zones free of trees and rocks
  reserve(RIDGE.x - 10, RIDGE.z0 - 30, ridgeEnd + 320, RIDGE.z1 + 30);
  reserve(-400, -440, -110, PARK_Z + 10);

  // --- hub pad
  {
    const r1 = HUB.r + 12, hb = baseAt(HUB.x, HUB.z);
    reserve(HUB.x - r1 - 10, HUB.z - r1 - 10, HUB.x + r1 + 10, HUB.z + r1 + 10);
    for (let i = Math.floor(HUB.z - r1 + HALF); i <= Math.ceil(HUB.z + r1 + HALF); i++)
      for (let j = Math.floor(HUB.x - r1 + HALF); j <= Math.ceil(HUB.x + r1 + HALF); j++) {
        const x = -HALF + j, z = -HALF + i, k = i * N + j;
        const r = Math.hypot(x - HUB.x, z - HUB.z) + fbm(x * 0.08, z * 0.08, 2, 37) * 4;
        heights[k] = lerp(heights[k], hb - 0.1, 1 - smoothstep(HUB.r, r1, r));
        dirt[k] = Math.max(dirt[k], 1 - smoothstep(HUB.r - 2, HUB.r + 2, r));
      }
  }

  // --- bowl
  {
    const B = BOWL, hb = baseAt(B.x, B.z);
    reserve(B.x - B.out - 6, B.z - B.out - 6, B.x + B.out + 6, B.z + B.out + 6);
    for (let i = Math.floor(B.z - B.out - 2 + HALF); i <= Math.ceil(B.z + B.out + 2 + HALF); i++)
      for (let j = Math.floor(B.x - B.out - 2 + HALF); j <= Math.ceil(B.x + B.out + 2 + HALF); j++) {
        const x = -HALF + j, z = -HALF + i, k = i * N + j;
        const r = Math.hypot(x - B.x, z - B.z);
        if (r > B.out + 2) continue;
        const target = hb + bowlProfile(r);
        heights[k] = lerp(heights[k], target, 1 - smoothstep(B.rim, B.out + 2, r));
        dirt[k] = Math.max(dirt[k], 1 - smoothstep(B.wall - 4, B.rim + fbm(x * 0.2, z * 0.2, 2, 38) * 5, r));
      }
  }

  // wooden ramp pads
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

  // --- helpers
  const heightAt = (x, z) => {
    const fx = Math.min(Math.max(x + HALF, 0), SIZE - 1e-4), fz = Math.min(Math.max(z + HALF, 0), SIZE - 1e-4);
    const j = Math.floor(fx), i = Math.floor(fz), tx = fx - j, tz = fz - i, k = i * N + j;
    return (heights[k] * (1 - tx) + heights[k + 1] * tx) * (1 - tz) + (heights[k + N] * (1 - tx) + heights[k + N + 1] * tx) * tz;
  };
  const gridIndex = (x, z) => {
    const j = Math.round(x + HALF), i = Math.round(z + HALF);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : i * N + j;
  };
  const isReserved = (x, z) => {
    const j = Math.floor((x + HALF) / RS), i = Math.floor((z + HALF) / RS);
    return i < 0 || j < 0 || i >= RN || j >= RN || reserved[i * RN + j] === 1;
  };

  // start positions
  const spawn = { x: HUB.x, z: HUB.z + 8, heading: Math.PI };       // facing north
  spawn.y = heightAt(spawn.x, spawn.z) + 1;
  const loopAt = (s) => {
    const u = (((s % LAP) + LAP) % LAP) / LAP;
    const p = loopLine.curve.getPointAt(u), t = loopLine.curve.getTangentAt(u);
    return { x: p.x, z: p.z, heading: Math.atan2(t.x, t.z), tx: t.x, tz: t.z };
  };
  const megaStarts = MEGA_LANES.map((L) => ({ name: L.name, x: RIDGE.x + RIDGE.up + RIDGE.top * 0.3, z: L.z, heading: Math.PI / 2 }));

  const parkStarts = PARK_LINES.map((L) => ({ x: L.x, z: PARK_Z + 20, heading: Math.PI }));
  return {
    MEGA_LANES, RIDGE, ridgeEnd, parkStarts, PARK_Z, PARK_LINES, isClearOf: isReserved,
    heights, dirt, heightAt, gridIndex, isReserved, features, loop, loopAt, LAP, LOOP_W, loopProfile,
    paths, spawn, megaStarts, baseAt, loopFeat, time: performance.now() - t0,
  };
}
