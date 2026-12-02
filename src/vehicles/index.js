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

export const VEHICLES = [
  { id: 'rally', name: 'Rally Hatch', spec: RALLY_CAR, build: buildRallyCar, sound: { engine: 'rally4', gearbox: 'rally', volume: 0.85 } },
  { id: 'retro', name: '80s Turbo Rally', spec: RETRO_RALLY, build: buildRetroRally, sound: { engine: 'i5', gearbox: 'retro', volume: 0.9 } },
  { id: 'quad', name: 'Quad Bike', spec: QUAD, build: buildQuad, sound: { engine: 'single', gearbox: 'quad', volume: 0.85 } },
  { id: 'buggy', name: 'Dune Buggy', spec: BUGGY, build: buildBuggy, sound: { engine: 'boxer4', gearbox: 'buggy', volume: 0.9 } },
  { id: 'trophy', name: 'Trophy Truck', spec: TROPHY_TRUCK, build: buildTrophyTruck, sound: { engine: 'v8', gearbox: 'truck', volume: 1.05 } },
  { id: 'monster', name: 'Monster Truck', spec: MONSTER, build: buildMonsterTruck, sound: { engine: 'v8blown', gearbox: 'monster', volume: 1.0 } },
];
