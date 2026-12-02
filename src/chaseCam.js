// Smooth third-person chase camera. C cycles: far chase → close chase → bonnet.
import * as THREE from 'three';

const MODES = [
  { dist: 7.2, height: 2.5, look: 1.3 },
  { dist: 5.0, height: 1.8, look: 1.1 },
  { bonnet: true },
];

export class ChaseCamera {
  constructor(camera, heightAt) {
    this.camera = camera;
    this.heightAt = heightAt;
    this.mode = 0;
    this.yaw = 0;
    this.pos = new THREE.Vector3();
    this.first = true;
  }

  cycle() { this.mode = (this.mode + 1) % MODES.length; this.first = true; }

  snap() { this.first = true; }

  update(dt, carPos, carQuat, vel, speed) {
    const m = MODES[this.mode];
    const cam = this.camera;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(carQuat);

    if (m.bonnet) {
      const p = new THREE.Vector3(0, 1.05, 0.55).applyQuaternion(carQuat).add(carPos);
      cam.position.copy(p);
      cam.quaternion.copy(carQuat).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
      this.fov(dt, speed);
      return;
    }

    // which way should the camera face? car heading, or travel direction when moving fast/flying
    const carYaw = Math.atan2(fwd.x, fwd.z);
    const hs = Math.hypot(vel.x, vel.z);
    let targetYaw = carYaw;
    if (hs > 4 && speed > -2) {
      const velYaw = Math.atan2(vel.x, vel.z);
      targetYaw = lerpAngle(carYaw, velYaw, Math.min(1, (hs - 4) / 10) * 0.6);
    }
    if (this.first) this.yaw = targetYaw;
    this.yaw = lerpAngle(this.yaw, targetYaw, 1 - Math.exp(-dt * 4.5));

    const back = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const want = carPos.clone().addScaledVector(back, -m.dist);
    want.y = carPos.y + m.height;
    const ground = this.heightAt(want.x, want.z) + 0.8;
    if (want.y < ground) want.y = ground;

    if (this.first) { this.pos.copy(want); this.first = false; }
    const k = 1 - Math.exp(-dt * 10);
    this.pos.x += (want.x - this.pos.x) * k;
    this.pos.z += (want.z - this.pos.z) * k;
    this.pos.y += (want.y - this.pos.y) * (1 - Math.exp(-dt * 5));
    // never let the camera get too far from the car (big jumps)
    const off = this.pos.clone().sub(carPos);
    const maxD = m.dist * 1.6;
    if (off.length() > maxD) this.pos.copy(carPos).addScaledVector(off.normalize(), maxD);

    cam.position.copy(this.pos);
    cam.lookAt(carPos.x, carPos.y + m.look, carPos.z);
    this.fov(dt, speed);
  }

  fov(dt, speed) {
    const target = 62 + Math.min(16, Math.abs(speed) * 0.4);
    this.camera.fov += (target - this.camera.fov) * (1 - Math.exp(-dt * 3));
    this.camera.updateProjectionMatrix();
  }
}

function lerpAngle(a, b, t) {
  let d = b - a;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return a + d * t;
}
