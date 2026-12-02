// Drift coupe: rear-wheel drive, loose rear end, throttle steps the tail out, drifts are easy to hold.
export const DRIFT_COUPE = {
  driven: 'rwd',
  powerOversteer: true,        // full throttle + steering can kick the rear out without the handbrake
  camera: { dist: 7.0, height: 2.2, look: 1.1, bonnet: [0, 0.55, 0.6] },
  mass: 1250,
  half: { x: 0.9, y: 0.27, z: 2.15 },
  boxOffsetY: -0.02,
  cabin: { x: 0.65, y: 0.18, z: 0.95, oy: 0.44, oz: -0.3 },
  comY: -0.22,
  inertiaScale: 1.0,
  wheels: { x: 0.82, zFront: 1.35, zRear: -1.25, y: 0.0, radius: 0.33, rest: 0.32, travel: 0.2 },
  suspension: { stiffness: 40, compression: 5.0, relaxation: 4.2, maxForce: 120000 },
  grip: { front: 1.45, rear: 1.22, side: 1.0, handbrakeRear: 0.35, driftRear: 0.66 },
  engine: { force: 4300, topSpeed: 44, reverseSpeed: 13 },   // per wheel if AWD (RWD doubles it on the rear)
  brake: 70, handbrake: 12,
  steer: { max: 0.68, highSpeed: 0.3, driftLock: 0.68, rate: 6.5 },
  air: { pitch: 1.9, roll: 1.4, yaw: 0.8, damping: 1.0, level: 1.0 },
  turnRate: 1.5,
  gripAssist: 1.3,             // weaker than the other cars so slides can build
  antiRoll: 9000,
  slideRecovery: 2.4,
  spinAngle: 1.5,
  driftPush: 8.0,
  driftAssist: 1.3,
  maxYawRate: 2.6,
  downforce: 3.5,
};
