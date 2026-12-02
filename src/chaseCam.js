// Chase camera (from behind) and roof camera (sitting on the roof looking down over the bonnet).
import * as THREE from 'three';

let MODES = [];

export class ChaseCamera {
  constructor(camera, heightAt) {
    this.camera = camera;
    this.heightAt = heightAt;
    this.mode = 0;
    this.yaw = 0;
    this.pos = new THREE.Vector3();
    this.first = true;
  }

  // camera distances come from each vehicle's spec
  // box = the car model's size (local space), used to put the roof camera just above it
  setVehicle(cam, box, model) {
    const len = box.max.z - box.min.z, midZ = (box.max.z + box.min.z) / 2;
    MODES = [
      { dist: cam.dist, height: cam.height, look: cam.look },
      roofMode(box, len, midZ, model, cam.pov),
    ];
    this.roofQ = null;
    this.first = true;
  }

  setMode(m) { this.mode = m; this.first = true; }

  snap() { this.first = true; }

  update(dt, carPos, carQuat, vel, speed) {
    const m = MODES[this.mode];
    const cam = this.camera;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(carQuat);

    if (m.roof) {
      // fixed to the car, with a touch of smoothing on the rotation so bumps don't shake you
      const p = new THREE.Vector3(...m.roof).applyQuaternion(carQuat).add(carPos);
      const look = new THREE.Vector3(...m.look).applyQuaternion(carQuat).add(carPos);
      cam.position.copy(p);
      const prev = cam.quaternion.clone();
      cam.lookAt(look);
      if (this.roofQ && !this.first) cam.quaternion.copy(prev.slerp(cam.quaternion, 1 - Math.exp(-dt * 18)));
      this.roofQ = true; this.first = false;
      this.fov(dt, speed, 70);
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

  fov(dt, speed, base = 62) {
    const target = base + Math.min(16, Math.abs(speed) * 0.4);
    this.camera.fov += (target - this.camera.fov) * (1 - Math.exp(-dt * 3));
    this.camera.updateProjectionMatrix();
  }
}

// roof camera: finds the roof by scanning the model's top outline down the middle,
// sits just above the front of the roof and tilts down so the bonnet and nose fill
// the bottom of the screen with the road ahead filling the rest
const _ray = new THREE.Raycaster(), _o = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);
function roofMode(box, len, midZ, model, pov) {
  const h = box.max.y - box.min.y;
  const top = [];                                                     // [z, top height] along the centre
  if (model) {
    model.updateMatrixWorld(true);
    for (let z = box.max.z; z >= box.min.z; z -= 0.05) {
      let y = -Infinity;
      for (const x of [-0.25, 0, 0.25]) {
        _ray.set(_o.set(x, box.max.y + 1, z), _down);
        const hit = _ray.intersectObject(model, true)[0];
        if (hit) y = Math.max(y, hit.point.y);
      }
      top.push([z, y]);
    }
  }
  let roofH = -Infinity;
  for (const [z, y] of top) if (z > midZ - len * 0.3 && z < midZ + len * 0.15) roofH = Math.max(roofH, y);
  if (!isFinite(roofH)) roofH = box.max.y;
  let roofZ = midZ;
  for (const [z, y] of top) if (y >= roofH - 0.08) { roofZ = z; break; }   // frontmost point of the roof
  let noseY = -Infinity;
  for (const [z, y] of top) if (z > box.max.z - len * 0.15 && isFinite(y)) noseY = Math.max(noseY, y);
  if (!isFinite(noseY)) noseY = box.min.y + h * 0.45;
  // vehicles with a rider (quad): sit just over the rider's right shoulder instead
  const cx = pov ? 0.55 : 0, cy = pov ? roofH + 0.45 : roofH + 0.42, cz = pov ? roofZ - 0.9 : roofZ - 0.15;
  const nose = Math.atan2(cy - noseY, box.max.z - cz);               // how far below level the nose is
  const pitch = THREE.MathUtils.clamp(nose - Math.atan(0.55 * Math.tan(THREE.MathUtils.degToRad(35))), 0.1, 0.42);
  return { roof: [cx, cy, cz], look: [cx * 0.5, cy - Math.sin(pitch) * 10, cz + Math.cos(pitch) * 10] };
}

function lerpAngle(a, b, t) {
  let d = b - a;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return a + d * t;
}
