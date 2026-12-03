// Snow Mountain layout: a 2.5 km mountain built as big snowy shelves stepping up from the valley
// (lodge, frozen lake) to the summit in the north. No rendering in here, so it can run in Node.
//
//   valley   z > 470         lodge, frozen lake, ski lift base
//   lower    z -90..250      about 45 m up
//   upper    z -620..-340    about 100 m up
//   summit   z < -850        about 160 m up
//
// Five long LINES. The flat shelves hold the jump lanes; the slopes between them are the drops.
// Crevasses are real gaps: each one is cut across a line exactly as wide as the tuned gap.
//   Valley Flow    rollers, tables and a first gap round the valley           (easy)
//   Forest Run     the lower shelf: gaps, a crevasse and a hip                 (medium)
//   Glacier Gap    the upper shelf: big gaps and two crevasses                 (hard)
//   Avalanche      straight down the west side: off two shelves, big gaps     (hard)
//   Big Mountain   off the summit, a mega crevasse, off every shelf, huge gaps (pro)
// Gap sizes were tuned by driving every car over them in a simulation.

import { fbm, smoothstep, lerp } from '../noise.js';
import { Seq } from './shapes.js';
import { makeLine, rasterLine, turtle } from './lines.js';

export const SIZE = 2560;
export const HALF = SIZE / 2;
export const N = SIZE + 1;
export const TILE = 256;
export const SCALE = HALF / 768;

export const LODGE = { x: -480, z: 570, r: 30 };
export const LAKE = { x: -250, z: 1000, r: 120 };
export const SUMMIT = { x: -560, z: -930 };
export const LIFT = { x: -560, z0: 470, z1: -900 };

// shelves: [z where the slope down to the next shelf starts, z where it ends, height drop]
const STEPS = [[-850, -620, 60], [-340, -90, 55], [250, 470, 45]];

export const GAPS = {
  'vf-1': 27.5,
  'fr-1': 29, 'fr-2': 41.5, 'fr-crev': 51, 'fr-hip': 52, 'fr-3': 60,
  'gg-1': 33, 'gg-crev1': 70, 'gg-2': 74, 'gg-hip': 72.5, 'gg-crev2': 68,
  'av-1': 112.5, 'av-2': 112,
  'bm-crev': 103.5, 'bm-1': 125.5, 'bm-hip': 118.5,
};
const G = (k) => (globalThis.__GAPS && globalThis.__GAPS[k]) ?? GAPS[k];
const gap = (name, o) => ({ ...o, name, gap: G(name), land: o.land ?? Math.max(40, G(name)) });
const crev = (name, o) => ({ ...gap(name, { pit: 0, ...o }), tune: 'crevasse' });   // a crevasse gets cut under it

// ---------------------------------------------------------------- lines
// a drop: a small kicker right where the shelf ends; the slope below is the landing
const dropKick = (seq) => seq.seg(14, 2.2, 'q').seg(4, 0, 'e');

function lineDefs() {
  const defs = [];

  // Valley Flow (easy): a loop round the valley floor
  {
    const a = new Seq().rollers(4, 18, 0.6).run(40).table({ h: 2 }).run(50).table({ h: 2.6 }).run(30);
    const b = new Seq().table({ h: 3 }).run(40).rollers(3, 20, 0.8).run(30).table({ h: 3.6 });
    const c = new Seq().gap(gap('vf-1', { h: 1.6, pit: 1.5 })).run(60).table({ h: 4 });
    const d = new Seq().table({ h: 3.2 }).run(40).table({ h: 4.4, top: 24 });
    const t = turtle(-330, 520, Math.PI / 2, [
      { s: 30 }, { j: a.profile() }, { s: 40 }, { j: b.profile() }, { s: 40 }, { t: 180, r: 145 },
      { s: 40 }, { j: c.profile() }, { s: 40 }, { j: d.profile() }, { s: 60 },
    ]);
    defs.push({ name: 'Valley Flow', level: 'easy', desc: 'Rollers, tables and your first gap, round the valley.', W: 7, ...t });
  }

  // Forest Run (medium): two lanes across the lower shelf through the pines
  {
    const a = new Seq().gap(gap('fr-1', { h: 3, pit: 3 })).run(90).gap(gap('fr-2', { h: 3.4, pit: 3 })).run(80)
      .gap(crev('fr-crev', { h: 3.6 })).run(30);
    const hip = new Seq().gap(gap('fr-hip', { h: 3.4, pit: 3, land: 36 })).run(10);
    const b = new Seq().gap(gap('fr-3', { h: 4, pit: 4 })).run(30);
    const t = turtle(460, -60, -Math.PI / 2, [
      { s: 90 }, { j: a.profile() }, { s: 30 }, { j: hip.profile(), hip: -45, r: 100 }, { t: -135, r: 105 },
      { s: 120 }, { j: b.profile() }, { s: 120 },
    ]);
    defs.push({ name: 'Forest Run', level: 'medium', desc: 'Across the lower slopes through the pines: gaps, a crevasse and a hip.', W: 8, smooth: 6, ...t });
  }

  // Glacier Gap (hard): two lanes across the upper shelf, a crevasse on each
  {
    const a = new Seq().gap(gap('gg-1', { h: 4.4, pit: 5 })).run(100).gap(crev('gg-crev1', { h: 4.6 })).run(80)
      .gap(gap('gg-2', { h: 4.8, pit: 5 })).run(30);
    const hip = new Seq().gap(gap('gg-hip', { h: 4.4, pit: 5, land: 44 })).run(10);
    const b = new Seq().gap(crev('gg-crev2', { h: 4.8 })).run(30);
    const t = turtle(-520, -560, Math.PI / 2, [
      { s: 60 }, { j: a.profile() }, { s: 30 }, { j: hip.profile(), hip: 45, r: 95 }, { t: 135, r: 95 },
      { s: 140 }, { j: b.profile() }, { s: 200 },
    ]);
    defs.push({ name: 'Glacier Gap', level: 'hard', desc: 'Across the glacier: big gaps and two crevasses to clear.', W: 9, smooth: 6, ...t });
  }

  // Avalanche (hard): straight down the west side, dropping off two shelves, big gaps between
  {
    const x = -760, z0 = -560;
    // no kickers on these edges: at this speed rolling off the shelf is plenty of air
    const mid = new Seq().run(20).gap(gap('av-1', { h: 4, pit: 5 })).run(20);
    const low = new Seq().gap(gap('av-2', { h: 4.4, pit: 5 })).run(20);
    const t = turtle(x, z0, 0, [{ toZ: -90 + 10 }, { j: mid.profile() }, { toZ: 470 + 30 }, { j: low.profile() }, { s: 20 }]);
    defs.push({ name: 'Avalanche', level: 'hard', desc: 'Straight down the west side: two big drops, then big gaps at speed.', W: 9, smooth: 3, ...t });
  }

  // Big Mountain (pro): off the summit, a mega crevasse, off the next two shelves, huge gaps
  {
    const x = 600, z0 = -940;
    const t = turtle(x, z0, 0, [
      { s: 20 }, { j: dropKick(new Seq().run(-850 - z0 - 20 - 18 - 4)).profile() }, { s: 230 + 30 },
      { j: new Seq().gap(crev('bm-crev', { h: 5, land: 70 })).run(10).profile() },
      { toZ: -90 + 10 }, { j: new Seq().gap(gap('bm-1', { h: 5, pit: 6 })).run(20).profile() },
      { toZ: 470 + 30 },
      { j: new Seq().gap(gap('bm-hip', { h: 4.6, pit: 5, land: 46 })).run(10).profile(), hip: 45, r: 100 }, { s: 60 },
    ]);
    defs.push({ name: 'Big Mountain', level: 'pro', desc: 'Off the summit, over the mega crevasse and down every shelf. Fastest cars only.', W: 10, smooth: 3, ...t });
  }
  return defs;
}
export const LINE_DEFS = lineDefs();

// ---------------------------------------------------------------- ground
const superR = (x, z) => Math.cbrt(Math.abs(x) ** 3 + Math.abs(z) ** 3);
function shelfH(z) {
  let h = 0;
  for (const [a, b, dh] of STEPS) h += dh * smoothstep(b, a, z);
  return h;
}
function baseHeight(x, z, calm = 0) {
  let h = shelfH(z);
  h += (fbm(x * 0.0026, z * 0.0026, 3, 301) * 7 + fbm(x * 0.02, z * 0.02, 2, 302) * 1.2) * (1 - calm * 0.85);
  // jagged peaks all round the edge, tallest behind the summit
  const rn = superR(x, z) + fbm(x * 0.0024 + 3, z * 0.0024 + 8, 3, 303) * 50 * SCALE;
  const edge = smoothstep(640 * SCALE, 780 * SCALE, rn);
  h += edge * (70 + fbm(x * 0.005, z * 0.005, 4, 304) * 60) + edge * edge * 120;
  h += smoothstep(-1000, -1180, z) * (120 + fbm(x * 0.006, z * 0.006, 3, 305) * 60);
  return h;
}

// ---------------------------------------------------------------- generate
export function generate() {
  const t0 = performance.now();
  const heights = new Float32Array(N * N);
  const track = new Float32Array(N * N);      // packed snow (lines)
  const ice = new Float32Array(N * N);        // lake + crevasse walls
  const lines = LINE_DEFS.map((d) => makeLine(d, SIZE));

  // crevasses: a straight crack across each line where it has a crevasse gap
  const crevasses = [];
  for (const L of lines) for (const f of L.feats) for (const m of f.p.marks || []) {
    if (m.tune !== 'crevasse') continue;
    const s = f.s0 + (m.lipU + m.edgeU) / 2, p = L.pointAt(s);
    crevasses.push({ x: p.x, z: p.z, dx: Math.sin(p.heading), dz: Math.cos(p.heading), w: (m.edgeU - m.lipU) / 2 - 2, len: 80 + m.gap * 0.6, depth: 26 });
  }
  const crevAt = (x, z) => {            // [distance across, distance along the crack, crevasse] for the nearest one
    for (const c of crevasses) {
      const u = (x - c.x) * c.dx + (z - c.z) * c.dz, v = (x - c.x) * c.dz - (z - c.z) * c.dx;
      if (Math.abs(u) < c.w + 3 && Math.abs(v) < c.len + 20) return [Math.abs(u), Math.abs(v), c];
    }
    return null;
  };

  // calm ground round the lines so the jumps sit level
  const CS = 4, CN = SIZE / CS + 1;
  const calmPts = lines.flatMap((L) => L.pts.filter((_, i) => i % 6 === 0));
  const cell = new Map();
  for (const [x, z] of calmPts) { const k = Math.floor(x / 64) + ',' + Math.floor(z / 64); if (!cell.has(k)) cell.set(k, []); cell.get(k).push([x, z]); }
  const calmAt = (x, z) => {
    let d = 1e9;
    const cx = Math.floor(x / 64), cz = Math.floor(z / 64);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const [px, pz] of cell.get((cx + i) + ',' + (cz + j)) || []) d = Math.min(d, Math.hypot(x - px, z - pz));
    return 1 - smoothstep(40, 130, d);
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

  // --- 1. ground
  for (let i = 0; i < N; i++) {
    const z = -HALF + i;
    for (let j = 0; j < N; j++) { const x = -HALF + j; heights[i * N + j] = baseAt(x, z) + fbm(x * 0.09, z * 0.09, 2, 9) * 0.08; }
  }

  // --- 2. frozen lake: flat ice with soft snowy banks
  const lakeY = baseAt(LAKE.x, LAKE.z) - 1.5;
  reserve(LAKE.x - LAKE.r * 1.2 - 10, LAKE.z - LAKE.r - 10, LAKE.x + LAKE.r * 1.2 + 10, LAKE.z + LAKE.r + 10);
  for (let i = Math.floor(LAKE.z - LAKE.r - 30 + HALF); i <= Math.ceil(LAKE.z + LAKE.r + 30 + HALF); i++)
    for (let j = Math.floor(LAKE.x - LAKE.r * 1.2 - 30 + HALF); j <= Math.ceil(LAKE.x + LAKE.r * 1.2 + 30 + HALF); j++) {
      const x = -HALF + j, z = -HALF + i, k = i * N + j;
      const r = Math.hypot((x - LAKE.x) / 1.15, z - LAKE.z) + fbm(x * 0.02, z * 0.02, 2, 306) * 14;
      heights[k] = lerp(heights[k], lakeY, 1 - smoothstep(LAKE.r - 6, LAKE.r + 25, r));
      ice[k] = 1 - smoothstep(LAKE.r - 6, LAKE.r - 2, r);
    }

  // --- 3. lines (the crevasses are cut through them afterwards)
  const g = { heights, road: track, N, half: HALF, reserve };
  for (const L of lines) rasterLine(L, g, heightAt, (x, z) => { const c = crevAt(x, z); return c && c[0] < c[2].w - 0.5 && c[1] < c[2].len; });

  // --- 4. crevasses: deep cracks with icy walls, fading out at the ends
  for (const c of crevasses) {
    const R = c.len + 30;
    reserve(c.x - R, c.z - R, c.x + R, c.z + R);
    for (let i = Math.max(0, Math.floor(c.z - R + HALF)); i <= Math.min(N - 1, Math.ceil(c.z + R + HALF)); i++)
      for (let j = Math.max(0, Math.floor(c.x - R + HALF)); j <= Math.min(N - 1, Math.ceil(c.x + R + HALF)); j++) {
        const x = -HALF + j, z = -HALF + i, k = i * N + j;
        const u = Math.abs((x - c.x) * c.dx + (z - c.z) * c.dz), v = Math.abs((x - c.x) * c.dz - (z - c.z) * c.dx);
        const endFade = 1 - smoothstep(c.len - 30, c.len + 15, v + fbm(x * 0.05, z * 0.05, 2, 307) * 8);
        const straight = 1 - smoothstep(15, 35, v);            // straight edges where the line crosses
        const w = c.w * (0.3 + 0.7 * endFade) + fbm(x * 0.06, z * 0.06, 2, 308) * 1.5 * (1 - straight);
        if (u >= w || w < 1) continue;
        const t = u / w;                                       // 0 middle .. 1 edge
        const floor = heights[k] - c.depth * endFade;
        const h = floor + (heights[k] - floor) * smoothstep(0.35, 1, t) ** 0.6;
        if (h < heights[k]) heights[k] = h;
        ice[k] = Math.max(ice[k], 0.85 * (1 - smoothstep(0.85, 1, t)));
        track[k] = 0;
      }
  }

  // --- 5. lodge pad + summit pad
  for (const pad of [{ ...LODGE, r1: LODGE.r + 14 }, { x: SUMMIT.x, z: SUMMIT.z, r: 50, r1: 90 }]) {
    const hb = baseAt(pad.x, pad.z);
    reserve(pad.x - pad.r1, pad.z - pad.r1, pad.x + pad.r1, pad.z + pad.r1);
    for (let i = Math.floor(pad.z - pad.r1 + HALF); i <= Math.ceil(pad.z + pad.r1 + HALF); i++)
      for (let j = Math.floor(pad.x - pad.r1 + HALF); j <= Math.ceil(pad.x + pad.r1 + HALF); j++) {
        const x = -HALF + j, z = -HALF + i, k = i * N + j;
        const r = Math.hypot(x - pad.x, z - pad.z) + fbm(x * 0.06, z * 0.06, 2, 37) * 5;
        heights[k] = lerp(heights[k], hb, 1 - smoothstep(pad.r, pad.r1, r));
        if (pad.r < 40) track[k] = Math.max(track[k], 1 - smoothstep(pad.r - 2, pad.r + 2, r));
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
  const inCrevasse = (x, z) => { const c = crevAt(x, z); return !!c && c[1] < c[2].len + 15; };
  const spawn = { x: LODGE.x, z: LODGE.z - 8, heading: Math.PI };     // facing up the mountain
  spawn.y = heightAt(spawn.x, spawn.z) + 1;

  return { heights, track, ice, heightAt, gridIndex, isReserved, inCrevasse, lines, spawn, baseAt, lakeY, crevasses, time: performance.now() - t0 };
}
