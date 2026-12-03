// Dirt bike: the lightest thing in the game. Rear-wheel drive, long-travel suspension, huge air control.
// Physically it rides on four wheels set close together (two per axle) and the rider holds it upright;
// the lean into corners is drawn, not simulated, so it can't fall over on its own.
export const DIRT_BIKE = {
  driven: 'rwd',
  bike: { rollDamp: 700 },                 // extra damping on rocking side to side (with antiRoll below)
  camera: { dist: 5.0, height: 1.9, look: 1.05, bonnet: [0, 1.32, -0.05], pov: { x: 0.42, up: 0.55, back: 1.5 } },
  mass: 240,                               // bike + rider
  half: { x: 0.3, y: 0.24, z: 0.98 },
  boxOffsetY: 0.12,
  cabin: { x: 0.24, y: 0.4, z: 0.32, oy: 0.95, oz: -0.14 },    // the rider
  comY: -0.16,
  inertiaScale: 1.2,
  wheels: { x: 0.3, zFront: 0.74, zRear: -0.7, y: 0.0, radius: 0.36, rest: 0.42, travel: 0.34 },
  suspension: { stiffness: 24, compression: 3.6, relaxation: 3.0, maxForce: 30000 },
  grip: { front: 1.3, rear: 1.2, side: 1.0, handbrakeRear: 0.38, driftRear: 0.76 },
  engine: { force: 760, topSpeed: 40.5, reverseSpeed: 7 },     // per wheel (RWD doubles it on the rear)
  brake: 15, handbrake: 5,
  steer: { max: 0.5, highSpeed: 0.22, driftLock: 0.5, rate: 6.5 },
  air: { pitch: 2.9, roll: 2.3, yaw: 1.1, damping: 1.2, level: 1.1 },
  turnRate: 1.9,
  antiRoll: 22000,
  slideRecovery: 3.0,
  spinAngle: 1.4,
  driftPush: 4.0,
  driftAssist: 1.2,
  maxYawRate: 2.4,
  downforce: 0.8,
};
