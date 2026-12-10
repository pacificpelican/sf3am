// Venice Chamber: a recurring string ritornello, imitative episodes and continuo.
import { G, RNG } from '../core.js';

export const CHAMBER_BARS = 32;
const SCALE = [0, 2, 3, 5, 7, 8, 11]; // harmonic minor
const REFRAIN = [0, 3, 1, 4], EPISODE = [2, 5, 1, 4];
const PARTIALS = {
  violin: [0, 1, .63, .42, .48, .18, .24, .12, .07],
  viola: [0, 1, .48, .35, .19, .23, .08],
  cello: [0, 1, .71, .31, .19, .12],
  pluck: [0, .8, .38, .52, .16, .28, .09, .12],
};
const pitch = degree => 12 * Math.floor(degree / 7) + SCALE[(degree % 7 + 7) % 7];

export class ChamberEngine {
  constructor(audio) {
    const ctx = this.ctx = audio.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.filter = ctx.createBiquadFilter();
    this.filter.connect(this.master);
    this.master.connect(audio.music);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.master.connect(this.analyser);
    this.bins = new Uint8Array(this.analyser.frequencyBinCount);
    this.waves = Object.fromEntries(Object.entries(PARTIALS).map(([name, amps]) =>
      [name, ctx.createPeriodicWave(new Float32Array(amps.length), Float32Array.from(amps))]));
    this.bar = 0;
    this.tick = 0;
    this.running = false;
  }

  setTrack(track, initial) {
    const r = new RNG(track.id);
    const motif = [0, r.pick([2, 4]), r.pick([1, 3]), 2, 4, r.pick([3, 5]), 2, 1];
    this.pending = { ...track, motif };
    if (initial) this.beginTrack();
  }

  beginTrack() {
    this.track = this.pending;
    this.pending = null;
    this.firstBar = this.bar;
  }

  setOutsideMix(freq, level) {
    this.volume = level;
    this.filter.frequency.setTargetAtTime(freq, this.ctx.currentTime, .1);
    if (this.running && !this.paused) this.master.gain.setTargetAtTime(level, this.ctx.currentTime, .15);
  }

  level() {
    this.analyser.getByteFrequencyData(this.bins);
    let bass = 0, all = 0;
    for (let i = 0; i < 40; i++) {
      if (i < 3) bass += this.bins[i];
      all += this.bins[i];
    }
    return { bass: bass / (3 * 255), all: all / (40 * 255) };
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.next = this.ctx.currentTime + .05;
    this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, .15);
    this.timer = setInterval(() => this.schedule(), 25);
  }

  stop(fade = .8) {
    this.running = false;
    clearInterval(this.timer);
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, Math.max(.005, fade / 5));
    setTimeout(() => { this.filter.disconnect(); this.master.disconnect(); }, fade * 1000 + 50);
  }

  schedule() {
    const now = this.ctx.currentTime;
    if (!!G.paused !== this.paused) {
      this.paused = !!G.paused;
      this.master.gain.setTargetAtTime(this.paused ? 0 : this.volume, now, .08);
    }
    if (this.paused) return;
    if (this.next < now) this.next = now + .025;
    while (this.next < now + .15) {
      const step = this.tick % 8;
      if (!step) {
        this.bar = Math.floor(this.tick / 8);
        if (this.pending) this.beginTrack();
      }
      const eighth = 30 / this.track.bpm;
      this.playStep((this.bar - this.firstBar) % CHAMBER_BARS, step, this.next, eighth);
      this.tick++;
      this.next += eighth;
    }
  }

  playStep(bar, s, t, eighth) {
    const { key, motif, timbre } = this.track;
    const episode = bar >= 4 && bar < 12;
    const dance = bar >= 20 && bar < 24;
    const root = bar === 30 ? 4 : (episode ? EPISODE : REFRAIN)[bar % 4];
    const note = (voice, octave, degree, length, gain) =>
      this.note(voice, key + octave + pitch(degree), t, eighth * length, gain);
    if (bar === 31) {
      if (!s) {
        note('cello', 36, 0, 6, .32);
        note('viola', 60, 2, 5.8, .15);
        note('violin', 72, 0, 6.2, .22);
        note('pluck', 48, 4, 3, .19);
      }
      return;
    }
    const accent = dance ? [0, 3, 6].includes(s) : s % 4 === 0;
    if (accent) note('cello', 36, root + (s === 4 ? 4 : 0), dance ? .8 : 3.4, .30);
    if (!episode || s % 2 === 0) note('pluck', 48, root + [0, 2, 4, 2][s % 4], .85, accent ? .21 : .13);
    if (!dance || accent) {
      note('violin', 72, root + (episode ? 4 - motif[s] : motif[s]), dance ? .62 : .94, (accent ? .24 : .18) * (.8 + .4 * timbre));
    }
    if (episode && (s >= 2 || bar > 4)) {
      // Answer the inverted solo two eighths later, using its original harmony across bar lines.
      const answerRoot = s < 2 ? EPISODE[(bar - 1) % 4] : root;
      note('viola', 60, answerRoot + 4 - motif[(s + 6) % 8], .92, .17);
    } else if (bar >= 12 && accent) {
      note('viola', 60, root + (dance ? 1 : 2), dance ? .65 : 3.5, .15);
    }
  }

  note(voice, midi, t, duration, volume) {
    const ctx = this.ctx, osc = ctx.createOscillator(), env = ctx.createGain();
    const pluck = voice === 'pluck', attack = pluck ? .004 : .034;
    osc.setPeriodicWave(this.waves[voice]);
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    if (!pluck) {
      osc.detune.setValueAtTime(-5, t);
      osc.detune.linearRampToValueAtTime(1, t + attack);
    }
    env.gain.setValueAtTime(.0001, t);
    env.gain.exponentialRampToValueAtTime(volume, t + attack);
    env.gain.exponentialRampToValueAtTime(volume * (pluck ? .035 : .76), t + duration);
    env.gain.exponentialRampToValueAtTime(.0001, t + duration + .06);
    osc.connect(env); env.connect(this.filter);
    osc.onended = () => { osc.disconnect(); env.disconnect(); };
    osc.start(t); osc.stop(t + duration + .065);
  }
}
