// Daily letters (free-drive map): five letters are hidden round the park and spell today's
// word. Each day has a new word and new hiding spots (the same for everyone, picked from the
// date). Drive through a letter to collect it; get them all for fireworks, a lobby shout-out
// and a day streak. Progress is saved on this device.

import * as THREE from 'three';
import { makeRng } from './noise.js';

const WORDS = ['RALLY', 'DRIFT', 'TURBO', 'NITRO', 'BOOST', 'SKIDS', 'CRASH', 'SPEED', 'GEARS', 'WHEEL',
  'BRAKE', 'RAMPS', 'JUMPS', 'FLIPS', 'SENDS', 'TRUCK', 'MOTOR', 'PEDAL', 'GRIND', 'BOWLS'];
const PICK = { easy: 2, medium: 2, hard: 1 };
const REACH = 4.2;                      // metres from the car to collect a letter

// today, in the player's own time zone
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const dayNum = (key) => Math.round(Date.UTC(...key.split('-').map((v, i) => (i === 1 ? v - 1 : +v))) / 86400000);

export class Letters {
  // hooks: carPos(), audio, toast(text), say(text) (tells the lobby), fireworks(pos)
  constructor(scene, spots, hooks) {
    this.h = hooks;
    this.day = dayKey();
    const n = dayNum(this.day), rng = makeRng(n * 7 + 3);
    this.word = WORDS[((n % WORDS.length) + WORDS.length) % WORDS.length];
    // pick the spots: a couple of easy ones, a couple that need riding something, one big air
    const chosen = [];
    for (const [tier, k] of Object.entries(PICK)) {
      const pool = spots.filter((s) => s.tier === tier);
      for (let i = 0; i < k && pool.length; i++) chosen.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    }
    for (let i = chosen.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [chosen[i], chosen[j]] = [chosen[j], chosen[i]]; }
    let found = [];
    try { found = JSON.parse(localStorage.getItem('rp-word-' + this.day) || '[]'); } catch { /* fresh day */ }
    this.items = [...this.word].map((ch, i) => ({ ch, spot: chosen[i % chosen.length], got: found.includes(i), mesh: null }));
    this.done = this.items.every((it) => it.got);

    // the floating letters
    this.group = new THREE.Group();
    scene.add(this.group);
    for (const it of this.items) {
      it.mesh = letterMesh(it.ch);
      it.mesh.position.set(it.spot.x, it.spot.y, it.spot.z);
      it.mesh.visible = !it.got;
      this.group.add(it.mesh);
    }
    this.t = 0;
    this.el = document.getElementById('letters');
    this.render();
  }

  get streak() {
    try { const s = JSON.parse(localStorage.getItem('rp-word-streak') || 'null'); return s ? s.n : 0; } catch { return 0; }
  }

  save() { localStorage.setItem('rp-word-' + this.day, JSON.stringify(this.items.flatMap((it, i) => (it.got ? [i] : [])))); }

  finish() {
    this.done = true;
    // streak: days in a row with the word found
    let s = null;
    try { s = JSON.parse(localStorage.getItem('rp-word-streak') || 'null'); } catch { /* none */ }
    const yesterday = dayKey(new Date(Date.now() - 86400000));
    const n = !s ? 1 : s.day === this.day ? s.n : s.day === yesterday ? s.n + 1 : 1;
    localStorage.setItem('rp-word-streak', JSON.stringify({ day: this.day, n }));
    this.h.audio?.chime('word');
    this.h.fireworks?.();
    this.h.say?.(`spelled ${this.word}!`);
    this.celebrateUntil = performance.now() + 6000;
  }

  update(dt, pos) {
    this.t += dt;
    for (const [i, it] of this.items.entries()) {
      if (it.got) continue;
      const m = it.mesh;
      m.rotation.y = this.t * 1.6 + i;
      m.position.y = it.spot.y + Math.sin(this.t * 2 + i) * 0.25;
      if (pos && m.position.distanceTo(pos) < REACH) {
        it.got = true; m.visible = false;
        this.save();
        this.h.audio?.chime('letter');
        this.h.sparkle?.(m.position);
        this.flash = performance.now();
        if (this.items.every((x) => x.got)) this.finish();
        this.render();
      }
    }
    if (this.celebrateUntil && performance.now() > this.celebrateUntil) { this.celebrateUntil = 0; this.render(); }
  }

  render() {
    if (!this.el) return;
    const n = this.items.filter((it) => it.got).length, streak = this.streak;
    const tiles = this.items.map((it) => `<span class="${it.got ? 'got' : ''}">${it.got ? it.ch : '?'}</span>`).join('');
    const sub = this.done ? `Today's word found!${streak ? ` · 🔥 ${streak} day${streak === 1 ? '' : 's'}` : ''}` : `Today's word · ${n}/${this.items.length} letters${streak ? ` · 🔥 ${streak}` : ''}`;
    this.el.innerHTML = `<div class="lt-tiles${this.celebrateUntil ? ' party' : ''}">${tiles}</div><div class="lt-sub">${sub}</div>`;
    this.el.classList.add('show');
  }
}

// for the map picker: how today's word is going (works without loading the map)
export function wordStatus() {
  const day = dayKey();
  let found = [], streak = null;
  try { found = JSON.parse(localStorage.getItem('rp-word-' + day) || '[]'); streak = JSON.parse(localStorage.getItem('rp-word-streak') || 'null'); } catch { /* nothing yet */ }
  const yesterday = dayKey(new Date(Date.now() - 86400000));
  const live = streak && (streak.day === day || streak.day === yesterday) ? streak.n : 0;
  return { found: found.length, total: 5, streak: live };
}

// a gold coin with the letter on both faces, plus a soft glow behind it
function letterMesh(ch) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const grd = x.createRadialGradient(64, 54, 10, 64, 64, 62);
  grd.addColorStop(0, '#ffe680'); grd.addColorStop(0.75, '#ffb020'); grd.addColorStop(1, '#c46a00');
  x.fillStyle = grd; x.beginPath(); x.arc(64, 64, 60, 0, 7); x.fill();
  x.lineWidth = 6; x.strokeStyle = '#fff3c0'; x.beginPath(); x.arc(64, 64, 52, 0, 7); x.stroke();
  x.fillStyle = '#3a1c00'; x.font = '900 78px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(ch, 64, 70);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CircleGeometry(1.4, 32), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent: true }));
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffc040, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(6, 6, 1);
  g.add(glow, face);
  return g;
}
let _glow = null;
function glowTex() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), grd = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = grd; x.fillRect(0, 0, 64, 64);
  return (_glow = new THREE.CanvasTexture(c));
}

// fireworks and sparkles: one pool of glowing points with gravity
export class Sparks {
  constructor(scene, max = 1500) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.life = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.75, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: glowTex() }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.queue = [];
  }
  burst(p, count = 120, speed = 14, hue = Math.random()) {
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const k = this.n++ % this.max;
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u), s = speed * (0.6 + Math.random() * 0.4);
      this.pos.set([p.x, p.y, p.z], k * 3);
      this.vel.set([r * Math.cos(a) * s, u * s + 2, r * Math.sin(a) * s], k * 3);
      c.setHSL((hue + Math.random() * 0.08) % 1, 1, 0.6);
      this.col.set([c.r, c.g, c.b], k * 3);
      this.life[k] = 1.4 + Math.random() * 0.8;
    }
  }
  // a show of bursts over a point, spread over a few seconds
  show(p, bursts = 9) {
    for (let i = 0; i < bursts; i++) this.queue.push({ at: performance.now() + i * 380 + Math.random() * 200, x: p.x + (Math.random() - 0.5) * 30, y: p.y + 14 + Math.random() * 12, z: p.z + (Math.random() - 0.5) * 30 });
  }
  update(dt, onPop) {
    const now = performance.now();
    this.queue = this.queue.filter((q) => { if (q.at > now) return true; this.burst(q, 140, 15); onPop?.(); return false; });
    let live = 0;
    for (let k = 0; k < this.max; k++) {
      if (this.life[k] <= 0) continue;
      live++;
      this.life[k] -= dt;
      const i = k * 3;
      this.vel[i + 1] -= 9 * dt;
      this.vel[i] *= 0.985; this.vel[i + 1] *= 0.985; this.vel[i + 2] *= 0.985;
      this.pos[i] += this.vel[i] * dt; this.pos[i + 1] += this.vel[i + 1] * dt; this.pos[i + 2] += this.vel[i + 2] * dt;
      if (this.life[k] <= 0) { this.pos[i + 1] = -1e4; }
      else if (this.life[k] < 0.5) { this.col[i] *= 0.92; this.col[i + 1] *= 0.92; this.col[i + 2] *= 0.92; }
    }
    this.points.visible = live > 0;
    if (live) { this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.color.needsUpdate = true; }
  }
}
