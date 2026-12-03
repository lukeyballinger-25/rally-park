// Procedural, tileable canvas textures (no downloads needed).
import * as THREE from 'three';
import { fbm, makeRng } from './noise.js';

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

// Fill a canvas pixel-by-pixel from fn(u, v) -> [r, g, b] (0-255), tileable noise inside fn.
function paint(size, fn) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = fn(x / size, y / size);
      const i = (y * size + x) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Draw something at all 9 wrap offsets so it tiles seamlessly.
function wrapDraw(size, x, y, draw) {
  for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) draw(x + ox, y + oy);
}

function toTexture(c, { repeat = true, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function grassTexture(size = 512) {
  const P = 8;
  const c = paint(size, (u, v) => {
    const n = fbm(u * P, v * P, 4, 11, P) * 0.5 + 0.5;
    const m = fbm(u * 3, v * 3, 3, 21, 3) * 0.5 + 0.5;
    return [70 + n * 40 + m * 25, 105 + n * 45, 40 + n * 18];
  });
  const ctx = c.getContext('2d');
  const rng = makeRng(5);
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 4500; i++) {
    const x = rng() * size, y = rng() * size;
    const len = 3 + rng() * 7, ang = -Math.PI / 2 + (rng() - 0.5) * 1.2;
    const l = rng();
    ctx.strokeStyle = l > 0.5
      ? `rgba(${140 + l * 40},${170 + l * 30},${70 + l * 20},0.55)`
      : `rgba(${35 + l * 30},${65 + l * 30},${20},0.5)`;
    wrapDraw(size, x, y, (px, py) => {
      ctx.beginPath(); ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len); ctx.stroke();
    });
  }
  return toTexture(c);
}

export function dirtTexture(size = 512) {
  const P = 8;
  const c = paint(size, (u, v) => {
    const n = fbm(u * P, v * P, 5, 31, P) * 0.5 + 0.5;
    const m = fbm(u * 2, v * 2, 2, 41, 2) * 0.5 + 0.5;
    const k = 0.75 + n * 0.45;
    return [(128 + m * 22) * k, (96 + m * 12) * k, (66 + m * 6) * k];
  });
  const ctx = c.getContext('2d');
  const rng = makeRng(9);
  for (let i = 0; i < 1400; i++) {
    const x = rng() * size, y = rng() * size, r = 0.6 + rng() * 2.2;
    const g = 90 + rng() * 90, rot = rng() * 3;
    ctx.fillStyle = `rgba(${g + 15},${g},${g - 15},${0.5 + rng() * 0.4})`;
    wrapDraw(size, x, y, (px, py) => { ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.75, rot, 0, 7); ctx.fill(); });
  }
  return toTexture(c);
}

export function sandTexture(size = 512) {
  const P = 8;
  const c = paint(size, (u, v) => {
    const n = fbm(u * P, v * P, 4, 131, P) * 0.5 + 0.5;
    const m = fbm(u * 2, v * 2, 2, 141, 2) * 0.5 + 0.5;
    // soft wind ripples
    const rip = 0.5 + 0.5 * Math.sin((v * 22 + fbm(u * 4, v * 4, 2, 151, 4) * 2.2) * Math.PI * 2);
    const k = 0.86 + n * 0.2 + rip * 0.06;
    return [(214 + m * 16) * k, (172 + m * 10) * k, (124 + m * 6) * k];
  });
  const ctx = c.getContext('2d');
  const rng = makeRng(19);
  for (let i = 0; i < 900; i++) {
    const x = rng() * size, y = rng() * size, r = 0.5 + rng() * 1.4;
    const g = 120 + rng() * 80;
    ctx.fillStyle = `rgba(${g + 30},${g},${g - 30},${0.35 + rng() * 0.4})`;
    wrapDraw(size, x, y, (px, py) => { ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fill(); });
  }
  return toTexture(c);
}

export function snowTexture(size = 512) {
  const P = 8;
  const c = paint(size, (u, v) => {
    const n = fbm(u * P, v * P, 4, 171, P) * 0.5 + 0.5;
    const m = fbm(u * 2, v * 2, 2, 181, 2) * 0.5 + 0.5;
    const k = 0.9 + n * 0.1;
    return [(232 + m * 12) * k, (238 + m * 10) * k, (246 + m * 8) * k];
  });
  const ctx = c.getContext('2d');
  const rng = makeRng(23);
  for (let i = 0; i < 700; i++) {          // little sparkles and pits
    const x = rng() * size, y = rng() * size, r = 0.4 + rng() * 1.1, b = rng() < 0.5;
    ctx.fillStyle = b ? `rgba(255,255,255,${0.5 + rng() * 0.5})` : `rgba(170,185,205,${0.25 + rng() * 0.3})`;
    wrapDraw(size, x, y, (px, py) => { ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fill(); });
  }
  return toTexture(c);
}

export function rockTexture(size = 512) {
  const P = 6;
  const c = paint(size, (u, v) => {
    const n = fbm(u * P, v * P, 5, 51, P) * 0.5 + 0.5;
    const s = Math.abs(fbm(u * 4, v * 4, 3, 61, 4));
    const g = 95 + n * 70 - (s < 0.04 ? 40 : 0);
    return [g, g * 0.97, g * 0.92];
  });
  return toTexture(c);
}

// smooth skatepark concrete: pale grey, fine speckle, a few darker stains and tyre marks
export function concreteTexture(size = 512) {
  const P = 6;
  const c = paint(size, (u, v) => {
    const n = fbm(u * P * 4, v * P * 4, 3, 71, P * 4) * 0.5 + 0.5;
    const m = fbm(u * 2, v * 2, 3, 72, 2) * 0.5 + 0.5;
    const g = 168 + n * 26 - Math.max(0, m - 0.62) * 70;
    return [g, g * 0.99, g * 0.965];
  });
  const ctx = c.getContext('2d');
  const rng = makeRng(17);
  for (let i = 0; i < 2600; i++) {
    const x = rng() * size, y = rng() * size, g = 120 + rng() * 110;
    ctx.fillStyle = `rgba(${g},${g},${g - 6},${0.35 + rng() * 0.4})`;
    wrapDraw(size, x, y, (px, py) => ctx.fillRect(px, py, 1 + rng() * 1.5, 1 + rng() * 1.5));
  }
  // faint rubber arcs
  ctx.lineWidth = 6;
  for (let i = 0; i < 5; i++) {
    const x = rng() * size, y = rng() * size, r = 60 + rng() * 140, a = rng() * 6.3;
    ctx.strokeStyle = `rgba(40,40,40,${0.05 + rng() * 0.05})`;
    wrapDraw(size, x, y, (px, py) => { ctx.beginPath(); ctx.arc(px, py, r, a, a + 0.8 + rng()); ctx.stroke(); });
  }
  return toTexture(c);
}

// road asphalt: dark, speckled aggregate, the odd patch and crack
export function asphaltTexture(size = 512) {
  const P = 6;
  const c = paint(size, (u, v) => {
    const n = fbm(u * P * 5, v * P * 5, 2, 81, P * 5) * 0.5 + 0.5;
    const m = fbm(u * 2, v * 2, 3, 82, 2) * 0.5 + 0.5;
    const g = 58 + n * 22 + (m - 0.5) * 26;
    return [g, g * 1.0, g * 1.03];
  });
  const ctx = c.getContext('2d');
  const rng = makeRng(23);
  for (let i = 0; i < 9000; i++) {
    const x = rng() * size, y = rng() * size, g = rng() < 0.5 ? 30 + rng() * 30 : 110 + rng() * 70;
    ctx.fillStyle = `rgba(${g},${g},${g},${0.3 + rng() * 0.4})`;
    wrapDraw(size, x, y, (px, py) => ctx.fillRect(px, py, 1 + rng(), 1 + rng()));
  }
  // patches (darker, newer asphalt) and hairline cracks
  for (let i = 0; i < 4; i++) {
    const x = rng() * size, y = rng() * size, w = 30 + rng() * 70, h = 20 + rng() * 50;
    ctx.fillStyle = `rgba(20,20,22,${0.18 + rng() * 0.12})`;
    wrapDraw(size, x, y, (px, py) => ctx.fillRect(px, py, w, h));
  }
  ctx.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    let x = rng() * size, y = rng() * size;
    ctx.strokeStyle = `rgba(18,18,18,${0.35 + rng() * 0.3})`;
    const pts = [[x, y]];
    for (let k = 0; k < 8; k++) { x += (rng() - 0.5) * 30; y += (rng() - 0.5) * 30; pts.push([x, y]); }
    wrapDraw(size, 0, 0, (ox, oy) => { ctx.beginPath(); pts.forEach(([a, b], k) => (k ? ctx.lineTo(a + ox, b + oy) : ctx.moveTo(a + ox, b + oy))); ctx.stroke(); });
  }
  return toTexture(c);
}

export function woodTexture(size = 512) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const rng = makeRng(77);
  const planks = 8, h = size / planks;
  for (let p = 0; p < planks; p++) {
    const base = 120 + rng() * 40;
    ctx.fillStyle = `rgb(${base + 30},${base},${base * 0.62})`;
    ctx.fillRect(0, p * h, size, h);
    for (let i = 0; i < 26; i++) {
      const y = p * h + rng() * h;
      ctx.strokeStyle = `rgba(70,45,20,${0.08 + rng() * 0.15})`;
      ctx.lineWidth = 0.6 + rng() * 1.6;
      ctx.beginPath(); ctx.moveTo(0, y);
      for (let x = 0; x <= size; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * 1.5);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(40,25,10,0.7)';
    ctx.fillRect(0, p * h, size, 2.5);
    ctx.fillStyle = 'rgba(30,30,30,0.8)';
    for (const x of [size * 0.08, size * 0.92]) {
      ctx.beginPath(); ctx.arc(x, p * h + h * 0.3, 2.5, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(x, p * h + h * 0.7, 2.5, 0, 7); ctx.fill();
    }
  }
  return toTexture(c);
}

export function strawTexture(size = 256) {
  const c = paint(size, (u, v) => {
    const n = fbm(u * 8, v * 8, 3, 91, 8) * 0.5 + 0.5;
    return [190 + n * 40, 160 + n * 35, 85 + n * 20];
  });
  const ctx = c.getContext('2d');
  const rng = makeRng(3);
  for (let i = 0; i < 900; i++) {
    const x = rng() * size, y = rng() * size, len = 4 + rng() * 12, dy = (rng() - 0.5) * 2;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(240,215,140,0.6)' : 'rgba(140,105,45,0.5)';
    wrapDraw(size, x, y, (px, py) => { ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + len, py + dy); ctx.stroke(); });
  }
  return toTexture(c);
}

// Grass tuft sprite: an opaque colour map + a separate opaque alpha map
// (avoids dark fringes that transparent canvas pixels cause when mip-mapped).
export function tuftTextures(size = 128) {
  const col = canvas(size), alp = canvas(size);
  const cc = col.getContext('2d'), ac = alp.getContext('2d');
  cc.fillStyle = 'rgb(85,120,45)'; cc.fillRect(0, 0, size, size);
  ac.fillStyle = '#000'; ac.fillRect(0, 0, size, size);
  const rng = makeRng(13);
  for (let i = 0; i < 38; i++) {
    const x = size * (0.15 + rng() * 0.7);
    const top = size * (0.05 + rng() * 0.45);
    const bend = (rng() - 0.5) * size * 0.35;
    const l = rng(), w = 2 + rng() * 2.5;
    const path = (ctx) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, size); ctx.quadraticCurveTo(x + bend * 0.3, (size + top) / 2, x + bend, top); ctx.stroke(); };
    cc.strokeStyle = `rgb(${60 + l * 70},${95 + l * 70},${30 + l * 25})`; path(cc);
    ac.strokeStyle = '#fff'; path(ac);
  }
  return { map: toTexture(col, { repeat: false }), alphaMap: toTexture(alp, { repeat: false, srgb: false }) };
}

export function bannerTexture(text = 'RALLY PARK') {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d9431e'; ctx.fillRect(0, 0, 1024, 128);
  const sq = 16;
  for (const x0 of [0, 1024 - 96]) {
    for (let x = 0; x < 96; x += sq) for (let y = 0; y < 128; y += sq) {
      ctx.fillStyle = ((x + y) / sq) % 2 ? '#111' : '#fff';
      ctx.fillRect(x0 + x, y, sq, sq);
    }
  }
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${text.length > 11 ? 70 : 84}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 512, 68);
  return toTexture(c, { repeat: false });
}
