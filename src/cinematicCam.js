// Cinematic camera: like a film crew round the track. It picks a shot, holds it, then cuts
// to a new one: fly-bys from the side, low shots the car blasts past, a tracking camera
// running alongside, a drone hanging behind, and a slow orbit when you stop.
// Shots that get blocked by a hill, or that the car has driven out of, cut straight away.

import * as THREE from 'three';

const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3();
const _t = new THREE.Vector3(), _lead = new THREE.Vector3(), _seen = new THREE.Vector3();

export class CinematicCamera {
  constructor(camera, heightAt, trees = []) {
    this.camera = camera;
    this.heightAt = heightAt;
    // trees go in a 32 m grid so shots can check they aren't looking through (or sitting in) one
    this.grid = new Map();
    for (const t of trees) {
      const k = Math.floor(t.x / 32) + ',' + Math.floor(t.z / 32);
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(t);
    }
    this.shot = null;
    this.look = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.fovNow = 50;
  }

  reset() { this.shot = null; }

  // can the camera see the car? (checks the ground along the way)
  visible(a, b) {
    const n = Math.max(12, Math.ceil(a.distanceTo(b) / 3));
    for (let i = 0; i < n; i++) {
      _v.lerpVectors(a, b, i / n);
      if (i && this.heightAt(_v.x, _v.z) > _v.y - 0.4) return false;
      if (this.inTree(_v)) return false;
    }
    return true;
  }

  // is this point inside a tree's canopy (roughly)?
  inTree(p) {
    const cx = Math.floor(p.x / 32), cz = Math.floor(p.z / 32);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = this.grid.get((cx + i) + ',' + (cz + j));
      if (!list) continue;
      for (const t of list) {
        const sc = t.r / 0.45, dx = p.x - t.x, dz = p.z - t.z, rad = 3.2 * sc;
        if (dx * dx + dz * dz < rad * rad && p.y < this.heightAt(t.x, t.z) + 13 * sc) return true;
      }
    }
    return false;
  }

  pick(car, vel) {
    const hs = Math.hypot(vel.x, vel.z);
    if (hs > 2) _d.set(vel.x / hs, 0, vel.z / hs); else _d.set(0, 0, 1);
    _s.set(_d.z, 0, -_d.x);
    const side = Math.random() < 0.5 ? -1 : 1;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const kinds = hs > 8
      ? [['flyby', 4], ['lowfront', 2], ['track', 2], ['drone', 1.5]]
      : [['orbit', 3], ['drone', 1]];
    for (let attempt = 0; attempt < 8; attempt++) {
      let r = Math.random() * kinds.reduce((t, k) => t + k[1], 0), kind = kinds[0][0];
      for (const [k, w] of kinds) { r -= w; if (r <= 0) { kind = k; break; } }
      const s = { kind, t: 0, side, closest: Infinity };
      if (kind === 'flyby' || kind === 'lowfront') {
        const ahead = THREE.MathUtils.clamp(hs * rnd(1.6, 2.6), 25, 90);
        const off = kind === 'flyby' ? rnd(7, 16) : rnd(2.5, 5);
        s.pos = car.clone().addScaledVector(_d, ahead).addScaledVector(_s, off * side);
        s.pos.y = this.heightAt(s.pos.x, s.pos.z) + (kind === 'flyby' ? rnd(1.6, 4) : rnd(1.0, 1.8));
        s.max = 9;
      } else if (kind === 'track') {
        s.off = _s.clone().multiplyScalar(rnd(9, 15) * side).addScaledVector(_d, rnd(-4, 3)); s.off.y = rnd(1.5, 3.5);
        s.max = rnd(4, 6);
      } else if (kind === 'drone') {
        s.off = _d.clone().multiplyScalar(-rnd(16, 26)).addScaledVector(_s, rnd(4, 10) * side); s.off.y = rnd(9, 15);
        s.max = rnd(4, 7);
      } else {
        s.ang = Math.random() * Math.PI * 2; s.max = 12;
      }
      const p = this.shotPos(s, car, 0);
      if (p.y < this.heightAt(p.x, p.z) + 0.4) continue;
      if (!this.visible(p, _seen.copy(car).setY(car.y + 0.8))) continue;
      this.shot = s;
      this.pos.copy(p);
      this.look.copy(car);
      return;
    }
    // nothing good: a drone shot always works
    this.shot = { kind: 'drone', t: 0, max: 3, off: new THREE.Vector3(-_d.x * 18, 12, -_d.z * 18) };
    this.pos.copy(this.shotPos(this.shot, car, 0));
    this.look.copy(car);
  }

  shotPos(s, car, dt) {
    if (s.pos) return s.pos.clone();
    if (s.kind === 'orbit') {
      s.ang += dt * 0.25;
      const p = car.clone().add(_v.set(Math.cos(s.ang) * 10, 2.6, Math.sin(s.ang) * 10));
      p.y = Math.max(p.y, this.heightAt(p.x, p.z) + 1.2);
      return p;
    }
    const p = car.clone().add(s.off);
    p.y = Math.max(p.y, this.heightAt(p.x, p.z) + 1);
    return p;
  }

  update(dt, car, carQuat, vel) {
    const s = this.shot;
    const target = _t.copy(car); target.y += 0.6;
    let cut = !s;
    if (s) {
      s.t += dt;
      const d = this.pos.distanceTo(target);
      s.closest = Math.min(s.closest, d);
      if (s.t > s.max) cut = true;
      if (s.pos && s.closest < 40 && d > Math.max(60, s.closest * 3)) cut = true;      // the car has gone past
      if (s.pos && s.t > 1.5 && s.closest > 120) cut = true;                           // never came close
      if (s.kind === 'orbit' && Math.hypot(vel.x, vel.z) > 10) cut = true;
      if (s.t > 0.4 && !this.visible(this.pos, target)) cut = true;
    }
    if (cut) this.pick(car, vel);
    const sh = this.shot;
    if (!sh.pos) {
      const want = this.shotPos(sh, car, dt);
      this.pos.lerp(want, 1 - Math.exp(-dt * (sh.kind === 'track' ? 6 : 2.5)));
      this.pos.y = Math.max(this.pos.y, this.heightAt(this.pos.x, this.pos.z) + 0.8);
    }
    // the operator follows the car with a little lag and leads it slightly
    const lead = _lead.copy(vel).multiplyScalar(0.12).add(target);
    if (sh.t === 0 || cut) this.look.copy(lead);
    this.look.lerp(lead, 1 - Math.exp(-dt * 7));
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    // fixed cameras zoom to keep the car a good size in frame
    const dist = this.pos.distanceTo(target);
    const frame = sh.pos ? 5 : sh.kind === 'drone' ? 9 : sh.kind === 'orbit' ? 10 : 7;   // metres of scene across the frame around the car
    const want = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(frame / dist)), 14, 60);
    if (cut) this.fovNow = want;
    this.fovNow += (want - this.fovNow) * (1 - Math.exp(-dt * 3));
    this.camera.fov = this.fovNow;
    this.camera.updateProjectionMatrix();
  }
}
