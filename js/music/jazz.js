// Generative old-school jazz trio + horn for the Scaffold app. Pure WebAudio, look-ahead scheduler, routed into G.audio.music.
// Same control surface as club/engine.js (start/stop/setOutsideMix/level) so Scaffold can drive either engine.
// Grid: 12 ticks per 4/4 bar (triplets), so swung eighths fall on ticks 0 and 2 of each beat.
import { G } from '../core.js';

const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const LOOK = 0.15, TICK_MS = 25;

const INTERVALS = { maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], '7': [0, 4, 7, 10], m7b5: [0, 3, 6, 10] };
const SCALES = {
  maj7: [0, 2, 4, 5, 7, 9, 11], m7: [0, 2, 3, 5, 7, 9, 10], '7': [0, 2, 4, 5, 7, 9, 10], m7b5: [0, 2, 3, 5, 6, 8, 10],
};
const BLUES_SCALE = [0, 2, 3, 4, 5, 7, 9, 10];
const VOICING = { maj7: [4, 11, 14, 7], m7: [3, 10, 14, 7], '7': [4, 10, 14, 9], m7b5: [3, 6, 10, 13] };

/** Each bar = [root offset from the key, quality]. */
export const FORMS = {
  blues: [[0, '7'], [5, '7'], [0, '7'], [0, '7'], [5, '7'], [5, '7'], [0, '7'], [9, '7'], [2, 'm7'], [7, '7'], [0, '7'], [7, '7']],
  standard: [[0, 'maj7'], [9, 'm7'], [2, 'm7'], [7, '7'], [4, 'm7'], [9, '7'], [2, 'm7'], [7, '7']],
  minor: [[0, 'm7'], [2, 'm7b5'], [7, '7'], [0, 'm7'], [5, 'm7'], [10, '7'], [2, 'm7b5'], [7, '7']],
};
const COMP = [[0, 5], [2, 8], [5], [3, 8], [0, 8], [2, 6, 9], [5, 9], [0, 3, 8], [], [8]];
const LAYOUT = [0, 2, 3, 5, 6, 8, 9, 11];

export class JazzEngine {
  constructor(audio) {
    this.audio = audio; const ctx = this.ctx = audio.ctx;
    this.key = 10; this.bpm = 132; this.bpmNow = 132; this.timbre = 0.5; this.form = 'blues';
    this.pending = null; this.formStart = 0; this.bar = 0; this.tick = 0; this.nextT = 0;
    this.running = false; this._paused = false; this.timer = 0; this.level0 = 0.5;
    this.melody = []; this.compPat = []; this.walk = [40, 40, 40, 40]; this.lastNote = 72; this.restBars = 0;
    this.chordNow = [0, 'm7']; this.lastBass = 40;

    this.master = ctx.createGain(); this.master.gain.value = 0;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 22000;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -20; this.comp.ratio.value = 3; this.comp.attack.value = 0.01; this.comp.release.value = 0.25;
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 256; this.analyser.smoothingTimeConstant = 0.6;
    this.out = ctx.createGain();
    this.out.connect(this.lp); this.lp.connect(this.comp); this.comp.connect(this.master); this.master.connect(audio.music);
    this.master.connect(this.analyser);
    this.drumBus = ctx.createGain(); this.drumBus.gain.value = 0.9; this.drumBus.connect(this.out);
    this.bassBus = ctx.createGain(); this.bassBus.connect(this.out);
    this.keysBus = ctx.createGain(); this.keysBus.gain.value = 0.8; this.keysBus.connect(this.out);
    this.hornBus = ctx.createGain(); this.hornBus.connect(this.out);
    // short slapback on the horn and keys
    this.delay = ctx.createDelay(0.6); this.delay.delayTime.value = 0.21;
    const fb = ctx.createGain(); fb.gain.value = 0.28;
    const wet = ctx.createGain(); wet.gain.value = 0.2;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2400;
    this.hornBus.connect(this.delay); this.keysBus.connect(this.delay); this.delay.connect(dlp); dlp.connect(fb); fb.connect(this.delay); dlp.connect(wet); wet.connect(this.out);

    const n = ctx.sampleRate | 0, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // vinyl crackle: faint hiss plus sparse pops
    const cl = (ctx.sampleRate * 4) | 0, cb = ctx.createBuffer(1, cl, ctx.sampleRate), cd = cb.getChannelData(0);
    for (let i = 0; i < cl; i++) cd[i] = (Math.random() * 2 - 1) * 0.04 + (Math.random() < 0.0009 ? (Math.random() * 2 - 1) * 0.9 : 0);
    this.crackle = cb;
    this.fbuf = new Uint8Array(this.analyser.frequencyBinCount);
    this._lvl = { bass: 0, all: 0 };
    this._tickBound = () => this._tick();
  }

  get tickDur() { return 60 / this.bpmNow / 3; }

  start() {
    if (this.running) return; this.running = true;
    const t = this.ctx.currentTime; this.nextT = t + 0.1; this.tick = 0; this.bar = 0; this.formStart = 0;
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.crackle; s.loop = true; f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 0.5; g.gain.value = 0.45;
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t); this._crk = s;
    const m = this.master.gain; m.cancelScheduledValues(t); m.setValueAtTime(m.value, t); m.linearRampToValueAtTime(this.level0, t + 1.5);
    this.timer = setInterval(this._tickBound, TICK_MS);
  }
  stop(fade = 0.9) {
    if (!this.running) return; this.running = false; clearInterval(this.timer);
    const t = this.ctx.currentTime, m = this.master.gain; m.cancelScheduledValues(t); m.setValueAtTime(m.value, t); m.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => { if (!this.running) { try { this._crk.stop(); this.master.disconnect(); this.analyser.disconnect(); } catch { /* ignore */ } } }, fade * 1000 + 800);
  }
  setKey(k) { this.key = ((Math.round(k) % 12) + 12) % 12; }
  setBpm(b) { this.bpm = Math.max(90, Math.min(190, b)); }
  setTimbre(t) { this.timbre = Math.max(0, Math.min(1, t)); }
  /** Applies at the next bar line and restarts the chord form there. */
  setTrack({ key, bpm, timbre, form }) { this.pending = { key, bpm, timbre, form: FORMS[form] ? form : this.form }; }
  setOutsideMix(freq, level) {
    const t = this.ctx.currentTime;
    this.lp.frequency.setTargetAtTime(freq, t, 0.15);
    this.level0 = level; if (this.running && !this._paused) this.master.gain.setTargetAtTime(level, t, 0.25);
  }
  level() {
    this.analyser.getByteFrequencyData(this.fbuf);
    const f = this.fbuf; let b = 0, a = 0;
    for (let i = 0; i < 3; i++) b += f[i];
    for (let i = 0; i < 40; i++) a += f[i];
    this._lvl.bass = b / 3 / 255; this._lvl.all = a / 40 / 255; return this._lvl;
  }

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
      this._step(this.tick, this.nextT);
      this.bpmNow += (this.bpm - this.bpmNow) * 0.05;
      this.nextT += this.tickDur; this.tick++;
    }
  }

  _chordAt(bar) { const f = FORMS[this.form]; return f[(((bar - this.formStart) % f.length) + f.length) % f.length]; }

  _step(tick, t) {
    const s = tick % 12, beat = (s / 3) | 0, sub = s % 3, td = this.tickDur;
    if (s === 0) this._barStart();
    // ride: ding on every beat plus the swung skip on 2 and 4; pedal hat on 2 and 4
    if (sub === 0) this._ride(t, beat === 0 || beat === 2 ? 0.075 : 0.09);
    else if (sub === 2 && (beat === 1 || beat === 3)) this._ride(t, 0.045);
    if (sub === 0 && (beat === 1 || beat === 3)) this._hat(t, 0.07);
    if (s === 0 && Math.random() < 0.3) this._kick(t, 0.22);
    if (s === 11 && Math.random() < 0.12) this._kick(t, 0.3);
    if (s === 8 && Math.random() < 0.22) this._brush(t, 0.05);
    if (s === 5 && Math.random() < 0.1) this._brush(t, 0.04);
    if (sub === 0) this._bass(t, this.walk[beat], td * 2.7, 0.5);
    if (this.compPat.includes(s)) this._comp(t + (Math.random() - 0.5) * 0.02, td * (Math.random() < 0.5 ? 2.2 : 4));
    for (const n of this.melody) if (n.tick === s) this._horn(t, n.midi, td * n.len);
  }

  _barStart() {
    this.bar++;
    if (this.pending) {
      const p = this.pending; this.pending = null;
      this.key = p.key; this.bpm = Math.max(90, Math.min(190, p.bpm)); this.timbre = p.timbre; this.form = p.form;
      this.formStart = this.bar; this.restBars = 1; this.lastBass = 40;
    }
    const cur = this._chordAt(this.bar), nxt = this._chordAt(this.bar + 1);
    this.chordNow = cur;
    this.walk = this._walkLine(cur, nxt);
    this.compPat = COMP[(Math.random() * COMP.length) | 0];
    this.melody = this._phrase(cur);
  }

  _rootPc(chord) { return (this.key + chord[0]) % 12; }

  _walkLine(cur, nxt) {
    const q = cur[1], iv = INTERVALS[q];
    const fold = m => { while (m > 55) m -= 12; while (m < 33) m += 12; return m; };
    const pickNear = (pc, ref) => { let m = 36 + pc; while (m - ref > 6) m -= 12; while (ref - m > 6) m += 12; return fold(m); };
    const b1 = pickNear(this._rootPc(cur), this.lastBass);
    const pool = [iv[1], iv[2], iv[3], SCALES[q][1]];
    const b2 = fold(b1 + pool[(Math.random() * 4) | 0] + (Math.random() < 0.3 ? -12 : 0));
    const b3 = fold(b1 + [iv[2], iv[3], iv[1]][(Math.random() * 3) | 0]);
    const nextRoot = pickNear(this._rootPc(nxt), b3);
    const b4 = fold(nextRoot + (Math.random() < 0.55 ? -1 : 1));
    this.lastBass = b4;
    return [b1, b2, b3, b4];
  }

  _phrase(chord) {
    if (this.restBars > 0) { this.restBars--; return []; }
    if (Math.random() < 0.3) { this.restBars = 1; if (Math.random() < 0.4) return []; }
    const q = chord[1], rootPc = this._rootPc(chord), iv = INTERVALS[q];
    const scale = this.form === 'blues' && q === '7' ? BLUES_SCALE : SCALES[q];
    const rel = m => (((m - rootPc) % 12) + 12) % 12;
    const pool = [];
    for (let m = 60; m <= 86; m++) if (scale.includes(rel(m))) pool.push(m);
    const isTone = m => iv.includes(rel(m));
    const count = 3 + ((Math.random() * 5) | 0);
    const slots = LAYOUT.slice().sort(() => Math.random() - 0.5).slice(0, count).sort((a, b) => a - b);
    const out = [];
    let idx = 0, best = 1e9;
    pool.forEach((m, i) => { const d = Math.abs(m - this.lastNote); if (d < best) { best = d; idx = i; } });
    slots.forEach((tick, i) => {
      const r = Math.random();
      idx += r < 0.38 ? 1 : r < 0.76 ? -1 : r < 0.86 ? 2 : r < 0.94 ? -2 : (Math.random() < 0.5 ? 3 : -3);
      idx = Math.max(0, Math.min(pool.length - 1, idx));
      if (pool[idx] > 82) idx = Math.max(0, idx - 5);
      if (pool[idx] < 64) idx = Math.min(pool.length - 1, idx + 5);
      if (tick % 3 === 0 && !isTone(pool[idx]) && Math.random() < 0.65) {
        for (const off of [1, -1, 2, -2]) { const j = idx + off; if (pool[j] && isTone(pool[j])) { idx = j; break; } }
      }
      const next = slots[i + 1], room = (next != null ? next : 12) - tick;
      out.push({ tick, midi: pool[idx], len: Math.max(1.4, Math.min(room * (Math.random() < 0.5 ? 1 : 0.8), i === slots.length - 1 ? 5 : 3.2)) });
    });
    if (out.length) this.lastNote = out[out.length - 1].midi;
    return out;
  }

  // ---------- voices ----------
  _end(src, ...nodes) { src.onended = () => { try { src.disconnect(); nodes.forEach(n => n.disconnect()); } catch { /* ignore */ } }; }
  _noise(t, dur, type, freq, q = 0.7) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f); f.connect(g); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02); this._end(s, f, g);
    return g;
  }
  _ride(t, vol) {
    const g = this._noise(t, 0.38, 'bandpass', 6200, 1.2);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34); g.connect(this.drumBus);
    const c = this.ctx, o = c.createOscillator(), og = c.createGain(); o.type = 'sine'; o.frequency.value = 3350 + Math.random() * 40;
    og.gain.setValueAtTime(vol * 0.25, t); og.gain.exponentialRampToValueAtTime(0.0005, t + 0.2); o.connect(og); og.connect(this.drumBus); o.start(t); o.stop(t + 0.22); this._end(o, og);
  }
  _hat(t, vol) { const g = this._noise(t, 0.06, 'highpass', 7500); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05); g.connect(this.drumBus); }
  _brush(t, vol) { const g = this._noise(t, 0.14, 'bandpass', 2300, 0.6); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); g.connect(this.drumBus); }
  _kick(t, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28); o.connect(g); g.connect(this.drumBus); o.start(t); o.stop(t + 0.3); this._end(o, g);
  }
  _bass(t, midi, dur, vol) {
    t += Math.random() * 0.01;
    const c = this.ctx, f = mtof(midi), o = c.createOscillator(), o2 = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain(), g2 = c.createGain();
    o.type = 'triangle'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2; g2.gain.value = 0.22 + this.timbre * 0.2;
    fl.type = 'lowpass'; fl.frequency.value = 420 + this.timbre * 700; fl.Q.value = 0.8;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(vol * 0.35, t + dur * 0.5); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(fl); o2.connect(g2); g2.connect(fl); fl.connect(g); g.connect(this.bassBus);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05); this._end(o, fl, g); this._end(o2, g2);
    const click = this._noise(t, 0.03, 'bandpass', 900, 1); click.gain.setValueAtTime(vol * 0.18, t); click.gain.exponentialRampToValueAtTime(0.001, t + 0.025); click.connect(this.bassBus);
  }
  _comp(t, dur) {
    const chord = this.chordNow, base = 60 + this._rootPc(chord), v = VOICING[chord[1]];
    const notes = (Math.random() < 0.5 ? v.slice(0, 3) : v).map(i => { let m = base + i; while (m > 74) m -= 12; while (m < 55) m += 12; return m; });
    const c = this.ctx, fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass'; fl.frequency.value = 1500 + this.timbre * 3200; fl.Q.value = 0.5;
    const vel = 0.05 + Math.random() * 0.03;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.25);
    fl.connect(g); g.connect(this.keysBus);
    for (const m of notes) {
      const f = mtof(m), o = c.createOscillator(), o2 = c.createOscillator(), h = c.createGain();
      o.type = 'sine'; o.frequency.value = f; o2.type = 'triangle'; o2.frequency.value = f * 2; h.gain.value = 0.25;
      o.connect(fl); o2.connect(h); h.connect(fl);
      o.start(t); o2.start(t); o.stop(t + dur + 0.3); o2.stop(t + dur + 0.3); this._end(o); this._end(o2, h);
    }
    setTimeout(() => { try { fl.disconnect(); g.disconnect(); } catch { /* ignore */ } }, (dur + 1) * 1000);
  }
  _horn(t, midi, dur) {
    const c = this.ctx, f = mtof(midi), o = c.createOscillator(), o2 = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), fl = c.createBiquadFilter(), g = c.createGain(), g2 = c.createGain();
    o.type = 'triangle'; o.frequency.value = f; o2.type = 'sawtooth'; o2.frequency.value = f; g2.gain.value = 0.18;
    lfo.frequency.value = 5.2; lg.gain.value = 7; lfo.connect(lg); lg.connect(o.detune); lg.connect(o2.detune);
    fl.type = 'bandpass'; fl.frequency.value = 1100 + this.timbre * 1500; fl.Q.value = 0.9;
    const v = 0.11 + Math.random() * 0.03;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.035); g.gain.setValueAtTime(v * 0.85, t + Math.max(0.05, dur - 0.08)); g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.06);
    o.connect(fl); o2.connect(g2); g2.connect(fl); fl.connect(g); g.connect(this.hornBus);
    const end = t + dur + 0.1;
    o.start(t); o2.start(t); lfo.start(t); o.stop(end); o2.stop(end); lfo.stop(end);
    this._end(o, fl, g); this._end(o2, g2); this._end(lfo, lg);
  }
}
