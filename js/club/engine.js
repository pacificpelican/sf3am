// Generative house / trance engine for Foundation Nightclub, with a rock style for Scaffold. Pure WebAudio, look-ahead scheduler, routed into G.audio.music.
// Public: new DJEngine(audio) -> start(), stop(), setKey(0..11), setBpm(100..150), setTimbre(0..1), setStyle('house'|'trance'|'rock'),
// triggerDrop(), setOutsideMix(lowpassHz, level), drain(now, cb), level(), plus fields phase/step/bar/bpmNow/key/style/timbre.
import { G } from '../core.js';

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = k => NOTES[((k % 12) + 12) % 12];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// chord = [root offset from key, quality]
const PROG = {
  house: [[0, 'm7'], [10, 'M'], [8, 'M'], [10, 'M']],
  trance: [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']],
  rock: [[0, 'M'], [8, 'M'], [3, 'M'], [10, 'M']],
};
const QUAL = { m: [0, 3, 7, 12], m7: [0, 3, 7, 10], M: [0, 4, 7, 12] };
const HOUSE_BASS = { 2: 0, 3: 0, 6: 0, 10: 0, 11: 12, 14: 7 };
const ARP_PAT = [0, 2, 1, 3, 2, 1, 3, 2, 0, 2, 1, 3, 2, 3, 1, 2];
const LEAD_PAT = [3, -1, 2, -1, 0, -1, 2, -1, 3, -1, 1, -1, 2, -1, 0, -1];
const LOOK = 0.14, TICK_MS = 25;

export class DJEngine {
  constructor(audio) {
    this.audio = audio; const ctx = this.ctx = audio.ctx;
    this.key = 9; this.bpm = 124; this.bpmNow = 124; this.timbre = 0.5; this.style = 'house';
    this.pendingKey = null; this.pendingStyle = null; this.dropRequested = false; this.dropNow = false;
    this.phase = 'groove'; this.phaseBar = 0; this.buildBars = 4; this.dropBars = 8;
    this.step = 0; this.bar = 0; this.nextT = 0; this.running = false; this.events = []; this.timer = 0;
    this.level0 = 0.58; this._paused = false; this.risers = []; this.lastDropBar = -99;
    this.chordRoot = 0; this.chord = QUAL.m7;

    this.master = ctx.createGain(); this.master.gain.value = 0;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 22000; this.lp.Q.value = 0.5;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16; this.comp.ratio.value = 5; this.comp.attack.value = 0.004; this.comp.release.value = 0.18;
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 256; this.analyser.smoothingTimeConstant = 0.6;
    this.out = ctx.createGain();
    this.out.connect(this.lp); this.lp.connect(this.comp); this.comp.connect(this.master); this.master.connect(audio.music);
    this.master.connect(this.analyser);
    this.drums = ctx.createGain(); this.drums.connect(this.out);
    this.duck = ctx.createGain(); this.duck.connect(this.out);
    this.bassBus = ctx.createGain(); this.bassBus.connect(this.duck);
    this.padBus = ctx.createGain(); this.padBus.gain.value = 0.9; this.padBus.connect(this.duck);
    this.leadBus = ctx.createGain(); this.leadBus.connect(this.duck);
    // dotted-eighth echo for arps / stabs
    this.delay = ctx.createDelay(1.2); this.fb = ctx.createGain(); this.fb.gain.value = 0.36; this.wet = ctx.createGain(); this.wet.gain.value = 0.3;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2800;
    this.leadBus.connect(this.delay); this.delay.connect(dlp); dlp.connect(this.fb); this.fb.connect(this.delay); dlp.connect(this.wet); this.wet.connect(this.out);
    const n = ctx.sampleRate | 0, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    this.fbuf = new Uint8Array(this.analyser.frequencyBinCount);
    this._lvl = { bass: 0, all: 0 };
    this._tickBound = () => this._tick();
  }

  // ---------- control ----------
  start() {
    if (this.running) return; this.running = true;
    const t = this.ctx.currentTime; this.nextT = t + 0.08; this.step = 0; this.bar = 0; this.phase = 'groove'; this.phaseBar = 0;
    const m = this.master.gain; m.cancelScheduledValues(t); m.setValueAtTime(m.value, t); m.linearRampToValueAtTime(this.level0, t + 1.2);
    this.timer = setInterval(this._tickBound, TICK_MS);
  }
  stop(fade = 0.9) {
    if (!this.running) return; this.running = false; clearInterval(this.timer);
    const t = this.ctx.currentTime, m = this.master.gain; m.cancelScheduledValues(t); m.setValueAtTime(m.value, t); m.linearRampToValueAtTime(0, t + fade);
    this._killRisers(t + fade);
    setTimeout(() => { if (!this.running) { try { this.master.disconnect(); this.analyser.disconnect(); } catch { /* ignore */ } } }, fade * 1000 + 800);
  }
  setKey(k, now = false) { k = ((Math.round(k) % 12) + 12) % 12; if (now) { this.key = k; this.pendingKey = null; } else this.pendingKey = k !== this.key ? k : null; }
  setBpm(b) { this.bpm = Math.max(100, Math.min(150, b)); }
  setTimbre(t) { this.timbre = Math.max(0, Math.min(1, t)); }
  setStyle(s, now = false) { if (now) { this.style = s; this.pendingStyle = null; } else this.pendingStyle = s !== this.style ? s : null; }
  triggerDrop() {
    if (this.phase === 'groove') { if (this.dropRequested) return 'queued'; this.dropRequested = true; return 'build'; }
    if (this.phase === 'build') { this.dropNow = true; return 'drop'; }
    return 'busy';
  }
  setOutsideMix(freq, level) {
    const t = this.ctx.currentTime;
    this.lp.frequency.setTargetAtTime(freq, t, 0.15);
    this.level0 = level; if (this.running && !this._paused) this.master.gain.setTargetAtTime(level, t, 0.2);
  }
  get stepDur() { return 60 / this.bpmNow / 4; }
  get progress() { return this.phase === 'build' ? (this.phaseBar * 16 + (this.step % 16)) / (this.buildBars * 16) : 0; }

  level() {
    this.analyser.getByteFrequencyData(this.fbuf);
    const f = this.fbuf; let b = 0, a = 0;
    for (let i = 0; i < 3; i++) b += f[i];
    for (let i = 0; i < 40; i++) a += f[i];
    this._lvl.bass = b / 3 / 255; this._lvl.all = a / 40 / 255; return this._lvl;
  }
  drain(now, cb) {
    const ev = this.events, lat = (this.ctx.outputLatency || this.ctx.baseLatency || 0.02);
    while (ev.length && ev[0].t + lat <= now) cb(ev.shift());
  }
  _emit(t, type, a) { if (this.events.length < 64) this.events.push({ t, type, a }); }

  // ---------- scheduler ----------
  _tick() {
    const ctx = this.ctx; if (!this.running) return;
    if (G.paused) {
      if (!this._paused) { this._paused = true; this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.08); }
      return;
    }
    if (this._paused) { this._paused = false; this.master.gain.setTargetAtTime(this.level0, ctx.currentTime, 0.2); this.nextT = Math.max(this.nextT, ctx.currentTime + 0.05); }
    if (this.nextT < ctx.currentTime - 0.2) this.nextT = ctx.currentTime + 0.05;
    let guard = 0;
    while (this.nextT < ctx.currentTime + LOOK && guard++ < 16) {
      this._step(this.step, this.nextT);
      this.bpmNow += (this.bpm - this.bpmNow) * 0.12;
      this.nextT += this.stepDur; this.step++;
    }
  }

  _step(step, t) {
    const s = step % 16, sd = this.stepDur;
    if (s === 0) this._barStart(t);
    const house = this.style === 'house', rock = this.style === 'rock', ph = this.phase, bb = this.phaseBar;
    const building = ph === 'build', lastBuildBar = building && bb === this.buildBars - 1;
    if (s % 4 === 0) this._emit(t, 'beat', s / 4);

    if (rock) {
      if ((s === 0 || s === 8 || (s === 14 && ph === 'drop')) && !lastBuildBar) { this._kick(t, building ? 0.72 : 1.08); this._duckAt(t, sd * 3.4); }
      if (!building) {
        if (s === 4 || s === 12) this._snare(t, 0.48);
        if (s % 2 === 0) this._hat(t, s === 14, s === 14 ? 0.17 : 0.08);
      } else if (s % 2 === 0 && bb >= 1) this._hat(t, false, 0.05);
    } else if (s % 4 === 0 && !lastBuildBar) { this._kick(t, building ? 0.7 : 1); this._duckAt(t, sd * 3.4); }
    if (!rock && (!building || bb >= 1)) {
      if (house) {
        if (s % 4 === 2) this._hat(t, true, 0.13);
        else if (s % 2 === 1 && ph === 'drop') this._hat(t, false, 0.06);
        if (s === 4 || s === 12) this._clap(t, 0.32);
      } else {
        if (s % 2 === 0 && s % 4 !== 0) this._hat(t, s % 4 === 2, s % 4 === 2 ? 0.12 : 0.08);
        else if (s % 2 === 1) this._hat(t, false, 0.05);
        if (s === 4 || s === 12) this._clap(t, 0.26);
      }
    }
    if (!building) {
      const bm = this._bassMidi();
      if (rock) { if (s === 0 || s === 6 || s === 8 || s === 14) this._bass(t, bm + (s === 14 ? 12 : 0), sd * 1.8, 0.54); }
      else if (house) { if (HOUSE_BASS[s] != null) this._bass(t, bm + HOUSE_BASS[s], sd * (s === 3 ? 0.9 : 1.6), 0.5); }
      else if (s % 4 !== 0) this._bass(t, bm + (s % 4 === 2 ? 12 : 0), sd * 0.8, 0.42);
    }
    if (s === 0 && !rock) this._pad(t, sd * 16);
    if (rock) {
      if (s === 0 || s === 8) this._guitar(t, this._bassMidi() + 24, sd * (s === 0 ? 6 : 4), 0.12);
      if (ph === 'drop' && (s === 2 || s === 6 || s === 10 || s === 14)) this._riff(t, this._bassMidi() + 48 + this.chord[LEAD_PAT[s] < 0 ? 0 : LEAD_PAT[s] % 4], sd * 1.3);
    } else if (house) {
      if (s === 3 || s === 6 || s === 11 || (ph === 'drop' && s === 14)) this._stab(t, sd * 1.2);
    } else {
      if (!building || bb >= 1) this._arp(t, this._bassMidi() + 36 + this.chord[ARP_PAT[s] % 4], sd * 1.1);
      if (ph === 'drop' && LEAD_PAT[s] >= 0) this._lead(t, this._bassMidi() + 48 + this.chord[LEAD_PAT[s] % 4], sd * 1.8);
    }
    if (building) {
      const rate = bb === 0 ? 8 : bb === 1 ? 4 : bb === 2 ? 2 : 1, prog = this.progress;
      if (lastBuildBar) { if (s < 14) this._snare(t, 0.1 + prog * 0.22); } // last two steps: silence before the drop
      else if (s % rate === 0) this._snare(t, 0.08 + prog * 0.2);
    }
    if (s === 0 && ph === 'drop' && bb === 0) { this._crash(t); this._boom(t); }
    if (s === 0 && ph === 'groove' && this.bar % 8 === 0 && this.bar > 0) this._crash(t, 0.1);
  }

  _bassMidi() { return 33 + ((this.key - 9 + 12) % 12) + this.chordRoot; }

  _barStart(t) {
    this.bar++;
    if (this.pendingKey != null) { const o = this.key; this.key = this.pendingKey; this.pendingKey = null; this._emit(t, 'key', { from: o, to: this.key }); }
    if (this.pendingStyle) { this.style = this.pendingStyle; this.pendingStyle = null; this._emit(t, 'style', this.style); }
    const ph = this.phase;
    if (ph === 'groove' && this.dropRequested) {
      this.dropRequested = false; this.phase = 'build'; this.phaseBar = 0; this._emit(t, 'build', this.buildBars); this._startRiser(t);
    } else if (ph === 'build') {
      this.phaseBar++;
      if (this.phaseBar >= this.buildBars || this.dropNow) {
        this.dropNow = false; this.phase = 'drop'; this.phaseBar = 0; this.lastDropBar = this.bar;
        this._killRisers(t); this._emit(t, 'drop', this.bar);
      }
    } else if (ph === 'drop') {
      this.phaseBar++;
      if (this.phaseBar >= this.dropBars) { this.phase = 'groove'; this.phaseBar = 0; this._emit(t, 'settle', null); }
    }
    const pr = PROG[this.style][this.bar % 4];
    this.chordRoot = pr[0]; this.chord = QUAL[pr[1]];
    this._emit(t, 'bar', this.bar);
    this.delay.delayTime.setValueAtTime(Math.min(1.1, this.stepDur * 3), t);
  }

  // ---------- voices ----------
  _end(src, ...nodes) { src.onended = () => { try { src.disconnect(); nodes.forEach(n => n.disconnect()); } catch { /* ignore */ } }; }
  _later(ms, ...nodes) { setTimeout(() => { try { nodes.forEach(n => n.disconnect()); } catch { /* ignore */ } }, ms); }
  _duckAt(t, dur) { const g = this.duck.gain; g.setValueAtTime(0.28, t); g.linearRampToValueAtTime(1, t + dur); }
  _kick(t, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(165, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * 0.95, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    o.connect(g); g.connect(this.drums); o.start(t); o.stop(t + 0.42); this._end(o, g);
    const k = c.createOscillator(), kg = c.createGain(); k.type = 'triangle'; k.frequency.setValueAtTime(900, t); k.frequency.exponentialRampToValueAtTime(120, t + 0.02);
    kg.gain.setValueAtTime(vol * 0.22, t); kg.gain.exponentialRampToValueAtTime(0.001, t + 0.03); k.connect(kg); kg.connect(this.drums); k.start(t); k.stop(t + 0.04); this._end(k, kg);
  }
  _noiseSrc(t, dur, type, freq, q = 0.7) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f); f.connect(g); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02); this._end(s, f, g);
    g.filt = f; return g;
  }
  _hat(t, open, vol) {
    const dur = open ? 0.2 : 0.045, g = this._noiseSrc(t, dur, 'highpass', open ? 6500 : 8500);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); g.connect(this.drums);
  }
  _clap(t, vol) {
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.011, g = this._noiseSrc(tt, 0.2, 'bandpass', 1300, 0.9);
      g.gain.setValueAtTime(vol * (i < 2 ? 0.7 : 1), tt); g.gain.exponentialRampToValueAtTime(0.001, tt + (i < 2 ? 0.02 : 0.17)); g.connect(this.drums);
    }
  }
  _snare(t, vol) {
    const g = this._noiseSrc(t, 0.16, 'bandpass', 2600, 0.8);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); g.connect(this.drums);
  }
  _crash(t, vol = 0.22) {
    const g = this._noiseSrc(t, 1.7, 'highpass', 3800);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.6); g.connect(this.drums);
  }
  _boom(t) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.9);
    g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.0); o.connect(g); g.connect(this.drums); o.start(t); o.stop(t + 1.05); this._end(o, g);
  }
  _bass(t, midi, dur, vol) {
    const c = this.ctx, f = mtof(midi), o = c.createOscillator(), o2 = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain();
    o.type = this.style === 'house' ? 'sawtooth' : 'square'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f;
    fl.type = 'lowpass'; fl.Q.value = 5;
    const base = 110 + this.timbre * 260, top = 500 + this.timbre * 2300;
    fl.frequency.setValueAtTime(top, t); fl.frequency.exponentialRampToValueAtTime(base, t + Math.max(0.08, dur * 0.8));
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.04);
    o.connect(fl); o2.connect(g); fl.connect(g); g.connect(this.bassBus);
    o.start(t); o2.start(t); o.stop(t + dur + 0.06); o2.stop(t + dur + 0.06); this._end(o, fl, g); this._end(o2);
  }
  _saws(dest, midi, n, spread, t, t1) {
    const c = this.ctx, f = mtof(midi);
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = (i - (n - 1) / 2) * spread;
      o.connect(dest); o.start(t); o.stop(t1); this._end(o);
    }
  }
  _pad(t, dur) {
    const c = this.ctx, root = this._bassMidi() + 24, fl = c.createBiquadFilter(), g = c.createGain();
    const trance = this.style === 'trance', build = this.phase === 'build';
    fl.type = 'lowpass'; fl.Q.value = 1.2;
    const cut = 450 + this.timbre * (trance ? 5200 : 3400);
    fl.frequency.setValueAtTime(build ? cut * 0.5 : cut * 0.8, t); fl.frequency.linearRampToValueAtTime(build ? cut * 2.2 : cut, t + dur * 0.8);
    const v = trance ? 0.05 : 0.036;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + (trance ? 0.25 : 0.08)); g.gain.setValueAtTime(v, t + dur * 0.8); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.25);
    const spread = 8 + this.timbre * 22;
    fl.connect(g); g.connect(this.padBus);
    for (let i = 0; i < 3; i++) this._saws(fl, root + this.chord[i], 4, spread, t, t + dur + 0.3);
    this._saws(fl, root - 12, 2, spread, t, t + dur + 0.3);
    this._later((dur + 1) * 1000 + 400, fl, g);
  }
  _stab(t, dur) {
    const c = this.ctx, root = this._bassMidi() + 24, fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass'; fl.Q.value = 2.5;
    fl.frequency.setValueAtTime(900 + this.timbre * 5200, t); fl.frequency.exponentialRampToValueAtTime(350 + this.timbre * 700, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.08);
    fl.connect(g); g.connect(this.leadBus);
    for (let i = 0; i < 4; i++) this._saws(fl, root + this.chord[i] + (i === 3 ? 0 : 12), 2, 9 + this.timbre * 12, t, t + dur + 0.12);
    this._later((dur + 1) * 1000, fl, g);
  }
  _arp(t, midi, dur) {
    const c = this.ctx, fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass'; fl.Q.value = 3;
    fl.frequency.setValueAtTime(700 + this.timbre * 6000, t); fl.frequency.exponentialRampToValueAtTime(300 + this.timbre * 700, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.085, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    fl.connect(g); g.connect(this.leadBus); this._saws(fl, midi, 2, 12, t, t + dur + 0.03);
    this._later((dur + 0.5) * 1000, fl, g);
  }
  _lead(t, midi, dur) {
    const c = this.ctx, fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass'; fl.frequency.value = 1500 + this.timbre * 7000; fl.Q.value = 1;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.065, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    fl.connect(g); g.connect(this.leadBus); this._saws(fl, midi, 3, 14 + this.timbre * 10, t, t + dur + 0.03);
    this._later((dur + 0.5) * 1000, fl, g);
  }
  _guitar(t, midi, dur, vol) {
    const c = this.ctx, fl = c.createBiquadFilter(), sh = c.createWaveShaper(), g = c.createGain();
    fl.type = 'lowpass'; fl.Q.value = 1.6; fl.frequency.setValueAtTime(800 + this.timbre * 4200, t);
    fl.frequency.exponentialRampToValueAtTime(500 + this.timbre * 1600, t + dur);
    const curve = new Float32Array(256);
    for (let i = 0; i < curve.length; i++) { const x = i * 2 / (curve.length - 1) - 1; curve[i] = Math.tanh(x * 2.8); }
    sh.curve = curve; sh.oversample = '2x';
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.setValueAtTime(vol * 0.75, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    fl.connect(sh); sh.connect(g); g.connect(this.leadBus);
    for (const d of [0, 7, 12]) this._saws(fl, midi + d, 2, 7 + this.timbre * 7, t, t + dur + 0.04);
    this._later((dur + 0.6) * 1000, fl, sh, g);
  }
  _riff(t, midi, dur) {
    const c = this.ctx, o = c.createOscillator(), fl = c.createBiquadFilter(), sh = c.createWaveShaper(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = mtof(midi);
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(1400 + this.timbre * 6500, t); fl.Q.value = 3.5;
    const curve = new Float32Array(128);
    for (let i = 0; i < curve.length; i++) { const x = i * 2 / (curve.length - 1) - 1; curve[i] = Math.tanh(x * 4); }
    sh.curve = curve; sh.oversample = '2x';
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.085, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(fl); fl.connect(sh); sh.connect(g); g.connect(this.leadBus);
    o.start(t); o.stop(t + dur + 0.03); this._end(o, fl, sh, g);
  }
  _startRiser(t) {
    const c = this.ctx, total = this.buildBars * 16 * this.stepDur;
    const g = this._noiseSrc(t, total + 0.1, 'bandpass', 300, 2.5);
    g.filt.frequency.setValueAtTime(300, t); g.filt.frequency.exponentialRampToValueAtTime(9000, t + total);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22, t + total); g.connect(this.drums);
    const o = c.createOscillator(), og = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(1500, t + total);
    og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(0.045, t + total * 0.95); og.gain.linearRampToValueAtTime(0.0001, t + total);
    o.connect(og); og.connect(this.drums); o.start(t); o.stop(t + total + 0.1); this._end(o, og);
    this.risers.push({ og, g });
  }
  _killRisers(t) {
    for (const r of this.risers) { try { r.g.gain.cancelScheduledValues(t); r.g.gain.setTargetAtTime(0, t, 0.02); r.og.gain.cancelScheduledValues(t); r.og.gain.setTargetAtTime(0, t, 0.02); } catch { /* ignore */ } }
    this.risers.length = 0;
  }
}
