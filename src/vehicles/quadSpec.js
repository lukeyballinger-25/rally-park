// Sport quad bike: very light, rear-wheel drive, short wheelbase, twitchy and great in the air.
export const QUAD = {
  driven: 'rwd',
  camera: { dist: 5.0, height: 1.9, look: 1.0, bonnet: [0, 1.45, -0.28], pov: true },
  mass: 330,
  half: { x: 0.5, y: 0.22, z: 0.85 },
  boxOffsetY: 0.08,
  cabin: { x: 0.26, y: 0.36, z: 0.3, oy: 0.78, oz: -0.15 },   // the rider
  comY: -0.12,
  inertiaScale: 1.25,
  wheels: { x: 0.5, zFront: 0.62, zRear: -0.58, y: 0.0, radius: 0.28, rest: 0.36, travel: 0.26 },
  suspension: { stiffness: 28, compression: 4.0, relaxation: 3.3, maxForce: 40000 },
  grip: { front: 1.35, rear: 1.25, side: 1.0, handbrakeRear: 0.4, driftRear: 0.8 },
  engine: { force: 820, topSpeed: 32, reverseSpeed: 8 },     // per wheel if AWD (RWD doubles it on the rear)
  brake: 19, handbrake: 6,
  steer: { max: 0.6, highSpeed: 0.3, driftLock: 0.55, rate: 6.5 },
  air: { pitch: 2.6, roll: 2.0, yaw: 1.0, damping: 1.2, level: 1.1 },
  turnRate: 1.8,
  antiRoll: 2600,
  slideRecovery: 3.0,
  spinAngle: 1.4,
  driftPush: 4.0,
  driftAssist: 1.25,
  maxYawRate: 2.2,
  downforce: 0.9,
};
