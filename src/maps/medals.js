// Per line: medal times (ms), the fastest believable time (ms) and the cars that clear every gap.
// Made by riding every car down every line in the simulator (tools/gaptune.mjs medals):
// gold is just off the fastest clean run, silver +15%, bronze +35%. min is 70% of the fastest
// finish by any car: anything quicker isn't saved (the database rules check it too).
export const MEDALS = {
  green: {
    'Meadow Flow': { medals: [57000, 63000, 74000], min: 38000, cars: ["retro", "drift", "trophy", "bike", "rally", "muscle", "buggy", "monster", "quad"] },
    'Gap Run': { medals: [64500, 72000, 84000], min: 43000, cars: ["drift", "muscle", "trophy", "bike", "rally"] },
    'Ridge Line': { medals: [69500, 77000, 90000], min: 46000, cars: ["retro", "drift", "muscle", "trophy"] },
    'The Gauntlet': { medals: [58000, 64000, 75000], min: 38000, cars: ["retro", "drift", "muscle", "trophy"] },
    'Send It': { medals: [53000, 59000, 69000], min: 35000, cars: ["retro", "muscle"] },
  },
  canyon: {
    'Hop Line': { medals: [40000, 45000, 52000], min: 26000, cars: ["retro", "drift", "trophy", "muscle", "rally", "bike", "buggy", "monster"] },
    'Canyon Gap': { medals: [37500, 42000, 49000], min: 24000, cars: ["retro", "drift", "muscle", "trophy", "rally", "bike"] },
    'Mega Canyon': { medals: [45500, 51000, 59000], min: 30000, cars: ["retro", "muscle"] },
    'Double Cross': { medals: [57500, 64000, 75000], min: 38000, cars: ["retro", "drift", "muscle", "trophy"] },
    'Canyon Floor': { medals: [61500, 68000, 80000], min: 41000, cars: ["retro", "trophy", "drift", "muscle", "bike", "rally", "buggy", "monster", "quad"] },
  },
  snow: {
    'Valley Flow': { medals: [57500, 64000, 75000], min: 38000, cars: ["drift", "trophy", "retro", "bike", "rally", "muscle", "buggy", "monster", "quad"] },
    'Forest Run': { medals: [45500, 51000, 59000], min: 30000, cars: ["retro", "drift", "trophy", "muscle", "bike", "rally", "buggy"] },
    'Glacier Gap': { medals: [50000, 55000, 65000], min: 33000, cars: ["retro", "drift", "muscle", "trophy", "bike", "rally"] },
    'Avalanche': { medals: [33000, 37000, 43000], min: 22000, cars: ["retro", "muscle", "drift", "trophy"] },
    'Big Mountain': { medals: [44500, 49000, 58000], min: 29000, cars: ["muscle"] },
  },
  freeway: {
    'Express Lane': { medals: [56000, 62000, 73000], min: 37000, cars: ["retro", "trophy", "drift", "muscle", "rally", "bike", "buggy", "monster", "quad"] },
    'Missing Span': { medals: [55000, 61000, 72000], min: 37000, cars: ["retro", "trophy", "muscle", "drift", "rally", "bike", "buggy"] },
    'Overpass': { medals: [55000, 61000, 72000], min: 36000, cars: ["retro", "muscle", "drift", "trophy", "rally", "bike"] },
    'Flyover': { medals: [55000, 61000, 72000], min: 36000, cars: ["retro", "muscle", "drift", "trophy"] },
    'Dead End': { medals: [54500, 60000, 71000], min: 36000, cars: ["retro", "muscle"] },
  },
};
