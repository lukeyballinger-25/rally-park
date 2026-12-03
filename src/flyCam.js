// Free-fly camera for previewing maps: click to capture the mouse, WASD to move.
import * as THREE from 'three';

export class FlyCamera {
  constructor(camera, dom, heightAt) {
    this.camera = camera;
    this.heightAt = heightAt;
    this.yaw = 0;
    this.pitch = 0;
    this.keys = new Set();
    this.vel = new THREE.Vector3();

    this.active = false;   // only grab the mouse while the fly camera is in use
    dom.addEventListener('click', () => { if (this.active) dom.requestPointerLock?.(); });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== dom) return;
      this.yaw -= e.movementX * 0.0022;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0022, -1.5, 1.5);
    });
    addEventListener('keydown', (e) => this.keys.add(e.code));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  setView(pos, look) {
    this.camera.position.copy(pos);
    const d = look.clone().sub(pos).normalize();
    this.yaw = Math.atan2(-d.x, -d.z);
    this.pitch = Math.asin(d.y);
    this.vel.set(0, 0, 0);
  }

  update(dt) {
    const k = this.keys;
    const cam = this.camera;
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const want = new THREE.Vector3();
    if (k.has('KeyW') || k.has('ArrowUp')) want.add(fwd);
    if (k.has('KeyS') || k.has('ArrowDown')) want.sub(fwd);
    if (k.has('KeyD') || k.has('ArrowRight')) want.add(right);
    if (k.has('KeyA') || k.has('ArrowLeft')) want.sub(right);
    if (k.has('Space')) want.y += 1;
    if (k.has('KeyC') || k.has('ControlLeft')) want.y -= 1;
    const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? 60 : 18;
    if (want.lengthSq() > 0) want.normalize().multiplyScalar(speed);

    this.vel.lerp(want, 1 - Math.exp(-dt * 6));
    cam.position.addScaledVector(this.vel, dt);
    const ground = this.heightAt(cam.position.x, cam.position.z) + 1.2;
    if (cam.position.y < ground) cam.position.y = ground;
  }
}
