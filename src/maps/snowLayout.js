// Snow Mountain layout: a big mountain rising to a summit plateau in the north, a valley with
// a lodge and a frozen lake in the south. No rendering in here, so it can run in Node for tests.
//
// Lines (most run downhill from the summit):
//   Summit Road   switchbacks from the lodge up to the summit           (easy)
//   Downhill      rollers, tables and berms down the middle             (medium)
//   Glacier Gap   straight down and over a deep crevasse                 (hard)
//   Big Mountain  three huge ski-jump kickers down the west face         (pro)
//   Forest Trail  twisty trail through the pines with berms              (medium)
//   Ice Lake      drift loop on the frozen lake (slippery!)              (easy)

import { fbm, smoothstep, lerp } from '../noise.js';
import { ease, profile, P, kick, dbl, tbl, rollers } from './shapes.js';
import { makeLine, rasterLine } from './lines.js';

export const SIZE = 1536;
export const HALF = SIZE / 2;
export const N = SIZE + 1;

export const LODGE = { x: 60, z: 380, r: 28 };
export const LAKE = { x: -260, z: 400, r: 120 };
export const SUMMIT = { x: -60, z: -455 };
export const LIFT = { x: -20, z0: 330, z1: -430 };

// crevasse: a deep crack across the slope. Glacier Gap jumps it.
const CREV = { x0: -230, x1: 40, w: 16, depth: 22 };
export const crevZ = (x) => -120 + 10 * Math.sin(x * 0.02);
const GAP_X = -100;

// ---------------------------------------------------------------- lines
const skiJump = (len, h) => P(kick(len, h), [[4, 0, 'e']]);
export const LINE_DEFS = [
  {
    name: 'Summit Road', level: 'easy', desc: 'Switchbacks from the lodge all the way up to the summit.',
    pts: [[140, 370], [380, 300], [432, 252], [400, 200], [250, 160], [212, 112], [250, 62], [420, 20], [462, -30], [430, -80],
      [260, -120], [222, -170], [260, -220], [420, -260], [442, -318], [400, -370], [200, -420], [70, -455]],
    features: [],
  },
  {
    name: 'Downhill', level: 'medium', desc: 'Straight down the middle: rollers, tables and berms.',
    pts: [[40, -440], [70, -330], [55, -220], [85, -110], [60, 0], [90, 110], [65, 220], [80, 320]],
    search: 0.05,
    features: [[0.08, P(rollers(4, 18, 0.6))], [0.2, P(tbl(2.2, 9))], [0.33, P(dbl(2.4, 9, 9))], [0.47, P(rollers(5, 16, 0.6))],
      [0.6, P(tbl(2.6, 9))], [0.76, P(tbl(2.4, 10))]].map(([atF, p]) => ({ atF, p })),
  },
  {
    name: 'Glacier Gap', level: 'hard', desc: 'Pick up speed down the slope and clear the crevasse.',
    pts: [[GAP_X, -440], [GAP_X, 200]], W: 7, gap: true,
    features: [
      { at: 50, p: P(tbl(2.4, 9)) },
      { endZ: crevZ(GAP_X) - CREV.w, p: P(kick(22, 3)) },
      { atZ: crevZ(GAP_X) + CREV.w, p: profile([[6, 1.5, 'l'], [40, 0, 'r']], 1.5) },
      { atZ: crevZ(GAP_X) + CREV.w + 140, p: P(tbl(3, 8)) },
    ],
  },
  {
    name: 'Big Mountain', level: 'pro', desc: 'Three huge ski-jump kickers down the west face.',
    pts: [[-300, -440], [-312, -200], [-290, 0], [-300, 220]], W: 8,
    features: [{ at: 140, p: skiJump(26, 4) }, { at: 350, p: skiJump(28, 4.5) }, { at: 560, p: skiJump(28, 4) }],
  },
  {
    name: 'Forest Trail', level: 'medium', desc: 'A flowy trail through the pines, all berms.',
    pts: [[-470, -300], [-440, -200], [-475, -100], [-440, 0], [-478, 100], [-450, 200], [-455, 240]],
    W: 5, features: [],
  },
  {
    name: 'Ice Lake', level: 'easy', desc: 'A drift loop on the frozen lake. Very slippery!',
    closed: true, W: 7, berms: false, smooth: 4, blend: 3, noTrack: true,
    pts: Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return [LAKE.x + Math.cos(a) * 82, LAKE.z + Math.sin(a) * 64]; }),
    features: [],
  },
];

// ---------------------------------------------------------------- ground
const superR = (x, z) => Math.cbrt(Math.abs(x) ** 3 + Math.abs(z) ** 3);
function baseHeight(x, z) {
  const t = smoothstep(430, -470, z);                       // 0 in the valley .. 1 on the summit
  const side = 1 - 0.5 * smoothstep(250, 700, Math.abs(x)); // flanks fall away to the sides
  let h = 170 * ease(t) * side;
  h += fbm(x * 0.004, z * 0.004, 3, 301) * 10 * (0.3 + t) + fbm(x * 0.02, z * 0.02, 2, 302) * 1.2;
  // jagged peaks all round the edge, tallest behind the summit
  const rn = superR(x, z) + fbm(x * 0.004 + 3, z * 0.004 + 8, 3, 303) * 50;
  const edge = smoothstep(640, 780, rn);
  h += edge * (60 + fbm(x * 0.008, z * 0.008, 4, 304) * 50) + edge * edge * 90;
  h += smoothstep(-540, -720, z) * (110 + fbm(x * 0.01, z * 0.01, 3, 305) * 50);
  return h;
}

// ---------------------------------------------------------------- generate
export function generate() {
  const t0 = performance.now();
  const heights = new Float32Array(N * N);
  const track = new Float32Array(N * N);      // packed snow (lines)
  const ice = new Float32Array(N * N);        // lake + crevasse walls
  const CS = 4, CN = SIZE / CS + 1;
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

  // --- 1. ground
  for (let i = 0; i < N; i++) {
    const z = -HALF + i;
    for (let j = 0; j < N; j++) { const x = -HALF + j; heights[i * N + j] = baseAt(x, z) + fbm(x * 0.09, z * 0.09, 2, 9) * 0.08; }
  }

  // --- 2. frozen lake: flat ice with soft snowy banks
  const lakeY = baseAt(LAKE.x, LAKE.z) - 1.5;
  reserve(LAKE.x - LAKE.r - 10, LAKE.z - LAKE.r - 10, LAKE.x + LAKE.r + 10, LAKE.z + LAKE.r + 10);
  for (let i = Math.floor(LAKE.z - LAKE.r - 30 + HALF); i <= Math.ceil(LAKE.z + LAKE.r + 30 + HALF); i++)
    for (let j = Math.floor(LAKE.x - LAKE.r - 30 + HALF); j <= Math.ceil(LAKE.x + LAKE.r + 30 + HALF); j++) {
      const x = -HALF + j, z = -HALF + i, k = i * N + j;
      const r = Math.hypot((x - LAKE.x) / 1.15, z - LAKE.z) + fbm(x * 0.02, z * 0.02, 2, 306) * 14;
      heights[k] = lerp(heights[k], lakeY, 1 - smoothstep(LAKE.r - 6, LAKE.r + 25, r));
      ice[k] = 1 - smoothstep(LAKE.r - 6, LAKE.r - 2, r);
    }

  // --- 3. lines
  const lines = LINE_DEFS.map((d) => makeLine(d, SIZE));
  const g = { heights, road: track, N, half: HALF, reserve };
  for (const L of lines) rasterLine(L, g, heightAt);

  // --- 4. crevasse: carved after the lines, so Glacier Gap's kicker ends right at its edge
  reserve(CREV.x0 - 10, -160, CREV.x1 + 10, -80);
  for (let j = Math.floor(CREV.x0 - 20 + HALF); j <= Math.ceil(CREV.x1 + 20 + HALF); j++) {
    const x = -HALF + j, cz = crevZ(x);
    const endFade = smoothstep(CREV.x0 - 18, CREV.x0 + 12, x) * (1 - smoothstep(CREV.x1 - 12, CREV.x1 + 18, x));
    const w = CREV.w * (0.35 + 0.65 * endFade);
    if (w < 1) continue;
    for (let i = Math.floor(cz - w - 2 + HALF); i <= Math.ceil(cz + w + 2 + HALF); i++) {
      const z = -HALF + i, k = i * N + j, d = Math.abs(z - cz);
      if (d >= w) continue;
      const u = d / w;                                       // 0 middle .. 1 edge
      const floor = baseAt(x, cz) - CREV.depth * endFade;
      const h = floor + (heights[k] - floor) * smoothstep(0.35, 1, u) ** 0.6;
      if (h < heights[k]) heights[k] = h;
      ice[k] = Math.max(ice[k], 0.85 * (1 - smoothstep(0.85, 1, u)));
      track[k] = 0;
    }
  }

  // --- 5. lodge pad + summit pad
  for (const pad of [{ ...LODGE, r1: LODGE.r + 14 }, { x: SUMMIT.x, z: SUMMIT.z, r: 70, r1: 110 }]) {
    const hb = baseAt(pad.x, pad.z);
    reserve(pad.x - pad.r1, pad.z - pad.r1, pad.x + pad.r1, pad.z + pad.r1);
    for (let i = Math.floor(pad.z - pad.r1 + HALF); i <= Math.ceil(pad.z + pad.r1 + HALF); i++)
      for (let j = Math.floor(pad.x - pad.r1 + HALF); j <= Math.ceil(pad.x + pad.r1 + HALF); j++) {
        const x = -HALF + j, z = -HALF + i, k = i * N + j;
        const r = Math.hypot(x - pad.x, z - pad.z) + fbm(x * 0.06, z * 0.06, 2, 37) * 5;
        heights[k] = lerp(heights[k], hb, 1 - smoothstep(pad.r, pad.r1, r));
        if (pad.r < 50) track[k] = Math.max(track[k], 1 - smoothstep(pad.r - 2, pad.r + 2, r));
      }
  }
  // ski lift corridor and lodge buildings stay clear of trees
  reserve(LIFT.x - 8, LIFT.z1 - 10, LIFT.x + 8, LIFT.z0 + 10);
  reserve(LODGE.x - 60, LODGE.z - 20, LODGE.x + 80, LODGE.z + 60);

  const gridIndex = (x, z) => {
    const j = Math.round(x + HALF), i = Math.round(z + HALF);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : i * N + j;
  };
  const isReserved = (x, z) => {
    const j = Math.floor((x + HALF) / RS), i = Math.floor((z + HALF) / RS);
    return i < 0 || j < 0 || i >= RN || j >= RN || reserved[i * RN + j] === 1;
  };
  const inCrevasse = (x, z) => x > CREV.x0 - 20 && x < CREV.x1 + 20 && Math.abs(z - crevZ(x)) < CREV.w + 2;
  const spawn = { x: LODGE.x, z: LODGE.z - 6, heading: Math.PI };     // facing up the mountain
  spawn.y = heightAt(spawn.x, spawn.z) + 1;

  return { heights, track, ice, heightAt, gridIndex, isReserved, inCrevasse, lines, spawn, baseAt, lakeY, time: performance.now() - t0 };
}
