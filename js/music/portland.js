// Portland Vintage: modern acoustic-electric & 80s keyboard jazz engine for Scaffold.
// Pure Web Audio with stereo room convolution, tape warmth, custom additive PeriodicWaves,
// FM Rhodes & vibraphone, fretless bass slides, expressive breathy leads, modal metallic cymbals,
// voice-led extended harmony, motivic composition, and AI-driven track blueprints.
import { G } from '../core.js';

const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LOOK = 0.16, TICK_MS = 25;

// Extended modern jazz chord library: rootless voicings, modal scales, and color tones.
const CHORDS = {
  maj9:    { v: [4, 7, 11, 14], s: [0, 2, 4, 6, 7, 9, 11], t: [4, 11, 14, 7] },
  'maj7#11': { v: [4, 6, 11, 14], s: [0, 2, 4, 6, 7, 9, 11], t: [6, 11, 4, 14] },
  m9:      { v: [3, 7, 10, 14], s: [0, 2, 3, 5, 7, 9, 10], t: [3, 10, 14, 7] },
  m11:     { v: [3, 10, 14, 17], s: [0, 2, 3, 5, 7, 9, 10], t: [3, 10, 17, 14] },
  '13':    { v: [4, 9, 10, 14], s: [0, 2, 4, 5, 7, 9, 10], t: [4, 10, 9, 14] },
  '7alt':  { v: [4, 8, 10, 15], s: [0, 1, 3, 4, 6, 8, 10], t: [4, 10, 15, 8] },
  sus13:   { v: [5, 9, 10, 14], s: [0, 2, 4, 5, 7, 9, 10], t: [5, 10, 14, 9] },
  m7b5:    { v: [3, 6, 10, 14], s: [0, 2, 3, 5, 6, 8, 10], t: [3, 6, 10, 14] },
  dim7:    { v: [3, 6, 9, 14],  s: [0, 2, 3, 5, 6, 8, 9, 11], t: [3, 6, 9, 0] },
};

export const GROOVES = {
  'nu-jazz':   { label: 'Nu-jazz',   steps: 16, bpm: [80, 98],  swing: 0.60, pads: 0.55 },
  fusion80s:   { label: '80s fusion', steps: 16, bpm: [96, 116], swing: 0.52, pads: 0.85 },
  modal:       { label: 'Modal',     steps: 16, bpm: [84, 108], swing: 0.57, pads: 0.75 },
  waltz:       { label: 'Jazz waltz', steps: 12, bpm: [96, 124], swing: 0.56, pads: 0.65 },
};

export const LEADS = ['flugel', 'vibes', 'flute', 'rhodes'];

// Curated 8-bar modern jazz progressions: [rootSemitoneOffset, chordQuality]
export const PROGRESSIONS = {
  'nu-jazz': [
    [[0, 'm11'], [0, 'm9'], [5, 'm11'], [10, 'sus13'], [8, 'maj9'], [7, '7alt'], [0, 'm11'], [7, '13']],
    [[0, 'maj9'], [9, 'm11'], [2, 'm9'], [7, 'sus13'], [4, 'm9'], [3, '13'], [2, 'm11'], [7, '7alt']],
    [[0, 'm9'], [8, 'maj7#11'], [5, 'm11'], [10, '13'], [3, 'maj9'], [2, 'm7b5'], [7, '7alt'], [0, 'm11']],
  ],
  fusion80s: [
    [[0, 'maj9'], [5, 'sus13'], [9, 'm11'], [2, '13'], [8, 'maj9'], [10, 'sus13'], [0, 'maj7#11'], [7, 'sus13']],
    [[0, 'm11'], [5, '13'], [10, 'maj9'], [3, 'maj7#11'], [2, 'm9'], [7, 'sus13'], [8, 'maj9'], [7, '7alt']],
    [[0, 'sus13'], [10, 'maj9'], [8, 'maj7#11'], [7, '13'], [5, 'm11'], [10, 'sus13'], [3, 'maj9'], [7, 'sus13']],
  ],
  modal: [
    [[0, 'm11'], [0, 'm11'], [2, 'm9'], [2, 'm9'], [5, 'maj7#11'], [5, 'maj7#11'], [10, 'sus13'], [7, '7alt']],
    [[0, 'maj7#11'], [0, 'maj9'], [9, 'm11'], [9, 'm9'], [5, 'maj7#11'], [4, 'm9'], [2, 'm11'], [7, 'sus13']],
  ],
  waltz: [
    [[0, 'maj9'], [11, 'm7b5'], [4, '7alt'], [9, 'm11'], [2, 'm9'], [7, '13'], [3, 'maj7#11'], [7, 'sus13']],
    [[0, 'm9'], [5, 'm11'], [10, '13'], [3, 'maj9'], [8, 'maj7#11'], [2, 'm7b5'], [7, '7alt'], [0, 'm11']],
  ],
};

// Parse AI-authored chord names (e.g. "Dm11", "BbMaj7#11", "G7alt", "F13sus") relative to a track key.
export function parseProgression(list, key) {
  if (!Array.isArray(list) || list.length < 4) return null;
  const out = [];
  for (const raw of list.slice(0, 8)) {
    const m = /^\s*([A-Ga-g])([#b♯♭]?)(.*)$/.exec(String(raw || ''));
    if (!m) continue;
    const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
    const pc = (base + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0) + 12) % 12;
    const off = (pc - key + 12) % 12;
    const q = m[3].toLowerCase().replace(/\s+/g, '');
    let qual = 'maj9';
    if (q.includes('m7b5') || q.includes('ø') || q.includes('half')) qual = 'm7b5';
    else if (q.includes('dim')) qual = 'dim7';
    else if (q.includes('alt') || q.includes('b9') || q.includes('#9') || q.includes('#5')) qual = '7alt';
    else if (q.includes('sus')) qual = 'sus13';
    else if (q.includes('#11') || q.includes('lyd')) qual = 'maj7#11';
    else if (q.includes('maj') || q.includes('Δ')) qual = 'maj9';
    else if (q.startsWith('m') || q.startsWith('-')) qual = q.includes('11') ? 'm11' : 'm9';
    else if (q.includes('13') || q.includes('9') || q.includes('7')) qual = '13';
    out.push([off, qual]);
  }
  return out.length >= 4 ? out : null;
}

// ---------- buffer & waveform synthesis helpers ----------

function makePinkNoise(ctx, seconds = 2) {
  const n = (ctx.sampleRate * seconds) | 0;
  const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  return buf;
}

// Warm intimate jazz-room stereo impulse response with early reflections + frequency-damped tail.
function makeRoomIR(ctx, duration = 1.45) {
  const sr = ctx.sampleRate, len = (sr * duration) | 0;
  const buf = ctx.createBuffer(2, len, sr);
  const early = [
    [0.011, 0.34, 0.22], [0.019, 0.20, 0.31], [0.031, 0.24, 0.18],
    [0.044, 0.16, 0.22], [0.061, 0.14, 0.12], [0.079, 0.10, 0.13],
  ];
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    for (const [sec, gl, gr] of early) {
      const idx = (sec * sr) | 0;
      if (idx < len) out[idx] += (ch === 0 ? gl : gr) * (Math.random() < 0.5 ? 1 : -1);
    }
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 3.1) * (1 - Math.exp(-t * 65));
      const raw = (Math.random() * 2 - 1) * env;
      // Progressive high-frequency damping over time (wood room absorption)
      const alpha = 0.16 + 0.28 * Math.exp(-t * 2.2);
      lp += alpha * (raw - lp);
      out[i] += lp * 0.36;
    }
  }
  return buf;
}

function makeTapeCurve(drive = 1.35) {
  const n = 1024, c = new Float32Array(n);
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    c[i] = Math.tanh(x * drive) / norm;
  }
  return c;
}

function makeWave(ctx, harmonics) {
  const real = new Float32Array(harmonics.length + 1);
  const imag = new Float32Array(harmonics.length + 1);
  for (let i = 0; i < harmonics.length; i++) imag[i + 1] = harmonics[i];
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

// ---------- engine ----------

export class PortlandJazzEngine {
  constructor(audio) {
    this.audio = audio;
    const ctx = this.ctx = audio.ctx;

    this.key = 2; // D
    this.bpm = 92; this.bpmNow = 92;
    this.timbre = 0.55;
    this.groove = 'nu-jazz';
    this.lead = 'flugel';
    this.swing = 0.59;
    this.prog = PROGRESSIONS['nu-jazz'][0];
    this.motif = [0, 2, 4, 6, 4, 2];

    this.pending = null;
    this.formStart = 0;
    this.bar = 0;
    this.stepIdx = 0;
    this.nextT = 0;
    this.running = false;
    this._paused = false;
    this.timer = 0;
    this.level0 = 0.5;

    // Musical memory for voice-leading, bass lines, and motivic solos
    this.prevVoicing = [57, 60, 64, 67];
    this.lastBass = 38;
    this.lastLead = 69;
    this.chordNow = [0, 'm11'];
    this.chordNext = [0, 'm9'];
    this.section = 'intro';
    this.barMelody = [];
    this.barComp = [];
    this.barBass = [];

    // Custom additive waveforms for warmer, more acoustic timbres
    this.waves = {
      rhodes:   makeWave(ctx, [1.0, 0.24, 0.08, 0.03, 0.015]),
      flugel:   makeWave(ctx, [1.0, 0.72, 0.44, 0.24, 0.13, 0.06, 0.025]),
      flute:    makeWave(ctx, [1.0, 0.18, 0.05, 0.015]),
      fretless: makeWave(ctx, [1.0, 0.62, 0.28, 0.12, 0.05, 0.02]),
      pad:      makeWave(ctx, [1.0, 0.52, 0.34, 0.18, 0.10, 0.06, 0.03, 0.015]),
    };
    this.noise = makePinkNoise(ctx, 2.2);
    this.ir = makeRoomIR(ctx, 1.45);

    // Master chain: dry + reverb + chorus -> tape warmth -> lp -> glue comp -> master -> audio.music
    this.master = ctx.createGain(); this.master.gain.value = 0;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 22000;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -18; this.comp.ratio.value = 2.8; this.comp.attack.value = 0.012; this.comp.release.value = 0.22;
    this.tape = ctx.createWaveShaper(); this.tape.curve = makeTapeCurve(1.3); this.tape.oversample = '2x';
    this.out = ctx.createGain();
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 256; this.analyser.smoothingTimeConstant = 0.65;

    this.out.connect(this.tape);
    this.tape.connect(this.lp);
    this.lp.connect(this.comp);
    this.comp.connect(this.master);
    this.master.connect(audio.music);
    this.master.connect(this.analyser);

    // Stereo room reverb bus
    this.reverbSend = ctx.createGain(); this.reverbSend.gain.value = 0.42;
    this.convolver = ctx.createConvolver(); this.convolver.buffer = this.ir;
    this.reverbOut = ctx.createGain(); this.reverbOut.gain.value = 0.58;
    this.reverbSend.connect(this.convolver);
    this.convolver.connect(this.reverbOut);
    this.reverbOut.connect(this.out);

    // Subtle stereo chorus for 80s keyboard/pad shimmer
    this.chorusIn = ctx.createGain();
    this.chorusL = ctx.createDelay(0.05); this.chorusL.delayTime.value = 0.011;
    this.chorusR = ctx.createDelay(0.05); this.chorusR.delayTime.value = 0.015;
    this.chorusPanL = this._panner(-0.7); this.chorusPanR = this._panner(0.7);
    this.chorusWet = ctx.createGain(); this.chorusWet.gain.value = 0.34;
    this.chorusLfo = ctx.createOscillator(); this.chorusLfo.frequency.value = 0.48;
    const cDepthL = ctx.createGain(); cDepthL.gain.value = 0.0024;
    const cDepthR = ctx.createGain(); cDepthR.gain.value = -0.0024;
    this.chorusLfo.connect(cDepthL); cDepthL.connect(this.chorusL.delayTime);
    this.chorusLfo.connect(cDepthR); cDepthR.connect(this.chorusR.delayTime);
    this.chorusIn.connect(this.chorusL); this.chorusL.connect(this.chorusPanL); this.chorusPanL.connect(this.chorusWet);
    this.chorusIn.connect(this.chorusR); this.chorusR.connect(this.chorusPanR); this.chorusPanR.connect(this.chorusWet);
    this.chorusWet.connect(this.out);
    this.chorusWet.connect(this.reverbSend);

    // Instrument buses
    this.drumBus = ctx.createGain(); this.drumBus.gain.value = 0.88;
    this.drumBus.connect(this.out);
    const drumRev = ctx.createGain(); drumRev.gain.value = 0.24;
    this.drumBus.connect(drumRev); drumRev.connect(this.reverbSend);

    this.bassBus = ctx.createGain(); this.bassBus.gain.value = 0.96;
    this.bassBus.connect(this.out);
    const bassRev = ctx.createGain(); bassRev.gain.value = 0.06;
    this.bassBus.connect(bassRev); bassRev.connect(this.reverbSend);

    // Suitcase Rhodes bus with gentle stereo autopan tremolo
    this.keysBus = ctx.createGain(); this.keysBus.gain.value = 0.85;
    this.keysPan = this._panner(-0.12);
    this.tremLfo = ctx.createOscillator(); this.tremLfo.frequency.value = 3.2;
    this.tremDepth = ctx.createGain(); this.tremDepth.gain.value = 0.28;
    this.tremLfo.connect(this.tremDepth);
    if (this.keysPan.pan) this.tremDepth.connect(this.keysPan.pan);
    this.keysBus.connect(this.keysPan);
    this.keysPan.connect(this.out);
    this.keysPan.connect(this.chorusIn);
    const keysRev = ctx.createGain(); keysRev.gain.value = 0.45;
    this.keysPan.connect(keysRev); keysRev.connect(this.reverbSend);

    // Lush 80s poly pad bus
    this.padBus = ctx.createGain(); this.padBus.gain.value = 0.6;
    this.padBus.connect(this.chorusIn);
    const padRev = ctx.createGain(); padRev.gain.value = 0.65;
    this.padBus.connect(padRev); padRev.connect(this.reverbSend);

    // Expressive lead bus with warm stereo space echo
    this.leadBus = ctx.createGain(); this.leadBus.gain.value = 0.92;
    this.leadPan = this._panner(0.14);
    this.leadBus.connect(this.leadPan);
    this.leadPan.connect(this.out);
    const leadRev = ctx.createGain(); leadRev.gain.value = 0.52;
    this.leadPan.connect(leadRev); leadRev.connect(this.reverbSend);
    this.echo = ctx.createDelay(0.9); this.echo.delayTime.value = 0.32;
    const echoLp = ctx.createBiquadFilter(); echoLp.type = 'lowpass'; echoLp.frequency.value = 2100;
    const echoFb = ctx.createGain(); echoFb.gain.value = 0.24;
    const echoWet = ctx.createGain(); echoWet.gain.value = 0.16;
    const echoPan = this._panner(-0.35);
    this.leadBus.connect(this.echo); this.echo.connect(echoLp); echoLp.connect(echoFb); echoFb.connect(this.echo);
    echoLp.connect(echoWet); echoWet.connect(echoPan); echoPan.connect(this.out);

    this.fbuf = new Uint8Array(this.analyser.frequencyBinCount);
    this._lvl = { bass: 0, all: 0 };
    this._tickBound = () => this._tick();
  }

  _panner(val) {
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner(); p.pan.value = val; return p;
    }
    return this.ctx.createGain();
  }

  get stepsPerBar() { return (GROOVES[this.groove] || GROOVES['nu-jazz']).steps; }
  get stepDur() { return 60 / this.bpmNow / 4; } // 16th-note grid

  start() {
    if (this.running) return;
    this.running = true;
    const t = this.ctx.currentTime;
    this.nextT = t + 0.12;
    this.stepIdx = 0;
    this.bar = 0;
    this.formStart = 0;
    try { this.chorusLfo.start(t); this.tremLfo.start(t); } catch { /* already started */ }
    const m = this.master.gain;
    m.cancelScheduledValues(t); m.setValueAtTime(m.value, t); m.linearRampToValueAtTime(this.level0, t + 1.4);
    this.timer = setInterval(this._tickBound, TICK_MS);
  }

  stop(fade = 0.9) {
    if (!this.running) return;
    this.running = false;
    clearInterval(this.timer);
    const t = this.ctx.currentTime, m = this.master.gain;
    m.cancelScheduledValues(t); m.setValueAtTime(m.value, t); m.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => {
      if (!this.running) {
        try {
          this.chorusLfo.stop(); this.tremLfo.stop();
          this.master.disconnect(); this.analyser.disconnect();
        } catch { /* ignore */ }
      }
    }, fade * 1000 + 800);
  }

  setKey(k) { this.key = ((Math.round(k) % 12) + 12) % 12; }
  setBpm(b) { this.bpm = clamp(b, 72, 136); }
  setTimbre(t) { this.timbre = clamp(t, 0, 1); }

  setTrack({ key, bpm, timbre, groove, lead, progression, motif, swing }, immediate = false) {
    const g = GROOVES[groove] ? groove : this.groove;
    const cfg = {
      key: key != null ? ((Math.round(key) % 12) + 12) % 12 : this.key,
      bpm: bpm != null ? clamp(bpm, 72, 136) : this.bpm,
      timbre: timbre != null ? clamp(timbre, 0, 1) : this.timbre,
      groove: g,
      lead: LEADS.includes(lead) ? lead : this.lead,
      prog: Array.isArray(progression) && progression.length >= 4 ? progression : PROGRESSIONS[g][0],
      motif: Array.isArray(motif) && motif.length >= 3 ? motif : [0, 2, 4, 6, 4, 2],
      swing: typeof swing === 'number' ? clamp(swing, 0.5, 0.66) : GROOVES[g].swing,
    };
    if (immediate) this._applyConfig(cfg);
    else this.pending = cfg;
  }

  _applyConfig(cfg) {
    this.key = cfg.key;
    this.bpm = cfg.bpm;
    if (!this.running) this.bpmNow = cfg.bpm;
    this.timbre = cfg.timbre;
    this.groove = cfg.groove;
    this.lead = cfg.lead;
    this.prog = cfg.prog;
    this.motif = cfg.motif;
    this.swing = cfg.swing;
    this.formStart = this.bar;
    this.lastBass = 36 + this.key;
    this.lastLead = 64 + this.key;
    // Sync stereo echo to dotted-eighth at track tempo
    this.echo.delayTime.setTargetAtTime(clamp((60 / this.bpm) * 0.75, 0.18, 0.65), this.ctx.currentTime, 0.2);
  }

  setOutsideMix(freq, level) {
    const t = this.ctx.currentTime;
    this.lp.frequency.setTargetAtTime(freq, t, 0.15);
    this.level0 = level;
    if (this.running && !this._paused) this.master.gain.setTargetAtTime(level, t, 0.25);
  }

  level() {
    this.analyser.getByteFrequencyData(this.fbuf);
    const f = this.fbuf; let b = 0, a = 0;
    for (let i = 0; i < 3; i++) b += f[i];
    for (let i = 0; i < 40; i++) a += f[i];
    this._lvl.bass = b / 3 / 255;
    this._lvl.all = a / 40 / 255;
    return this._lvl;
  }

  // ---------- look-ahead scheduler ----------

  _tick() {
    const ctx = this.ctx; if (!this.running) return;
    if (G.paused) {
      if (!this._paused) { this._paused = true; this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.08); }
      return;
    }
    if (this._paused) {
      this._paused = false;
      this.master.gain.setTargetAtTime(this.level0, ctx.currentTime, 0.2);
      this.nextT = Math.max(this.nextT, ctx.currentTime + 0.05);
    }
    if (this.nextT < ctx.currentTime - 0.25) this.nextT = ctx.currentTime + 0.05;
    let guard = 0;
    while (this.nextT < ctx.currentTime + LOOK && guard++ < 16) {
      this._step(this.stepIdx, this.nextT);
      this.bpmNow += (this.bpm - this.bpmNow) * 0.04;
      this.nextT += this.stepDur;
      this.stepIdx = (this.stepIdx + 1) % this.stepsPerBar;
    }
  }

  _chordAt(bar) {
    const p = this.prog;
    return p[(((bar - this.formStart) % p.length) + p.length) % p.length];
  }

  _rootPc(chord) { return (this.key + chord[0]) % 12; }

  _sectionFor(relBar) {
    const m = relBar % 32;
    if (m < 4) return 'intro';
    if (m < 12) return 'head';
    if (m < 20) return 'solo';
    if (m < 24) return 'bridge';
    if (m < 30) return 'headOut';
    return 'outro';
  }

  // Humanized swing + micro-pocket timing offset in seconds
  _feelOffset(s, isSnare = false) {
    const sd = this.stepDur;
    let off = 0;
    // Apply 16th-note swing on odd 16ths; gentle 8th swing on odd 8ths for modal/waltz
    if (s % 2 === 1) off += (this.swing - 0.5) * sd * 1.6;
    else if ((this.groove === 'modal' || this.groove === 'waltz') && s % 4 === 2) off += (this.swing - 0.5) * sd * 0.9;
    // Nu-jazz Dilla pocket: snare/rim sits slightly behind the beat
    if (isSnare && this.groove === 'nu-jazz') off += sd * 0.14;
    return off + (Math.random() - 0.5) * 0.007;
  }

  _barStart() {
    this.bar++;
    if (this.pending) {
      const p = this.pending; this.pending = null;
      this._applyConfig(p);
    }
    const rel = Math.max(0, this.bar - this.formStart);
    this.section = this._sectionFor(rel);
    this.chordNow = this._chordAt(this.bar);
    this.chordNext = this._chordAt(this.bar + 1);
    this.prevVoicing = this._voiceLead(this.prevVoicing, this.chordNow);
    this.barBass = this._composeBass(this.chordNow, this.chordNext, this.section);
    this.barComp = this._composeComp(this.section);
    this.barMelody = this._composeMelody(this.chordNow, rel, this.section);
  }

  _step(s, t) {
    if (s === 0) this._barStart();
    const spb = this.stepsPerBar;
    const sd = this.stepDur;
    const sec = this.section;
    const isOutroLast = sec === 'outro' && ((this.bar - this.formStart) % 32 === 31);

    // 1. Drums & Organic Pocket
    if (!isOutroLast) this._scheduleDrums(s, t, sd, sec);

    // 2. Fretless / Acoustic-Electric Bass
    for (const bn of this.barBass) {
      if (bn.step === s) {
        this._bassNote(t + this._feelOffset(s), bn.midi, bn.dur * sd, bn.vel, bn.slideFrom);
      }
    }

    // 3. Voice-led Suitcase Rhodes Comping
    for (const c of this.barComp) {
      if (c.step === s) {
        this._rhodesChord(t + this._feelOffset(s), this.prevVoicing, c.dur * sd, c.vel, c.roll);
      }
    }

    // 4. Warm 80s Poly Pad Swell on bar downbeat during lush sections
    if (s === 0 && (sec === 'head' || sec === 'bridge' || sec === 'headOut' || sec === 'outro')) {
      const padLevel = GROOVES[this.groove].pads * (sec === 'bridge' ? 1.15 : sec === 'outro' ? 1.0 : 0.72);
      if (padLevel > 0.25 && (sec === 'bridge' || sec === 'outro' || (this.bar % 2 === 0))) {
        this._padChord(t + 0.02, this.prevVoicing, spb * sd * (sec === 'outro' ? 1.35 : 0.96), 0.045 * padLevel);
      }
    }

    // 5. Expressive Lead Voice (motif head or motivic jazz solo)
    for (const mn of this.barMelody) {
      if (mn.step === s) {
        this._leadNote(t + this._feelOffset(s), mn.midi, mn.dur * sd, mn.vel, mn.legatoFrom);
      }
    }
  }

  // ---------- compositional brain ----------

  _voiceLead(prev, chord) {
    const rootPc = this._rootPc(chord);
    const intervals = (CHORDS[chord[1]] || CHORDS.maj9).v;
    const pcs = intervals.map(iv => (rootPc + iv) % 12);
    const next = [];
    for (let i = 0; i < pcs.length; i++) {
      const targetPc = pcs[i];
      const ref = prev[i] != null ? prev[i] : 60 + i * 3;
      let best = 60 + targetPc, bestD = 999;
      for (let oct = 3; oct <= 5; oct++) {
        const cand = oct * 12 + targetPc;
        if (cand < 50 || cand > 76) continue;
        const d = Math.abs(cand - ref);
        if (d < bestD) { bestD = d; best = cand; }
      }
      next.push(best);
    }
    return next.sort((a, b) => a - b);
  }

  _composeBass(cur, nxt, sec) {
    const fold = m => { while (m > 50) m -= 12; while (m < 31) m += 12; return m; };
    const near = (pc, ref) => {
      let m = 36 + pc;
      while (m - ref > 6) m -= 12;
      while (ref - m > 6) m += 12;
      return fold(m);
    };
    const root = near(this._rootPc(cur), this.lastBass);
    const nxtRoot = near(this._rootPc(nxt), root);
    const fifth = fold(root + 7);
    const info = CHORDS[cur[1]] || CHORDS.maj9;
    const third = fold(root + info.v[0]);
    const approach = fold(nxtRoot + (Math.random() < 0.6 ? -1 : 1));
    const notes = [];
    const soft = sec === 'intro' || sec === 'bridge' || sec === 'outro';

    if (this.groove === 'waltz') {
      notes.push({ step: 0, midi: root, dur: 4.5, vel: 0.62, slideFrom: Math.abs(root - this.lastBass) <= 5 ? this.lastBass : null });
      if (!soft) {
        notes.push({ step: 6, midi: fifth, dur: 2.2, vel: 0.44 });
        notes.push({ step: 10, midi: approach, dur: 2.0, vel: 0.46 });
      } else {
        notes.push({ step: 8, midi: third, dur: 3.5, vel: 0.4 });
      }
    } else if (this.groove === 'fusion80s') {
      // Syncopated 80s electric fretless groove
      notes.push({ step: 0, midi: root, dur: 2.6, vel: 0.64 });
      if (!soft) {
        notes.push({ step: 3, midi: root + 12 <= 52 ? root + 12 : fifth, dur: 1.6, vel: 0.42 });
        notes.push({ step: 6, midi: fifth, dur: 2.8, vel: 0.54, slideFrom: root });
        notes.push({ step: 10, midi: third, dur: 2.2, vel: 0.48 });
        notes.push({ step: 14, midi: approach, dur: 2.0, vel: 0.50 });
      } else {
        notes.push({ step: 8, midi: fifth, dur: 5.5, vel: 0.48, slideFrom: root });
      }
    } else if (this.groove === 'nu-jazz') {
      // Deep laid-back neo-soul / Glasper pocket
      notes.push({ step: 0, midi: root, dur: 5.5, vel: 0.66 });
      if (!soft) {
        if (Math.random() < 0.7) notes.push({ step: 6, midi: fifth, dur: 2.2, vel: 0.44 });
        notes.push({ step: 10, midi: Math.random() < 0.5 ? third : fifth, dur: 3.4, vel: 0.52, slideFrom: root });
        if (Math.random() < 0.75) notes.push({ step: 14, midi: approach, dur: 2.0, vel: 0.46 });
      } else {
        notes.push({ step: 10, midi: approach, dur: 4.5, vel: 0.42 });
      }
    } else {
      // Spacious modal jazz bass with singing slides
      notes.push({ step: 0, midi: root, dur: 6.5, vel: 0.58 });
      if (!soft) {
        notes.push({ step: 8, midi: fifth, dur: 4.2, vel: 0.48, slideFrom: root });
        notes.push({ step: 14, midi: approach, dur: 2.0, vel: 0.44 });
      }
    }
    if (notes.length) this.lastBass = notes[notes.length - 1].midi;
    return notes;
  }

  _composeComp(sec) {
    const soft = sec === 'intro' || sec === 'bridge' || sec === 'outro';
    if (this.groove === 'waltz') {
      return soft
        ? [{ step: 0, dur: 10, vel: 0.36, roll: 0.022 }]
        : [{ step: 0, dur: 5.5, vel: 0.40, roll: 0.018 }, { step: 6, dur: 4.5, vel: 0.30, roll: 0.012 }];
    }
    if (soft) {
      return [{ step: 0, dur: 13.5, vel: 0.36, roll: 0.024 }];
    }
    if (this.groove === 'fusion80s') {
      const pats = [
        [{ step: 0, dur: 4.5, vel: 0.42, roll: 0.012 }, { step: 6, dur: 3.0, vel: 0.36, roll: 0.01 }, { step: 11, dur: 4.2, vel: 0.34, roll: 0.014 }],
        [{ step: 0, dur: 5.5, vel: 0.40, roll: 0.015 }, { step: 8, dur: 2.5, vel: 0.32, roll: 0.01 }, { step: 14, dur: 2.2, vel: 0.30, roll: 0.008 }],
      ];
      return pats[this.bar % pats.length];
    }
    // Nu-jazz / modal warm syncopated Rhodes comping
    const pats = [
      [{ step: 0, dur: 6.5, vel: 0.40, roll: 0.018 }, { step: 10, dur: 5.2, vel: 0.32, roll: 0.015 }],
      [{ step: 0, dur: 8.5, vel: 0.38, roll: 0.020 }, { step: 12, dur: 3.5, vel: 0.28, roll: 0.012 }],
      [{ step: 2, dur: 5.5, vel: 0.36, roll: 0.016 }, { step: 10, dur: 5.0, vel: 0.32, roll: 0.018 }],
    ];
    return pats[(this.bar + (Math.random() < 0.35 ? 1 : 0)) % pats.length];
  }

  _composeMelody(chord, relBar, sec) {
    if (sec === 'intro' || sec === 'outro') return [];
    const rootPc = this._rootPc(chord);
    const info = CHORDS[chord[1]] || CHORDS.maj9;
    const scale = info.s;
    const pool = [];
    for (let m = 60; m <= 84; m++) {
      const rel = (((m - rootPc) % 12) + 12) % 12;
      if (scale.includes(rel)) pool.push(m);
    }
    if (!pool.length) return [];

    const spb = this.stepsPerBar;
    const phraseBar = relBar % 4;
    const out = [];

    // HEAD / HEAD-OUT: state the track's recognizable motif with breathing space on bar 4!
    if (sec === 'head' || sec === 'headOut') {
      if (phraseBar === 3) return []; // breathing space between phrases
      const anchorSteps = spb === 12 ? [0, 3, 6, 8, 10] : [0, 3, 6, 10, 12, 14];
      const baseIdx = Math.max(2, Math.min(pool.length - 6, Math.floor(pool.length * 0.45) + (phraseBar === 1 ? 1 : 0)));
      const motifSlice = phraseBar === 2 ? this.motif.slice(0, 4).reverse() : this.motif.slice(0, 5);
      let prevMidi = null;
      motifSlice.forEach((deg, i) => {
        if (i >= anchorSteps.length) return;
        const step = anchorSteps[i];
        const idx = clamp(baseIdx + deg, 0, pool.length - 1);
        const midi = pool[idx];
        const nextStep = i + 1 < motifSlice.length && anchorSteps[i + 1] != null ? anchorSteps[i + 1] : spb;
        const dur = Math.max(1.8, Math.min(nextStep - step - 0.15, i === motifSlice.length - 1 ? 5.5 : 3.2));
        out.push({ step, midi, dur, vel: i === 0 ? 0.56 : 0.48 + Math.random() * 0.1, legatoFrom: i > 0 && Math.abs(midi - prevMidi) <= 4 ? prevMidi : null });
        prevMidi = midi;
      });
      if (out.length) this.lastLead = out[out.length - 1].midi;
      return out;
    }

    // BRIDGE: lyrical long sustained tones (1-2 expressive notes per bar)
    if (sec === 'bridge') {
      if (phraseBar % 2 === 1 && Math.random() < 0.45) return [];
      const targetPc = (rootPc + info.t[phraseBar % info.t.length]) % 12;
      let midi = 64 + targetPc; while (midi > 79) midi -= 12; while (midi < 63) midi += 12;
      out.push({ step: 2, midi, dur: spb - 3.5, vel: 0.50, legatoFrom: Math.abs(midi - this.lastLead) <= 5 ? this.lastLead : null });
      this.lastLead = midi;
      return out;
    }

    // SOLO: motivic jazz improvisation with chromatic enclosures & phrasing rests
    if (Math.random() < 0.24) return []; // intentional phrasing breath
    const slots = (spb === 12 ? [0, 2, 4, 6, 8, 10] : [0, 2, 4, 6, 8, 10, 12, 14]);
    const count = 3 + ((Math.random() * 4) | 0);
    const chosen = slots.slice().sort(() => Math.random() - 0.5).slice(0, count).sort((a, b) => a - b);

    // Start near lastLead
    let idx = 0, bestD = 999;
    pool.forEach((m, i) => { const d = Math.abs(m - this.lastLead); if (d < bestD) { bestD = d; idx = i; } });

    let prevMidi = null;
    chosen.forEach((step, i) => {
      const mStep = this.motif[i % this.motif.length];
      // Blend motivic contour with stepwise jazz motion
      const delta = Math.random() < 0.45 ? Math.sign(mStep) || 1 : (Math.random() < 0.5 ? 1 : -1) * (Math.random() < 0.78 ? 1 : 2);
      idx = clamp(idx + delta, 1, pool.length - 2);
      let midi = pool[idx];

      // Chromatic enclosure / approach note right before a strong beat!
      const isApproach = i < chosen.length - 1 && (chosen[i + 1] - step === 2) && (chosen[i + 1] % 4 === 0) && Math.random() < 0.42;
      if (isApproach) {
        const nextTarget = pool[clamp(idx + 1, 0, pool.length - 1)];
        midi = nextTarget + (Math.random() < 0.65 ? -1 : 1);
      }

      const next = chosen[i + 1];
      const room = (next != null ? next : spb) - step;
      const dur = Math.max(1.3, Math.min(room * (i === chosen.length - 1 ? 1.15 : 0.88), 5.0));
      out.push({
        step, midi, dur,
        vel: (step % 4 === 0 ? 0.56 : 0.44) + Math.random() * 0.1,
        legatoFrom: prevMidi != null && Math.abs(midi - prevMidi) <= 3 && Math.random() < 0.55 ? prevMidi : null,
      });
      prevMidi = midi;
    });
    if (out.length) this.lastLead = out[out.length - 1].midi;
    return out;
  }

  // ---------- drum patterns ----------

  _scheduleDrums(s, t, sd, sec) {
    const soft = sec === 'intro' || sec === 'bridge' || sec === 'outro';
    const ft = t + this._feelOffset(s);

    if (this.groove === 'waltz') {
      // 3/4 jazz waltz: 12 steps (beats at 0, 4, 8)
      if (s === 0) this._ride(ft, soft ? 0.08 : 0.12, false);
      if (s === 4 || s === 8) this._ride(ft, soft ? 0.06 : 0.09, false);
      if (s === 6 || s === 10) this._ride(ft, 0.045, false);
      if (s === 4) this._hat(ft, 0.07, false);
      if (s === 0 && !soft) this._kick(ft, 0.24);
      if (s === 8 && Math.random() < 0.55) this._rim(t + this._feelOffset(s, true), 0.14);
      if (s === 10 && !soft && Math.random() < 0.35) this._brush(ft, 0.06);
      return;
    }

    if (this.groove === 'fusion80s') {
      // Crisp 80s keyboard jazz / fusion 16th-note pocket
      if (s % 2 === 0) this._hat(ft, s % 4 === 0 ? 0.085 : 0.05, s === 14 && !soft);
      if (!soft && (s === 0 || s === 6 || (s === 10 && Math.random() < 0.65))) this._kick(ft, s === 0 ? 0.34 : 0.24);
      if (s === 4 || s === 12) {
        if (soft) this._rim(t + this._feelOffset(s, true), 0.16);
        else this._snare(t + this._feelOffset(s, true), 0.28, false);
      }
      if (!soft && (s === 7 || s === 9 || s === 15) && Math.random() < 0.45) this._snare(ft, 0.08, true);
      if (sec === 'solo' && s % 4 === 0) this._ride(ft, 0.075, s === 0);
      return;
    }

    if (this.groove === 'modal') {
      // Spacious ECM / Bill Evans atmospheric modern jazz
      if (s === 0 || s === 4 || s === 8 || s === 12) this._ride(ft, soft ? 0.075 : 0.11, false);
      if ((s === 7 || s === 15) && Math.random() < 0.72) this._ride(ft, 0.055, false);
      if (s === 4 || s === 12) this._hat(ft, 0.065, false);
      if (s === 0 && Math.random() < 0.45) this._kick(ft, 0.20);
      if ((s === 6 || s === 14) && Math.random() < 0.32) this._brush(ft, 0.075);
      if (s === 10 && Math.random() < 0.35) this._rim(t + this._feelOffset(s, true), 0.13);
      return;
    }

    // Default: 'nu-jazz' (Glasper / Dilla modern pocket)
    if (s % 2 === 0) this._hat(ft, s % 4 === 0 ? 0.075 : 0.042, false);
    if (sec === 'solo' && (s === 0 || s === 6 || s === 10)) this._ride(ft, 0.07, s === 0);
    if (s === 0) this._kick(ft, soft ? 0.22 : 0.34);
    if (!soft && s === 7 && Math.random() < 0.65) this._kick(ft, 0.22);
    if (!soft && s === 10 && Math.random() < 0.7) this._kick(ft, 0.28);
    if (s === 4 || s === 12) {
      const st = t + this._feelOffset(s, true);
      if (soft) this._rim(st, 0.16);
      else this._snare(st, 0.26, false);
    }
    if (!soft && (s === 9 || s === 15) && Math.random() < 0.42) this._snare(ft, 0.075, true);
  }

  // ---------- realistic instrument voices ----------

  _end(src, ...nodes) {
    src.onended = () => {
      try { src.disconnect(); nodes.forEach(n => n.disconnect()); } catch { /* ignore */ }
    };
  }

  _rhodesChord(t, notes, dur, vel, roll = 0.016) {
    const up = Math.random() < 0.75;
    const ordered = up ? notes : notes.slice().reverse();
    ordered.forEach((midi, i) => {
      const nt = t + i * roll + (Math.random() - 0.5) * 0.004;
      const nv = vel * (0.86 + Math.random() * 0.24) / Math.sqrt(ordered.length);
      this._rhodesNote(nt, midi, dur, nv, this.keysBus);
    });
  }

  _rhodesNote(t, midi, dur, vel, dest) {
    const c = this.ctx, f = mtof(midi);
    // Warm tine body (custom wave) + FM bell/bark modulator at 7x ratio
    const car = c.createOscillator(); car.setPeriodicWave(this.waves.rhodes);
    car.frequency.setValueAtTime(f * 1.004, t);
    car.frequency.exponentialRampToValueAtTime(f, t + 0.025);

    const mod = c.createOscillator(); mod.type = 'sine';
    mod.frequency.value = f * (midi > 68 ? 3.0 : 7.0);
    const modG = c.createGain();
    const bark = f * (0.28 + this.timbre * 0.65) * clamp(vel * 3.2, 0.3, 1.5);
    modG.gain.setValueAtTime(bark, t);
    modG.gain.exponentialRampToValueAtTime(0.01, t + 0.09);
    mod.connect(modG); modG.connect(car.frequency);

    const fl = c.createBiquadFilter(); fl.type = 'lowpass';
    fl.frequency.setValueAtTime(1600 + this.timbre * 2400 + vel * 1800, t);
    fl.frequency.exponentialRampToValueAtTime(650 + this.timbre * 900, t + Math.min(dur, 1.2));

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(vel * 0.42, t + Math.min(dur * 0.55, 0.45));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur + 0.35);

    car.connect(fl); fl.connect(g); g.connect(dest);
    const end = t + dur + 0.4;
    car.start(t); mod.start(t); car.stop(end); mod.stop(t + 0.14);
    this._end(car, fl, g); this._end(mod, modG);
  }

  _bassNote(t, midi, dur, vel, slideFrom = null) {
    const c = this.ctx, f = mtof(midi);
    const osc = c.createOscillator(); osc.setPeriodicWave(this.waves.fretless);
    const sub = c.createOscillator(); sub.type = 'sine';
    if (slideFrom != null && slideFrom !== midi) {
      const f0 = mtof(slideFrom);
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.055);
      sub.frequency.setValueAtTime(f0 * 0.5, t);
      sub.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.055);
    } else {
      osc.frequency.value = f;
      sub.frequency.value = f * 0.5;
    }

    const subG = c.createGain(); subG.gain.value = 0.28;
    // Woody acoustic/fretless body resonance + "mwah" filter bloom
    const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 130; body.Q.value = 1.2; body.gain.value = 3.5;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.4;
    lp.frequency.setValueAtTime(320 + this.timbre * 260, t);
    lp.frequency.linearRampToValueAtTime(640 + this.timbre * 420, t + Math.min(0.11, dur * 0.3));
    lp.frequency.exponentialRampToValueAtTime(260 + this.timbre * 180, t + dur);

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel * 0.58, t + 0.012);
    g.gain.exponentialRampToValueAtTime(vel * 0.34, t + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur + 0.08);

    osc.connect(body); sub.connect(subG); subG.connect(body);
    body.connect(lp); lp.connect(g); g.connect(this.bassBus);
    const end = t + dur + 0.12;
    osc.start(t); sub.start(t); osc.stop(end); sub.stop(end);
    this._end(osc, body, lp, g); this._end(sub, subG);

    // Subtle finger-pluck transient
    const pluck = this._pink(t, 0.028, 'bandpass', 780, 1.4);
    pluck.gain.setValueAtTime(vel * 0.14, t);
    pluck.gain.exponentialRampToValueAtTime(0.0008, t + 0.024);
    pluck.connect(this.bassBus);
  }

  _padChord(t, notes, dur, vel) {
    const c = this.ctx;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
    lp.frequency.setValueAtTime(520 + this.timbre * 300, t);
    lp.frequency.linearRampToValueAtTime(1250 + this.timbre * 900, t + dur * 0.45);
    lp.frequency.exponentialRampToValueAtTime(480 + this.timbre * 260, t + dur);

    const g = c.createGain();
    const atk = Math.min(0.65, dur * 0.32);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + atk);
    g.gain.setValueAtTime(vel * 0.85, t + Math.max(atk + 0.05, dur - 0.5));
    g.gain.exponentialRampToValueAtTime(0.0006, t + dur + 0.55);

    lp.connect(g); g.connect(this.padBus);
    const end = t + dur + 0.6;
    for (const m of notes) {
      const f = mtof(m);
      for (const det of [-6, 6]) {
        const o = c.createOscillator(); o.setPeriodicWave(this.waves.pad);
        o.frequency.value = f; o.detune.value = det;
        o.connect(lp); o.start(t); o.stop(end);
        this._end(o);
      }
    }
    setTimeout(() => { try { lp.disconnect(); g.disconnect(); } catch { /* ignore */ } }, (dur + 1.2) * 1000);
  }

  _leadNote(t, midi, dur, vel, legatoFrom = null) {
    if (this.lead === 'vibes') return this._vibesNote(t, midi, dur, vel);
    if (this.lead === 'rhodes') return this._rhodesNote(t, midi, dur * 1.15, vel * 0.55, this.leadBus);
    if (this.lead === 'flute') return this._fluteNote(t, midi, dur, vel, legatoFrom);
    return this._flugelNote(t, midi, dur, vel, legatoFrom);
  }

  // Breathy flugelhorn / warm sax: pitch scoop, delayed vibrato, formant filter, breath onset
  _flugelNote(t, midi, dur, vel, legatoFrom) {
    const c = this.ctx, f = mtof(midi);
    const osc = c.createOscillator(); osc.setPeriodicWave(this.waves.flugel);
    if (legatoFrom != null && legatoFrom !== midi) {
      osc.frequency.setValueAtTime(mtof(legatoFrom), t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.045);
    } else {
      // Natural lip pitch-scoop up into the center of the note
      osc.frequency.setValueAtTime(f * 0.984, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.055);
    }

    // Delayed vibrato (straight tone first, blooms after 170ms)
    const vib = c.createOscillator(); vib.frequency.value = 5.1 + Math.random() * 0.4;
    const vibG = c.createGain();
    vibG.gain.setValueAtTime(0, t);
    vibG.gain.setValueAtTime(0, t + 0.16);
    vibG.gain.linearRampToValueAtTime(11, t + Math.min(dur, 0.55));
    vib.connect(vibG); vibG.connect(osc.detune);

    // Warm horn formant + dynamic breath filter swell
    const fmt = c.createBiquadFilter(); fmt.type = 'peaking'; fmt.frequency.value = 880; fmt.Q.value = 1.4; fmt.gain.value = 4;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.85;
    const bright = 1250 + this.timbre * 1500;
    lp.frequency.setValueAtTime(bright * 0.65, t);
    lp.frequency.linearRampToValueAtTime(bright, t + Math.min(0.14, dur * 0.4));
    lp.frequency.exponentialRampToValueAtTime(bright * 0.6, t + dur + 0.08);

    const g = c.createGain();
    const peak = vel * 0.34;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.045);
    g.gain.linearRampToValueAtTime(peak * 0.92, t + Math.max(0.06, dur * 0.72));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur + 0.09);

    osc.connect(fmt); fmt.connect(lp); lp.connect(g); g.connect(this.leadBus);
    const end = t + dur + 0.14;
    osc.start(t); vib.start(t); osc.stop(end); vib.stop(end);
    this._end(osc, fmt, lp, g); this._end(vib, vibG);

    // Subtle breath air transient
    const br = this._pink(t, 0.09, 'bandpass', 1750, 1.3);
    br.gain.setValueAtTime(0.0001, t);
    br.gain.linearRampToValueAtTime(vel * 0.045, t + 0.02);
    br.gain.exponentialRampToValueAtTime(0.0005, t + 0.08);
    br.connect(this.leadBus);
  }

  // Authentic jazz vibraphone: FM bar overtone + felt mallet strike + motor tremolo fan
  _vibesNote(t, midi, dur, vel) {
    const c = this.ctx, f = mtof(midi);
    const car = c.createOscillator(); car.type = 'sine'; car.frequency.value = f;
    const mod = c.createOscillator(); mod.type = 'sine'; mod.frequency.value = f * 3.98;
    const modG = c.createGain();
    modG.gain.setValueAtTime(f * 1.15 * vel, t);
    modG.gain.exponentialRampToValueAtTime(0.01, t + 0.065);
    mod.connect(modG); modG.connect(car.frequency);

    // Classic vibraphone motor tremolo (~5.3Hz)
    const trem = c.createGain(); trem.gain.value = 0.85;
    const lfo = c.createOscillator(); lfo.frequency.value = 5.3;
    const lfoG = c.createGain(); lfoG.gain.value = 0.16;
    lfo.connect(lfoG); lfoG.connect(trem.gain);

    const ring = Math.max(dur * 1.35, 0.9);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel * 0.36, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0007, t + ring);

    car.connect(trem); trem.connect(g); g.connect(this.leadBus);
    const end = t + ring + 0.08;
    car.start(t); mod.start(t); lfo.start(t);
    car.stop(end); mod.stop(t + 0.09); lfo.stop(end);
    this._end(car, trem, g); this._end(mod, modG); this._end(lfo, lfoG);

    // Soft yarn mallet thump
    const mal = this._pink(t, 0.025, 'bandpass', 1400, 1.5);
    mal.gain.setValueAtTime(vel * 0.08, t);
    mal.gain.exponentialRampToValueAtTime(0.0006, t + 0.02);
    mal.connect(this.leadBus);
  }

  // Breathy modern jazz flute: pure wave + airy chiff + delayed vibrato
  _fluteNote(t, midi, dur, vel, legatoFrom) {
    const c = this.ctx, f = mtof(midi);
    const osc = c.createOscillator(); osc.setPeriodicWave(this.waves.flute);
    if (legatoFrom != null && legatoFrom !== midi) {
      osc.frequency.setValueAtTime(mtof(legatoFrom), t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    } else {
      osc.frequency.setValueAtTime(f * 0.99, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.045);
    }

    const vib = c.createOscillator(); vib.frequency.value = 5.6;
    const vibG = c.createGain();
    vibG.gain.setValueAtTime(0, t);
    vibG.gain.setValueAtTime(0, t + 0.14);
    vibG.gain.linearRampToValueAtTime(10, t + Math.min(dur, 0.45));
    vib.connect(vibG); vibG.connect(osc.detune);

    const g = c.createGain();
    const peak = vel * 0.28;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.05);
    g.gain.setValueAtTime(peak * 0.88, t + Math.max(0.06, dur - 0.07));
    g.gain.exponentialRampToValueAtTime(0.0006, t + dur + 0.08);

    osc.connect(g); g.connect(this.leadBus);
    const end = t + dur + 0.12;
    osc.start(t); vib.start(t); osc.stop(end); vib.stop(end);
    this._end(osc, g); this._end(vib, vibG);

    // Flute air/chiff noise tracking the note
    const air = this._pink(t, dur + 0.05, 'bandpass', clamp(f * 2.2, 1200, 4800), 2.2);
    air.gain.setValueAtTime(0.0001, t);
    air.gain.linearRampToValueAtTime(vel * 0.065, t + 0.025);
    air.gain.exponentialRampToValueAtTime(vel * 0.022, t + 0.09);
    air.gain.exponentialRampToValueAtTime(0.0005, t + dur + 0.04);
    air.connect(this.leadBus);
  }

  // ---------- organic jazz drum synthesis ----------

  _pink(t, dur, type, freq, q = 0.8) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f); f.connect(g);
    s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.03);
    this._end(s, f, g);
    return g;
  }

  // Modal metallic ride cymbal: inharmonic partials + stick tip click + stereo pan
  _ride(t, vol, bell = false) {
    const c = this.ctx, pan = this._panner(0.28);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3400;
    const g = c.createGain();
    const dur = bell ? 0.52 : 0.42;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    hp.connect(g); g.connect(pan); pan.connect(this.drumBus);

    const freqs = bell ? [2450, 3680, 5120, 6840] : [3120, 4410, 5890, 7420, 9120];
    freqs.forEach((fq, i) => {
      const o = c.createOscillator(); o.type = i % 2 ? 'square' : 'triangle';
      o.frequency.value = fq + (Math.random() - 0.5) * 35;
      const og = c.createGain(); og.gain.value = (bell && i === 0 ? 0.42 : 0.16) / (1 + i * 0.25);
      o.connect(og); og.connect(hp);
      o.start(t); o.stop(t + dur + 0.03);
      this._end(o, og);
    });
    // Wooden stick-tip click
    const tip = this._pink(t, 0.018, 'bandpass', 6200, 1.5);
    tip.gain.setValueAtTime(vol * 1.1, t); tip.gain.exponentialRampToValueAtTime(0.0006, t + 0.015);
    tip.connect(pan);
    setTimeout(() => { try { hp.disconnect(); g.disconnect(); pan.disconnect(); } catch { /* ignore */ } }, (dur + 0.25) * 1000);
  }

  _hat(t, vol, open = false) {
    const c = this.ctx, pan = this._panner(-0.26);
    const dur = open ? 0.24 : 0.048;
    const g = this._pink(t, dur, 'highpass', 7200, 0.7);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0006, t + dur * 0.92);
    g.connect(pan); pan.connect(this.drumBus);
    // Metallic shimmer partial
    const o = c.createOscillator(), og = c.createGain();
    o.type = 'square'; o.frequency.value = 5480 + Math.random() * 80;
    og.gain.setValueAtTime(vol * 0.18, t); og.gain.exponentialRampToValueAtTime(0.0004, t + dur * 0.7);
    o.connect(og); og.connect(pan); o.start(t); o.stop(t + dur);
    this._end(o, og);
    setTimeout(() => { try { pan.disconnect(); } catch { /* ignore */ } }, (dur + 0.2) * 1000);
  }

  _rim(t, vol) {
    const c = this.ctx, pan = this._panner(-0.08);
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(440, t); o.frequency.exponentialRampToValueAtTime(340, t + 0.022);
    g.gain.setValueAtTime(vol * 0.85, t); g.gain.exponentialRampToValueAtTime(0.0006, t + 0.028);
    o.connect(g); g.connect(pan); pan.connect(this.drumBus);
    o.start(t); o.stop(t + 0.035); this._end(o, g);

    const cl = this._pink(t, 0.022, 'bandpass', 2100, 2.2);
    cl.gain.setValueAtTime(vol * 1.15, t); cl.gain.exponentialRampToValueAtTime(0.0006, t + 0.018);
    cl.connect(pan);
    setTimeout(() => { try { pan.disconnect(); } catch { /* ignore */ } }, 180);
  }

  _snare(t, vol, ghost = false) {
    const c = this.ctx, pan = this._panner(-0.08);
    const dur = ghost ? 0.085 : 0.17;
    // Snare shell body
    const o = c.createOscillator(), og = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(ghost ? 205 : 190, t); o.frequency.exponentialRampToValueAtTime(135, t + 0.06);
    og.gain.setValueAtTime(vol * 0.55, t); og.gain.exponentialRampToValueAtTime(0.0008, t + dur * 0.65);
    o.connect(og); og.connect(pan); pan.connect(this.drumBus);
    o.start(t); o.stop(t + dur); this._end(o, og);

    // Snare wires (pink noise)
    const sn = this._pink(t, dur, 'bandpass', ghost ? 2600 : 2100, 0.9);
    sn.gain.setValueAtTime(vol * 0.9, t); sn.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    sn.connect(pan);
    setTimeout(() => { try { pan.disconnect(); } catch { /* ignore */ } }, (dur + 0.2) * 1000);
  }

  _brush(t, vol) {
    const pan = this._panner(-0.1);
    const g = this._pink(t, 0.22, 'bandpass', 2700, 0.7);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.032);
    g.gain.exponentialRampToValueAtTime(0.0006, t + 0.21);
    g.connect(pan); pan.connect(this.drumBus);
    setTimeout(() => { try { pan.disconnect(); } catch { /* ignore */ } }, 350);
  }

  _kick(t, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(118, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.095);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
    o.connect(g); g.connect(this.drumBus);
    o.start(t); o.stop(t + 0.26); this._end(o, g);

    // Soft felt beater thump
    const cl = this._pink(t, 0.015, 'bandpass', 950, 1.2);
    cl.gain.setValueAtTime(vol * 0.22, t); cl.gain.exponentialRampToValueAtTime(0.0008, t + 0.012);
    cl.connect(this.drumBus);
  }
}
