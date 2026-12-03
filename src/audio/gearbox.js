// Simulated engine RPM + automatic sequential gearbox (sound/HUD only — physics drive is separate).

// Gearbox presets. gears = engine rpm per (m/s) of road speed in each gear.
export const GEARBOX_PRESETS = {
  rally: { idle: 950, limit: 7700, up: 7250, down: 3900, gears: [560, 392, 302, 246, 213, 186], reverse: 520, shiftTime: 0.16 },
  retro: { idle: 1000, limit: 7600, up: 7200, down: 4000, gears: [520, 350, 262, 205, 168], reverse: 480, shiftTime: 0.18 },
  quad: { idle: 1700, limit: 10500, up: 10000, down: 6200, gears: [1120, 760, 560, 430, 345], reverse: 950, shiftTime: 0.11 },
  bike: { idle: 1900, limit: 12500, up: 11800, down: 7600, gears: [1260, 860, 650, 510, 420], reverse: 1000, shiftTime: 0.08 },
  buggy: { idle: 900, limit: 7000, up: 6600, down: 3600, gears: [470, 300, 220, 175], reverse: 450, shiftTime: 0.15 },
  monster: { idle: 900, limit: 6800, up: 6400, down: 3300, gears: [320, 180], reverse: 320, shiftTime: 0.32 },
  drift: { idle: 900, limit: 7600, up: 7200, down: 4200, gears: [540, 380, 290, 230, 192, 164], reverse: 500, shiftTime: 0.15 },
  muscle: { idle: 800, limit: 6500, up: 6200, down: 3200, gears: [390, 260, 180, 129], reverse: 380, shiftTime: 0.2 },
  truck: { idle: 750, limit: 6400, up: 6000, down: 3000, gears: [330, 215, 162, 132], reverse: 300, shiftTime: 0.28 },
};

export class Gearbox {
  constructor(cfg = GEARBOX_PRESETS.rally) {
    this.c = cfg;
    this.gear = 1;          // 1..6, -1 = reverse
    this.rpm = cfg.idle;
    this.shiftT = 0;        // >0 while a shift is happening
    this.cutT = 0;          // >0 while the rev limiter cuts ignition
    this.load = 0;
  }

  // speed: forward road speed (m/s, negative = reversing); grounded: wheels touching
  update(dt, { speed, throttle, brake, grounded, handbrake }) {
    const { idle: IDLE, limit: LIMIT, up: SHIFT_UP, down: SHIFT_DOWN, gears: GEARS, reverse: REVERSE } = this.c;
    const v = Math.abs(speed);
    const wantPower = speed < -0.5 ? brake : throttle;      // S drives the car backwards
    if (this.shiftT > 0) this.shiftT -= dt;
    if (this.cutT > 0) this.cutT -= dt;

    // pick a gear
    if (speed < -0.5 && brake > 0) this.gear = -1;
    else if (this.gear === -1 && (throttle > 0 || speed > 0.5)) this.gear = 1;
    if (this.gear > 0 && grounded && this.shiftT <= 0) {
      const r = v * GEARS[this.gear - 1];
      if (r > SHIFT_UP && this.gear < GEARS.length && wantPower > 0) this.shift(+1);
      else if (this.gear > 1 && r < SHIFT_DOWN + (wantPower > 0 ? 900 : 0) && v * GEARS[this.gear - 2] < SHIFT_UP - 700) this.shift(-1);
    }

    // target rpm: from wheel speed when driving, free-revving when in the air / sliding / launching
    const ratio = this.gear === -1 ? REVERSE : GEARS[this.gear - 1];
    let target = v * ratio;
    const free = !grounded || handbrake;
    if (free) {
      target = Math.max(target, IDLE + wantPower * (grounded ? 4200 : LIMIT));
    } else if (v < 8 && wantPower > 0) {
      // launching: clutch slips, so revs sit high and blend into the wheel speed
      target = Math.max(target, IDLE + wantPower * 3500 + (v * ratio - IDLE - wantPower * 3500) * (v / 8));
    }
    target = Math.max(IDLE, target);
    if (this.shiftT > 0) target *= 0.92;

    // rpm can't change instantly: engine inertia
    const up = free ? 9000 : 16000, down = free ? 5500 : 16000;
    const d = target - this.rpm;
    this.rpm += Math.max(-down * dt, Math.min(up * dt, d));

    // rev limiter bounce
    if (this.rpm >= LIMIT && wantPower > 0) { this.cutT = 0.07; this.rpm = LIMIT - 250; }
    this.rpm = Math.min(this.rpm, LIMIT);

    const cut = this.shiftT > 0 || this.cutT > 0;
    const wantLoad = cut ? 0 : wantPower;
    this.load += (wantLoad - this.load) * Math.min(1, dt * 14);
    return { rpm: this.rpm, load: this.load, cut: cut ? 1 : 0, gear: this.gear };
  }

  shift(dir) {
    this.gear += dir;
    this.shiftT = this.c.shiftTime;
  }
}

