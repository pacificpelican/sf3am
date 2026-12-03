// Newark Station: a pocket sampler with homemade one-shots, not a live band or a DJEngine preset.
import { G, RNG, TAU, hashStr } from '../core.js';

const BREAKS = {
  brick: { label: 'Brick break', swing: 0.60, kick: [[0, 7, 10], [0, 6, 11, 14]], hat: [0, 2, 3, 6, 8, 10, 11, 14], snare: 196 },
  basement: { label: 'Basement break', swing: 0.56, kick: [[0, 3, 8, 11], [0, 7, 10, 15]], hat: [0, 2, 5, 6, 8, 9, 12, 14], snare: 175 },
  platform: { label: 'Platform break', swing: 0.63, kick: [[0, 5, 8, 10], [0, 3, 7, 11]], hat: [0, 2, 4, 6, 7, 10, 12, 13, 14], snare: 218 },
};
const CHORDS = [[0, 3, 7, 10], [5, 8, 12, 15], [8, 12, 15, 19], [7, 10, 14, 17]];
const CHOPS = {
  staggered: [[[0, 0, 2.8], [5, 0, 1.1], [10, 1, 2.2], [15, 0, 0.65]], [[0, 2, 2], [3, 2, 0.75], [7, 0, 2.4], [12, 3, 1.4]]],
  sparse: [[[0, 0, 3.8], [11, 1, 2.2]], [[2, 2, 3.1], [12, 3, 1.8]]],
  stutter: [[[0, 0, 1.4], [6, 1, 0.7], [7, 1, 0.6], [8, 1, 1.5], [13, 0, 0.8]], [[1, 2, 1.5], [5, 0, 1.7], [9, 3, 0.7], [10, 3, 0.6], [11, 3, 1.3]]],
};
const BASS = {
  anchor: [[[0, 0, 3], [6, 0, 1.5], [8, 7, 2], [12, 5, 2], [15, -2, 0.65]], [[0, 0, 2.75], [4, 3, 1.25], [7, 5, 2], [11, 0, 2], [14, -2, 1.3]]],
  answer: [[[2, 0, 2], [8, 12, 1.5], [11, 5, 2.5]], [[2, 8, 2], [6, 0, 2], [12, 7, 2], [15, 10, 0.7]]],
  walkup: [[[0, 0, 3], [7, 3, 1.5], [10, 5, 1.5], [13, 7, 1.5]], [[0, 8, 2.5], [6, 7, 1.5], [9, 5, 1.5], [12, 3, 1.5], [15, -2, 0.7]]],
};
export const NEWARK_BARS = 32;
export const BEAT_CHOICES = {
  pocket: Object.keys(BREAKS), chops: Object.keys(CHOPS), bass: Object.keys(BASS),
  source: ['keys', 'brass'], breakAt: [8, 16, 24],
};
const SR = 22050;
const hz = note => 440 * 2 ** ((note - 69) / 12);
const root = key => key > 5 ? key - 12 : key;
const sin = turns => Math.sin(TAU * turns);
const crush = x => Math.round(Math.tanh(x) * 511) / 511;

export function makeBeat(id, choices) {
  const rng = new RNG(hashStr(id));
  const beat = Object.fromEntries(Object.entries(BEAT_CHOICES).map(([field, options]) => {
    const local = rng.pick(options);
    return [field, options.includes(choices?.[field]) ? choices[field] : local];
  }));
  return { ...beat, label: BREAKS[beat.pocket].label };
}

export function arrangeBar(id, beat, bar) {
  const rng = new RNG(`${id}:${bar}`), kit = BREAKS[beat.pocket], odd = bar % 2;
  const intro = bar === 0, breakbeat = bar >= beat.breakAt && bar < beat.breakAt + 4, outro = bar === NEWARK_BARS - 1;
  const fill = bar % 4 === 3;
  const hits = [];
  const hit = (step, voice, gain, value, length) => hits.push({ step, voice, gain, value, length });
  if (!intro && !outro) {
    for (const step of kit.kick[odd]) hit(step, 'kick', step === 0 ? 0.93 : 0.74);
    for (const step of [4, 12]) hit(step, 'snare', 0.82);
    for (const step of kit.hat) hit(step, 'hat', rng.range(0.13, 0.36), step === 14 && fill);
    if (fill) hit(rng.pick([10, 15]), 'snare', 0.22);
  }
  if (!breakbeat) {
    for (const [step, chord, length] of CHOPS[beat.chops][odd]) {
      hit(step, 'chop', step === 0 ? 0.42 : 0.31, chord, length);
    }
    if (!intro && !outro) {
      for (const [step, note, length] of BASS[beat.bass][odd]) hit(step, 'bass', 0.34, note, length);
    }
  }
  if (intro || outro || fill || breakbeat) hit(odd ? 13 : 10, 'scratch', breakbeat ? 0.50 : 0.36, rng.pick([0, 1]));
  return hits.sort((a, b) => a.step - b.step);
}

function sample(ctx, duration, signal) {
  const buffer = ctx.createBuffer(1, Math.ceil(SR * duration), SR);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / SR;
    data[i] = crush(signal(t) * Math.min(1, (duration - t) / 0.009));
  }
  return buffer;
}

function makeCrate(ctx, { id, key, timbre, beat }) {
  const kit = BREAKS[beat.pocket], rng = new RNG(id);
  const noise = () => rng.range(-1, 1);
  let low = 0;
  const high = () => { const n = noise(); low += 0.28 * (n - low); return n - low; };
  const kick = sample(ctx, 0.24, t => 1.38 * sin(48 * t + 3.8 * (1 - Math.exp(-t * 44))) * Math.exp(-t * 16)
    + 0.18 * noise() * Math.exp(-t * 230));
  const snare = sample(ctx, 0.19, t => {
    const slap = Math.exp(-t * 120) + (t > 0.012 ? 0.43 * Math.exp(-(t - 0.012) * 72) : 0);
    return high() * (0.67 * Math.exp(-t * 27) + 0.40 * slap)
      + (0.48 * sin(kit.snare * t) + 0.19 * sin(kit.snare * 1.55 * t)) * Math.exp(-t * 51);
  });
  const hat = [0.062, 0.21].map(duration => sample(ctx, duration, t => {
    const metal = (sin(3317 * t) * sin(4211 * t) + sin(5683 * t) * sin(6173 * t)) * 0.24;
    return (0.74 * high() + metal) * Math.exp(-t * 4.5 / duration);
  }));
  const dust = sample(ctx, 1.7, t => (0.04 * high() + (rng.chance(0.0014) ? noise() * 0.45 : 0)) * Math.min(1, t / 0.012));
  const reed = beat.source === 'brass';
  const chop = CHORDS.map(notes => {
    const pitches = notes.map((n, i) => hz(60 + root(key) + n) * (1 + (i - 1.5) * 0.0017));
    return sample(ctx, 0.60, t => {
      const wow = t + 0.00055 * sin(5.1 * t);
      let sum = 0;
      for (const f of pitches) {
        const p = f * wow;
        sum += reed
          ? sin(p) + 0.49 * sin(2 * p) + (0.24 + 0.22 * timbre) * sin(3 * p)
          : sin(p + (0.22 + 0.17 * timbre) * Math.exp(-t * 12) * sin(2 * p)) + 0.23 * sin(0.5 * p);
      }
      return sum * 0.25 * Math.min(1, t / 0.013) * Math.exp(-t * (reed ? 4.2 : 5.2));
    });
  });
  // Read against the sample in both directions, gating it like a crossfader.
  const scratch = [4, 7].map(cuts => {
    const record = chop[0].getChannelData(0);
    let prev = 0;
    return sample(ctx, 0.31, t => {
      const turn = t / 0.31 * cuts, gate = Math.min(1, (turn % 1) * 16, (1 - turn % 1) * 12);
      const pos = Math.floor(SR * (0.024 + 0.023 * (1 - Math.cos(TAU * turn)) / 2));
      const x = record[pos];
      const out = (x - 0.83 * prev) * 2.8 + high() * 0.15;
      prev = x;
      return out * gate;
    });
  });
  return { kick, snare, hat, dust, chop, scratch };
}

export class NewarkEngine {
  constructor(audio) {
    const ctx = this.ctx = audio.ctx;
    this.bar = 0;
    this.step = 0;
    this.startBar = 0;
    this.running = false;
    this.mix = 0;
    this.pending = null;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 22000;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -15;
    comp.ratio.value = 3;
    comp.attack.value = 0.009;
    comp.release.value = 0.15;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.bins = new Uint8Array(this.analyser.frequencyBinCount);
    this.filter.connect(comp).connect(this.master);
    this.master.connect(this.analyser).connect(audio.music);
  }

  setTrack(track, immediate = false) {
    const config = { track, kit: BREAKS[track.beat.pocket], crate: makeCrate(this.ctx, track) };
    if (immediate) this.config = config;
    else this.pending = config;
  }

  setOutsideMix(freq, level) {
    const t = this.ctx.currentTime;
    this.mix = level;
    this.filter.frequency.setTargetAtTime(freq, t, 0.12);
    if (this.running && !this.paused) this.master.gain.setTargetAtTime(level, t, 0.15);
  }

  level() {
    this.analyser.getByteFrequencyData(this.bins);
    let bass = 0, all = 0;
    for (let i = 1; i < 80; i++) {
      if (i <= 4) bass += this.bins[i];
      all += this.bins[i];
    }
    return { bass: bass / (4 * 255), all: all / (79 * 255) };
  }

  start() {
    if (this.running) return;
    this.running = true;
    const t = this.ctx.currentTime;
    this.next = t + 0.08;
    this.master.gain.setTargetAtTime(this.mix, t, 0.16);
    this.timer = setInterval(() => this.tick(), 25);
    this.tick();
  }

  stop(fade = 0.8) {
    if (!this.running) return;
    this.running = false;
    clearInterval(this.timer);
    const t = this.ctx.currentTime, gain = this.master.gain;
    gain.cancelScheduledValues(t);
    gain.setValueAtTime(gain.value, t);
    gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => this.analyser.disconnect(), fade * 1000 + 80);
  }

  tick() {
    const t = this.ctx.currentTime, paused = G.paused || !G.started;
    if (paused !== this.paused) {
      this.paused = paused;
      this.master.gain.setTargetAtTime(paused ? 0 : this.mix, t, 0.08);
    }
    if (paused) return;
    if (this.next < t) this.next = t + 0.025;
    while (this.next < t + 0.13) {
      if (this.step === 0) {
        if (this.playedBar) this.bar++;
        if (this.pending) {
          this.config = this.pending;
          this.pending = null;
          this.startBar = this.bar;
        }
        this.playedBar = true;
        const { id, beat } = this.config.track;
        this.hits = arrangeBar(id, beat, this.bar - this.startBar);
        this.play(this.config.crate.dust, this.next, 0.15);
      }
      const { track, kit, crate } = this.config;
      const dur = 15 / track.bpm;
      for (const h of this.hits) if (h.step === this.step) {
        const at = this.next + (h.voice === 'snare' ? 0.012 : h.voice === 'chop' ? 0.006 : 0);
        if (h.voice === 'bass') this.bass(at, hz(36 + root(track.key) + h.value), h.length * dur, h.gain);
        else if (h.voice === 'chop') this.play(crate.chop[h.value], at, h.gain, h.length * dur);
        else if (h.voice === 'scratch') this.play(crate.scratch[h.value], at, h.gain);
        else if (h.voice === 'hat') this.play(crate.hat[Number(h.value)], at, h.gain);
        else this.play(crate[h.voice], at, h.gain);
      }
      this.next += dur * 2 * (this.step % 2 ? 1 - kit.swing : kit.swing);
      this.step = (this.step + 1) % 16;
    }
  }

  play(buffer, at, volume, duration = buffer.duration) {
    const ctx = this.ctx, src = ctx.createBufferSource(), gain = ctx.createGain();
    const end = at + Math.min(duration, buffer.duration);
    src.buffer = buffer;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.setValueAtTime(volume, end - 0.009);
    gain.gain.linearRampToValueAtTime(0, end);
    src.connect(gain).connect(this.filter);
    src.start(at);
    src.stop(end);
  }

  bass(at, freq, duration, volume) {
    const ctx = this.ctx, osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.065, at);
    osc.frequency.exponentialRampToValueAtTime(freq, at + 0.045);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.009);
    gain.gain.exponentialRampToValueAtTime(volume * 0.47, at + duration);
    gain.gain.linearRampToValueAtTime(0, at + duration + 0.035);
    osc.connect(gain).connect(this.filter);
    osc.start(at);
    osc.stop(at + duration + 0.035);
  }
}
