// Every drivable vehicle: physics spec, model builder and sound.
import { RALLY_CAR } from '../carPhysics.js';
import { buildRallyCar } from './rallyCar.js';
import { TROPHY_TRUCK } from './truckSpec.js';
import { buildTrophyTruck } from './trophyTruck.js';

export const VEHICLES = [
  { id: 'rally', name: 'Rally Hatch', spec: RALLY_CAR, build: buildRallyCar, sound: { engine: 'rally4', gearbox: 'rally', volume: 0.85 } },
  { id: 'trophy', name: 'Trophy Truck', spec: TROPHY_TRUCK, build: buildTrophyTruck, sound: { engine: 'v8', gearbox: 'truck', volume: 1.05 } },
];
