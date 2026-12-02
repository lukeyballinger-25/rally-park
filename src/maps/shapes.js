// Shared shape helpers for maps: jump profiles and polyline lookups (roads, tracks).
import * as THREE from 'three';

export const ease = (t) => t * t * (3 - 2 * t);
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
export const flat = (len, h = 0) => [[len, h, 'l']];
export const kick = (len, h) => [[len, h, 'q']];
export const table = (len, h, top, down) => [[len, h, 'q'], [top, h, 'l'], [down, 0, 'r']];
export const double = (len, h, gap, landH = h * 0.95, top = 2, down = landH * 4) => [
  [len, h, 'q'], [Math.max(2.5, h * 0.8), 0, 'e'], [gap, 0, 'l'],
  [Math.max(2.5, landH * 0.9), landH, 'e'], [top, landH, 'l'], [down, 0, 'r'],
];
// sized for full-throttle speeds (~90 km/h): mellow lips, long landings. k = kicker length per metre of height
export const dbl = (h, gap = 3 * h, k = 6.5, landH = h * 1.05) => double(k * h, h, gap, landH, 2 + h, 12 * h);
export const tbl = (h, k = 6.5) => table(k * h, h, 5 * h, 12 * h);
export const rollers = (n, w, h) => Array.from({ length: n }, () => [[w / 2, h, 'e'], [w / 2, 0, 'e']]).flat();
export const P = (...parts) => profile(parts.flat());

// ---------------------------------------------------------------- polylines (loop + paths)
export class LineIndex {
  constructor(pts, closed, reach, size = 1536) {
    this.half = size / 2;
    this.pts = pts; this.reach = reach;
    const n = pts.length - (closed ? 0 : 1);
    this.n = n;
    this.s = new Float32Array(pts.length + 1);
    for (let i = 1; i <= pts.length; i++) this.s[i] = this.s[i - 1] + Math.hypot(...sub(pts[i % pts.length], pts[i - 1]));
    this.length = this.s[n];
    this.CELL = 16; this.GB = Math.ceil(size / this.CELL);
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
  cell(v) { return Math.floor((v + this.half) / this.CELL); }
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
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];

export function smoothLine(ctrl, closed, spacing) {
  const curve = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed, 'centripetal');
  const n = Math.round(curve.getLength() / spacing);
  const pts = curve.getSpacedPoints(n).map((v) => [v.x, v.z]);
  if (closed) pts.pop();
  return { curve, pts };
}

