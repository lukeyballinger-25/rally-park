// Skate Park layout: all the shape data for the free-drive map. No rendering in here, so it
// can also run in Node for testing. No lines and no timer: just ride.
//
// A 1 km park. In the middle a concrete plaza ringed by a quarter-pipe wall (with four
// openings), holding a kidney bowl, a deep pool, a half-pipe, a spine and funboxes.
// Round it, on dirt: two mega ramps (north and south) dropping off big hills, a dirt crater
// bowl (east), curved wallride walls (west) and big banked turns. Hills all round the edge.
//
// Coordinates: x east, z south, heading = atan2(dx, dz) (0 = south, PI = north).

import { fbm, smoothstep, lerp, clamp } from '../noise.js';

export const SIZE = 1024;
export const HALF = SIZE / 2;
export const N = SIZE + 1;          // 1 m height grid
export const TILE = 128;

// ---------------------------------------------------------------- shapes
// a skate transition: radius R, steepest angle th (radians). t = metres in from where it
// starts (0..w). Returns height above the bottom.
export function trans(R, th) {
  const w = R * Math.sin(th), H = R * (1 - Math.cos(th));
  const f = (t) => { t = clamp(t, 0, w); return R - Math.sqrt(R * R - t * t); };
  return { w, H, f };
}
const superR = (x, z) => Math.cbrt(Math.abs(x) ** 3 + Math.abs(z) ** 3);
// signed distance to a rounded box (negative inside)
const sdBox = (x, z, hx, hz, r) => {
  const qx = Math.abs(x) - hx + r, qz = Math.abs(z) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
};
const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };

// the plaza
export const PLAZA = { half: 150, corner: 40, gate: 15 };
const RIM = { ...trans(6, 70 * Math.PI / 180), deck: 4, back: 2.4 };
// in the plaza
export const BOWL = { c1: [-92, -82], r1: 24, c2: [-62, -60], r2: 18, k: 12, ...trans(7, 80 * Math.PI / 180) };
export const POOL = { x: 78, z: -78, r: 20, ...trans(8, 84 * Math.PI / 180) };
export const HALFPIPE = { z: 80, x0: -128, x1: 18, flat: 5, end: 14, ...trans(7, 82 * Math.PI / 180), deck: 3, back: 2 };
export const SPINE = { x: 100, z0: 36, z1: 118, end: 12, ...trans(5, 75 * Math.PI / 180) };
export const FUNBOXES = [
  { x: 0, z: -10, hx: 6, hz: 6, h: 2.2, slope: 3 },
  { x: -40, z: 25, hx: 10, hz: 3, h: 1.4, slope: 2.6 },
  { x: 45, z: 10, hx: 3, hz: 10, h: 1.4, slope: 2.6 },
  { x: -60, z: 126, hx: 16, hz: 3, h: 1.6, slope: 2.6 },
];
// a volcano: a cone with a little crater in the top
export const VOLCANO = { x: -108, z: 14, r: 17, h: 3.6, top: 3.5, cup: 1.2 };
// out on the dirt. Mega ramps run along x: hill, drop-in, kicker, gap (with a pit), landing,
// run-out, then a quarter pipe to send it straight up. dir = +1 rides east, -1 rides west.
export const MEGA = [
  // landing: a deck at landH, then a long slope down into a dip (dip m below the ground, land m long), back up to the ground
  { name: 'north', z: -272, dir: 1, top: -350, plateau: 16, hill: 30, inrun: 80, flat: 14, kick: 13, kickH: 3.6, gap: 32, pit: 3, landH: 11, landDeck: 3, dip: 18, land: 112, rise: 75, qp: 175, half: 10 },
  { name: 'south', z: 272, dir: -1, top: 350, plateau: 16, hill: 22, inrun: 72, flat: 14, kick: 12, kickH: 3, gap: 26, pit: 2.5, landH: 9, landDeck: 3, dip: 15, land: 105, rise: 70, qp: -175, half: 10 },
];
export const MEGA_QP = trans(9, 80 * Math.PI / 180);
export const CRATER = { x: 292, z: 6, r: 62, d: 11, lip: 2.2 };
export const WALLS = [
  // curved wallride walls: ride round the inside face
  { x: -250, z: 0, r: 72, a0: 0.62 * Math.PI, a1: 1.38 * Math.PI, h: 8, face: 68 * Math.PI / 180 },
  { x: -252, z: 0, r: 40, a0: 1.62 * Math.PI, a1: 2.38 * Math.PI, h: 5, face: 62 * Math.PI / 180 },
];
export const BANKS = [
  { x: 228, z: -180, r: 46, a0: -0.05 * Math.PI, a1: 0.55 * Math.PI, h: 6, face: 45 * Math.PI / 180 },
  { x: -228, z: 186, r: 46, a0: 0.95 * Math.PI, a1: 1.55 * Math.PI, h: 6, face: 45 * Math.PI / 180 },
];
export const WOOD_RAMPS = [
  { x: -16, z: 40, a: Math.PI / 2, L: 6, W: 4, H: 1.6 },           // towards the half-pipe
  { x: 104, z: -16, a: -2.05, L: 6, W: 4, H: 1.7 },                // at the pool
  { x: -110, z: -10, a: -Math.PI / 2, L: 6, W: 4, H: 1.6 },        // at the bowl
  { x: 190, z: 70, a: 0, L: 8, W: 4.5, H: 2.6 },                   // dirt, towards the crater
];
export const SPAWN = { x: 22, z: 40, heading: Math.PI };            // facing north

// ---------------------------------------------------------------- generate
export function generate() {
  const t0 = performance.now();
  const heights = new Float32Array(N * N);
  const dirt = new Float32Array(N * N);        // 0..1 dirt
  const conc = new Float32Array(N * N);        // 0..1 concrete, 2 = metal coping
  const idx = (j, i) => i * N + j;
  // loop over a box of the grid: fn(x, z, k)
  const area = (x0, z0, x1, z1, fn) => {
    const j0 = Math.max(0, Math.floor(x0 + HALF)), j1 = Math.min(N - 1, Math.ceil(x1 + HALF));
    const i0 = Math.max(0, Math.floor(z0 + HALF)), i1 = Math.min(N - 1, Math.ceil(z1 + HALF));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) fn(-HALF + j, -HALF + i, idx(j, i));
  };
  const coping = (k, d) => { if (Math.abs(d) < 0.6) conc[k] = 2; };

  // --- 1. ground: flat in the middle, hills all round the edge
  const plazaSd = (x, z) => sdBox(x, z, PLAZA.half, PLAZA.half, PLAZA.corner);
  area(-HALF, -HALF, HALF, HALF, (x, z, k) => {
    const r = superR(x, z) + fbm(x * 0.006, z * 0.006, 3, 11) * 40;
    const hills = smoothstep(395, 505, r) * (50 + fbm(x * 0.01, z * 0.01, 3, 12) * 30);
    const calm = smoothstep(14, 60, plazaSd(x, z));
    heights[k] = hills + calm * (fbm(x * 0.02, z * 0.02, 3, 13) * 1.2 + fbm(x * 0.12, z * 0.12, 2, 14) * 0.12);
  });

  // --- 2. the plaza: quarter-pipe rim with four openings
  const rimH = RIM.H, rimOut = RIM.deck + rimH * RIM.back;
  area(-PLAZA.half - rimOut - 4, -PLAZA.half - rimOut - 4, PLAZA.half + rimOut + 4, PLAZA.half + rimOut + 4, (x, z, k) => {
    const sd = plazaSd(x, z);
    if (sd > rimOut + 3) return;
    // openings in the middle of each side: the quarter pipe shrinks away
    const along = Math.abs(x) > Math.abs(z) ? Math.abs(z) : Math.abs(x);
    const open = smoothstep(PLAZA.gate, PLAZA.gate + 10, along);
    let h;
    if (sd < -RIM.w) h = 0;
    else if (sd < 0) h = RIM.f(sd + RIM.w) * open;
    else if (sd < RIM.deck) h = rimH * open;
    else h = rimH * open * (1 - smoothstep(0, 1, (sd - RIM.deck) / (rimH * RIM.back)));
    const out = smoothstep(rimOut, rimOut + 3, sd);
    heights[k] = lerp(h, heights[k], out);
    if (sd < RIM.deck + 0.5 * (1 - open) + 0.01) conc[k] = 1;
    if (open > 0.6) coping(k, sd);
  });

  // --- 3. plaza features (heights relative to the plaza floor at 0)
  // kidney bowl
  {
    const B = BOWL;
    const sd = (x, z) => smin(Math.hypot(x - B.c1[0], z - B.c1[1]) - B.r1, Math.hypot(x - B.c2[0], z - B.c2[1]) - B.r2, B.k);
    area(-125, -115, -30, -30, (x, z, k) => {
      const d = sd(x, z);
      if (d > 0) return;
      heights[k] = d < -B.w ? -B.H : -B.H + B.f(d + B.w);
      coping(k, d);
    });
  }
  // deep pool
  area(POOL.x - POOL.r - 1, POOL.z - POOL.r - 1, POOL.x + POOL.r + 1, POOL.z + POOL.r + 1, (x, z, k) => {
    const d = Math.hypot(x - POOL.x, z - POOL.z) - POOL.r;
    if (d > 0) return;
    heights[k] = d < -POOL.w ? -POOL.H : -POOL.H + POOL.f(d + POOL.w);
    coping(k, d);
  });
  // half-pipe (open ends taper down so you can ride in from the ends)
  {
    const P = HALFPIPE, outW = P.flat + P.w + P.deck + P.H * P.back;
    area(P.x0, P.z - outW, P.x1, P.z + outW, (x, z, k) => {
      const v = Math.abs(z - P.z), endF = smoothstep(P.x0, P.x0 + P.end, x) * (1 - smoothstep(P.x1 - P.end, P.x1, x));
      let h;
      if (v < P.flat) h = 0;
      else if (v < P.flat + P.w) h = P.f(v - P.flat);
      else if (v < P.flat + P.w + P.deck) h = P.H;
      else h = P.H * (1 - smoothstep(0, 1, (v - P.flat - P.w - P.deck) / (P.H * P.back)));
      heights[k] = Math.max(heights[k], h * endF);
      if (endF > 0.6) coping(k, v - P.flat - P.w);
    });
  }
  // spine: two quarter pipes back to back
  area(SPINE.x - SPINE.w - 1, SPINE.z0, SPINE.x + SPINE.w + 1, SPINE.z1, (x, z, k) => {
    const v = Math.abs(x - SPINE.x), endF = smoothstep(SPINE.z0, SPINE.z0 + SPINE.end, z) * (1 - smoothstep(SPINE.z1 - SPINE.end, SPINE.z1, z));
    const h = v < 0.5 ? SPINE.H : v < 0.5 + SPINE.w ? SPINE.f(SPINE.w - (v - 0.5)) : 0;
    heights[k] = Math.max(heights[k], h * endF);
    if (endF > 0.6 && v < 0.8) conc[k] = 2;
  });
  // funboxes: flat tops with ramps on every side
  for (const F of FUNBOXES) {
    const o = F.h * F.slope;
    area(F.x - F.hx - o, F.z - F.hz - o, F.x + F.hx + o, F.z + F.hz + o, (x, z, k) => {
      const dx = Math.max(0, Math.abs(x - F.x) - F.hx), dz = Math.max(0, Math.abs(z - F.z) - F.hz);
      const h = F.h * (1 - smoothstep(0, 1, Math.max(dx, dz) / o));
      heights[k] = Math.max(heights[k], h);
    });
  }

  {
    const V = VOLCANO;
    area(V.x - V.r, V.z - V.r, V.x + V.r, V.z + V.r, (x, z, k) => {
      const r = Math.hypot(x - V.x, z - V.z);
      if (r > V.r) return;
      const cone = r < V.top ? V.h - V.cup * (1 - (r / V.top) ** 2) : V.h * (1 - smoothstep(0, 1, (r - V.top) / (V.r - V.top)));
      heights[k] = Math.max(heights[k], cone);
      if (Math.abs(r - V.top) < 0.6) conc[k] = 2;
    });
  }

  // --- 4. mega ramps (dirt). u = metres along the ride from the top of the hill.
  const megaInfo = [];
  for (const M of MEGA) {
    const topX = M.top, d = M.dir;
    const uKick = M.plateau + M.inrun + M.flat, uLip = uKick + M.kick, uLand = uLip + M.gap;
    const uDown = uLand + M.landDeck, uBottom = uDown + M.land, uRun = uBottom + M.rise;
    const qpU = Math.abs(M.qp - topX), Q = MEGA_QP;
    const prof = (u) => {
      if (u < M.plateau) return M.hill;
      if (u < M.plateau + M.inrun) return M.hill * (1 - smoothstep(0, 1, (u - M.plateau) / M.inrun));
      if (u < uKick) return 0;
      if (u < uLip) return M.kickH * ((u - uKick) / M.kick) ** 2;
      if (u < uLand - 10) return -M.pit * smoothstep(uLip, uLip + 8, u);
      if (u < uLand) return lerp(-M.pit, M.landH, smoothstep(uLand - 10, uLand, u));   // steep face: come up short and you hit it
      if (u < uDown) return M.landH;
      if (u < uBottom) return lerp(M.landH, -M.dip, smoothstep(0, 1, (u - uDown) / M.land));     // like a ski-jump landing hill
      if (u < uRun) return -M.dip * (1 - smoothstep(uBottom, uRun, u));
      if (u < qpU - Q.w) return 0;
      if (u < qpU) return Q.f(u - (qpU - Q.w));
      if (u < qpU + 4) return Q.H;
      return Q.H * (1 - smoothstep(0, 1, (u - qpU - 4) / (Q.H * 2)));
    };
    const x0 = Math.min(topX, M.qp) - 200, x1 = Math.max(topX, M.qp) + 200;
    area(x0, M.z - 130, x1, M.z + 130, (x, z, k) => {
      const u = (x - topX) * d, v = Math.abs(z - M.z);
      // the hill: a big mound you can drive up from the back and sides
      const hd = Math.hypot(Math.max(0, -u) * 0.8, v * 1.1);
      const mound = M.hill * (1 - smoothstep(M.plateau, M.plateau + 110, hd + Math.max(0, u) * 1.6));
      let h = Math.max(heights[k], mound);
      if (u > -6 && u < qpU + 4 + Q.H * 2 + 4) {
        const p = prof(Math.max(0, u));
        const side = 1 - smoothstep(M.half, M.half + 12, v);
        // within the ramp the profile wins; the pit and gap stay open below the ground either side
        h = lerp(h, p, side);
        if (side > 0.05) dirt[k] = Math.max(dirt[k], smoothstep(0.05, 0.5, side) * 0.95);
      }
      heights[k] = h;
    });
    const P = (u) => ({ x: topX + u * d, z: M.z });
    megaInfo.push({ name: M.name, top: { ...P(M.plateau * 0.5), y: M.hill }, lip: { ...P(uLip), y: M.kickH }, land: { ...P(uLand), y: M.landH }, qp: { ...P(qpU), y: Q.H }, heading: d > 0 ? Math.PI / 2 : -Math.PI / 2, uLip, uLand, uRun });
  }

  // --- 5. dirt crater bowl
  {
    const C = CRATER;
    area(C.x - C.r - 20, C.z - C.r - 20, C.x + C.r + 20, C.z + C.r + 20, (x, z, k) => {
      const r = Math.hypot(x - C.x, z - C.z) / C.r;
      if (r > 1.3) return;
      const bowl = r < 1 ? -C.d * (1 - r ** 4) : 0;
      const lip = C.lip * Math.exp(-(((r - 1) / 0.09) ** 2));
      const w = 1 - smoothstep(1.1, 1.3, r);
      heights[k] = lerp(heights[k], bowl + lip, w);
      dirt[k] = Math.max(dirt[k], (1 - smoothstep(1.02, 1.15, r)) * 0.9);
    });
  }

  // --- 6. curved walls: a steep inside face to wallride, a gentle back
  for (const W of [...WALLS, ...BANKS]) {
    const run = W.h / Math.tan(W.face);
    area(W.x - W.r - 30, W.z - W.r - 30, W.x + W.r + 30, W.z + W.r + 30, (x, z, k) => {
      const dx = x - W.x, dz = z - W.z, r = Math.hypot(dx, dz);
      let a = Math.atan2(dz, dx); while (a < W.a0 - 0.3) a += Math.PI * 2;
      if (a > W.a1 + 0.3) return;
      const endF = smoothstep(W.a0, W.a0 + 0.12, a) * (1 - smoothstep(W.a1 - 0.12, W.a1, a));
      const v = r - W.r;                     // + outwards
      let h;
      if (v < -run) h = 0;
      else if (v < 0) { const s = (v + run) / run; h = W.h * (s * s * (1.6 - 0.6 * s)); }      // curved up into the face
      else if (v < 2) h = W.h;
      else h = W.h * (1 - smoothstep(0, 1, (v - 2) / (W.h * 2.2)));
      if (v > 2 + W.h * 2.2 || v < -run - 1) return;
      heights[k] = Math.max(heights[k], h * endF);
      if (h * endF > 0.3) dirt[k] = Math.max(dirt[k], 0.9 * Math.min(1, endF * 1.5));
    });
  }

  // --- 7. wooden ramp pads (dirt underneath)
  for (const r of WOOD_RAMPS) {
    const c = Math.cos(r.a), s = Math.sin(r.a);
    area(r.x - 14, r.z - 14, r.x + 14, r.z + 14, (x, z, k) => {
      if (conc[k] > 0) return;
      const dx = x - r.x, dz = z - r.z, u = dx * c + dz * s, v = Math.abs(-dx * s + dz * c);
      const du = u < -4 ? -4 - u : u > r.L + 3 ? u - r.L - 3 : 0;
      dirt[k] = Math.max(dirt[k], (1 - smoothstep(1, 4, Math.hypot(du, Math.max(0, v - r.W / 2)))) * 0.85);
    });
  }

  const heightAt = (x, z) => {
    const fx = Math.min(Math.max(x + HALF, 0), SIZE - 1e-4), fz = Math.min(Math.max(z + HALF, 0), SIZE - 1e-4);
    const j = Math.floor(fx), i = Math.floor(fz), tx = fx - j, tz = fz - i, k = i * N + j;
    return (heights[k] * (1 - tx) + heights[k + 1] * tx) * (1 - tz) + (heights[k + N] * (1 - tx) + heights[k + N + 1] * tx) * tz;
  };
  const gridIndex = (x, z) => {
    const j = Math.round(x + HALF), i = Math.round(z + HALF);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : i * N + j;
  };
  // somewhere to keep trees and rocks off: the plaza, every feature, the ramps
  const busy = (x, z) => {
    if (plazaSd(x, z) < rimOut + 8) return true;
    for (const M of megaInfo) if (Math.abs(z - (M.lip.z)) < 30 && (x - M.top.x) * Math.sign(M.qp.x - M.top.x) > -40 && (x - M.qp.x) * Math.sign(M.qp.x - M.top.x) < 40) return true;
    if (Math.hypot(x - CRATER.x, z - CRATER.z) < CRATER.r * 1.35) return true;
    for (const W of [...WALLS, ...BANKS]) if (Math.abs(Math.hypot(x - W.x, z - W.z) - W.r) < 30 && Math.hypot(x - W.x, z - W.z) < W.r + 30) return true;
    for (const r of WOOD_RAMPS) if (Math.hypot(x - r.x, z - r.z) < 16) return true;
    return false;
  };
  const spawn = { ...SPAWN, y: heightAt(SPAWN.x, SPAWN.z) + 1 };

  return { heights, dirt, conc, heightAt, gridIndex, busy, spawn, mega: megaInfo, plazaSd, time: performance.now() - t0 };
}
