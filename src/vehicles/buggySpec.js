// Dune buggy: light tube-frame, rear engine, big rear tyres, long-travel suspension. Bouncy and great in the air.
export const BUGGY = {
  driven: 'rwd',
  camera: { dist: 6.2, height: 2.2, look: 1.1, bonnet: [0, 1.22, -0.15] },
  mass: 650,
  half: { x: 0.78, y: 0.28, z: 1.55 },
  boxOffsetY: 0.05,
  cabin: { x: 0.72, y: 0.22, z: 0.85, oy: 0.95, oz: -0.25 },   // the roll cage
  comY: -0.15,
  inertiaScale: 1.0,
  wheels: { x: 0.76, xRear: 0.84, zFront: 1.28, zRear: -1.08, y: 0.0, radius: 0.32, radiusRear: 0.38, rest: 0.52, travel: 0.42 },
  suspension: { stiffness: 22, compression: 3.6, relaxation: 3.0, maxForce: 80000 },
  grip: { front: 1.3, rear: 1.3, side: 1.0, handbrakeRear: 0.42, driftRear: 0.78 },
  engine: { force: 1900, topSpeed: 38, reverseSpeed: 11 },   // per wheel if AWD (RWD doubles it on the rear)
  brake: 38, handbrake: 8,
  steer: { max: 0.6, highSpeed: 0.27, driftLock: 0.55, rate: 6.0 },
  air: { pitch: 2.2, roll: 1.6, yaw: 0.8, damping: 1.1, level: 1.1 },
  turnRate: 1.5,
  antiRoll: 5000,
  slideRecovery: 3.0,
  spinAngle: 1.45,
  driftPush: 4.5,
  driftAssist: 1.05,
  maxYawRate: 2.5,
  downforce: 1.5,
};
