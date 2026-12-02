// audio.js — all sound is synthesized with WebAudio: an engine hum that
// follows speed, tyre scrub off the road, countdown beeps and a finish
// fanfare. No audio files, no network. Starts on the first gesture.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.noiseGain = null;
  }

  /** Create the context on first user gesture (browsers require it). */
  ensure() {
    if (!this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // Engine: two detuned saws through a low-pass, pitch follows speed.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const sub = this.ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    this.engineOsc.connect(filter);
    sub.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();
    sub.start();
    this.subOsc = sub;
    // Tyre noise: looped white noise through a band-pass, gain follows skid.
    const len = this.ctx.sampleRate * 1;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 700;
    band.Q.value = 0.8;
    this.noiseGain = this.ctx.createGain();
    this.noiseGain.gain.value = 0;
    noise.connect(band);
    band.connect(this.noiseGain);
    this.noiseGain.connect(this.ctx.destination);
    noise.start();
  }

  /** Per-frame engine + skid levels. `speed01` is 0..1 of top speed. */
  update(speed01, skid01, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const target = racing ? 0.045 + speed01 * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    const freq = 55 + speed01 * 165;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.subOsc.frequency.setTargetAtTime(freq / 2, t, 0.06);
    this.noiseGain.gain.setTargetAtTime(racing ? skid01 * 0.06 : 0, t, 0.05);
  }

  beep(final) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = final ? 880 : 440;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (final ? 0.5 : 0.18));
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.55);
  }

  fanfare() {
    if (!this.ctx || this.muted) return;
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      const t = this.ctx.currentTime + i * 0.13;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      this.engineGain?.gain.setTargetAtTime(0, t, 0.02);
      this.noiseGain?.gain.setTargetAtTime(0, t, 0.02);
    }
    return this.muted;
  }
}
