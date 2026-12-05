// Per line: medal times (ms), the fastest believable time (ms) and the cars that clear every gap.
// Made by riding every car down every line in the simulator (tools/gaptune.mjs medals):
// gold is just off the fastest clean run, silver +15%, bronze +35%. min is 70% of the fastest
// finish by any car: anything quicker isn't saved (the database rules check it too).
export const MEDALS = {
  green: {
    'Meadow Flow': { medals: [94000, 104000, 122000], min: 63000, cars: ["retro", "drift", "bike", "trophy", "muscle", "rally", "buggy", "monster", "quad"] },
    'Gap Run': { medals: [85500, 94000, 111000], min: 57000, cars: ["retro", "drift", "bike", "trophy", "muscle", "buggy", "rally"] },
    'Ridge Line': { medals: [97500, 107000, 126000], min: 65000, cars: ["drift", "retro", "bike", "rally", "trophy", "muscle"] },
    'The Gauntlet': { medals: [82000, 90000, 106000], min: 54000, cars: ["retro", "drift", "rally", "trophy"] },
    'Send It': { medals: [48000, 53000, 62000], min: 31000, cars: ["drift", "bike", "retro", "rally", "trophy"] },
  },
  canyon: {
    'Hop Line': { medals: [67000, 74000, 86000], min: 44000, cars: ["retro", "drift", "bike", "rally", "trophy", "buggy", "muscle", "monster", "quad"] },
    'Canyon Gap': { medals: [79500, 88000, 103000], min: 53000, cars: ["retro", "drift", "bike", "rally", "trophy"] },
    'Mega Canyon': { medals: [66500, 73000, 86000], min: 44000, cars: ["retro", "drift", "muscle", "trophy"] },
    'Double Cross': { medals: [94500, 104000, 122000], min: 63000, cars: ["retro", "drift", "trophy", "muscle"] },
    'Canyon Floor': { medals: [58500, 65000, 76000], min: 39000, cars: ["retro", "trophy", "drift", "muscle", "rally", "buggy", "bike", "monster", "quad"] },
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
