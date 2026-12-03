// Every drivable vehicle: physics spec, model builder and sound.
import { RALLY_CAR } from '../carPhysics.js';
import { buildRallyCar } from './rallyCar.js';
import { TROPHY_TRUCK } from './truckSpec.js';
import { buildTrophyTruck } from './trophyTruck.js';
import { RETRO_RALLY } from './retroSpec.js';
import { buildRetroRally } from './retroRally.js';
import { QUAD } from './quadSpec.js';
import { buildQuad } from './quad.js';
import { BUGGY } from './buggySpec.js';
import { buildBuggy } from './buggy.js';
import { MONSTER } from './monsterSpec.js';
import { buildMonsterTruck } from './monsterTruck.js';
import { DRIFT_COUPE } from './driftSpec.js';
import { buildDriftCoupe } from './driftCoupe.js';
import { MUSCLE } from './muscleSpec.js';
import { buildMuscleCar } from './muscleCar.js';
import { DIRT_BIKE } from './dirtBikeSpec.js';
import { buildDirtBike } from './dirtBike.js';

export const VEHICLES = [
  { id: 'rally', name: 'Rally Hatch', spec: RALLY_CAR, build: buildRallyCar, sound: { engine: 'rally4', gearbox: 'rally', volume: 0.85 },
    desc: 'All-rounder. Grippy, quick and easy to drift.', zeroTo100: 4.9, stats: { 'Speed': 7, 'Acceleration': 8, 'Handling': 9, 'Drifting': 7, 'Air control': 6 } },
  { id: 'retro', name: '80s Turbo Rally', spec: RETRO_RALLY, build: buildRetroRally, sound: { engine: 'i5', gearbox: 'retro', volume: 0.9 },
    desc: 'Wild 80s turbo monster. Huge boost, twitchy tail.', zeroTo100: 3.9, stats: { 'Speed': 8, 'Acceleration': 9, 'Handling': 6, 'Drifting': 7, 'Air control': 6 } },
  { id: 'drift', name: 'Drift Coupe', spec: DRIFT_COUPE, build: buildDriftCoupe, sound: { engine: 'i6turbo', gearbox: 'drift', volume: 0.9 },
    desc: 'Built to go sideways. Throttle kicks the tail out.', zeroTo100: 4.4, stats: { 'Speed': 8, 'Acceleration': 7, 'Handling': 6, 'Drifting': 10, 'Air control': 5 } },
  { id: 'muscle', name: 'Muscle Car', spec: MUSCLE, build: buildMuscleCar, sound: { engine: 'v8muscle', gearbox: 'muscle', volume: 1.0 },
    desc: 'Big V8, big slides. Fastest in a straight line.', zeroTo100: 5.7, stats: { 'Speed': 10, 'Acceleration': 7, 'Handling': 4, 'Drifting': 7, 'Air control': 4 } },
  { id: 'quad', name: 'Quad Bike', spec: QUAD, build: buildQuad, sound: { engine: 'single', gearbox: 'quad', volume: 0.85 },
    desc: 'Tiny and light. Flicks around and flies far.', zeroTo100: 7.1, stats: { 'Speed': 4, 'Acceleration': 6, 'Handling': 9, 'Drifting': 6, 'Air control': 9 } },
  { id: 'bike', name: 'Dirt Bike', spec: DIRT_BIKE, build: buildDirtBike, sound: { engine: 'mx', gearbox: 'bike', volume: 0.85 },
    desc: 'Lightest thing here. Leans into turns, rips in the air.', zeroTo100: 5.0, stats: { 'Speed': 8, 'Acceleration': 8, 'Handling': 8, 'Drifting': 6, 'Air control': 10 } },
  { id: 'buggy', name: 'Dune Buggy', spec: BUGGY, build: buildBuggy, sound: { engine: 'boxer4', gearbox: 'buggy', volume: 0.9 },
    desc: 'Bouncy tube-frame buggy. Loves the jump park.', zeroTo100: 5.4, stats: { 'Speed': 6, 'Acceleration': 7, 'Handling': 7, 'Drifting': 7, 'Air control': 8 } },
  { id: 'trophy', name: 'Trophy Truck', spec: TROPHY_TRUCK, build: buildTrophyTruck, sound: { engine: 'v8', gearbox: 'truck', volume: 1.05 },
    desc: 'Desert racer. Soaks up the biggest jumps.', zeroTo100: 5.3, stats: { 'Speed': 8, 'Acceleration': 8, 'Handling': 6, 'Drifting': 5, 'Air control': 10 } },
  { id: 'monster', name: 'Monster Truck', spec: MONSTER, build: buildMonsterTruck, sound: { engine: 'v8blown', gearbox: 'monster', volume: 1.0 },
    desc: 'Giant tyres, four-wheel steer. Drives over anything.', zeroTo100: 8.1, stats: { 'Speed': 5, 'Acceleration': 5, 'Handling': 5, 'Drifting': 4, 'Air control': 8 } },
];

// quick facts for the garage screen
for (const v of VEHICLES) {
  v.facts = {
    top: Math.round((v.spec.engine.topSpeed * 3.6) / 5) * 5,
    zeroTo100: v.zeroTo100.toFixed(1),
    drive: v.spec.rearSteer ? '4WS' : v.spec.driven === 'rwd' ? 'RWD' : 'AWD',
  };
}
