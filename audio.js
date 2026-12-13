/*
 * CS2 VR — синтезированный звук (без внешних файлов).
 */
import { clamp } from './utils.js';

export class AudioFX {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.8;
    this.muted = false;
    this.noise = null;
    this.ambient = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);

    const len = this.ctx.sampleRate * 1.2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;

    this.startAmbient();
    return true;
  }

  startAmbient() {
    if (!this.ctx || this.ambient) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.035;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    this.ambient = { src, gain, filter };
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume;
  }

  _noise(duration, { type = 'bandpass', freq = 1200, q = 0.8, gain = 0.5, attack = 0.002, decay = duration, dist = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    const attenuation = dist > 0 ? clamp(1 - dist / 70, 0.08, 1) : 1;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * attenuation), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + decay + 0.02);
  }

  _tone(freq, duration, { type = 'sine', gain = 0.2, slideTo = null, dist = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
    const g = this.ctx.createGain();
    const attenuation = dist > 0 ? clamp(1 - dist / 70, 0.06, 1) : 1;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * attenuation), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  shot(kind = 'rifle', dist = 0) {
    if (!this.ensure()) return;
    if (kind === 'pistol') {
      this._noise(0.16, { freq: 1900, q: 0.7, gain: 0.5, dist });
      this._tone(150, 0.12, { type: 'square', gain: 0.16, slideTo: 60, dist });
    } else {
      this._noise(0.26, { freq: 1100, q: 0.55, gain: 0.72, dist });
      this._noise(0.09, { freq: 3400, q: 1.2, gain: 0.3, dist });
      this._tone(95, 0.2, { type: 'square', gain: 0.22, slideTo: 42, dist });
    }
  }

  knife() {
    if (!this.ensure()) return;
    // резкий свист клинка
    this._noise(0.12, { type: 'highpass', freq: 2200, q: 1.2, gain: 0.16, attack: 0.02 });
    this._tone(880, 0.09, { type: 'triangle', gain: 0.05, slideTo: 300 });
  }

  knifeHit(head = false) {
    if (!this.ensure()) return;
    this._noise(0.09, { freq: 420, q: 0.9, gain: 0.3 });
    this._tone(head ? 160 : 120, 0.12, { type: 'sawtooth', gain: 0.14, slideTo: 60 });
  }

  dryFire() {
    if (!this.ensure()) return;
    this._noise(0.035, { freq: 2600, q: 3, gain: 0.18 });
  }

  reloadStart() {
    if (!this.ensure()) return;
    this._noise(0.05, { freq: 900, q: 2.5, gain: 0.22 });
    this._tone(420, 0.05, { type: 'square', gain: 0.06 });
  }

  reloadEnd() {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    this._noise(0.06, { freq: 1400, q: 2, gain: 0.22 });
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(700, t + 0.05);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    osc.connect(g).connect(this.master);
    osc.start(t + 0.05); osc.stop(t + 0.14);
  }

  /** Магазин выщелкнулся и падает. */
  magOut() {
    if (!this.ensure()) return;
    this._noise(0.05, { freq: 1200, q: 2.4, gain: 0.26 });
    this._tone(300, 0.08, { type: 'square', gain: 0.07, slideTo: 160 });
  }

  /** Магазин вставлен в шахту. */
  magIn() {
    if (!this.ensure()) return;
    this._noise(0.045, { freq: 1700, q: 2.2, gain: 0.28 });
    this._tone(520, 0.06, { type: 'square', gain: 0.09, slideTo: 300 });
    setTimeout(() => this._noise(0.04, { freq: 950, q: 2.6, gain: 0.22 }), 55);
  }

  /** Магазин упал на пол/ящик. */
  magDrop() {
    if (!this.ensure()) return;
    this._noise(0.07, { freq: 620, q: 1.3, gain: 0.14 });
    this._tone(190, 0.07, { type: 'triangle', gain: 0.05, slideTo: 120 });
  }

  /** Передёргивание затвора: два металлических щелчка. */
  rack() {
    if (!this.ensure()) return;
    this._noise(0.07, { freq: 1500, q: 2.2, gain: 0.28 });
    setTimeout(() => {
      this._noise(0.055, { freq: 2400, q: 2.8, gain: 0.3 });
      this._tone(420, 0.05, { type: 'square', gain: 0.08, slideTo: 280 });
    }, 110);
  }

  hit(head = false) {
    if (!this.ensure()) return;
    if (head) {
      this._tone(1500, 0.08, { type: 'triangle', gain: 0.18 });
      this._tone(2100, 0.07, { type: 'sine', gain: 0.12 });
    } else {
      this._tone(900, 0.045, { type: 'square', gain: 0.1 });
    }
  }

  kill() {
    if (!this.ensure()) return;
    this._tone(520, 0.07, { type: 'triangle', gain: 0.12 });
    this._tone(780, 0.09, { type: 'triangle', gain: 0.1 });
  }

  hurt() {
    if (!this.ensure()) return;
    this._noise(0.18, { freq: 220, q: 0.8, gain: 0.35 });
    this._tone(70, 0.2, { type: 'sine', gain: 0.18, slideTo: 40 });
  }

  footstep() {
    if (!this.ensure()) return;
    this._noise(0.07, { freq: 320, q: 1.2, gain: 0.12 });
  }

  jump() {
    if (!this.ensure()) return;
    this._tone(180, 0.08, { type: 'sine', gain: 0.08, slideTo: 260 });
  }

  land() {
    if (!this.ensure()) return;
    this._noise(0.1, { freq: 180, q: 1, gain: 0.2 });
  }

  click() {
    if (!this.ensure()) return;
    this._tone(680, 0.045, { type: 'square', gain: 0.07 });
  }

  success() {
    if (!this.ensure()) return;
    this._tone(620, 0.09, { type: 'triangle', gain: 0.1 });
    this._tone(930, 0.12, { type: 'triangle', gain: 0.08 });
  }

  error() {
    if (!this.ensure()) return;
    this._tone(180, 0.16, { type: 'sawtooth', gain: 0.1, slideTo: 120 });
  }

  spawn() {
    if (!this.ensure()) return;
    this._tone(300, 0.1, { type: 'sine', gain: 0.08, slideTo: 600 });
  }
}
