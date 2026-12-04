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


// ---------------------------------------------------------------- jump sequences
// Builds one long profile for a straight stretch of line: run-ups, tables, real gaps (with a
// pit you fall into if you come up short), step-ups, step-downs and drops. Heights are relative
// to the track bed; `lvl` is the current deck level (a step-up raises it, a step-down lowers it).
// Every gap is recorded in `marks` (lip and landing edge) so tools can measure and tune them.
export class Seq {
  constructor() { this.segs = []; this.lvl = 0; this.u = 0; this.marks = []; this.jumps = 0; }
  seg(len, h, k = 'e') { if (len > 0) { this.segs.push([len, h, k]); this.u += len; } this.lvl = h; return this; }
  run(len) { return this.seg(len, this.lvl, 'l'); }
  // smooth change of level (a ramp road up or down)
  to(len, h) { return this.seg(len, h, 'e'); }
  rollers(n, w, h) { const b = this.lvl; for (let i = 0; i < n; i++) this.seg(w / 2, b + h).seg(w / 2, b); this.jumps += 0; return this; }
  // table: kicker up h, flat top, long landing back down to the level (up: the landing ends higher
  // or lower than it started, e.g. a step-up table). Named tables are recorded in `marks` like gaps
  // (lip = end of the kicker, edge = end of the top) so the tools can size the top.
  table({ h, k = 5.5 * h, top = 5 * h, land = 11 * h, name = '', after = this.lvl }) {
    const b = this.lvl; this.jumps++;
    this.seg(k, b + h, 'q');
    const lipU = this.u;
    this.seg(top, b + h, 'l');
    const edgeU = this.u;
    this.seg(land, after, 'r');
    if (name) this.marks.push({ name, lipU, edgeU, lipH: b + h, deckH: b + h, gap: top, table: true, endU: this.u });
    return this;
  }
  // a real gap. gap = lip to landing edge. pit = how far below the run-in level the gap floor is.
  // up = landing deck height above the lip (step-up), negative for a step-down.
  // after = level once you're down the landing (default: back to where you started)
  // wide: the landing is a broad earth mound (gentle sides) instead of a narrow ramp, e.g. over a canyon
  gap({ h, k = 6.5 * h, gap, pit = 3, up = 0, deck = 3, land, after = this.lvl, name = '', tune = null, wide = false }) {
    // wide (canyon) step-downs: the gap sits at the landing's height, so nothing sticks up in front of it
    const b = this.lvl, lip = b + h, deckH = lip + up, floor = wide ? Math.min(b - pit, deckH) : b - pit;
    const back = Math.max(3, (lip - floor) * 0.75), face = Math.max(3, (deckH - floor) * 0.75);
    const mid = Math.max(0, gap - back - face);
    this.seg(k, lip, 'q');
    const lipU = this.u;
    this.seg(back, floor, 'e').seg(mid, floor, 'l').seg(face, deckH, 'e');
    const edgeU = this.u;
    // long landings: a fast car on a gap sized for slow ones flies a long way past the edge
    land = land ?? Math.max(36, gap * 0.7, (deckH - after) * 6 + 12);
    this.seg(deck, deckH, 'l').seg(land, after, 'r');
    this.marks.push({ name, lipU, edgeU, lipH: lip, deckH, gap: edgeU - lipU, tune, wide, faceU: edgeU - face, endU: this.u });
    this.jumps++;
    return this;
  }
  profile() {
    if (Math.abs(this.lvl) > 1e-6) this.to(Math.max(20, Math.abs(this.lvl) * 6), 0);
    const p = profile(this.segs);
    p.marks = this.marks; p.jumps = this.jumps;
    return p;
  }
}
