// All sound effects are synthesised with Web Audio, so there are no audio files to download.

export class Sfx {
  constructor() { this.ctx = null; this.master = null; }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  _osc(type, f0, f1, dur, vol = 0.4, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  _noise(dur, vol = 0.3, freq = 1200, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
  }
  laser() { this._osc('sawtooth', 1800, 180, 0.16, 0.25); this._osc('square', 900, 120, 0.12, 0.12); }
  enemyLaser() { this._osc('sawtooth', 700, 120, 0.18, 0.12); }
  hit() { this._osc('square', 1400, 1900, 0.06, 0.25); this._noise(0.12, 0.35, 2500); }
  hurt() { this._osc('sine', 160, 50, 0.3, 0.6); this._noise(0.2, 0.4, 400); }
  kill() { this._noise(0.6, 0.6, 300); this._osc('sawtooth', 300, 40, 0.6, 0.35); this._osc('square', 600, 1200, 0.25, 0.15, 0.1); }
  empty() { this._osc('square', 220, 200, 0.05, 0.2); }
  reload() { this._osc('square', 300, 280, 0.04, 0.2); this._osc('sine', 300, 1100, 0.9, 0.12, 0.1); this._osc('square', 500, 480, 0.04, 0.25, 1.3); }
  beep(hi) { this._osc('sine', hi ? 1320 : 660, hi ? 1320 : 660, hi ? 0.5 : 0.18, 0.4); }
  win() { [523, 659, 784, 1046].forEach((f, i) => this._osc('triangle', f, f, 0.25, 0.35, i * 0.13)); }
  lose() { [392, 330, 262, 196].forEach((f, i) => this._osc('triangle', f, f * 0.98, 0.3, 0.35, i * 0.16)); }
}

export function vibrate(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* not supported */ }
}
