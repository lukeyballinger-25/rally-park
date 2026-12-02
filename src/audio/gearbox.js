// Simulated engine RPM + automatic sequential gearbox (sound/HUD only — physics drive is separate).

const IDLE = 950, LIMIT = 7700, SHIFT_UP = 7250, SHIFT_DOWN = 3900;
// overall ratio per gear = engine rpm per (m/s) of road speed
const GEARS = [560, 392, 302, 246, 213, 186];
const REVERSE = 520;
const SHIFT_TIME = 0.16;

export class Gearbox {
  constructor() {
    this.gear = 1;          // 1..6, -1 = reverse
    this.rpm = IDLE;
    this.shiftT = 0;        // >0 while a shift is happening
    this.cutT = 0;          // >0 while the rev limiter cuts ignition
    this.load = 0;
  }

  // speed: forward road speed (m/s, negative = reversing); grounded: wheels touching
  update(dt, { speed, throttle, brake, grounded, handbrake }) {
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
    this.shiftT = SHIFT_TIME;
  }
}

export const RPM_LIMIT = LIMIT;
