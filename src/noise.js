// Small seeded 2D gradient noise (Perlin-style) with optional tiling period.

export function makeRng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h;
}

const GC = new Float32Array(1024), GS = new Float32Array(1024);
for (let i = 0; i < 1024; i++) { GC[i] = Math.cos(i / 1024 * Math.PI * 2); GS[i] = Math.sin(i / 1024 * Math.PI * 2); }

function grad(ix, iy, seed, dx, dy) {
  const k = hash(ix, iy, seed) & 1023;
  return GC[k] * dx + GS[k] * dy;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

// Returns roughly -1..1. If period > 0 the noise tiles every `period` units.
export function noise2(x, y, seed = 0, period = 0) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  let x1 = x0 + 1, y1 = y0 + 1, ax = x0, ay = y0;
  if (period > 0) {
    ax = ((x0 % period) + period) % period; ay = ((y0 % period) + period) % period;
    x1 = (ax + 1) % period; y1 = (ay + 1) % period;
  }
  const n00 = grad(ax, ay, seed, fx, fy);
  const n10 = grad(x1, ay, seed, fx - 1, fy);
  const n01 = grad(ax, y1, seed, fx, fy - 1);
  const n11 = grad(x1, y1, seed, fx - 1, fy - 1);
  const u = fade(fx), v = fade(fy);
  return 1.414 * ((n00 * (1 - u) + n10 * u) * (1 - v) + (n01 * (1 - u) + n11 * u) * v);
}

export function fbm(x, y, octaves = 4, seed = 0, period = 0) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * freq, y * freq, seed + i * 17, period ? period * freq : 0);
    norm += amp; amp *= 0.5; freq *= 2;
  }
  return sum / norm;
}

export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
