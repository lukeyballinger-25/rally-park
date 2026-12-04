// Per line: medal times (ms), the fastest believable time (ms) and the cars that clear every gap
// (on lines with big/small splits: the cars that get round cleanly on at least the small side).
// Made by riding every car down every line in the simulator (tools/gaptune.mjs medals):
// gold is just off the fastest clean run, silver +15%, bronze +35%. min is 70% of the fastest
// finish by any car: anything quicker isn't saved (the database rules check it too).
export const MEDALS = {
  green: {
    'Meadow Flow': { medals: [95000, 105000, 123000], min: 63000, cars: ["retro", "drift", "bike", "trophy", "muscle", "rally", "buggy", "monster", "quad"] },
    'Gap Run': { medals: [86500, 95000, 112000], min: 58000, cars: ["retro", "drift", "bike", "trophy", "rally", "muscle", "buggy", "quad"] },
    'Ridge Line': { medals: [99500, 110000, 129000], min: 66000, cars: ["retro", "drift", "bike", "rally", "trophy", "muscle", "buggy"] },
    'The Gauntlet': { medals: [86500, 95000, 112000], min: 57000, cars: ["retro", "drift", "bike", "trophy", "rally", "muscle", "buggy"] },
    'Send It': { medals: [55000, 60000, 71000], min: 36000, cars: ["retro", "trophy", "muscle"] },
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
