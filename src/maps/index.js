// All maps. Each entry: build(opts) -> map, env = sky/fog/light colours.
import { buildGreenField } from './greenField.js';
import { buildCanyon, CANYON_ENV } from './canyon.js';
import { buildSnowMountain, SNOW_ENV } from './snow.js';
import { buildPark, PARK_ENV } from './park.js';

export const GREEN_ENV = {
  fog: 0xc2d3e3, sky: { turbidity: 2.2, rayleigh: 2.2 }, hemiSky: 0xcfe3ff, hemiGround: 0x5b5236,
  ground: 0x4d5a34, dust: 0xa88563, sunElevation: 38,
};

export const MAP_DEFS = {
  green: { build: buildGreenField, env: GREEN_ENV },
  canyon: { build: buildCanyon, env: CANYON_ENV },
  snow: { build: buildSnowMountain, env: SNOW_ENV },
  park: { build: buildPark, env: PARK_ENV },
};
