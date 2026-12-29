/** Fully synthesised sound: engine noise and a slow, low background chord. Starts only after a user gesture. */
export class Sound {
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext();
    this.master = c.createGain(); this.master.gain.value = 0.5; this.master.connect(c.destination);
    const buf = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.03 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3; }
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 150;
    this.eng = c.createGain(); this.eng.gain.value = 0;
    src.connect(this.lp).connect(this.eng).connect(this.master); src.start();
    const pad = c.createGain(), f = c.createBiquadFilter(); pad.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 420;
    pad.gain.linearRampToValueAtTime(0.05, c.currentTime + 6);
    [55, 82.4, 110, 130.8, 164.8].forEach((hz, i) => {
      const o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain();
      o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = (i - 2) * 4;
      g.gain.value = 0.5; l.frequency.value = 0.03 + i * 0.013; lg.gain.value = 0.4;
      l.connect(lg).connect(g.gain); o.connect(g).connect(f); o.start(); l.start();
    });
    f.connect(pad).connect(this.master);
  }

  update(speed, paused) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = speed / 620;
    this.eng.gain.setTargetAtTime(paused ? 0 : 0.1 + k * 0.45, t, 0.2);
    this.lp.frequency.setTargetAtTime(110 + k * 900, t, 0.2);
  }

  /** Radar blip, rising in pitch as identification progresses. */
  blip(progress) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(520 + progress * 620, t); o.frequency.exponentialRampToValueAtTime(330 + progress * 400, t + 0.14);
    g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.25);
  }

  ping() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    [660, 990].forEach((hz, i) => {
      const o = c.createOscillator(), g = c.createGain(); o.frequency.value = hz;
      g.gain.setValueAtTime(0, t + i * 0.13); g.gain.linearRampToValueAtTime(0.09, t + i * 0.13 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.13 + 0.7);
      o.connect(g).connect(this.master); o.start(t + i * 0.13); o.stop(t + i * 0.13 + 0.8);
    });
  }

  toggle() { if (!this.ctx) return true; this.muted = !this.muted; this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.05); return !this.muted; }
}
