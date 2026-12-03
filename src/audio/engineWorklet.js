// Engine sound synthesiser — a physically-inspired 4-cylinder turbo rally engine.
//
// How it works (per audio sample):
//   1. A crankshaft turns at `rpm`. Each cylinder fires every 2 revolutions (4-stroke),
//      so a 4-cylinder makes 2 exhaust pulses per revolution.
//   2. Each firing creates a short pressure pulse. Pulses vary slightly cylinder to cylinder
//      and firing to firing — that irregularity is what makes it sound like a real engine.
//   3. The pulses travel through an exhaust model: header pipe (feedback delay = pipe resonance),
//      a muffler (resonant body filters + tone low-pass that opens up with throttle) and a tail pipe.
//   4. On top: intake roar, turbo whistle, blow-off valve, overrun pops/crackles and gearbox whine.
//
// The DSP class is plain JS so it can also be rendered offline (for testing) outside the browser.

const TAU = Math.PI * 2;

export class Biquad {
  constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0; }
  set(type, f, q, sr) {
    const w = TAU * Math.min(f, sr * 0.45) / sr, c = Math.cos(w), s = Math.sin(w), a = s / (2 * q);
    let b0, b1, b2;
    const a0 = 1 + a, a1 = -2 * c, a2 = 1 - a;
    if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
    else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
    else { b0 = a; b1 = 0; b2 = -a; } // band-pass (0 dB peak)
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

// feedback delay line = a pipe with reflections at the far end
class Pipe {
  constructor(sr, seconds, feedback, damp) {
    this.buf = new Float32Array(Math.ceil(sr * 0.05));
    this.len = Math.max(2, Math.round(sr * seconds));
    this.i = 0; this.fb = feedback; this.damp = damp; this.lp = 0;
  }
  run(x) {
    const n = this.buf.length;
    const d = this.buf[(this.i - this.len + n) % n];
    this.lp += (d - this.lp) * this.damp;          // high frequencies die out faster in the pipe
    const y = x + this.fb * this.lp;
    this.buf[this.i] = y;
    this.i = (this.i + 1) % n;
    return y;
  }
}

// Engine presets: cylinder count, per-cylinder strength (uneven = burble), exhaust + body resonances.
export const ENGINE_PRESETS = {
  rally4: { cyl: 4, amps: [1.0, 0.9, 1.07, 0.95], header: 0.0042, bodyHz: 105, body2Hz: 370, turbo: true, pops: 1, pulseWidth: 0.3, gain: 1 },
  i5: { cyl: 5, amps: [1.0, 0.84, 1.1, 0.9, 1.02], header: 0.0047, bodyHz: 96, body2Hz: 330, turbo: true, pops: 2.4, pulseWidth: 0.27, gain: 1.1 },
  single: { cyl: 1, amps: [1.0], header: 0.0021, bodyHz: 150, body2Hz: 520, turbo: false, pops: 1.6, pulseWidth: 0.24, gain: 1.35 },
  mx: { cyl: 1, amps: [1.0], header: 0.0016, bodyHz: 190, body2Hz: 680, turbo: false, pops: 2.2, pulseWidth: 0.19, gain: 1.3 },
  boxer4: { cyl: 4, amps: [1.0, 0.78, 1.06, 0.84], header: 0.0034, bodyHz: 118, body2Hz: 430, turbo: false, pops: 1.3, pulseWidth: 0.26, gain: 1.25 },
  v8blown: { cyl: 8, amps: [1.0, 0.68, 1.15, 0.8, 0.95, 1.12, 0.66, 1.06], header: 0.0072, bodyHz: 66, body2Hz: 230, turbo: true, pops: 1.6, pulseWidth: 0.2, gain: 1.45 },
  i6turbo: { cyl: 6, amps: [1.0, 0.95, 1.03, 0.97, 1.0, 0.96], header: 0.0045, bodyHz: 100, body2Hz: 360, turbo: true, pops: 1.8, pulseWidth: 0.28, gain: 1.15 },
  v8muscle: { cyl: 8, amps: [1.0, 0.7, 1.13, 0.82, 0.96, 1.1, 0.68, 1.04], header: 0.0058, bodyHz: 72, body2Hz: 250, turbo: false, pops: 1.2, pulseWidth: 0.21, gain: 1.4 },
  v8: { cyl: 8, amps: [1.0, 0.72, 1.12, 0.84, 0.95, 1.1, 0.7, 1.05], header: 0.0062, bodyHz: 78, body2Hz: 260, turbo: false, pops: 0.5, pulseWidth: 0.22, gain: 1.25 },
};

export class EngineDSP {
  constructor(sr, seed = 12345, preset = ENGINE_PRESETS.rally4) {
    this.P = preset;
    this.sr = sr;
    this.dt = 1 / sr;
    this.seed = seed >>> 0;
    this.phase = 0;            // crank revolutions within the 2-rev cycle
    this.fireIdx = preset.cyl > 1 ? 1 : 0;
    this.rpm = 900;
    this.load = 0;             // 0 = off throttle, 1 = full throttle
    this.prevLoad = 0;
    this.cut = 0;              // 1 = ignition cut (rev limiter / gear shift)
    this.whineHz = 0;
    this.cylAmp = preset.amps;
    this.cyl = preset.cyl;
    // active exhaust pulses (fixed pool, no allocations on the audio thread)
    this.pT = new Float32Array(16); this.pDur = new Float32Array(16); this.pAmp = new Float32Array(16); this.pPop = new Uint8Array(16);
    this.pOn = new Uint8Array(16);
    this.boost = 0;
    this.bov = 0;
    this.turboPh = 0; this.whinePh = 0; this.flutterPh = 0;
    this.pulseEnv = 0;

    this.header = new Pipe(sr, preset.header, -0.35, 0.5);
    this.tail = new Pipe(sr, 0.0019, 0.3, 0.35);
    this.body1 = new Biquad(); this.body2 = new Biquad(); this.tone = new Biquad(); this.tone2 = new Biquad();
    this.intake = new Biquad(); this.bovF = new Biquad(); this.mech = new Biquad(); this.dc = new Biquad();
    this.body1.set('bp', preset.bodyHz, 1.3, sr);
    this.body2.set('bp', preset.body2Hz, 3.0, sr);
    this.bovF.set('bp', 2300, 0.9, sr);
    this.mech.set('hp', 3200, 0.7, sr);
    this.dc.set('hp', 28, 0.7, sr);
    this.updateFilters();
  }

  rand() { // fast deterministic white noise in [-1, 1]
    let t = (this.seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 2147483648) - 1;
  }

  updateFilters() {
    const r = this.rpm / 7500, L = this.load;
    // exhaust gets brighter and raspier with revs and throttle
    this.tone.set('lp', 650 + 3800 * L * (0.35 + 0.65 * r) + 700 * r, 0.8, this.sr);
    this.tone2.set('lp', 1200 + 5000 * L * r, 0.6, this.sr);
    this.intake.set('bp', 600 + 900 * r, 1.1, this.sr);
  }

  // Fill `out` with samples. Params: rpm, load, cut, whineHz (already smoothed by caller per block).
  process(out) {
    this.updateFilters();
    const sr = this.sr, dt = this.dt;
    const revPerSample = this.rpm / 60 / sr;
    const L = this.load;

    // turbo spool (slow up, fast down) and blow-off valve when lifting with boost
    const targetBoost = this.P.turbo && L > 0.5 ? Math.min(1, Math.max(0, (this.rpm - 2600) / 3200)) : 0;
    if (this.prevLoad > 0.5 && L < 0.25 && this.boost > 0.35) this.bov = Math.min(1, this.boost * 1.1);
    this.prevLoad = L;

    for (let n = 0; n < out.length; n++) {
      // --- crank + firing events
      this.phase += revPerSample;
      const nextAt = this.fireIdx * (2 / this.cyl);
      const crossed = this.fireIdx === 0 ? this.phase >= 2 : this.phase >= nextAt;
      if (crossed) {
        if (this.fireIdx === 0) this.phase -= 2;
        this.fire(this.fireIdx);
        this.fireIdx = (this.fireIdx + 1) % this.cyl;
      }

      // --- sum active pulses
      let p = 0;
      for (let k = 0; k < 16; k++) {
        if (!this.pOn[k]) continue;
        const x = this.pT[k] / this.pDur[k];
        if (x >= 1) { this.pOn[k] = 0; continue; }
        let s;
        if (this.pPop[k]) {
          s = (this.rand() * 0.8 + (x < 0.08 ? 1 : 0)) * Math.exp(-7 * x);
        } else {
          const sh = Math.sin(Math.PI * x);
          s = sh * sh * (1 - 0.55 * x) + this.rand() * 0.18 * sh;     // pressure pulse + turbulence
        }
        p += s * this.pAmp[k];
        this.pT[k] += dt;
      }
      this.pulseEnv += (Math.abs(p) - this.pulseEnv) * 0.02;

      // --- exhaust system
      let e = this.header.run(p);
      const muff = this.tone.run(e) * 0.8 + this.body1.run(e) * 0.45 + this.body2.run(e) * 0.35;
      const rasp = this.tone2.run(e) * 0.25 * L;
      e = this.tail.run(muff + rasp);

      // --- intake roar
      const ink = this.intake.run(this.rand()) * this.pulseEnv * (0.15 + 0.85 * L) * 0.9;

      // --- turbo whistle + blow-off valve
      this.boost += (targetBoost - this.boost) * (targetBoost > this.boost ? 1.3 : 5) * dt;
      this.turboPh += (2600 + 4800 * this.boost) * dt;
      const turbo = Math.sin(TAU * this.turboPh) * 0.012 * this.boost * this.boost;
      let bov = 0;
      if (this.bov > 0.001) {
        this.flutterPh += 26 * dt;
        bov = this.bovF.run(this.rand()) * this.bov * 0.5 * (0.55 + 0.45 * Math.sin(TAU * this.flutterPh));
        this.bov *= Math.exp(-dt * 4.5);
      }

      // --- mechanical: valvetrain hiss + straight-cut gearbox whine
      const mech = this.mech.run(this.rand()) * 0.012 * (this.rpm / 7500) ** 2 * (0.4 + this.pulseEnv * 4);
      this.whinePh += this.whineHz * dt;
      const whine = this.whineHz > 0 ? Math.sin(TAU * this.whinePh) * 0.01 * (0.3 + 0.7 * L) : 0;

      let y = this.dc.run(e * 0.55 + ink + turbo + bov + mech + whine);
      y = Math.tanh(y * 1.5 * this.P.gain) * 0.7;                   // a little saturation = grit
      out[n] = y;
    }
  }

  addPulse(dur, amp, pop) {
    for (let k = 0; k < 16; k++) {
      if (this.pOn[k]) continue;
      this.pOn[k] = 1; this.pT[k] = 0; this.pDur[k] = dur; this.pAmp[k] = amp; this.pPop[k] = pop;
      return;
    }
  }

  fire(i) {
    const rps = Math.max(this.rpm, 300) / 60;
    const dur = Math.min(0.011, Math.max(0.0018, this.P.pulseWidth / rps));
    let amp = this.cylAmp[i] * (0.88 + 0.24 * (this.rand() * 0.5 + 0.5));
    amp *= this.cut > 0.5 ? 0.06 : 0.42 + 0.58 * this.load;
    amp *= 0.5 + 0.8 * Math.min(1, this.rpm / 7500);   // bigger, faster combustion = louder at high revs
    this.addPulse(dur * (0.95 + 0.1 * Math.random()), amp, 0);
    // overrun pops & crackles (rally anti-lag feel): off throttle at higher revs, and on ignition cut
    this.crackle = Math.max(0, (this.crackle || 0) - 1 / 40);
    if (this.load < 0.2 && this.rpm > 3600 && Math.random() < 0.012 * this.P.pops * (4 / this.cyl)) this.crackle = 1;   // start a burst of crackles
    const popChance = (this.load < 0.2 && this.rpm > 3600 ? 0.004 + 0.22 * this.crackle * Math.min(1, (this.rpm - 3600) / 2000) : 0) + (this.cut > 0.5 ? 0.18 : 0);
    if (Math.random() < popChance) {
      this.addPulse(0.006 + Math.random() * 0.01, 1.2 + Math.random() * 1.6, 1);
    }
  }
}

// ---------------------------------------------------------------- AudioWorklet wrapper
if (typeof registerProcessor === 'function') {
  class EngineProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: 'rpm', defaultValue: 900, minValue: 300, maxValue: 9500, automationRate: 'k-rate' },
        { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'cut', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'whine', defaultValue: 0, minValue: 0, maxValue: 8000, automationRate: 'k-rate' },
      ];
    }
    constructor(options) {
      super();
      const name = options?.processorOptions?.preset || 'rally4';
      this.dsp = new EngineDSP(sampleRate, 12345, ENGINE_PRESETS[name] || ENGINE_PRESETS.rally4);
    }
    process(_inputs, outputs, params) {
      const d = this.dsp;
      d.rpm = params.rpm[0]; d.load = params.load[0]; d.cut = params.cut[0]; d.whineHz = params.whine[0];
      const ch = outputs[0];
      d.process(ch[0]);
      for (let c = 1; c < ch.length; c++) ch[c].set(ch[0]);
      return true;
    }
  }
  registerProcessor('rally-engine', EngineProcessor);
}
