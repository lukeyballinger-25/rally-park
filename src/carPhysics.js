// Car physics on top of Rapier's ray-cast vehicle, plus arcade helpers:
// low centre of mass, anti-roll, speed-sensitive steering, air control and auto-levelling.
// Car local axes: +z forward, +y up, +x left.

export const RALLY_CAR = {
  mass: 1150,
  half: { x: 0.88, y: 0.32, z: 1.95 },     // chassis box half-size (m)
  boxOffsetY: 0.25,                         // box sits above the body origin
  comY: -0.2,                               // centre of mass offset (below origin = more stable)
  wheels: { x: 0.80, zFront: 1.28, zRear: -1.22, y: 0.0, radius: 0.36, rest: 0.42, travel: 0.32 },
  suspension: { stiffness: 30, compression: 4.4, relaxation: 3.6, maxForce: 100000 },
  grip: { front: 1.3, rear: 1.35, side: 1.0, handbrakeRear: 0.7 },
  engine: { force: 2300, topSpeed: 38, reverseSpeed: 12 },   // force per wheel (AWD), m/s
  brake: 60, handbrake: 12,
  steer: { max: 0.55, highSpeed: 0.14, rate: 3.2 },          // radians, radians at top speed, per second
  air: { pitch: 4.0, roll: 3.0, yaw: 2.0, damping: 1.2, level: 1.4 },
  antiRoll: 8000,
  slideRecovery: 3.5,                                        // pulls the nose back toward where the car is going
  maxYawRate: 1.9,                                           // rad/s, stops easy spin-outs
  downforce: 4.5,                                            // N per (m/s)^2
};

export class CarPhysics {
  constructor(RAPIER, world, spawn, spec = RALLY_CAR) {
    this.R = RAPIER;
    this.world = world;
    this.spec = spec;
    const s = spec;

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, spawn.y, spawn.z)
      .setRotation(yawQuat(spawn.heading))
      .setCanSleep(false)
      .setCcdEnabled(true)
      .setAngularDamping(0.25)
      .setLinearDamping(0.02);
    this.body = world.createRigidBody(bodyDesc);

    const { x: hx, y: hy, z: hz } = s.half;
    const k = 1.25; // a bit more inertia than a plain box = calmer
    const inertia = {
      x: (s.mass / 12) * ((2 * hy) ** 2 + (2 * hz) ** 2) * k,
      y: (s.mass / 12) * ((2 * hx) ** 2 + (2 * hz) ** 2) * k,
      z: (s.mass / 12) * ((2 * hx) ** 2 + (2 * hy) ** 2) * k,
    };
    const colDesc = RAPIER.ColliderDesc.roundCuboid(hx - 0.1, hy - 0.1, hz - 0.1, 0.1)
      .setTranslation(0, s.boxOffsetY, 0)
      .setMassProperties(s.mass, { x: 0, y: s.comY - s.boxOffsetY, z: -0.05 }, inertia, { w: 1, x: 0, y: 0, z: 0 })
      .setFriction(0.4)
      .setRestitution(0.05);
    this.collider = world.createCollider(colDesc, this.body);

    const v = world.createVehicleController(this.body);
    v.indexUpAxis = 1;
    v.setIndexForwardAxis = 2;
    const w = s.wheels;
    this.wheelPos = [
      { x: w.x, y: w.y, z: w.zFront, front: true },   // front left
      { x: -w.x, y: w.y, z: w.zFront, front: true },  // front right
      { x: w.x, y: w.y, z: w.zRear, front: false },   // rear left
      { x: -w.x, y: w.y, z: w.zRear, front: false },  // rear right
    ];
    this.wheelPos.forEach((p, i) => {
      v.addWheel({ x: p.x, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, w.rest, w.radius);
      v.setWheelSuspensionStiffness(i, s.suspension.stiffness);
      v.setWheelSuspensionCompression(i, s.suspension.compression);
      v.setWheelSuspensionRelaxation(i, s.suspension.relaxation);
      v.setWheelMaxSuspensionTravel(i, w.travel);
      v.setWheelMaxSuspensionForce(i, s.suspension.maxForce);
      v.setWheelFrictionSlip(i, p.front ? s.grip.front : s.grip.rear);
      v.setWheelSideFrictionStiffness(i, s.grip.side);
    });
    this.vehicle = v;

    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: false, pitch: 0, roll: 0 };
    this.steerAngle = 0;
    this.grounded = 0;     // number of wheels touching
    this.airTime = 0;
    this.upsideDownTime = 0;
  }

  get speed() { return this.vehicle.currentVehicleSpeed(); }   // m/s, signed (forward +)

  // Call once per fixed physics step, before world.step().
  step(dt) {
    const s = this.spec, v = this.vehicle, b = this.body, inp = this.input;
    const speed = this.speed, aspeed = Math.abs(speed);
    const q = b.rotation();
    const up = rotate(q, { x: 0, y: 1, z: 0 });
    const fwd = rotate(q, { x: 0, y: 0, z: 1 });
    const left = rotate(q, { x: 1, y: 0, z: 0 });

    // --- steering: smooth, and less lock at speed
    const maxSteer = s.steer.max + (s.steer.highSpeed - s.steer.max) * Math.min(1, aspeed / s.engine.topSpeed);
    const target = inp.steer * maxSteer;
    const rate = s.steer.rate * (inp.steer === 0 ? 1.6 : 1);
    this.steerAngle += clamp(target - this.steerAngle, -rate * dt, rate * dt);
    v.setWheelSteering(0, this.steerAngle);
    v.setWheelSteering(1, this.steerAngle);

    // --- throttle / brake / reverse
    let engine = 0, brake = 0;
    if (inp.throttle > 0) {
      if (speed < -1) brake = s.brake;
      else engine = s.engine.force * inp.throttle * Math.max(0, 1 - (speed / s.engine.topSpeed) ** 2);
    }
    if (inp.brake > 0) {
      if (speed > 1) brake = s.brake * inp.brake;
      else engine = -s.engine.force * 0.7 * inp.brake * Math.max(0, 1 - (-speed / s.engine.reverseSpeed) ** 2);
    }
    if (inp.throttle === 0 && inp.brake === 0) brake = 1.2;  // gentle rolling resistance
    for (let i = 0; i < 4; i++) {
      v.setWheelEngineForce(i, engine);
      v.setWheelBrake(i, brake);
    }
    // handbrake: lock + loosen the rear for slides
    const hb = inp.handbrake;
    for (const i of [2, 3]) {
      v.setWheelFrictionSlip(i, hb ? s.grip.handbrakeRear : s.grip.rear);
      if (hb) v.setWheelBrake(i, s.handbrake);
    }

    v.updateVehicle(dt);

    let contacts = 0;
    for (let i = 0; i < 4; i++) if (v.wheelIsInContact(i)) contacts++;
    this.grounded = contacts;
    this.airTime = contacts === 0 ? this.airTime + dt : 0;

    const av = b.angvel();
    if (contacts >= 2) {
      // anti-roll: resist rolling over in hard corners
      const roll = left.y;                       // >0 means left side up
      const torque = scale(fwd, -roll * s.antiRoll);
      b.applyTorqueImpulse(scale(torque, dt), true);
      // speed-based downforce keeps it planted
      const df = s.downforce * speed * speed;
      b.applyImpulse(scale(up, -df * dt), true);
      // slide recovery: if sliding sideways (and not on the handbrake), ease the nose toward the direction of travel
      const lv = b.linvel();
      const hs = Math.hypot(lv.x, lv.z);
      if (hs > 5 && !hb) {
        let diff = Math.atan2(lv.x, lv.z) - Math.atan2(fwd.x, fwd.z);
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        if (Math.abs(diff) > 0.3 && Math.abs(diff) < 2.4) {
          const k = s.slideRecovery * (Math.abs(diff) - 0.3) * Math.sign(diff) * Math.min(1, hs / 15);
          av.y += k * dt;
          b.setAngvel(av, true);
        }
      }
      // spin-out assist: softly cap how fast the car can rotate on the ground
      if (Math.abs(av.y) > s.maxYawRate) {
        const ny = Math.sign(av.y) * (s.maxYawRate + (Math.abs(av.y) - s.maxYawRate) * 0.85);
        b.setAngvel({ x: av.x, y: ny, z: av.z }, true);
      }
    } else if (contacts === 0 && this.airTime > 0.12) {
      // air control (pitch with throttle/brake keys, roll with steer) + gentle auto-level
      const want = add(add(scale(left, inp.pitch * s.air.pitch), scale(fwd, -inp.roll * s.air.roll)), scale(up, inp.roll * s.air.yaw * 0.3));
      const lvl = cross(up, { x: 0, y: 1, z: 0 });     // axis that rotates up toward world up
      const lvlAmt = inp.pitch === 0 && inp.roll === 0 ? s.air.level : s.air.level * 0.3;
      const dv = {
        x: (want.x + lvl.x * lvlAmt - av.x * s.air.damping) * dt,
        y: (want.y + lvl.y * lvlAmt - av.y * s.air.damping) * dt,
        z: (want.z + lvl.z * lvlAmt - av.z * s.air.damping) * dt,
      };
      b.setAngvel({ x: av.x + dv.x, y: av.y + dv.y, z: av.z + dv.z }, true);
    }

    // track how long we've been stuck upside down
    if (up.y < 0.3 && aspeed < 3) this.upsideDownTime += dt; else this.upsideDownTime = 0;
  }

  reset(pos, yaw) {
    this.body.setTranslation(pos, true);
    this.body.setRotation(yawQuat(yaw), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steerAngle = 0;
  }

  yaw() {
    const f = rotate(this.body.rotation(), { x: 0, y: 0, z: 1 });
    return Math.atan2(f.x, f.z);
  }
}

// ---------------------------------------------------------------- small vector helpers
export function yawQuat(yaw) { return { w: Math.cos(yaw / 2), x: 0, y: Math.sin(yaw / 2), z: 0 }; }
export function rotate(q, v) {
  const { x, y, z, w } = q;
  const ix = w * v.x + y * v.z - z * v.y, iy = w * v.y + z * v.x - x * v.z;
  const iz = w * v.z + x * v.y - y * v.x, iw = -x * v.x - y * v.y - z * v.z;
  return {
    x: ix * w + iw * -x + iy * -z - iz * -y,
    y: iy * w + iw * -y + iz * -x - ix * -z,
    z: iz * w + iw * -z + ix * -y - iy * -x,
  };
}
const scale = (v, k) => ({ x: v.x * k, y: v.y * k, z: v.z * k });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
