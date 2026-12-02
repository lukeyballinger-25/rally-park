// Lines: bike-park style routes. Each line is a dirt track along a path, with jumps (and
// their landings) placed along it, banked berms on the bends, and a start gate.
//
// def = {
//   name, desc, level: 'easy' | 'medium' | 'hard' | 'pro',
//   pts: [[x, z], ...]          path, smoothed into a curve (direction = order of points)
//   closed: false               true for a lap
//   W: 6                        half width of the dirt track
//   features: [{ p, at }]       p = profile (shapes.js), at = metres from the start,
//                               or atX = start where the path reaches this x, endX = end there
//   smooth: 12                  how much the track bed smooths out the ground (points either side, 2 m each)
//   blend: 10                   how far either side the ground is levelled to the track
//   berms: true                 bank the bends
// }

import { fbm, smoothstep, lerp } from '../noise.js';
import { LineIndex, smoothLine, sub } from './shapes.js';

export function makeLine(def, size) {
  const closed = !!def.closed;
  const W = def.W ?? 6;
  const { pts } = smoothLine(def.pts, closed, 2);
  const idx = new LineIndex(pts, closed, W + 26, size);
  const n = pts.length, L = idx.length;

  // signed curvature (smoothed) for berms
  const curv = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[closed ? (i - 6 + n) % n : Math.max(0, i - 6)], b = pts[i], c = pts[closed ? (i + 6) % n : Math.min(n - 1, i + 6)];
    const t1 = sub(b, a), t2 = sub(c, b), l1 = Math.hypot(...t1), l2 = Math.hypot(...t2);
    if (l1 < 1e-6 || l2 < 1e-6) continue;
    curv[i] = Math.atan2(t1[0] * t2[1] - t1[1] * t2[0], t1[0] * t2[0] + t1[1] * t2[1]) / (l1 + l2) * 2;
  }
  const curvS = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let o = -16; o <= 16; o++) { const j = closed ? (i + o + n) % n : i + o; if (j < 0 || j >= n) continue; s += curv[j]; c++; }
    curvS[i] = s / c;
  }

  // s where the path first reaches a given x
  const sAt = (axis, v) => {
    for (let i = 0; i < n - 1; i++) {
      const a = pts[i][axis], b = pts[i + 1][axis];
      if ((a - v) * (b - v) <= 0 && a !== b) return idx.s[i] + (v - a) / (b - a) * (idx.s[i + 1] - idx.s[i]);
    }
    return null;
  };
  const sAtX = (x) => sAt(0, x);
  const pointAt = (s) => {
    s = closed ? ((s % L) + L) % L : Math.max(0, Math.min(L, s));
    let i = 0;
    while (i < n - 1 && idx.s[i + 1] < s) i++;
    const A = pts[i], B = pts[(i + 1) % n], seg = idx.s[i + 1] - idx.s[i] || 1, t = (s - idx.s[i]) / seg;
    return { x: A[0] + (B[0] - A[0]) * t, z: A[1] + (B[1] - A[1]) * t, heading: Math.atan2(B[0] - A[0], B[1] - A[1]) };
  };

  let lastEnd = -1e9;
  const feats = def.features.map((f) => {
    let s0 = f.at;
    if (f.atF !== undefined) {
      // a fraction of the lap: slide it to the straightest bit nearby (a kicker on a bend throws you sideways)
      let best = f.atF * L, score = Infinity;
      for (let c = (f.atF - (def.search ?? 0.03)) * L; c <= (f.atF + (def.search ?? 0.03)) * L; c += 4) {
        if (c < lastEnd + 40) continue;
        if (def.avoid) { let bad = false; for (let u = -25; u < f.p.length + 25 && !bad; u += 6) { const q = pointAt(c + u); bad = def.avoid(q.x, q.z); } if (bad) continue; }
        let worst = 0;
        for (let u = -20; u < f.p.length + 20; u += 4) {
          const ss = ((c + u) % L + L) % L;
          worst = Math.max(worst, Math.abs(curvS[Math.min(n - 1, Math.floor(ss / L * n))]));
        }
        const sc = worst + Math.abs(c / L - f.atF) * 0.01;
        if (sc < score) { score = sc; best = c; }
      }
      s0 = best;
    }
    if (f.atX !== undefined) s0 = sAtX(f.atX);
    if (f.endX !== undefined) s0 = sAtX(f.endX) - f.p.length;
    if (f.atZ !== undefined) s0 = sAt(1, f.atZ);
    if (f.endZ !== undefined) s0 = sAt(1, f.endZ) - f.p.length;
    lastEnd = s0 + f.p.length;
    return { s0, p: f.p, end: s0 + f.p.length };
  }).sort((a, b) => a.s0 - b.s0);

  const wrap = (s) => closed ? ((s % L) + L) % L : s;
  const profileAt = (s) => {
    s = wrap(s);
    let h = 0;
    for (const f of feats) { const u = s - f.s0; if (u > 0 && u < f.p.length) h = Math.max(h, f.p.f(u)); }
    return h;
  };
  const onJump = (s) => { s = wrap(s); return feats.some((f) => s > f.s0 - 15 && s < f.end + 40); };
  return {
    ...def, W, closed, pts, idx, L, curvS, feats, profileAt, onJump, pointAt,
    start: pointAt(def.startAt ?? 4),
  };
}

// Writes the line into the height grid. g = { heights, road, N, half, reserve }.
// bedAt(x, z) gives the ground the track follows (it gets smoothed along the path).
export function rasterLine(line, g, bedAt, skip = null) {
  const { pts, idx, W, curvS } = line, n = pts.length;
  const sm = line.smooth ?? 12, blend = line.blend ?? 10;
  const raw = pts.map(([x, z]) => bedAt(x, z));
  const bed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let o = -sm; o <= sm; o++) { const j = line.closed ? (i + o + n) % n : i + o; if (j < 0 || j >= n) continue; s += raw[j]; c++; }
    bed[i] = s / c - 0.15;
  }
  let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity;
  for (const [x, z] of pts) { X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
  const R = W + 26, { N, half, heights, road } = g;
  for (const [x, z] of pts) g.reserve(x - W - 10, z - W - 10, x + W + 10, z + W + 10);
  for (let i = Math.max(0, Math.floor(Z0 - R + half)); i <= Math.min(N - 1, Math.ceil(Z1 + R + half)); i++) {
    const z = -half + i;
    for (let j = Math.max(0, Math.floor(X0 - R + half)); j <= Math.min(N - 1, Math.ceil(X1 + R + half)); j++) {
      const x = -half + j;
      if (!idx.near(x, z)) continue;
      const H = idx.hit, k = i * N + j;
      if (skip && skip(x, z, H)) continue;
      const seg = idx.s[H.i + 1] - idx.s[H.i] || 1, t = Math.min(1, Math.max(0, (H.s - idx.s[H.i]) / seg));
      const bedH = bed[H.i] * (1 - t) + bed[(H.i + 1) % n] * t;
      heights[k] = lerp(heights[k], bedH, 1 - smoothstep(W + 1, W + blend, H.d));
      // berm: bank the bend, rising across the track and easing back down well outside it (no lip to trip on)
      if (line.berms !== false) {
        const c = curvS[H.i], bank = Math.min(0.2, Math.abs(c) * 16) * (line.onJump(H.s) ? 0 : 1);
        const out = -Math.sign(c) * H.lat;
        if (bank > 0 && out > -W) heights[k] += bank * Math.min(out + W, 2 * W + 6) * (1 - smoothstep(W + 6, W + 24, out));
      }
      const ph = line.profileAt(H.s);
      if (ph > 0) heights[k] += ph * (1 - smoothstep(W - 0.5, W + Math.max(3, ph * 1.2), H.d));
      if (!line.noTrack) road[k] = Math.max(road[k], 1 - smoothstep(W, W + 2.5, H.d + fbm(x * 0.3, z * 0.3, 2, 33) * 1.2));
    }
  }
}

// What the menu needs: name, level, description, start, and a path to fly the camera along
export function lineInfo(line, heightAt) {
  const path = [];
  for (let s = 0; s <= line.L; s += 4) { const p = line.pointAt(s); path.push([p.x, heightAt(p.x, p.z), p.z]); }
  return {
    name: line.name, desc: line.desc, level: line.level, length: Math.round(line.L), jumps: line.feats.filter((f) => f.p.h > 1).length,
    start: { ...line.start }, path, closed: line.closed,
    // for the line timer: start gate, finish gate (same gate for a lap), track half width
    key: line.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    W: line.W, gateS: (line.startAt ?? 4) + 6, finishS: line.closed ? (line.startAt ?? 4) + 6 : finishAt(line),
    gatePt: line.pointAt((line.startAt ?? 4) + 6), finishPt: line.pointAt(line.closed ? (line.startAt ?? 4) + 6 : finishAt(line)),
  };
}

// where an open line's finish gate goes: near the end, but never on a jump or its landing
export function finishAt(line) {
  const clear = (s) => line.feats.every((f) => s < f.s0 - 10 || s > f.end + 8);
  for (let s = line.L - 6; s > line.L - 60; s -= 2) if (clear(s)) return s;   // as near the end as possible
  let s = line.L - 12;
  for (const f of line.feats) if (s > f.s0 - 10 && s < f.end + 8) s = f.s0 - 12;
  return s;
}

// Marker poles along both edges every `every` metres, for a sense of direction
export function polePositions(line, every = 24, keep = () => true) {
  const out = [];
  for (let s = 10, side = 1; s < line.L - 5; s += every / 2, side = -side) {
    const p = line.pointAt(s), sx = Math.cos(p.heading), sz = -Math.sin(p.heading);
    const x = p.x + sx * (line.W + 1.6) * side, z = p.z + sz * (line.W + 1.6) * side;
    if (keep(x, z)) out.push([x, z]);
  }
  return out;
}
