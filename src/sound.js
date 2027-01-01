// Everything you hear is synthesised. While time is stopped a chord hangs in the
// air, out of tune. It slides into tune as you get closer to a place where a
// word can be read, so you can find the spots with your eyes shut.

const CHORDS = {
  a: [146.83, 220.0, 293.66, 349.23, 440.0], // D minor, for what you leave
  b: [146.83, 220.0, 293.66, 369.99, 440.0], // D major, for what you keep
  top: [146.83, 246.94, 293.66, 369.99, 493.88], // G with an open fifth, for the secret
};
const SOUR = [-61, 47, -38, 72, -55]; // cents

export class Sound {
  constructor() {
    this.muted = false;
    this.ctx = null;
  }

  /** Must run inside a tap or key press. */
  wake() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = (this.ctx = new Ctx());
      this.out = ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.8;
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -14;
      this.out.connect(limit).connect(ctx.destination);

      const len = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

      const room = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const r = room.getChannelData(c);
        for (let i = 0; i < r.length; i++) r[i] = (Math.random() * 2 - 1) * (1 - i / r.length) ** 3;
      }
      this.room = ctx.createConvolver();
      this.room.buffer = room;
      const wet = ctx.createGain();
      wet.gain.value = 0.35;
      this.room.connect(wet).connect(this.out);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  mute(on) {
    this.muted = on;
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  hiss({ at = 0, length = 0.3, from = 2000, to = from, q = 1, gain = 0.3, type = 'bandpass', room = false }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + length);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(f).connect(g);
    g.connect(this.out);
    if (room) g.connect(this.room);
    src.start(t, Math.random());
    src.stop(t + length + 0.05);
  }

  tone({ at = 0, length = 1, from = 440, to = from, gain = 0.2, type = 'sine', room = true, attack = 0.008 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g);
    g.connect(this.out);
    if (room) g.connect(this.room);
    o.start(t);
    o.stop(t + length + 0.05);
  }

  scratch(speed) { this.hiss({ length: 0.07, from: 2600 + speed * 1800, q: 0.8, gain: 0.05 + speed * 0.12 }); }

  ignite() {
    this.hiss({ length: 0.5, from: 5200, to: 900, q: 0.6, gain: 0.35 });
    this.hiss({ at: 0.12, length: 1.0, from: 3800, to: 5200, q: 2, gain: 0.05 });
  }

  rocket(seconds) {
    this.tone({ length: seconds, from: 620, to: 1850, gain: 0.05, attack: 0.2 });
    this.hiss({ length: seconds, from: 900, to: 3200, q: 3, gain: 0.12, room: true });
  }

  boom(gain = 1, at = 0) {
    this.tone({ at, length: 1.3, from: 120, to: 32, gain: 0.75 * gain });
    this.hiss({ at, length: 1.1, from: 1600, to: 90, q: 0.3, gain: 0.6 * gain, type: 'lowpass', room: true });
  }

  crackle(n = 26, over = 1.6) {
    for (let i = 0; i < n; i++) {
      this.hiss({ at: Math.random() * over, length: 0.035, from: 3000 + Math.random() * 5000, q: 2, gain: 0.05 + Math.random() * 0.1, room: true });
    }
  }

  /** The world winding down to a stop. */
  stopTime() { this.tone({ length: 1.5, from: 330, to: 36, gain: 0.16, type: 'triangle' }); }

  /** The word clicks into place. */
  chime(which) {
    CHORDS[which].forEach((f, i) => this.tone({ at: i * 0.07, length: 2.6, from: f * 2, gain: 0.11 }));
  }

  /** A tower bell: partials that do not line up, which is what makes it a bell. */
  bell(at = 0) {
    [[0.5, 0.22, 6], [1, 0.3, 4.5], [1.19, 0.16, 3.4], [1.5, 0.1, 3], [2, 0.16, 2.6], [2.74, 0.07, 1.6], [3.76, 0.04, 1]]
      .forEach(([m, g, len]) => this.tone({ at, length: len, from: 196 * m, gain: g * 0.8 }));
  }

  startHum() {
    if (!this.ctx || this.hum) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    filter.connect(gain);
    gain.connect(this.out);
    gain.connect(this.room);
    const voices = CHORDS.a.map((f, i) => {
      const o = this.ctx.createOscillator();
      o.type = i < 2 ? 'triangle' : 'sawtooth';
      o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.value = i < 2 ? 0.34 : 0.1;
      o.connect(g).connect(filter);
      o.start();
      return o;
    });
    this.hum = { gain, filter, voices };
  }

  /** closeness: 0 lost, 1 standing exactly in the right place. */
  tuneHum(which, closeness) {
    if (!this.hum) return;
    const t = this.ctx.currentTime;
    const { gain, filter, voices } = this.hum;
    gain.gain.setTargetAtTime(0.07 + 0.08 * closeness, t, 0.2);
    filter.frequency.setTargetAtTime(420 + 1900 * closeness ** 2, t, 0.12);
    voices.forEach((o, i) => {
      o.frequency.setTargetAtTime(CHORDS[which][i], t, 0.1);
      o.detune.setTargetAtTime(SOUR[i] * (1 - closeness), t, 0.06);
    });
  }

  stopHum(fade = 0.5) {
    if (!this.hum) return;
    const t = this.ctx.currentTime;
    const { gain, voices } = this.hum;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, fade / 3);
    voices.forEach((o) => o.stop(t + fade * 2));
    this.hum = null;
  }
}
