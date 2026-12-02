// Green Field layout: all the shape data for the map. No rendering in here, so it can also
// run in Node for testing.
//
// The map is built around LINES (like a bike park): each has a start gate, a dirt track and
// a run of jumps with proper landings. Between them it's open meadow to drive wherever.
//
//   Hub (spawn) in the middle, dirt paths out to the line starts
//   Warm-Up      east of the hub, small tables              (easy)
//   Flow Line    jump park, out and back round a berm        (medium)
//   Big Air      jump park, big doubles and a step-up        (hard)
//   Mega Line    drop off the ridge into a huge table        (pro)
//   Send It      drop off the ridge into the biggest jump    (pro)
//   Hill Line    over three hills, lips on the tops          (medium)
//   The Loop     3.5 km lap round the outside with berms     (easy)

import { fbm, smoothstep, lerp } from '../noise.js';
import { ease, profile, P, flat, kick, table, double, dbl, tbl, rollers, LineIndex, smoothLine } from './shapes.js';
import { makeLine, rasterLine } from './lines.js';

export const SIZE = 1536;          // metres across
export const HALF = SIZE / 2;
export const N = SIZE + 1;         // 1 m height grid (physics + placement)

export const HUB = { x: 0, z: 40, r: 30 };
export const RIDGE = { x: -40, z0: -370, z1: -120, up: 80, top: 16, h: 20, down: 80 };
export const BOWL = { x: 160, z: 330, floor: 22, wall: 70, rim: 77, out: 104, depth: 12, lip: 3 };

// ---------------------------------------------------------------- hill line geometry
const HILL_A = [-90, 180], HILL_B = [-279, 414];
const hillDir = (() => { const dx = HILL_B[0] - HILL_A[0], dz = HILL_B[1] - HILL_A[1], l = Math.hypot(dx, dz); return [dx / l, dz / l]; })();
const onHillLine = (s) => [HILL_A[0] + hillDir[0] * s, HILL_A[1] + hillDir[1] * s];
const HILL_TOPS = [{ s: 60, r: 45, h: 9 }, { s: 150, r: 55, h: 14 }, { s: 245, r: 60, h: 18 }];

// Big smooth hills. r = radius, h = height
const HILLS = [
  ...HILL_TOPS.map((t) => { const [x, z] = onHillLine(t.s); return { x, z, r: t.r, h: t.h }; }),
  { x: -400, z: 250, r: 90, h: 20 }, { x: 380, z: 190, r: 70, h: 9 }, { x: -60, z: 470, r: 60, h: 12 },
];

// ---------------------------------------------------------------- lines
const RIDGE_TOP = RIDGE.x + RIDGE.up + 6;
// step-up: kicker into a landing higher than the lip
const stepUp = [[17, 2.6, 'q'], [2.5, 0, 'e'], [8, 0, 'l'], [4, 4, 'e'], [12, 4, 'l'], [44, 0, 'r']];
const crest = (h, len) => P(kick(len, h), [[4, 0, 'e']]);

export const LINE_DEFS = [
  {
    name: 'Warm-Up', level: 'easy', desc: 'Rollers and small tables. Start here.',
    pts: [[HUB.x + 34, HUB.z], [HUB.x + 345, HUB.z]],
    features: [
      { at: 25, p: P(rollers(4, 18, 0.5)) }, { at: 110, p: P(tbl(1.8)) },
      { at: 170, p: P(tbl(1.8)) }, { at: 230, p: P(tbl(2.2)) },
    ],
  },
  {
    name: 'Flow Line', level: 'medium', desc: 'Out through the jump park, round the berm and back.',
    pts: [[-330, -40], [-330, -300], [-326, -338], [-308, -362], [-285, -370], [-262, -360], [-248, -336], [-245, -300], [-245, -40]],
    features: [
      { at: 20, p: P(rollers(4, 18, 0.6)) }, { at: 110, p: P(dbl(2.2)) }, { at: 182, p: P(tbl(2.4)) },
      { at: 455, p: P(dbl(2.8)) }, { at: 545, p: P(tbl(3)) },
    ],
  },
  {
    name: 'Big Air', level: 'hard', desc: 'Big doubles, a step-up and a huge table.',
    pts: [[-170, -40], [-170, -430]], W: 7,
    features: [{ at: 40, p: P(dbl(3.6)) }, { at: 160, p: P(stepUp) }, { at: 275, p: P(tbl(4)) }],
  },
  {
    name: 'Mega Line', level: 'pro', desc: 'Drop off the ridge into the mega table, then one more.',
    pts: [[RIDGE_TOP, -190], [480, -190]], smooth: 2, W: 9,
    features: [{ at: 133, p: P(table(34, 6, 30, 90)) }, { at: 330, p: P(tbl(3, 7)) }],
  },
  {
    name: 'Send It', level: 'pro', desc: 'Drop off the ridge into the biggest jump on the map.',
    pts: [[RIDGE_TOP, -300], [420, -300]], smooth: 2, W: 9,
    features: [{ at: 133, p: P(double(30, 8, 22, 12, 10, 110)) }],
  },
  {
    name: 'Hill Line', level: 'medium', desc: 'Over three hills with a lip on every top.',
    pts: [HILL_A, HILL_B], smooth: 2, blend: 6, berms: false,
    features: HILL_TOPS.map((t, i) => ({ at: t.s - [12, 14, 16][i], p: crest([1.8, 2.2, 2.6][i], [12, 14, 16][i]) })),
  },
  {
    name: 'The Loop', level: 'easy', desc: 'A 3.5 km lap round the whole map. Berms and tables.',
    closed: true, search: 0.05, smooth: 18,
    pts: [
      [0, 545], [14, 510], [26, 535], [40, 585], [55, 560], [68, 510], [80, 530], [95, 570], [110, 560],
      [124, 535], [136, 565], [150, 590], [165, 555], [180, 535], [196, 570], [212, 590], [228, 550],
      [243, 525], [258, 560], [272, 575], [288, 545], [303, 515], [318, 545], [333, 590], [347, 570],
    ].map(([a, r]) => [Math.cos(a * Math.PI / 180) * r, Math.sin(a * Math.PI / 180) * r]),
    features: [
      [0.04, P(rollers(5, 20, 0.5))], [0.16, P(tbl(2.6, 9))], [0.27, P(dbl(3, 10, 9))], [0.38, P(tbl(2.2, 9))],
      [0.5, P(rollers(5, 20, 0.6))], [0.6, P(tbl(3.4, 9))], [0.71, P(dbl(2.6, 9, 9))], [0.82, P(tbl(3.6, 9))], [0.92, P(dbl(2.8, 10, 9))],
    ].map(([atF, p]) => ({ atF, p })),
  },
];

// A few loose jumps out in the meadows: x, z, heading (radians, 0 = +x)
const SCATTER = [
  { x: 380, z: -90, a: 2.2, p: P(dbl(2.8)) },
  { x: 300, z: 230, a: -1.9, p: P(tbl(3)) },
  { x: -420, z: 60, a: -0.6, p: P(dbl(3.2)) },
];

export const WOOD_RAMPS = [
  { x: -18, z: 62, a: Math.PI, L: 6, W: 4, H: 1.6 },               // hub
  { x: -14, z: 22, a: Math.PI, L: 6, W: 4, H: 1.6 },
  { x: 230, z: 120, a: 0.2, L: 7, W: 4, H: 2.4 },                 // meadows
  { x: -330, z: 140, a: 2.0, L: 7, W: 4, H: 2.2 },
  { x: 330, z: -260, a: 1.6, L: 8, W: 4.5, H: 2.8 },
];

// Dirt paths from the hub out to the line starts
const PATHS = [
  [[0, 40], [0, -40], [-30, -140], [-60, -245]],                 // round the back of the ridge
  [[0, 40], [-80, 10], [-170, -25], [-250, -45]],                // jump park
  [[0, 40], [50, 140], [100, 220], [120, 250]],                  // bowl
  [[0, 40], [-50, 110], [-82, 168]],                             // hill line
];

// Areas kept calm (no rolling noise) so jumps sit on level ground
const CALM = [
  { kind: 'circle', x: HUB.x, z: HUB.z, r0: 60, r1: 120 },
  { kind: 'rect', x0: -400, x1: -120, z0: -460, z1: -30, m: 50 },            // jump park
  { kind: 'rect', x0: -90, x1: 500, z0: -390, z1: -100, m: 50 },             // ridge + mega lines
  { kind: 'rect', x0: 20, x1: 370, z0: 15, z1: 65, m: 40 },                  // warm-up
  { kind: 'circle', x: BOWL.x, z: BOWL.z, r0: 110, r1: 170 },
];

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

  // --- 2. paths from the hub (dirt, barely sunk)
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

  // --- 3. the ridge (start hill for the mega lines) and a few loose jumps
  const feat = new Float32Array(N * N);
  const addFeature = ({ x, z, a, w, p, side, dirtW }) => {
    side = side ?? Math.max(3, p.h * 1.2);
    dirtW = dirtW ?? w + side * 0.5;
    const c = Math.cos(a), s = Math.sin(a);
    const vMax = Math.max(w + side, dirtW + 3) + 2;
    const cx = [], cz = [];
    for (const [u, v] of [[-8, -vMax], [-8, vMax], [p.length + 8, -vMax], [p.length + 8, vMax]]) { cx.push(x + c * u - s * v); cz.push(z + s * u + c * v); }
    const X0 = Math.min(...cx), X1 = Math.max(...cx), Z0 = Math.min(...cz), Z1 = Math.max(...cz);
    reserve(X0 - 8, Z0 - 8, X1 + 8, Z1 + 8);
    for (let i = Math.max(0, Math.floor(Z0 + HALF)); i <= Math.min(N - 1, Math.ceil(Z1 + HALF)); i++) {
      const zz = -HALF + i;
      for (let j = Math.max(0, Math.floor(X0 + HALF)); j <= Math.min(N - 1, Math.ceil(X1 + HALF)); j++) {
        const xx = -HALF + j, k = i * N + j, dx = xx - x, dz = zz - z;
        const u = dx * c + dz * s, v = Math.abs(-dx * s + dz * c);
        if (u > 0 && u < p.length) { const hh = p.f(u) * (1 - smoothstep(w, w + side, v)); if (hh > feat[k]) feat[k] = hh; }
        if (dirtW > 0) {
          const du = u < -4 ? -4 - u : u > p.length + 4 ? u - p.length - 4 : 0;
          const dd = 1 - smoothstep(dirtW - 1, dirtW + 2, v + du * 1.5 + fbm(xx * 0.3, zz * 0.3, 2, 34) * 1.3);
          if (dd > dirt[k]) dirt[k] = dd;
        }
      }
    }
  };
  const ridgeP = P([[RIDGE.up, RIDGE.h, 'e']], flat(RIDGE.top, RIDGE.h), [[RIDGE.down, 0, 'e']]);
  addFeature({ x: RIDGE.x, z: (RIDGE.z0 + RIDGE.z1) / 2, a: 0, w: (RIDGE.z1 - RIDGE.z0) / 2, p: ridgeP, side: 40, dirtW: 0 });
  for (const f of SCATTER) addFeature({ ...f, w: 5 });
  for (let k = 0; k < N * N; k++) heights[k] += feat[k];

  // --- 4. the lines
  const lines = LINE_DEFS.map((d) => makeLine(d, SIZE));
  const g = { heights, road: dirt, N, half: HALF, reserve };
  for (const L of lines) rasterLine(L, g, heightAt);

  // --- 5. hub pad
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

  // --- 6. bowl
  {
    const B = BOWL, hb = baseAt(B.x, B.z);
    reserve(B.x - B.out - 6, B.z - B.out - 6, B.x + B.out + 6, B.z + B.out + 6);
    for (let i = Math.floor(B.z - B.out - 2 + HALF); i <= Math.ceil(B.z + B.out + 2 + HALF); i++)
      for (let j = Math.floor(B.x - B.out - 2 + HALF); j <= Math.ceil(B.x + B.out + 2 + HALF); j++) {
        const x = -HALF + j, z = -HALF + i, k = i * N + j;
        const r = Math.hypot(x - B.x, z - B.z);
        if (r > B.out + 2) continue;
        heights[k] = lerp(heights[k], hb + bowlProfile(r), 1 - smoothstep(B.rim, B.out + 2, r));
        dirt[k] = Math.max(dirt[k], 1 - smoothstep(B.wall - 4, B.rim + fbm(x * 0.2, z * 0.2, 2, 38) * 5, r));
      }
  }

  // --- 7. wooden ramp pads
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

  // keep the ridge and park free of trees
  reserve(RIDGE.x - 10, RIDGE.z0 - 30, 500, RIDGE.z1 + 30);
  reserve(-400, -460, -110, -30);

  const gridIndex = (x, z) => {
    const j = Math.round(x + HALF), i = Math.round(z + HALF);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : i * N + j;
  };
  const isReserved = (x, z) => {
    const j = Math.floor((x + HALF) / RS), i = Math.floor((z + HALF) / RS);
    return i < 0 || j < 0 || i >= RN || j >= RN || reserved[i * RN + j] === 1;
  };
  const spawn = { x: HUB.x, z: HUB.z + 8, heading: Math.PI };       // facing north
  spawn.y = heightAt(spawn.x, spawn.z) + 1;

  return { heights, dirt, heightAt, gridIndex, isReserved, lines, paths, spawn, baseAt, time: performance.now() - t0 };
}
