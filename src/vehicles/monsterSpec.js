// Monster truck: giant tyres, huge soft suspension, four-wheel steering, supercharged V8. Drives over anything.
export const MONSTER = {
  driven: 'awd',
  camera: { dist: 11.5, height: 4.2, look: 2.3, bonnet: [0, 2.35, 0.7] },
  mass: 2600,
  half: { x: 1.05, y: 0.35, z: 1.9 },
  boxOffsetY: 0.3,
  cabin: { x: 0.95, y: 0.45, z: 1.6, oy: 1.25, oz: 0.0 },     // the pickup body up top
  comY: -0.35,
  inertiaScale: 1.3,
  wheels: { x: 1.25, zFront: 1.62, zRear: -1.62, y: 0.0, radius: 0.85, rest: 1.0, travel: 0.75 },
  suspension: { stiffness: 10, compression: 2.5, relaxation: 2.1, maxForce: 400000 },
  grip: { front: 1.5, rear: 1.45, side: 1.0, handbrakeRear: 0.5, driftRear: 0.85 },
  engine: { force: 5300, topSpeed: 36, reverseSpeed: 12 },
  brake: 130, handbrake: 22,
  steer: { max: 0.5, highSpeed: 0.22, driftLock: 0.45, rate: 4.0 },
  rearSteer: 0.6,            // rear wheels steer the opposite way for tight turns
  air: { pitch: 2.0, roll: 1.3, yaw: 0.6, damping: 0.9, level: 1.2 },
  turnRate: 1.15,
  antiRoll: 26000,
  slideRecovery: 3.0,
  spinAngle: 1.45,
  driftPush: 3.0,
  driftAssist: 0.9,
  maxYawRate: 2.2,
  downforce: 2.0,
};
