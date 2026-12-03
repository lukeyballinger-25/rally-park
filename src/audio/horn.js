// Horns: each vehicle gets its own sound, made from a few buzzy oscillators.
// new Horn(ctx, destination, vehicleId) then horn.set(on, volume) every frame / on change.

const HORNS = {
  rally:   { notes: [415, 523], wave: 'square', cut: 2600, vol: 0.16 },
  retro:   { notes: [392, 494], wave: 'square', cut: 2200, vol: 0.16 },
  drift:   { notes: [440, 554], wave: 'square', cut: 3000, vol: 0.15 },
  muscle:  { notes: [330, 415], wave: 'sawtooth', cut: 1800, vol: 0.17 },
  quad:    { notes: [620], wave: 'square', cut: 3200, vol: 0.13 },            // little beep
  bike:    { notes: [720], wave: 'square', cut: 3600, vol: 0.12 },            // tiny meep
  buggy:   { notes: [494, 622], wave: 'square', cut: 2800, vol: 0.15 },
  trophy:  { notes: [294, 370], wave: 'sawtooth', cut: 1600, vol: 0.18 },
  monster: { notes: [165, 208, 247], wave: 'sawtooth', cut: 1400, vol: 0.22 }, // air horn
};

export class Horn {
  constructor(ctx, dest, id) {
    const h = HORNS[id] || HORNS.rally;
    this.ctx = ctx;
    this.peak = h.vol;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = h.cut; lp.Q.value = 1.2;
    const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = h.notes[0] * 2; body.gain.value = 6;
    lp.connect(body).connect(this.out).connect(dest);
    this.oscs = h.notes.map((f, i) => {
      const o = ctx.createOscillator();
      o.type = h.wave; o.frequency.value = f; o.detune.value = (i - 0.5) * 6;
      o.connect(lp); o.start();
      return o;
    });
    this.on = false;
  }

  // vol 0..1 (distance fade for other players' horns)
  set(on, vol = 1) {
    const t = this.ctx.currentTime;
    if (on !== this.on) {
      this.on = on;
      this.out.gain.cancelScheduledValues(t);
      this.out.gain.setTargetAtTime(on ? this.peak * vol : 0, t, on ? 0.012 : 0.03);
    } else if (on) this.out.gain.setTargetAtTime(this.peak * vol, t, 0.05);
  }

  dispose() {
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    setTimeout(() => { this.oscs.forEach((o) => o.stop()); this.out.disconnect(); }, 200);
  }
}
