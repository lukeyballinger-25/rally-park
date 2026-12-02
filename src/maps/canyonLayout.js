// Canyon Jump layout: a desert plateau split by a deep, terraced canyon running north-south.
// No rendering in here, so it can also run in Node for testing.
//
//   West rim sits 8 m higher than the east rim (like the real thing, the two sides don't match)
//   Four jumps cross the canyon, from a 28 m hop up to the 92 m Mega Canyon off a mesa
//   A rim road loops round both sides and crosses two bridges near the ends
//   The canyon floor is drivable: it rises up to the plateau at both ends, under the bridges
//   Dunes in the east, rock buttes, loose jumps out on the plateau

import { fbm, smoothstep, lerp } from '../noise.js';
import { profile, P, flat, kick, dbl, tbl, rollers, LineIndex, smoothLine, sub } from './shapes.js';

export const SIZE = 1536;
export const HALF = SIZE / 2;
export const N = SIZE + 1;
const WEST_UP = 8;                         // west plateau is this much higher than the east

// ---------------------------------------------------------------- canyon shape
export const canyonX = (z) => 70 * Math.sin(z * 0.0045 + 0.6) + 25 * Math.sin(z * 0.013 + 1.3);
// narrow points: bridges and jumps (w = half width at the top)
const NARROWS = [
  { z: -420, w: 22 }, { z: 430, w: 22 },                     // bridges
  { z: -290, w: 14 }, { z: -150, w: 27 }, { z: 120, w: 46 }, { z: 280, w: 16 },   // jumps
];
export function halfWidth(z) {
  let w = 105 + 25 * Math.sin(z * 0.007 + 2);
  for (const n of NARROWS) w = lerp(w, n.w, 1 - smoothstep(25, 100, Math.abs(z - n.z)));
  return w;
}
const straightRim = (z) => { let s = 0; for (const n of NARROWS) s = Math.max(s, 1 - smoothstep(18, 40, Math.abs(z - n.z))); return s; };
export const depthAt = (z) => 72 * (1 - smoothstep(340, 640, Math.abs(z)));

// ---------------------------------------------------------------- jumps across
// dir +1 = west to east, -1 = east to west. run = run-up length, lip = kicker [length, height]
export const JUMPS = [
  { name: 'Hop', z: -290, dir: 1, run: 160, lip: [20, 3], land: [2, 6, 32] },
  { name: 'Canyon Gap', z: -150, dir: 1, run: 210, lip: [26, 4.5], land: [2, 8, 60] },
  { name: 'Mega Canyon', z: 120, dir: 1, run: 150, lip: [23, 3.5], land: [4, 8, 90], mesa: { up: 100, h: 20, w: 38 } },
  { name: 'Uphill Gap', z: 280, dir: -1, run: 180, lip: [24, 6], land: [1, 5, 40] },
];

// buttes: tall flat-topped rock towers. r = radius, h = height
const BUTTES = [
  { x: -540, z: 330, r: 48, h: 62, sx: 1.4 }, { x: -470, z: -420, r: 40, h: 50, sz: 1.5 }, { x: 540, z: -300, r: 66, h: 40, sx: 1.3 },
  { x: 500, z: 400, r: 30, h: 72 }, { x: -600, z: -60, r: 30, h: 55, sz: 1.3 }, { x: 330, z: -560, r: 36, h: 46 },
];
const DUNES = [{ x: 470, z: 60, r: 140 }, { x: -470, z: 120, r: 110 }];

const SCATTER = [
  { x: -360, z: -240, a: 0.5, p: P(tbl(2.6)) },
  { x: -380, z: 260, a: -2.4, p: P(dbl(3)) },
  { x: 360, z: -120, a: 2.0, p: P(tbl(3)) },
  { x: 330, z: 230, a: -1.2, p: P(dbl(2.6)) },
  { x: -300, z: 470, a: 0.2, p: P(tbl(2.2)) },
  { x: 260, z: -400, a: 2.8, p: P(tbl(2.4)) },
];
export const WOOD_RAMPS = [
  { x: -420, z: 40, a: 0, L: 8, W: 4.5, H: 2.8 },
  { x: 420, z: 160, a: Math.PI, L: 7, W: 4, H: 2.4 },
  { x: -250, z: 380, a: -0.6, L: 7, W: 4, H: 2.2 },
];

// ---------------------------------------------------------------- base terrain
const superR = (x, z) => Math.cbrt(Math.abs(x) ** 3 + Math.abs(z) ** 3);
function baseHeight(x, z) {
  const side = smoothstep(-25, 25, x - canyonX(z));
  let h = WEST_UP * (1 - side);
  h += fbm(x * 0.004, z * 0.004, 3, 201) * 4 + fbm(x * 0.02, z * 0.02, 2, 202) * 0.6;
  // dunes: long sand waves
  for (const d of DUNES) {
    const r = Math.hypot(x - d.x, z - d.z);
    if (r > d.r) continue;
    const k = 1 - smoothstep(d.r * 0.55, d.r, r);
    const wave = 0.5 + 0.5 * Math.sin(x * 0.05 + z * 0.018 + fbm(x * 0.01, z * 0.01, 2, 203) * 3);
    h += k * 3.6 * wave * wave;
  }
  // desert ridges round the edge
  const rn = superR(x, z) + fbm(x * 0.004 + 9, z * 0.004 - 2, 3, 204) * 40;
  const edge = smoothstep(640, 790, rn);
  h += edge * (30 + fbm(x * 0.006, z * 0.006, 4, 205) * 26) + edge * edge * 40;
  return h;
}

function butteHeight(x, z) {
  let h = 0;
  for (const b of BUTTES) {
    const dx = (x - b.x) / (b.sx ?? 1), dz = (z - b.z) / (b.sz ?? 1);
    const d = Math.hypot(dx, dz) + fbm(x * 0.03, z * 0.03, 2, 206) * b.r * 0.18;
    if (d > b.r * 1.6) continue;
    let y;
    if (d < b.r * 0.72) y = 1;                                                     // flat top
    else if (d < b.r * 0.9) y = 0.32 + 0.68 * (1 - smoothstep(b.r * 0.72, b.r * 0.9, d) ** 0.6); // cliff
    else y = 0.32 * (1 - smoothstep(b.r * 0.9, b.r * 1.6, d)) ** 1.6;              // scree slope
    // one ledge part way up the cliff
    if (y > 0.55 && y < 0.7) y = 0.55 + (y - 0.55) * 0.3;
    h = Math.max(h, b.h * y);
  }
  return h;
}

// stepped canyon wall: t 0 (floor) .. 1 (rim) -> height fraction
function terrace(t, n) {
  const s = t * n, step = Math.min(n - 1, Math.floor(s)), f = s - step;
  return (step + smoothstep(0.42, 0.97, f)) / n;
}

// ---------------------------------------------------------------- generate
export function generate() {
  const t0 = performance.now();
  const heights = new Float32Array(N * N);
  const sand = new Float32Array(N * N);      // 1 = loose sand (dust, sand colour), 0 = packed dirt road
  const road = new Float32Array(N * N);      // packed dirt (roads, jump lanes, canyon floor track)
  const rockM = new Float32Array(N * N);     // forced rock (buttes)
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

  // ---- 1. base + buttes
  for (let i = 0; i < N; i++) {
    const z = -HALF + i;
    for (let j = 0; j < N; j++) {
      const x = -HALF + j, k = i * N + j;
      const bh = butteHeight(x, z);
      heights[k] = baseAt(x, z) + fbm(x * 0.09, z * 0.09, 2, 9) * 0.08 + bh;
      sand[k] = 1;
      if (bh > 0.5) rockM[k] = smoothstep(0.5, 3, bh);
    }
  }
  for (const b of BUTTES) reserve(b.x - b.r * 2.2, b.z - b.r * 2.2, b.x + b.r * 2.2, b.z + b.r * 2.2);

  // ---- 2. jump lanes, mesa and landings (max-combined, rasterised by bounding box)
  const feat = new Float32Array(N * N);
  const features = [];
  const addFeature = ({ x, z, a, w, p, side, dirtBefore = 4, dirtAfter = 4, dirtW, dirtOnly = false }) => {
    side = side ?? Math.max(3, p.h * 1.2);
    dirtW = dirtW ?? w + side * 0.5;
    const c = Math.cos(a), s = Math.sin(a);
    const u0 = Math.min(0, -dirtBefore) - 4, u1 = Math.max(p.length, p.length + dirtAfter) + 4, vMax = Math.max(w + side, dirtW + 3) + 2;
    const cx = [], cz = [];
    for (const [u, v] of [[u0, -vMax], [u0, vMax], [u1, -vMax], [u1, vMax]]) { cx.push(x + c * u - s * v); cz.push(z + s * u + c * v); }
    const X0 = Math.min(...cx), X1 = Math.max(...cx), Z0 = Math.min(...cz), Z1 = Math.max(...cz);
    reserve(X0 - 6, Z0 - 6, X1 + 6, Z1 + 6);
    features.push({ x, z, a, w, p });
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
        if (dirtW > 0) {
          const du = u < -dirtBefore ? -dirtBefore - u : u > p.length + dirtAfter ? u - p.length - dirtAfter : 0;
          const dd = 1 - smoothstep(dirtW - 1, dirtW + 2, v + du * 1.5 + fbm(xx * 0.3, zz * 0.3, 2, 34) * 1.3);
          if (dd > road[k]) road[k] = dd;
        }
      }
    }
  };

  const jumpStarts = [];
  for (const J of JUMPS) {
    const cxj = canyonX(J.z), w = J.w ?? NARROWS.find((n) => n.z === J.z).w;
    const takeRim = cxj - J.dir * w, landRim = cxj + J.dir * w;     // x of the take-off and landing edges
    const a = J.dir > 0 ? 0 : Math.PI;
    const [lipLen, lipH] = J.lip;
    if (J.mesa) {
      // a raised mesa you drive up onto; the kicker sits on its canyon edge
      const M = J.mesa;
      const mp = profile([[M.up, M.h, 'e'], [J.run, M.h, 'l'], [lipLen, M.h + lipH, 'q']]);
      addFeature({ x: takeRim - J.dir * mp.length, z: J.z, a, w: M.w, p: mp, side: 22, dirtW: 9, dirtAfter: 0 });
      jumpStarts.push({ name: J.name, x: takeRim - J.dir * (lipLen + J.run - 10), z: J.z, heading: J.dir > 0 ? Math.PI / 2 : -Math.PI / 2, y: M.h });
    } else {
      const lp = P(flat(J.run), [[lipLen, lipH, 'q']]);
      addFeature({ x: takeRim - J.dir * lp.length, z: J.z, a, w: 7, p: lp, side: 6, dirtW: 9, dirtAfter: 0 });
      jumpStarts.push({ name: J.name, x: takeRim - J.dir * (lp.length - 8), z: J.z, heading: J.dir > 0 ? Math.PI / 2 : -Math.PI / 2 });
    }
    const [deckH, deck, down] = J.land;
    addFeature({ x: landRim, z: J.z, a, w: 10, p: profile([[deck, deckH, 'l'], [down, 0, 'r']], deckH), side: 8, dirtW: 12, dirtBefore: 0 });
    J.takeRim = takeRim; J.landRim = landRim;
  }
  for (const f of SCATTER) addFeature({ ...f, w: 5 });

  // canyon floor fun: a couple of tables along the riverbed
  for (const fz of [-60, 20, 200]) {
    const p = P(tbl(2.4));
    const x0 = canyonX(fz), x1 = canyonX(fz + p.length);
    addFeature({ x: x0, z: fz, a: Math.atan2(p.length, x1 - x0) , w: 6, p });
  }

  for (let k = 0; k < N * N; k++) heights[k] += feat[k];

  // ---- 3. carve the canyon (row by row: the centre line and width only change with z)
  const floorOf = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const z = -HALF + i, cxz = canyonX(z), w = halfWidth(z), D = depthAt(z), st = straightRim(z);
    const f = Math.max(7, w * 0.3), n = w > 40 ? 3 : 2;
    const floorH = baseAt(cxz, z) - D;
    floorOf[i] = floorH;
    if (D < 0.2) continue;
    const j0 = Math.max(0, Math.floor(cxz - w - 14 + HALF)), j1 = Math.min(N - 1, Math.ceil(cxz + w + 14 + HALF));
    for (let j = j0; j <= j1; j++) {
      const x = -HALF + j, k = i * N + j;
      const d = Math.abs(x - cxz) + fbm(x * 0.03, z * 0.03, 2, 210) * 9 * (1 - st);
      if (d >= w) continue;
      const top = heights[k];
      let h;
      if (d <= f) {
        h = floorH - 1.2 * (1 - smoothstep(0, f * 0.6, d)) + fbm(x * 0.04, z * 0.04, 2, 211) * 0.6;   // dry riverbed
        road[k] = Math.max(road[k], 0.35 * (1 - smoothstep(f * 0.5, f, d)));
      } else {
        h = floorH + (top - floorH) * terrace((d - f) / (w - f), n);
      }
      // canyon floor carries the riverbed tables
      if (d <= f) h += feat[k];
      if (h < top) heights[k] = h;
    }
  }

  // ---- 4. rim road loop with two bridges
  const ow = (z) => 70 + 240 * (1 - smoothstep(70, 170, Math.abs(z - 120)));    // swing wide round the mesa
  const oe = (z) => 115;
  const bridges = [-420, 430].map((bz) => ({ z: bz, x: canyonX(bz), w: 22 }));
  const pts = [];
  const B0 = bridges[0], B1 = bridges[1];
  for (let z = B0.z + 70; z <= B1.z - 70; z += 30) pts.push([canyonX(z) - halfWidth(z) - ow(z), z]);
  pts.push([B1.x - B1.w - 70, B1.z - 20], [B1.x - B1.w - 30, B1.z], [B1.x + B1.w + 30, B1.z], [B1.x + B1.w + 70, B1.z - 20]);
  for (let z = B1.z - 70; z >= B0.z + 70; z -= 30) pts.push([canyonX(z) + halfWidth(z) + oe(z), z]);
  pts.push([B0.x + B0.w + 70, B0.z + 20], [B0.x + B0.w + 30, B0.z], [B0.x - B0.w - 30, B0.z], [B0.x - B0.w - 70, B0.z + 20]);
  const roadLine = smoothLine(pts, true, 2);
  const loop = new LineIndex(roadLine.pts, true, 22);
  const RW = 6, LP = loop.pts, nL = LP.length;
  // road bed: the ground smoothed along the road (straight across the bridges)
  const rawBed = LP.map(([x, z]) => baseAt(x, z));
  const bed = new Float32Array(nL);
  for (let i = 0; i < nL; i++) { let s = 0; for (let o = -12; o <= 12; o++) s += rawBed[(i + o + nL) % nL]; bed[i] = s / 25 - 0.15; }
  const overCanyon = (x, z) => Math.abs(x - canyonX(z)) < halfWidth(z) + 4 && depthAt(z) > 1;
  for (const [x, z] of LP) if (!overCanyon(x, z)) reserve(x - RW - 8, z - RW - 8, x + RW + 8, z + RW + 8);
  for (let i = 0; i < N; i++) {
    const z = -HALF + i;
    for (let j = 0; j < N; j++) {
      const x = -HALF + j;
      if (!loop.near(x, z)) continue;
      const H = loop.hit, k = i * N + j;
      if (overCanyon(x, z) || overCanyon(H.px, H.pz)) continue;
      if (feat[k] > 0.3) continue;                                // don't flatten jump lanes it crosses
      const seg = Math.hypot(...sub(LP[(H.i + 1) % nL], LP[H.i])), tt = Math.min(1, Math.max(0, (H.s - loop.s[H.i]) / seg));
      const bedH = bed[H.i] * (1 - tt) + bed[(H.i + 1) % nL] * tt;
      heights[k] = lerp(heights[k], bedH, 1 - smoothstep(RW + 1, RW + 10, H.d));
      road[k] = Math.max(road[k], 1 - smoothstep(RW, RW + 2.5, H.d + fbm(x * 0.3, z * 0.3, 2, 33) * 1.2));
    }
  }

  // ---- 5. base camp (spawn) on the west rim, looking over the canyon
  const campZ = -20, campX = canyonX(campZ) - halfWidth(campZ) - 42;
  const camp = { x: campX, z: campZ, r: 26 };
  {
    const hb = baseAt(campX, campZ), r1 = camp.r + 12;
    reserve(campX - r1 - 8, campZ - r1 - 8, campX + r1 + 8, campZ + r1 + 8);
    for (let i = Math.floor(campZ - r1 + HALF); i <= Math.ceil(campZ + r1 + HALF); i++)
      for (let j = Math.floor(campX - r1 + HALF); j <= Math.ceil(campX + r1 + HALF); j++) {
        const x = -HALF + j, z = -HALF + i, k = i * N + j;
        const r = Math.hypot(x - campX, z - campZ) + fbm(x * 0.08, z * 0.08, 2, 37) * 4;
        heights[k] = lerp(heights[k], hb, 1 - smoothstep(camp.r, r1, r));
        road[k] = Math.max(road[k], 1 - smoothstep(camp.r - 2, camp.r + 2, r));
      }
  }
  for (const r of WOOD_RAMPS) reserve(r.x - 14, r.z - 14, r.x + 14, r.z + 14);

  // keep jump zones clear of cacti
  for (const J of JUMPS) reserve(Math.min(J.takeRim, J.landRim) - 260, J.z - 25, Math.max(J.takeRim, J.landRim) + 260, J.z + 25);

  // ---- helpers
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
  const inCanyon = (x, z) => Math.abs(x - canyonX(z)) < halfWidth(z) + 2 && depthAt(z) > 2;

  // bridge decks: from just outside one rim to just outside the other
  for (const b of bridges) {
    b.x0 = b.x - b.w - 10; b.x1 = b.x + b.w + 10;
    b.y0 = heightAt(b.x0, b.z); b.y1 = heightAt(b.x1, b.z);
    // ground under the deck sits just below it, so the deck is always the surface you drive on
    for (let i = Math.floor(b.z - 7 + HALF); i <= Math.ceil(b.z + 7 + HALF); i++)
      for (let j = Math.floor(b.x0 + HALF); j <= Math.ceil(b.x1 + HALF); j++) {
        const x = -HALF + j, k = i * N + j;
        const t = Math.min(1, Math.max(0, (x - b.x0) / (b.x1 - b.x0)));
        const deckY = b.y0 + (b.y1 - b.y0) * t - 0.35 - 0.6 * Math.min(1, Math.min(x - b.x0, b.x1 - x) / 3);
        if (heights[k] > deckY) heights[k] = deckY;
      }
  }

  const spawn = { x: campX, z: campZ - 10, heading: 0 };   // facing south along the rim
  spawn.y = heightAt(spawn.x, spawn.z) + 1;
  const floorStart = { x: canyonX(-560), z: -560, heading: 0 };      // north end, facing down the canyon

  return {
    heights, sand, road, rockM, heightAt, gridIndex, isReserved, inCanyon, features, loop, LAP: loop.length,
    bridges, camp, spawn, jumpStarts, floorStart, baseAt, time: performance.now() - t0,
  };
}
