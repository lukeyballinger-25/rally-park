// Map 1: Green Field — rolling grass bowl with a dirt loop track, dirt jumps,
// a central jump park and wooden kickers. Everything is generated in code.
//
// The height grid (heights, N x N, 1 m spacing) is the single source of truth:
// the rendered terrain samples it, and the physics heightfield will use it too.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, smoothstep, lerp, makeRng } from '../noise.js';
import * as TX from '../textures.js';

export const SIZE = 512;            // metres across
export const N = SIZE + 1;          // grid points per side (1 m spacing)
const HALF = SIZE / 2;

// ---------------------------------------------------------------- jump shapes
// u = metres along the direction of travel. Each returns a height in metres.
const ease = (t) => t * t * (3 - 2 * t);

function kickerH(u, len, h) {                 // curved take-off, lip at u = len
  if (u <= 0) return 0;
  if (u <= len) return h * (u / len) ** 2;
  const back = Math.max(1.5, h * 0.9);
  if (u <= len + back) return h * (1 - ease((u - len) / back));
  return 0;
}
function landingH(u, deckAt, h, top, slope) { // steep face, flat deck, long down-slope
  const face = Math.max(1.5, h * 0.9);
  const a = u - (deckAt - face);
  if (a <= 0) return 0;
  if (a <= face) return h * ease(a / face);
  if (a <= face + top) return h;
  if (a <= face + top + slope) return h * (1 - ease((a - face - top) / slope));
  return 0;
}

const Shape = {
  double: ({ len, h, gap, landH = h * 0.9, top = 1.5, slope }) => ({
    length: len + gap + top + slope, h,
    f: (u) => Math.max(kickerH(u, len, h), landingH(u, len + gap, landH, top, slope)),
  }),
  table: ({ len, h, top, slope }) => ({
    length: len + top + slope, h,
    f: (u) => (u <= 0 ? 0 : u <= len ? h * (u / len) ** 2 : u <= len + top ? h
      : u <= len + top + slope ? h * (1 - ease((u - len - top) / slope)) : 0),
  }),
  rollers: ({ n, w, h }) => ({
    length: n * w, h,
    f: (u) => (u <= 0 || u >= n * w ? 0 : h * 0.5 * (1 - Math.cos((2 * Math.PI * u) / w))),
  }),
};

// ---------------------------------------------------------------- layout
const TRACK_RADII = [132, 118, 140, 124, 100, 122, 146, 128, 108, 134, 150, 120];
const TRACK_HALF_WIDTH = 5;

// `at` = fraction of the lap where the feature starts
const TRACK_FEATURES = [
  { at: 0.07, s: Shape.rollers({ n: 7, w: 7, h: 0.7 }) },
  { at: 0.17, s: Shape.double({ len: 9, h: 2.2, gap: 10, slope: 11 }) },
  { at: 0.31, s: Shape.table({ len: 10, h: 2.4, top: 14, slope: 12 }) },
  { at: 0.46, s: Shape.double({ len: 12, h: 3.2, gap: 16, landH: 2.8, slope: 16 }) },
  { at: 0.62, s: Shape.rollers({ n: 9, w: 6, h: 0.6 }) },
  { at: 0.74, s: Shape.table({ len: 7, h: 1.6, top: 7, slope: 9 }) },
  { at: 0.86, s: Shape.double({ len: 10, h: 2.6, gap: 12, slope: 12 }) },
];

// Jump park in the middle. a = heading in radians (0 = +x), w = half width.
const PARK_FEATURES = [
  { x: -42, z: -4, a: 0, w: 7, s: Shape.table({ len: 14, h: 4.2, top: 20, slope: 20 }) }, // the mega table
  { x: 28, z: -38, a: Math.PI, w: 5.5, s: Shape.double({ len: 9, h: 2.4, gap: 11, slope: 12 }) },
  { x: -30, z: 42, a: 0.3, w: 5.5, s: Shape.double({ len: 8, h: 2.0, gap: 9, slope: 10 }) },
  { x: 40, z: 30, a: -Math.PI / 2, w: 4.5, s: Shape.rollers({ n: 5, w: 6, h: 0.8 }) },
];

const WOOD_RAMPS = [
  { x: 62, z: -8, a: Math.PI, L: 7, W: 4, H: 2.2 },
  { x: -64, z: 22, a: 0, L: 6, W: 3.5, H: 1.7 },
  { x: -30, z: -64, a: Math.PI / 2, L: 7, W: 4, H: 2.4 },
];

// ---------------------------------------------------------------- base terrain
function baseHeight(x, z) {
  const r = Math.hypot(x, z);
  const rr = r + fbm(x * 0.006 + 5, z * 0.006 - 3, 3, 7) * 22;
  const ring = smoothstep(178, 250, rr);                               // hills around the edge
  const hills = ring * (18 + fbm(x * 0.011, z * 0.011, 4, 3) * 16) + ring * ring * 14;
  const play = fbm(x * 0.007, z * 0.007, 4, 1) * 2.6 * smoothstep(55, 105, r); // gentle rolls, flat park
  const micro = fbm(x * 0.09, z * 0.09, 2, 9) * 0.1;
  return play + hills + micro;
}

// ---------------------------------------------------------------- build
export function buildGreenField({ quality = 'high' } = {}) {
  const low = quality === 'low';
  const rng = makeRng(2024);
  const group = new THREE.Group();

  // --- track centre line
  const ctrl = TRACK_RADII.map((r, i) => {
    const a = (i / TRACK_RADII.length) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
  });
  const curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal');
  const SEG = 420;
  const pts = curve.getSpacedPoints(SEG);
  const sAcc = new Float32Array(SEG + 1);
  for (let i = 1; i <= SEG; i++) sAcc[i] = sAcc[i - 1] + pts[i].distanceTo(pts[i - 1]);
  const LAP = sAcc[SEG];

  const trackProfile = (s) => {
    let h = 0;
    for (const f of TRACK_FEATURES) {
      const u = s - f.at * LAP;
      if (u > 0 && u < f.s.length) h = Math.max(h, f.s.f(u));
    }
    return h;
  };

  // bucket track segments for fast nearest-segment lookup
  const R = 14, CELL = 16, GB = SIZE / CELL;
  const buckets = Array.from({ length: GB * GB }, () => []);
  for (let i = 0; i < SEG; i++) {
    const A = pts[i], B = pts[i + 1];
    const x0 = Math.floor((Math.min(A.x, B.x) - R + HALF) / CELL), x1 = Math.floor((Math.max(A.x, B.x) + R + HALF) / CELL);
    const z0 = Math.floor((Math.min(A.z, B.z) - R + HALF) / CELL), z1 = Math.floor((Math.max(A.z, B.z) + R + HALF) / CELL);
    for (let bz = Math.max(0, z0); bz <= Math.min(GB - 1, z1); bz++)
      for (let bx = Math.max(0, x0); bx <= Math.min(GB - 1, x1); bx++) buckets[bz * GB + bx].push(i);
  }
  const near = { d: 0, s: 0, px: 0, pz: 0 };
  function nearestTrack(x, z) {
    const bx = Math.floor((x + HALF) / CELL), bz = Math.floor((z + HALF) / CELL);
    if (bx < 0 || bz < 0 || bx >= GB || bz >= GB) return false;
    const list = buckets[bz * GB + bx];
    let best = Infinity;
    for (const i of list) {
      const A = pts[i], B = pts[i + 1];
      const ex = B.x - A.x, ez = B.z - A.z;
      const len2 = ex * ex + ez * ez;
      let t = ((x - A.x) * ex + (z - A.z) * ez) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = A.x + ex * t, pz = A.z + ez * t;
      const d2 = (x - px) ** 2 + (z - pz) ** 2;
      if (d2 < best) { best = d2; near.s = sAcc[i] + t * Math.sqrt(len2); near.px = px; near.pz = pz; }
    }
    near.d = Math.sqrt(best);
    return best < R * R;
  }

  // --- height grid + masks
  const heights = new Float32Array(N * N);
  const dirt = new Float32Array(N * N);     // 0..1 dirt amount
  const trackDist = new Float32Array(N * N).fill(999);
  const parkPre = PARK_FEATURES.map((f) => ({ ...f, c: Math.cos(f.a), sn: Math.sin(f.a) }));

  for (let i = 0; i < N; i++) {
    const z = -HALF + i;
    for (let j = 0; j < N; j++) {
      const x = -HALF + j;
      const k = i * N + j;
      let h = baseHeight(x, z);
      let d = 0;

      if (nearestTrack(x, z)) {
        trackDist[k] = near.d;
        const bed = baseHeight(near.px, near.pz) - 0.18;
        h = lerp(h, bed, 1 - smoothstep(5.5, 12, near.d));
        const lat = 1 - smoothstep(4.2, 7.2, near.d);
        if (lat > 0) h += trackProfile(near.s) * lat;
        const edge = fbm(x * 0.3, z * 0.3, 2, 33) * 1.4;
        d = 1 - smoothstep(TRACK_HALF_WIDTH, TRACK_HALF_WIDTH + 2.5, near.d + edge);
      }

      for (const f of parkPre) {
        const dx = x - f.x, dz = z - f.z;
        const u = dx * f.c + dz * f.sn;
        if (u < -4 || u > f.s.length + 4) continue;
        const v = Math.abs(-dx * f.sn + dz * f.c);
        const side = Math.max(2.5, f.s.h * 0.8);
        if (v > f.w + side + 3) continue;
        h += f.s.f(u) * (1 - smoothstep(f.w, f.w + side, v));
        const edge = fbm(x * 0.3, z * 0.3, 2, 34) * 1.2;
        const du = u < 0 ? -u : u > f.s.length ? u - f.s.length : 0;
        d = Math.max(d, 1 - smoothstep(f.w + side * 0.6, f.w + side + 2, v + du * 1.5 + edge));
      }

      heights[k] = h;
      dirt[k] = d;
    }
  }

  // flat pads under the wooden ramps
  for (const r of WOOD_RAMPS) {
    const c = Math.cos(r.a), s = Math.sin(r.a);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = -HALF + j, z = -HALF + i;
      const dx = x - r.x, dz = z - r.z;
      const u = dx * c + dz * s, v = Math.abs(-dx * s + dz * c);
      if (u < -6 || u > r.L + 6 || v > r.W / 2 + 6) continue;
      const k = i * N + j;
      const du = u < 0 ? -u : u > r.L ? u - r.L : 0;
      const dv = Math.max(0, v - r.W / 2);
      const w = 1 - smoothstep(1, 5, Math.hypot(du, dv));
      dirt[k] = Math.max(dirt[k], w * 0.85);
    }
  }

  const heightAt = (x, z) => {
    const fx = Math.min(Math.max(x + HALF, 0), SIZE - 1e-4), fz = Math.min(Math.max(z + HALF, 0), SIZE - 1e-4);
    const j = Math.floor(fx), i = Math.floor(fz), tx = fx - j, tz = fz - i;
    const k = i * N + j;
    const a = heights[k], b = heights[k + 1], c = heights[k + N], d = heights[k + N + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  };
  const gridIndex = (x, z) => {
    const j = Math.round(x + HALF), i = Math.round(z + HALF);
    if (i < 0 || j < 0 || i >= N || j >= N) return -1;
    return i * N + j;
  };

  // --- normals + slope
  const normals = new Float32Array(N * N * 3);
  const slope = new Float32Array(N * N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const k = i * N + j;
    const hl = heights[i * N + Math.max(0, j - 1)], hr = heights[i * N + Math.min(N - 1, j + 1)];
    const hu = heights[Math.max(0, i - 1) * N + j], hd = heights[Math.min(N - 1, i + 1) * N + j];
    let nx = -(hr - hl) / 2, ny = 1, nz = -(hd - hu) / 2;
    const l = Math.hypot(nx, ny, nz);
    nx /= l; ny /= l; nz /= l;
    normals[k * 3] = nx; normals[k * 3 + 1] = ny; normals[k * 3 + 2] = nz;
    slope[k] = 1 - ny;
  }

  // --- terrain mesh
  const step = low ? 2 : 1;
  const seg = SIZE / step;
  const tgeo = new THREE.PlaneGeometry(SIZE, SIZE, seg, seg);
  tgeo.rotateX(-Math.PI / 2);
  const pos = tgeo.attributes.position, nrm = tgeo.attributes.normal;
  const splat = new Float32Array(pos.count * 3);
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= seg; j++) {
    const v = i * (seg + 1) + j, k = i * step * N + j * step;
    const x = -HALF + j * step, z = -HALF + i * step;
    pos.setY(v, heights[k]);
    nrm.setXYZ(v, normals[k * 3], normals[k * 3 + 1], normals[k * 3 + 2]);
    const r = Math.hypot(x, z);
    const rock = smoothstep(0.16, 0.32, slope[k] + fbm(x * 0.05, z * 0.05, 2, 71) * 0.08) * smoothstep(150, 190, r) * (1 - dirt[k]);
    splat[v * 3] = dirt[k];
    splat[v * 3 + 1] = rock;
    splat[v * 3 + 2] = smoothstep(-0.1, 0.45, fbm(x * 0.012, z * 0.012, 3, 81)); // dry grass patches
  }
  tgeo.setAttribute('splat', new THREE.BufferAttribute(splat, 3));
  tgeo.computeBoundingSphere();

  const terrainMat = makeTerrainMaterial();
  const terrain = new THREE.Mesh(tgeo, terrainMat);
  terrain.receiveShadow = true;
  terrain.name = 'terrain';
  group.add(terrain);

  // --- placement helpers
  const isClear = (x, z, margin = 0) => {
    const k = gridIndex(x, z);
    if (k < 0) return false;
    if (dirt[k] > 0.02 || trackDist[k] < 9 + margin) return false;
    for (const f of parkPre) {
      const dx = x - f.x, dz = z - f.z;
      const u = dx * f.c + dz * f.sn, v = Math.abs(-dx * f.sn + dz * f.c);
      if (u > -8 - margin && u < f.s.length + 8 + margin && v < f.w + 8 + margin) return false;
    }
    for (const r of WOOD_RAMPS) if (Math.hypot(x - r.x, z - r.z) < 14 + margin) return false;
    return true;
  };

  // --- trees
  const trees = [];
  const pine = makePine(), broad = makeBroadleaf();
  const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
  const pinePos = [], broadPos = [];
  const ringCount = low ? 450 : 950;
  for (let n = 0, tries = 0; n < ringCount && tries < 20000; tries++) {
    const x = (rng() - 0.5) * SIZE * 0.98, z = (rng() - 0.5) * SIZE * 0.98;
    const r = Math.hypot(x, z);
    if (r < 158 || !isClear(x, z, 4)) continue;
    const dens = smoothstep(150, 200, r) * (0.55 + 0.45 * fbm(x * 0.02, z * 0.02, 2, 5));
    if (rng() > dens) continue;
    (rng() < 0.7 ? pinePos : broadPos).push([x, z, 0.8 + rng() * 0.7]);
    n++;
  }
  for (let c = 0; c < 10; c++) {                      // a few clumps out in the field
    const a = rng() * Math.PI * 2, r = 70 + rng() * 85;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    const count = 3 + Math.floor(rng() * 6);
    for (let t = 0; t < count; t++) {
      const x = cx + (rng() - 0.5) * 18, z = cz + (rng() - 0.5) * 18;
      if (!isClear(x, z, 6)) continue;
      (rng() < 0.5 ? pinePos : broadPos).push([x, z, 0.75 + rng() * 0.6]);
    }
  }
  for (const [geo, list, radius] of [[pine, pinePos, 0.45], [broad, broadPos, 0.5]]) {
    const im = new THREE.InstancedMesh(geo, treeMat, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    list.forEach(([x, z, s], idx) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
      m.compose(new THREE.Vector3(x, heightAt(x, z) - 0.2, z), q, new THREE.Vector3(s, s * (0.9 + rng() * 0.25), s));
      im.setMatrixAt(idx, m);
      col.setHSL(0, 0, 0.82 + rng() * 0.3);
      im.setColorAt(idx, col);
      trees.push({ x, z, r: radius * s });
    });
    im.castShadow = true;
    im.receiveShadow = true;
    group.add(im);
  }

  // --- rocks
  const rocks = [];
  {
    const geo = makeRock();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
    const list = [];
    for (let tries = 0; list.length < (low ? 120 : 220) && tries < 8000; tries++) {
      const x = (rng() - 0.5) * SIZE * 0.95, z = (rng() - 0.5) * SIZE * 0.95;
      const r = Math.hypot(x, z);
      if (r < 75 || !isClear(x, z, 2)) continue;
      if (r < 160 && rng() > 0.25) continue;
      list.push([x, z, r < 160 ? 0.4 + rng() * 0.8 : 0.8 + rng() * 2.4]);
    }
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    list.forEach(([x, z, s], idx) => {
      q.setFromEuler(e.set(rng() * 0.4, rng() * 6.3, rng() * 0.4));
      m.compose(new THREE.Vector3(x, heightAt(x, z) - s * 0.25, z), q, new THREE.Vector3(s * (1 + rng() * 0.6), s * (0.6 + rng() * 0.4), s));
      im.setMatrixAt(idx, m);
      if (s > 0.7) rocks.push({ x, y: heightAt(x, z), z, r: s * 0.8 });
      col.setHSL(0.08, 0.05, 0.5 + rng() * 0.25);
      im.setColorAt(idx, col);
    });
    im.castShadow = true; im.receiveShadow = true;
    group.add(im);
  }

  // --- grass tufts
  {
    const geo = makeTuftGeometry();
    const mat = new THREE.MeshStandardMaterial({ ...TX.tuftTextures(), alphaTest: 0.45, roughness: 1 });
    const want = low ? 6000 : 22000;
    const list = [];
    for (let tries = 0; list.length < want && tries < want * 6; tries++) {
      const x = (rng() - 0.5) * SIZE * 0.95, z = (rng() - 0.5) * SIZE * 0.95;
      const r = Math.hypot(x, z);
      if (r > 235) continue;
      const k = gridIndex(x, z);
      if (k < 0 || dirt[k] > 0.01 || slope[k] > 0.2) continue;
      const patch = fbm(x * 0.04, z * 0.04, 3, 99);
      if (rng() > smoothstep(-0.25, 0.35, patch) * (r < 200 ? 1 : 0.5)) continue;
      list.push([x, z]);
    }
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    list.forEach(([x, z], idx) => {
      const s = 0.55 + rng() * 0.75;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
      m.compose(new THREE.Vector3(x, heightAt(x, z) - 0.05, z), q, new THREE.Vector3(s, s * (0.7 + rng() * 0.6), s));
      im.setMatrixAt(idx, m);
      const dry = smoothstep(-0.1, 0.45, fbm(x * 0.012, z * 0.012, 3, 81));
      col.setRGB(0.85 + dry * 0.35, 0.9 + dry * 0.1, 0.7 - dry * 0.15);
      im.setColorAt(idx, col);
    });
    group.add(im);
  }

  // --- hay bales on the outside of track corners
  const bales = [];
  let baleMesh = null;
  {
    const geo = new THREE.CylinderGeometry(0.7, 0.7, 1.3, 16);
    geo.rotateZ(Math.PI / 2);
    const tex = TX.strawTexture();
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
    const list = [];
    for (let i = 0; i < SEG - 6; i += 3) {
      const t1x = pts[i + 2].x - pts[i].x, t1z = pts[i + 2].z - pts[i].z;
      const t2x = pts[i + 6].x - pts[i + 4].x, t2z = pts[i + 6].z - pts[i + 4].z;
      const l1 = Math.hypot(t1x, t1z), l2 = Math.hypot(t2x, t2z);
      const cross = (t1x * t2z - t1z * t2x) / (l1 * l2);
      if (Math.abs(cross) < 0.03 || trackProfile(sAcc[i + 3]) > 0.05) continue;
      const tx = t1x / l1, tz = t1z / l1;
      const ox = cross > 0 ? tz : -tz, oz = cross > 0 ? -tx : tx;
      const P = pts[i + 3];
      const x = P.x + ox * 8.4, z = P.z + oz * 8.4;
      list.push([x, z, Math.atan2(tx, tz)]);
    }
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    list.forEach(([x, z, yaw], idx) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw + Math.PI / 2 + (rng() - 0.5) * 0.3);
      const y = heightAt(x, z) + 0.68;
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
      im.setMatrixAt(idx, m);
      bales.push({ x, y, z, q: [q.x, q.y, q.z, q.w] });
    });
    im.castShadow = true; im.receiveShadow = true;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    baleMesh = im;
    group.add(im);
  }

  // --- wooden kicker ramps
  const ramps = [];
  {
    const wood = TX.woodTexture();
    wood.repeat.set(1 / 2.4, 1 / 2.4);
    const mat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 });
    for (const r of WOOD_RAMPS) {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      for (let t = 1; t <= 20; t++) { const u = (t / 20) * r.L; shape.lineTo(u, r.H * (u / r.L) ** 1.7); }
      shape.lineTo(r.L, 0);
      shape.lineTo(0, 0);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: r.W, bevelEnabled: false });
      geo.translate(0, 0, -r.W / 2);
      const mesh = new THREE.Mesh(geo, mat);
      let y = Infinity;
      for (const [u, v] of [[0, -1], [0, 1], [1, -1], [1, 1], [0.5, 0]]) {
        const px = r.x + Math.cos(r.a) * u * r.L - Math.sin(r.a) * v * r.W / 2;
        const pz = r.z + Math.sin(r.a) * u * r.L + Math.cos(r.a) * v * r.W / 2;
        y = Math.min(y, heightAt(px, pz));
      }
      mesh.position.set(r.x, y - 0.05, r.z);
      mesh.rotation.y = -r.a;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      ramps.push({ geometry: geo, position: mesh.position.clone(), rotationY: mesh.rotation.y });
    }
  }

  // --- start banner across the track
  const startS = 6;
  const sp = curve.getPointAt(startS / LAP), st = curve.getTangentAt(startS / LAP);
  {
    const yaw = Math.atan2(st.x, st.z);
    const lx = st.z, lz = -st.x; // sideways
    const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 6, 10);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6, metalness: 0.4 });
    for (const sgn of [-1, 1]) {
      const x = sp.x + lx * 7.5 * sgn, z = sp.z + lz * 7.5 * sgn;
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(x, heightAt(x, z) + 3, z);
      post.castShadow = true;
      group.add(post);
    }
    const bannerMat = new THREE.MeshStandardMaterial({ map: TX.bannerTexture(), roughness: 0.8 });
    for (const flip of [0, Math.PI]) {             // readable from both sides
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(15, 1.9), bannerMat);
      banner.position.set(sp.x, heightAt(sp.x, sp.z) + 5.1, sp.z);
      banner.rotation.y = yaw + flip;
      banner.castShadow = true;
      group.add(banner);
    }
  }

  // --- spawn + camera viewpoints
  const pointOnTrack = (s) => {
    const p = curve.getPointAt(((s % LAP) + LAP) % LAP / LAP);
    const t = curve.getTangentAt(((s % LAP) + LAP) % LAP / LAP);
    return { p, t };
  };
  const sp0 = pointOnTrack(-16);  // start just behind the start banner
  const spawn = { x: sp0.p.x, y: heightAt(sp0.p.x, sp0.p.z) + 1, z: sp0.p.z, heading: Math.atan2(sp0.t.x, sp0.t.z) };
  const big = pointOnTrack(TRACK_FEATURES[3].at * LAP + 20);
  const startView = pointOnTrack(-14);
  const viewpoints = [
    { pos: [-175, 75, 175], look: [0, 0, 0] },
    { pos: [-10, 9, 28], look: [-22, 3, -4] },
    { pos: [startView.p.x, heightAt(startView.p.x, startView.p.z) + 3, startView.p.z], look: [sp.x + st.x * 40, heightAt(sp.x, sp.z) + 1, sp.z + st.z * 40] },
    { pos: [big.p.x - big.t.z * 34 - big.t.x * 8, heightAt(big.p.x, big.p.z) + 15, big.p.z + big.t.x * 34 - big.t.z * 8], look: [big.p.x, heightAt(big.p.x, big.p.z) + 1.5, big.p.z] },
  ];

  return {
    name: 'Green Field', group, heightAt, heights, N, size: SIZE,
    spawn, viewpoints, ramps, trees, rocks, bales, baleMesh, lapLength: LAP,
    dirtAt: (x, z) => { const k = gridIndex(x, z); return k < 0 ? 0 : dirt[k]; },
  };
}

// ---------------------------------------------------------------- materials & props
function makeTerrainMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.97, metalness: 0 });
  const tGrass = TX.grassTexture(), tDirt = TX.dirtTexture(), tRock = TX.rockTexture();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tGrass = { value: tGrass };
    shader.uniforms.tDirt = { value: tDirt };
    shader.uniforms.tRock = { value: tRock };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 splat;\nvarying vec3 vSplat;\nvarying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat;\nvXZ = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tGrass, tDirt, tRock;\nvarying vec3 vSplat;\nvarying vec2 vXZ;')
      .replace('#include <map_fragment>', `
        vec3 g1 = texture2D(tGrass, vXZ * 0.22).rgb;
        vec3 g2 = texture2D(tGrass, vXZ * 0.031 + 0.37).rgb;
        vec3 grass = mix(g1, g2, 0.4);
        grass *= mix(vec3(0.92, 1.0, 0.9), vec3(1.25, 1.08, 0.7), vSplat.z);
        vec3 d1 = texture2D(tDirt, vXZ * 0.2).rgb;
        vec3 d2 = texture2D(tDirt, vXZ * 0.043 + 0.5).rgb;
        vec3 dirtC = mix(d1, d2, 0.35);
        vec3 rockC = mix(texture2D(tRock, vXZ * 0.09).rgb, texture2D(tRock, vXZ * 0.021).rgb, 0.4);
        float wd = smoothstep(0.35, 0.65, vSplat.x + (d1.r - g1.g) * 0.8);
        vec3 col = mix(grass, dirtC, wd);
        col = mix(col, rockC, smoothstep(0.3, 0.7, vSplat.y));
        diffuseColor.rgb *= col;
      `);
  };
  return mat;
}

function colorGeo(geo, hex, rng, jitter = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position;
  if (jitter) {
    // jitter shared corners identically so faces stay connected
    const key = (i) => `${pos.getX(i).toFixed(2)},${pos.getY(i).toFixed(2)},${pos.getZ(i).toFixed(2)}`;
    const offs = new Map();
    for (let i = 0; i < pos.count; i++) {
      const k = key(i);
      if (!offs.has(k)) offs.set(k, [(rng() - 0.5) * jitter, (rng() - 0.5) * jitter, (rng() - 0.5) * jitter]);
    }
    const keys = Array.from({ length: pos.count }, (_, i) => key(i));
    for (let i = 0; i < pos.count; i++) {
      const o = offs.get(keys[i]);
      pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
    }
  }
  const c = new THREE.Color(hex);
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = 0.9 + rng() * 0.2;
    cols[i * 3] = c.r * k; cols[i * 3 + 1] = c.g * k; cols[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

function makePine() {
  const rng = makeRng(41);
  const parts = [colorGeo(new THREE.CylinderGeometry(0.22, 0.34, 3.2, 7).translate(0, 1.6, 0), 0x4a3423, rng)];
  const tiers = [[2.9, 4.2, 4.2], [2.3, 3.8, 6.6], [1.6, 3.4, 8.8], [0.9, 2.6, 10.6]];
  tiers.forEach(([r, h, y], i) => parts.push(colorGeo(new THREE.ConeGeometry(r, h, 9, 1).translate(0, y, 0), i % 2 ? 0x2f5a2c : 0x29502a, rng, 0.35)));
  return mergeGeometries(parts);
}

function makeBroadleaf() {
  const rng = makeRng(42);
  const parts = [colorGeo(new THREE.CylinderGeometry(0.25, 0.4, 4.4, 7).translate(0, 2.2, 0), 0x51392a, rng)];
  for (const [r, x, y, z, col] of [[2.8, 0, 6.0, 0, 0x4f7a32], [2.1, 1.6, 5.2, 0.6, 0x5a8638], [2.0, -1.3, 5.4, -0.9, 0x46712d], [1.8, 0.2, 7.6, -0.4, 0x5d8a3a]])
    parts.push(colorGeo(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), col, rng, 0.5));
  return mergeGeometries(parts);
}

function makeRock() {
  const rng = makeRng(43);
  return colorGeo(new THREE.IcosahedronGeometry(1, 1), 0x8a857d, rng, 0.45);
}

function makeTuftGeometry() {
  // 3 crossed cards, each with a front and back face (so every side gets the "up" normal)
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const p = new THREE.PlaneGeometry(1.1, 0.75).translate(0, 0.375, 0);
    p.rotateY((i * Math.PI) / 3);
    parts.push(p);
  }
  const g = mergeGeometries(parts);
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); // soft, even lighting on the blades
  return g;
}
