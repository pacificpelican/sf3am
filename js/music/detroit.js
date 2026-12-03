// Detroit Fire: multi-style generative electronic music engine for Scaffold.
// Pure Web Audio with stereo reverb, ping-pong delay, sidechain ducking, warm bus saturation,
// and long multi-section arrangements (80-112 bars) ranging from tech house and deep house
// to electro, trance, and occasional hardstyle.
import { G, RNG, hashStr } from '../core.js';

const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LOOK = 0.15, TICK_MS = 25;

export const DETROIT_STYLES = {
  techhouse: { label: 'Tech house', bpm: [124, 130], swing: 0.54, weight: 40, duck: 0.24 },
  electro:   { label: 'Electro',    bpm: [126, 134], swing: 0.51, weight: 22, duck: 0.36 },
  deephouse: { label: 'Deep house', bpm: [120, 125], swing: 0.55, weight: 16, duck: 0.30 },
  trance:    { label: 'Trance',     bpm: [136, 142], swing: 0.50, weight: 14, duck: 0.22 },
  hardstyle: { label: 'Hardstyle',  bpm: [146, 152], swing: 0.50, weight: 8,  duck: 0.18 },
};

export const DETROIT_CHOICES = {
  style: Object.keys(DETROIT_STYLES),
  bass: ['rolling', 'acid', 'sub', 'reese'],
  lead: ['stab', 'acid', 'pluck', 'supersaw', 'fm'],
  bars: [80, 96, 112],
};

// Chord qualities as semitone intervals from chord root.
const CHORDS = {
  m7:   [0, 3, 7, 10],
  m9:   [0, 3, 7, 10, 14],
  m:    [0, 3, 7, 12],
  M:    [0, 4, 7, 12],
  maj7: [0, 4, 7, 11],
  sus2: [0, 2, 7, 12],
  sus4: [0, 5, 7, 10],
  dim:  [0, 3, 6, 10],
};

// Curated 4-bar and 8-bar progressions per style: [rootOffsetFromKey, quality]
const PROGRESSIONS = {
  techhouse: [
    [[0, 'm7'], [0, 'm7'], [5, 'm7'], [7, 'm7']],
    [[0, 'm9'], [10, 'sus2'], [8, 'maj7'], [7, 'm7']],
    [[0, 'm7'], [0, 'm9'], [3, 'maj7'], [10, 'M']],
    [[0, 'm7'], [8, 'M'], [5, 'm7'], [7, 'sus4']],
  ],
  electro: [
    [[0, 'm'], [0, 'm'], [1, 'M'], [10, 'm']],
    [[0, 'm7'], [3, 'M'], [8, 'maj7'], [7, 'm']],
    [[0, 'm'], [5, 'm7'], [8, 'M'], [10, 'sus2']],
  ],
  deephouse: [
    [[0, 'm9'], [5, 'm9'], [8, 'maj7'], [7, 'sus4']],
    [[0, 'm9'], [10, 'sus2'], [3, 'maj7'], [5, 'm9'], [8, 'maj7'], [7, 'm7'], [5, 'm9'], [10, 'sus2']],
    [[0, 'm7'], [3, 'maj7'], [10, 'sus2'], [5, 'm9']],
  ],
  trance: [
    [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']],
    [[0, 'm'], [10, 'M'], [8, 'M'], [7, 'M'], [5, 'm'], [8, 'M'], [10, 'M'], [7, 'sus4']],
    [[0, 'm'], [5, 'm'], [8, 'M'], [10, 'M']],
  ],
  hardstyle: [
    [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']],
    [[0, 'm'], [0, 'm'], [8, 'M'], [10, 'M']],
    [[0, 'm'], [5, 'm'], [3, 'M'], [10, 'M']],
  ],
};

// Style-aligned default voice pairings when generating locally.
const STYLE_VOICES = {
  techhouse: { bass: ['rolling', 'acid', 'sub'], lead: ['stab', 'acid', 'pluck'] },
  electro:   { bass: ['acid', 'reese', 'sub'],   lead: ['fm', 'acid', 'pluck'] },
  deephouse: { bass: ['sub', 'rolling'],          lead: ['stab', 'pluck', 'fm'] },
  trance:    { bass: ['rolling', 'reese'],        lead: ['supersaw', 'pluck'] },
  hardstyle: { bass: ['reese', 'rolling'],        lead: ['supersaw', 'acid'] },
};

// Multi-section song forms (total 80, 96, or 112 bars).
const FORMS = {
  80: [
    { name: 'intro',   bars: 8,  energy: 0.35 },
    { name: 'grooveA', bars: 16, energy: 0.72 },
    { name: 'break1',  bars: 8,  energy: 0.40 },
    { name: 'drop1',   bars: 16, energy: 1.00 },
    { name: 'break2',  bars: 8,  energy: 0.45 },
    { name: 'drop2',   bars: 16, energy: 1.00 },
    { name: 'outro',   bars: 8,  energy: 0.30 },
  ],
  96: [
    { name: 'intro',   bars: 8,  energy: 0.35 },
    { name: 'grooveA', bars: 16, energy: 0.72 },
    { name: 'break1',  bars: 8,  energy: 0.40 },
    { name: 'drop1',   bars: 16, energy: 1.00 },
    { name: 'grooveB', bars: 16, energy: 0.80 },
    { name: 'break2',  bars: 8,  energy: 0.45 },
    { name: 'drop2',   bars: 16, energy: 1.00 },
    { name: 'outro',   bars: 8,  energy: 0.30 },
  ],
  112: [
    { name: 'intro',   bars: 8,  energy: 0.35 },
    { name: 'grooveA', bars: 16, energy: 0.72 },
    { name: 'break1',  bars: 8,  energy: 0.40 },
    { name: 'drop1',   bars: 16, energy: 1.00 },
    { name: 'grooveB', bars: 16, energy: 0.82 },
    { name: 'bridge',  bars: 16, energy: 0.58 },
    { name: 'break2',  bars: 8,  energy: 0.45 },
    { name: 'drop2',   bars: 16, energy: 1.00 },
    { name: 'outro',   bars: 8,  energy: 0.30 },
  ],
};

// Natural minor & Phrygian scale degrees for melodic hooks and acid lines.
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15];
const PHRYGIAN_SCALE = [0, 1, 3, 5, 7, 8, 10, 12, 13, 15];

function pickWeightedStyle(rng) {
  let total = 0;
  for (const k of DETROIT_CHOICES.style) total += DETROIT_STYLES[k].weight;
  let roll = rng.next() * total;
  for (const k of DETROIT_CHOICES.style) {
    roll -= DETROIT_STYLES[k].weight;
    if (roll <= 0) return k;
  }
  return 'techhouse';
}

function makeBassPattern(rng, style, bassType) {
  // 16 steps: null or { off: semitone offset from chord root, accent: bool, slide: bool, len: steps }
  const pat = new Array(16).fill(null);
  if (style === 'trance') {
    for (let s = 0; s < 16; s++) {
      if (s % 4 === 0) continue;
      pat[s] = { off: s % 4 === 2 ? 12 : 0, accent: s % 4 === 2, slide: false, len: 0.85 };
    }
    return pat;
  }
  if (style === 'hardstyle') {
    for (let s = 0; s < 16; s++) {
      if (s % 4 === 2) pat[s] = { off: 0, accent: true, slide: false, len: 1.7 };
      else if (s % 4 === 3 && rng.chance(0.5)) pat[s] = { off: 12, accent: false, slide: false, len: 0.8 };
    }
    return pat;
  }
  if (style === 'electro') {
    const anchors = rng.pick([
      [0, 3, 6, 10, 12, 14],
      [0, 2, 6, 8, 11, 14],
      [0, 3, 7, 10, 13, 15],
    ]);
    const pool = [0, 0, 0, 7, 10, 12, 3];
    for (const s of anchors) {
      pat[s] = { off: s === 0 ? 0 : rng.pick(pool), accent: s === 0 || s === 6 || s === 10, slide: rng.chance(0.25), len: 1.35 };
    }
    return pat;
  }
  // techhouse & deephouse: rolling syncopated 16th groove
  const templates = [
    [2, 3, 6, 10, 11, 14],
    [0, 2, 5, 6, 10, 14, 15],
    [2, 5, 8, 10, 13, 14],
    [0, 3, 6, 8, 11, 14],
  ];
  const steps = rng.pick(templates);
  const tones = bassType === 'acid' ? [0, 0, 12, 7, 10, 3] : [0, 0, 0, 7, 12, 10];
  for (const s of steps) {
    const off = s === 0 || s === 2 ? 0 : rng.pick(tones);
    pat[s] = { off, accent: s === 2 || s === 10 || (bassType === 'acid' && rng.chance(0.3)), slide: bassType === 'acid' && rng.chance(0.22), len: s === 3 || s === 11 ? 0.9 : 1.5 };
  }
  return pat;
}

function makeHookPattern(rng, style, leadType) {
  // 32 steps (2-bar phrase): null or { deg: scale index or chord index, oct: 0|12, dur: steps, accent: bool }
  const pat = new Array(32).fill(null);
  if (leadType === 'stab') {
    const hits = rng.pick([
      [3, 6, 11, 14, 19, 22, 27, 30],
      [0, 6, 10, 16, 22, 26, 29],
      [3, 8, 11, 19, 24, 27, 30],
    ]);
    for (const s of hits) pat[s] = { deg: 0, oct: 0, dur: s % 16 === 14 ? 1.0 : 1.5, accent: s % 16 === 3 || s % 16 === 11 };
    return pat;
  }
  if (leadType === 'pluck' || style === 'trance') {
    const motif = [0, 2, 4, 3, 5, 4, 2, 1].map(d => (d + rng.int(0, 2)) % 7);
    for (let s = 0; s < 32; s++) {
      if (style === 'trance' || s % 2 === 0 || rng.chance(0.35)) {
        const idx = (s + Math.floor(s / 8)) % motif.length;
        pat[s] = { deg: motif[idx], oct: s % 8 === 6 ? 12 : 0, dur: 1.15, accent: s % 4 === 0 || s % 8 === 6 };
      }
    }
    return pat;
  }
  // Melodic hook for supersaw, acid, fm
  const density = leadType === 'acid' ? 0.62 : 0.45;
  let deg = rng.pick([0, 2, 4]);
  for (let s = 0; s < 32; s++) {
    const strong = s % 4 === 0 || s % 4 === 2 || s % 8 === 3;
    if (strong ? rng.chance(density + 0.2) : rng.chance(density * 0.45)) {
      deg = clamp(deg + rng.pick([-2, -1, 0, 1, 2]), 0, 7);
      pat[s] = { deg, oct: rng.chance(0.18) ? 12 : 0, dur: leadType === 'supersaw' ? 2.4 : 1.35, accent: strong && rng.chance(0.5) };
    }
  }
  // Ensure at least a few notes exist.
  if (!pat.some(Boolean)) {
    for (const s of [0, 6, 10, 16, 22, 26]) pat[s] = { deg: s % 5, oct: 0, dur: 1.8, accent: s % 16 === 0 };
  }
  return pat;
}

export function makeTrackSpec(id, choices) {
  const rng = new RNG(hashStr(String(id || 'detroit:0')));
  const style = DETROIT_CHOICES.style.includes(choices?.style) ? choices.style : pickWeightedStyle(rng);
  const meta = DETROIT_STYLES[style];
  const voices = STYLE_VOICES[style];
  const bass = DETROIT_CHOICES.bass.includes(choices?.bass) ? choices.bass : rng.pick(voices.bass);
  const lead = DETROIT_CHOICES.lead.includes(choices?.lead) ? choices.lead : rng.pick(voices.lead);
  const bars = DETROIT_CHOICES.bars.includes(choices?.bars) ? choices.bars : rng.pick(DETROIT_CHOICES.bars);
  const progression = rng.pick(PROGRESSIONS[style]);
  const scale = style === 'electro' && rng.chance(0.5) ? PHRYGIAN_SCALE : MINOR_SCALE;
  const bassPattern = makeBassPattern(rng, style, bass);
  const hookPattern = makeHookPattern(rng, style, lead);
  const percLayer = rng.pick(['shaker', 'rim', 'tom']);
  const sections = FORMS[bars];
  return {
    style,
    label: meta.label,
    bass,
    lead,
    bars,
    swing: meta.swing,
    duck: meta.duck,
    progression,
    scale,
    bassPattern,
    hookPattern,
    percLayer,
    sections,
  };
}

export function sectionAt(spec, bar) {
  const b = Math.max(0, bar);
  let cursor = 0;
  for (const sec of spec.sections) {
    if (b < cursor + sec.bars) {
      const barInSection = b - cursor;
      const isBreak = sec.name === 'break1' || sec.name === 'break2';
      const isBuild = isBreak && barInSection >= sec.bars - 4;
      const buildProgress = isBuild ? (barInSection - (sec.bars - 4)) / 4 : 0;
      return {
        name: sec.name,
        barInSection,
        sectionBars: sec.bars,
        energy: sec.energy,
        isBreak,
        isBuild,
        buildProgress,
        isDrop: sec.name === 'drop1' || sec.name === 'drop2',
      };
    }
    cursor += sec.bars;
  }
  const last = spec.sections[spec.sections.length - 1];
  return { name: last.name, barInSection: last.bars - 1, sectionBars: last.bars, energy: last.energy, isBreak: false, isBuild: false, buildProgress: 0, isDrop: false };
}

// ---------- audio buffers & distortion curves ----------

function makeDriveCurve(amount) {
  const n = 256, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * amount);
  }
  return curve;
}

function makeReverbIR(ctx, duration = 1.65, decay = 2.8) {
  const sr = ctx.sampleRate, len = Math.floor(sr * duration);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay);
      const n = (Math.random() * 2 - 1) * env;
      lp += 0.32 * (n - lp);
      d[i] = lp * 0.7;
    }
  }
  return buf;
}

// ---------- DetroitEngine ----------

export class DetroitEngine {
  constructor(audio) {
    this.audio = audio;
    const ctx = this.ctx = audio.ctx;
    this.bar = 0;
    this.step = 0;
    this.startBar = 0;
    this.running = false;
    this._paused = false;
    this.level0 = 0.52;
    this.nextT = 0;
    this.timer = 0;
    this.track = null;
    this.pending = null;
    this.risers = [];
    this.chordRoot = 0;
    this.chord = CHORDS.m7;
    this.sec = null;
    this.bpmNow = 126;

    // Master chain: out -> warm saturate -> lp (outside mix) -> comp -> master -> audio.music + analyser
    this.out = ctx.createGain();
    this.sat = ctx.createWaveShaper();
    this.sat.curve = makeDriveCurve(1.35);
    this.sat.oversample = '2x';
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.frequency.value = 22000;
    this.lp.Q.value = 0.55;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -15;
    this.comp.ratio.value = 4.5;
    this.comp.attack.value = 0.005;
    this.comp.release.value = 0.16;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.62;
    this.fbuf = new Uint8Array(this.analyser.frequencyBinCount);
    this._lvl = { bass: 0, all: 0 };

    this.out.connect(this.sat);
    this.sat.connect(this.lp);
    this.lp.connect(this.comp);
    this.comp.connect(this.master);
    this.master.connect(audio.music);
    this.master.connect(this.analyser);

    // Sub-buses
    this.drums = ctx.createGain();
    this.drums.connect(this.out);

    this.duck = ctx.createGain();
    this.duck.connect(this.out);
    this.bassBus = ctx.createGain();
    this.bassBus.connect(this.duck);
    this.padBus = ctx.createGain();
    this.padBus.gain.value = 0.85;
    this.padBus.connect(this.duck);
    this.leadBus = ctx.createGain();
    this.leadBus.connect(this.duck);

    // Stereo ping-pong-ish dotted-eighth delay for leads & stabs
    this.delayL = ctx.createDelay(1.2);
    this.delayR = ctx.createDelay(1.2);
    this.delayFb = ctx.createGain();
    this.delayFb.gain.value = 0.34;
    this.delayWet = ctx.createGain();
    this.delayWet.gain.value = 0.28;
    const dlp = ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 3200;
    this.leadBus.connect(this.delayL);
    this.delayL.connect(dlp);
    dlp.connect(this.delayR);
    this.delayR.connect(this.delayFb);
    this.delayFb.connect(this.delayL);
    dlp.connect(this.delayWet);
    this.delayR.connect(this.delayWet);
    this.delayWet.connect(this.out);

    // Stereo procedural reverb for pads, claps, and hooks
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = makeReverbIR(ctx, 1.65, 2.8);
    this.revSend = ctx.createGain();
    this.revSend.gain.value = 0.26;
    this.revWet = ctx.createGain();
    this.revWet.gain.value = 0.42;
    this.revSend.connect(this.reverb);
    this.reverb.connect(this.revWet);
    this.revWet.connect(this.out);
    this.padBus.connect(this.revSend);
    this.leadBus.connect(this.revSend);

    // Shared noise buffer & hardstyle distortion curve
    const n = ctx.sampleRate | 0;
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    this.hardCurve = makeDriveCurve(6.5);
    this.acidCurve = makeDriveCurve(2.4);

    this._tickBound = () => this._tick();
  }

  setTrack(track, immediate = false) {
    if (immediate || !this.track) {
      this.track = track;
      this.bpmNow = track.bpm;
      this.startBar = this.bar;
      this.pending = null;
    } else {
      this.pending = track;
    }
  }

  setOutsideMix(freq, level) {
    const t = this.ctx.currentTime;
    this.lp.frequency.setTargetAtTime(freq, t, 0.15);
    this.level0 = level;
    if (this.running && !this._paused) this.master.gain.setTargetAtTime(level, t, 0.2);
  }

  level() {
    this.analyser.getByteFrequencyData(this.fbuf);
    const f = this.fbuf;
    let b = 0, a = 0;
    for (let i = 0; i < 4; i++) b += f[i];
    for (let i = 0; i < 44; i++) a += f[i];
    this._lvl.bass = b / 4 / 255;
    this._lvl.all = a / 44 / 255;
    return this._lvl;
  }

  start() {
    if (this.running) return;
    this.running = true;
    const t = this.ctx.currentTime;
    this.nextT = t + 0.08;
    this.step = 0;
    this.bar = 0;
    this.startBar = 0;
    const m = this.master.gain;
    m.cancelScheduledValues(t);
    m.setValueAtTime(m.value, t);
    m.linearRampToValueAtTime(this.level0, t + 1.0);
    this.timer = setInterval(this._tickBound, TICK_MS);
  }

  stop(fade = 0.9) {
    if (!this.running) return;
    this.running = false;
    clearInterval(this.timer);
    const t = this.ctx.currentTime;
    const m = this.master.gain;
    m.cancelScheduledValues(t);
    m.setValueAtTime(m.value, t);
    m.linearRampToValueAtTime(0, t + fade);
    this._killRisers(t + fade);
    setTimeout(() => {
      if (!this.running) {
        try { this.master.disconnect(); this.analyser.disconnect(); } catch { /* ignore */ }
      }
    }, fade * 1000 + 600);
  }

  get stepDur() { return 60 / this.bpmNow / 4; }

  _tick() {
    if (!this.running || !this.track) return;
    const ctx = this.ctx;
    const paused = G.paused || !G.started;
    if (paused) {
      if (!this._paused) {
        this._paused = true;
        this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      }
      return;
    }
    if (this._paused) {
      this._paused = false;
      this.master.gain.setTargetAtTime(this.level0, ctx.currentTime, 0.2);
      this.nextT = Math.max(this.nextT, ctx.currentTime + 0.05);
    }
    if (this.nextT < ctx.currentTime - 0.2) this.nextT = ctx.currentTime + 0.05;
    let guard = 0;
    while (this.nextT < ctx.currentTime + LOOK && guard++ < 16) {
      this._step(this.step, this.nextT);
      const targetBpm = this.track.bpm;
      this.bpmNow += (targetBpm - this.bpmNow) * 0.14;
      const swing = this.track.spec.swing;
      const sd = this.stepDur;
      this.nextT += sd * 2 * (this.step % 2 ? 1 - swing : swing);
      this.step++;
    }
  }

  _barStart(t) {
    if (this.step > 0) this.bar++;
    if (this.pending) {
      this.track = this.pending;
      this.pending = null;
      this.startBar = this.bar;
      this._killRisers(t);
    }
    const spec = this.track.spec;
    const rb = Math.max(0, this.bar - this.startBar);
    this.sec = sectionAt(spec, rb);
    const prog = spec.progression;
    const pr = prog[rb % prog.length];
    this.chordRoot = pr[0];
    this.chord = CHORDS[pr[1]] || CHORDS.m7;

    const sd = this.stepDur;
    this.delayL.delayTime.setValueAtTime(Math.min(1.1, sd * 3), t);
    this.delayR.delayTime.setValueAtTime(Math.min(1.1, sd * 4), t);

    // Start 4-bar riser at the beginning of a build
    if (this.sec.isBuild && this.sec.barInSection === this.sec.sectionBars - 4) {
      this._startRiser(t, 4 * 16 * sd);
    }
    // Crash + sub-boom on drop entry or big section changes
    if (this.sec.isDrop && this.sec.barInSection === 0) {
      this._killRisers(t);
      this._crash(t, 0.24);
      this._boom(t);
    } else if ((this.sec.name === 'grooveA' || this.sec.name === 'grooveB') && this.sec.barInSection === 0) {
      this._crash(t, 0.13);
    }
  }

  _bassMidi() {
    const k = ((this.track.key % 12) + 12) % 12;
    const root = k > 6 ? k - 12 : k;
    return 36 + root + this.chordRoot;
  }

  _step(step, t) {
    const s = step % 16;
    if (s === 0) this._barStart(t);
    const tr = this.track, spec = tr.spec, sec = this.sec;
    if (!sec) return;
    const sd = this.stepDur;
    const style = spec.style;
    const rb = Math.max(0, this.bar - this.startBar);
    const barMod2 = rb % 2;
    const step32 = barMod2 * 16 + s;
    const isLastBuildBar = sec.isBuild && sec.barInSection === sec.sectionBars - 1;
    const isFillBar = (rb % 8 === 7) && !sec.isBreak && sec.name !== 'outro';

    // ---------- 1. DRUMS ----------
    const kickActive = !sec.isBreak || (sec.isBuild && !isLastBuildBar && sec.buildProgress < 0.75);
    if (kickActive) {
      const kickVol = sec.name === 'intro' || sec.name === 'outro' ? 0.82 : sec.isBuild ? 0.72 : 1.0;
      if (style === 'electro') {
        const electroKicks = barMod2 === 0 ? [0, 6, 10] : [0, 3, 10, 14];
        if (electroKicks.includes(s)) {
          this._kickElectro(t, kickVol);
          this._duckAt(t, sd * 2.8, spec.duck);
        }
      } else if (style === 'hardstyle') {
        if (s % 4 === 0 && !(isFillBar && s === 12)) {
          this._kickHardstyle(t, this._bassMidi(), kickVol, sd * 3.8);
          this._duckAt(t, sd * 3.2, spec.duck);
        }
      } else {
        if (s % 4 === 0 && !(isFillBar && s === 12)) {
          this._kick909(t, kickVol, style === 'deephouse' ? 0.85 : 1.0);
          this._duckAt(t, sd * 3.2, spec.duck);
        }
      }
    }

    // Claps & Snares
    if (!sec.isBreak) {
      if (style === 'electro') {
        if (s === 4 || s === 12) this._snareElectro(t, 0.44);
        if (isFillBar && (s === 14 || s === 15)) this._snareElectro(t, 0.28);
      } else {
        if ((s === 4 || s === 12) && sec.name !== 'intro' && !(sec.name === 'outro' && sec.barInSection >= 4)) {
          this._clap(t, style === 'hardstyle' ? 0.36 : 0.30);
        }
        if (isFillBar && (s === 13 || s === 14 || s === 15)) {
          this._snareRoll(t, 0.16 + (s - 12) * 0.05);
        }
      }
    } else if (sec.isBuild) {
      // Accelerating snare roll during 4-bar build
      const bIdx = sec.barInSection - (sec.sectionBars - 4);
      const rate = bIdx === 0 ? 8 : bIdx === 1 ? 4 : bIdx === 2 ? 2 : 1;
      if (isLastBuildBar) {
        if (s < 14) this._snareRoll(t, 0.12 + (s / 14) * 0.24);
      } else if (s % rate === 0) {
        this._snareRoll(t, 0.10 + sec.buildProgress * 0.22);
      }
    }

    // Hi-hats & Percussion
    if (!sec.isBreak || (sec.isBuild && sec.buildProgress >= 0.25 && !isLastBuildBar)) {
      const openVol = sec.isDrop ? 0.14 : 0.10;
      const closedVol = sec.isDrop ? 0.08 : 0.055;
      if (s % 4 === 2 && sec.name !== 'intro') {
        this._hat(t, true, openVol);
      } else if (s % 2 === 0 || (sec.energy >= 0.72 && s % 2 === 1)) {
        this._hat(t, false, s % 2 === 0 ? closedVol : closedVol * 0.65);
      }
      // Extra tech-house / deephouse / electro percussion layer
      if (sec.energy >= 0.70 && style !== 'hardstyle') {
        if (spec.percLayer === 'shaker' && s % 2 === 1) {
          this._shaker(t, s % 4 === 3 ? 0.06 : 0.035);
        } else if (spec.percLayer === 'rim' && (s === 3 || s === 11 || (barMod2 === 1 && s === 14))) {
          this._rim(t, 0.18);
        } else if (spec.percLayer === 'tom' && (s === 7 || s === 14 || (barMod2 === 1 && s === 11))) {
          this._percTom(t, s === 7 ? 155 : 195, 0.19);
        }
      }
    }

    // ---------- 2. BASS ----------
    const bassActive = !sec.isBreak && !(sec.name === 'intro' && sec.barInSection < 4) && !(sec.name === 'outro' && sec.barInSection >= 4);
    if (bassActive) {
      const bNote = spec.bassPattern[s];
      if (bNote) {
        const midi = this._bassMidi() + bNote.off;
        // Variation in grooveB / drop2: occasional octave jump on bar 2
        const octShift = (sec.name === 'grooveB' || sec.name === 'drop2') && barMod2 === 1 && s === 14 ? 12 : 0;
        const dur = sd * bNote.len;
        const vol = (sec.isDrop ? 0.46 : 0.40) * (bNote.accent ? 1.12 : 0.9);
        this._bass(t, midi + octShift, dur, vol, spec.bass, bNote.accent, bNote.slide);
      }
    }

    // ---------- 3. HARMONIC PAD ----------
    const padActive = sec.isBreak || sec.name === 'bridge' || sec.isDrop || (style === 'deephouse' && sec.energy >= 0.7) || (style === 'trance' && sec.energy >= 0.7);
    if (s === 0 && padActive) {
      const padVol = sec.isBreak || sec.name === 'bridge' ? 0.048 : 0.032;
      this._pad(t, sd * 16, padVol, sec.isBuild);
    }

    // ---------- 4. HOOK / LEAD / STAB / ARP ----------
    const hookActive = sec.isDrop || sec.name === 'grooveA' || sec.name === 'grooveB' || sec.name === 'bridge' || (sec.isBreak && !isLastBuildBar && sec.barInSection >= 2);
    if (hookActive) {
      const h = spec.hookPattern[step32];
      if (h) {
        const scale = spec.scale;
        const baseMidi = this._bassMidi() + 24;
        const noteMidi = baseMidi + scale[h.deg % scale.length] + h.oct + (sec.name === 'drop2' && h.accent ? 12 : 0);
        const filtBoost = sec.isDrop ? 1.0 : sec.isBreak ? 0.65 + sec.buildProgress * 0.5 : 0.75;
        if (spec.lead === 'stab') {
          if (!sec.isBreak || s % 4 === 0) this._stab(t, sd * h.dur, filtBoost);
        } else if (spec.lead === 'acid') {
          this._acidLead(t, noteMidi, sd * h.dur, h.accent, filtBoost);
        } else if (spec.lead === 'pluck') {
          this._pluck(t, noteMidi + 12, sd * h.dur, filtBoost);
        } else if (spec.lead === 'supersaw') {
          // Supersaw shines in drops, breaks, and bridge
          if (sec.isDrop || sec.isBreak || sec.name === 'bridge' || sec.name === 'grooveB') {
            this._supersaw(t, noteMidi + 12, sd * h.dur, sec.isDrop ? 0.068 : 0.046, filtBoost);
          }
        } else {
          this._fmLead(t, noteMidi + 12, sd * h.dur, filtBoost);
        }
      }
    }
  }

  // ---------- helpers ----------
  _end(src, ...nodes) {
    src.onended = () => {
      try { src.disconnect(); for (const n of nodes) n.disconnect(); } catch { /* ignore */ }
    };
  }
  _later(ms, ...nodes) {
    setTimeout(() => { try { for (const n of nodes) n.disconnect(); } catch { /* ignore */ } }, ms);
  }
  _duckAt(t, dur, floor) {
    const g = this.duck.gain;
    g.setValueAtTime(floor, t);
    g.linearRampToValueAtTime(1, t + dur);
  }
  _noiseSrc(t, dur, type, freq, q = 0.8) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f); f.connect(g);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
    this._end(s, f, g);
    g.filt = f;
    return g;
  }

  // ---------- drum voices ----------
  _kick909(t, vol, punch = 1.0) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(155 * punch, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.085);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.30);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol * 0.92, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    o.connect(g); g.connect(this.drums);
    o.start(t); o.stop(t + 0.36);
    this._end(o, g);
    const k = c.createOscillator(), kg = c.createGain();
    k.type = 'triangle';
    k.frequency.setValueAtTime(1200, t);
    k.frequency.exponentialRampToValueAtTime(140, t + 0.016);
    kg.gain.setValueAtTime(vol * 0.22 * punch, t);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.024);
    k.connect(kg); kg.connect(this.drums);
    k.start(t); k.stop(t + 0.03);
    this._end(k, kg);
  }

  _kickElectro(t, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol * 0.96, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    o.connect(g); g.connect(this.drums);
    o.start(t); o.stop(t + 0.50);
    this._end(o, g);
  }

  _kickHardstyle(t, bassMidi, vol, dur) {
    // Punchy tok + distorted pitched tail following the bass root
    const c = this.ctx;
    const tok = c.createOscillator(), tg = c.createGain();
    tok.type = 'triangle';
    tok.frequency.setValueAtTime(950, t);
    tok.frequency.exponentialRampToValueAtTime(95, t + 0.045);
    tg.gain.setValueAtTime(vol * 0.45, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    tok.connect(tg); tg.connect(this.drums);
    tok.start(t); tok.stop(t + 0.07);
    this._end(tok, tg);

    const tail = c.createOscillator(), sh = c.createWaveShaper(), fl = c.createBiquadFilter(), g = c.createGain();
    tail.type = 'sine';
    const f = mtof(bassMidi);
    tail.frequency.setValueAtTime(Math.max(120, f * 3.0), t);
    tail.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    sh.curve = this.hardCurve;
    fl.type = 'lowpass';
    fl.frequency.setValueAtTime(1600, t);
    fl.frequency.exponentialRampToValueAtTime(420, t + dur * 0.9);
    fl.Q.value = 3.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol * 0.62, t + 0.008);
    g.gain.setValueAtTime(vol * 0.52, t + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    tail.connect(sh); sh.connect(fl); fl.connect(g); g.connect(this.drums);
    tail.start(t); tail.stop(t + dur + 0.02);
    this._end(tail, sh, fl, g);
  }

  _hat(t, open, vol) {
    const dur = open ? 0.21 : 0.042;
    const g = this._noiseSrc(t, dur, 'highpass', open ? 6800 : 9200, 0.7);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    g.connect(this.drums);
  }

  _shaker(t, vol) {
    const g = this._noiseSrc(t, 0.055, 'bandpass', 7200, 1.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.052);
    g.connect(this.drums);
  }

  _rim(t, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(480, t);
    o.frequency.exponentialRampToValueAtTime(220, t + 0.022);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
    o.connect(g); g.connect(this.drums);
    o.start(t); o.stop(t + 0.04);
    this._end(o, g);
  }

  _percTom(t, freq, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * 1.4, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.06);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(g); g.connect(this.drums);
    o.start(t); o.stop(t + 0.16);
    this._end(o, g);
  }

  _clap(t, vol) {
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.011;
      const g = this._noiseSrc(tt, 0.19, 'bandpass', 1450, 0.95);
      g.gain.setValueAtTime(vol * (i < 2 ? 0.68 : 1), tt);
      g.gain.exponentialRampToValueAtTime(0.001, tt + (i < 2 ? 0.02 : 0.16));
      g.connect(this.drums);
      if (i === 2) g.connect(this.revSend);
    }
  }

  _snareElectro(t, vol) {
    const g = this._noiseSrc(t, 0.18, 'highpass', 1800, 0.8);
    g.gain.setValueAtTime(vol * 0.8, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    g.connect(this.drums);
    const c = this.ctx, o = c.createOscillator(), og = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(210, t);
    o.frequency.exponentialRampToValueAtTime(145, t + 0.07);
    og.gain.setValueAtTime(vol * 0.7, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(og); og.connect(this.drums);
    o.start(t); o.stop(t + 0.10);
    this._end(o, og);
  }

  _snareRoll(t, vol) {
    const g = this._noiseSrc(t, 0.12, 'bandpass', 2400, 0.9);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.10);
    g.connect(this.drums);
  }

  _crash(t, vol = 0.2) {
    const g = this._noiseSrc(t, 1.8, 'highpass', 4000, 0.6);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.7);
    g.connect(this.drums);
    g.connect(this.revSend);
  }

  _boom(t) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 0.85);
    g.gain.setValueAtTime(0.62, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    o.connect(g); g.connect(this.drums);
    o.start(t); o.stop(t + 1.0);
    this._end(o, g);
  }

  // ---------- synth voices ----------
  _bass(t, midi, dur, vol, type, accent, slide) {
    const c = this.ctx, f = mtof(midi), timbre = this.track.timbre ?? 0.5;
    const fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass';
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.setValueAtTime(vol * 0.85, t + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.04);

    if (type === 'sub') {
      const o = c.createOscillator(), o2 = c.createOscillator();
      o.type = 'sine'; o2.type = 'triangle';
      o.frequency.setValueAtTime(slide ? f * 0.94 : f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(f, t + 0.055);
      o2.frequency.value = f;
      fl.frequency.value = 320 + timbre * 380; fl.Q.value = 1.0;
      o.connect(g); o2.connect(fl); fl.connect(g); g.connect(this.bassBus);
      o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
      this._end(o, g, fl); this._end(o2);
      return;
    }

    if (type === 'acid') {
      const o = c.createOscillator(), sh = c.createWaveShaper();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(slide ? f * 0.89 : f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(f, t + 0.065);
      sh.curve = this.acidCurve;
      fl.Q.value = accent ? 11 : 7;
      const top = (accent ? 2600 : 1200) + timbre * 1800;
      fl.frequency.setValueAtTime(top, t);
      fl.frequency.exponentialRampToValueAtTime(160 + timbre * 200, t + Math.max(0.07, dur * 0.78));
      o.connect(fl); fl.connect(sh); sh.connect(g); g.connect(this.bassBus);
      o.start(t); o.stop(t + dur + 0.05);
      this._end(o, fl, sh, g);
      return;
    }

    if (type === 'reese') {
      const o1 = c.createOscillator(), o2 = c.createOscillator();
      o1.type = 'sawtooth'; o2.type = 'sawtooth';
      o1.frequency.value = f; o2.frequency.value = f;
      o1.detune.value = -14; o2.detune.value = 14;
      fl.Q.value = 3.2;
      fl.frequency.setValueAtTime(650 + timbre * 1600, t);
      fl.frequency.exponentialRampToValueAtTime(180 + timbre * 320, t + dur);
      o1.connect(fl); o2.connect(fl); fl.connect(g); g.connect(this.bassBus);
      o1.start(t); o2.start(t); o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
      this._end(o1, fl, g); this._end(o2);
      return;
    }

    // Default: rolling techhouse/trance sub + filtered saw
    const o = c.createOscillator(), sub = c.createOscillator();
    o.type = 'sawtooth'; sub.type = 'sine';
    o.frequency.value = f; sub.frequency.value = f;
    fl.Q.value = 4.2;
    fl.frequency.setValueAtTime(620 + timbre * 1900, t);
    fl.frequency.exponentialRampToValueAtTime(130 + timbre * 220, t + Math.max(0.07, dur * 0.8));
    o.connect(fl); fl.connect(g); sub.connect(g); g.connect(this.bassBus);
    o.start(t); sub.start(t); o.stop(t + dur + 0.05); sub.stop(t + dur + 0.05);
    this._end(o, fl, g); this._end(sub);
  }

  _saws(dest, midi, n, spread, t, t1) {
    const c = this.ctx, f = mtof(midi);
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = (i - (n - 1) / 2) * spread;
      o.connect(dest);
      o.start(t); o.stop(t1);
      this._end(o);
    }
  }

  _pad(t, dur, vol, rising) {
    const c = this.ctx, timbre = this.track.timbre ?? 0.5;
    const root = this._bassMidi() + 24;
    const fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass'; fl.Q.value = 1.1;
    const cut = 520 + timbre * 3200;
    fl.frequency.setValueAtTime(rising ? cut * 0.5 : cut * 0.8, t);
    fl.frequency.linearRampToValueAtTime(rising ? cut * 2.1 : cut * 1.08, t + dur * 0.85);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.22);
    g.gain.setValueAtTime(vol, t + dur * 0.8);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.28);
    fl.connect(g); g.connect(this.padBus);
    const notes = this.chord.slice(0, 4);
    for (const iv of notes) this._saws(fl, root + iv, 2, 10 + timbre * 14, t, t + dur + 0.32);
    this._later((dur + 0.8) * 1000, fl, g);
  }

  _stab(t, dur, filtBoost) {
    const c = this.ctx, timbre = this.track.timbre ?? 0.5;
    const root = this._bassMidi() + 24;
    const fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass'; fl.Q.value = 2.8;
    fl.frequency.setValueAtTime((850 + timbre * 4600) * filtBoost, t);
    fl.frequency.exponentialRampToValueAtTime(300 + timbre * 600, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.068, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.06);
    fl.connect(g); g.connect(this.leadBus);
    for (let i = 0; i < Math.min(4, this.chord.length); i++) {
      this._saws(fl, root + this.chord[i] + (i === 0 ? 12 : 0), 2, 8 + timbre * 10, t, t + dur + 0.08);
    }
    this._later((dur + 0.6) * 1000, fl, g);
  }

  _acidLead(t, midi, dur, accent, filtBoost) {
    const c = this.ctx, timbre = this.track.timbre ?? 0.5;
    const o = c.createOscillator(), fl = c.createBiquadFilter(), sh = c.createWaveShaper(), g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.value = mtof(midi);
    sh.curve = this.acidCurve;
    fl.type = 'lowpass';
    fl.Q.value = accent ? 10.5 : 6.5;
    fl.frequency.setValueAtTime(((accent ? 3600 : 1800) + timbre * 2800) * filtBoost, t);
    fl.frequency.exponentialRampToValueAtTime(280 + timbre * 360, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(accent ? 0.095 : 0.072, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.03);
    o.connect(fl); fl.connect(sh); sh.connect(g); g.connect(this.leadBus);
    o.start(t); o.stop(t + dur + 0.05);
    this._end(o, fl, sh, g);
  }

  _pluck(t, midi, dur, filtBoost) {
    const c = this.ctx, timbre = this.track.timbre ?? 0.5;
    const fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass'; fl.Q.value = 2.4;
    fl.frequency.setValueAtTime((1100 + timbre * 5600) * filtBoost, t);
    fl.frequency.exponentialRampToValueAtTime(320 + timbre * 650, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.082, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    fl.connect(g); g.connect(this.leadBus);
    this._saws(fl, midi, 2, 11, t, t + dur + 0.03);
    this._later((dur + 0.4) * 1000, fl, g);
  }

  _supersaw(t, midi, dur, vol, filtBoost) {
    const c = this.ctx, timbre = this.track.timbre ?? 0.5;
    const fl = c.createBiquadFilter(), g = c.createGain();
    fl.type = 'lowpass'; fl.Q.value = 1.2;
    fl.frequency.value = (1800 + timbre * 6800) * filtBoost;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.setValueAtTime(vol * 0.82, t + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.05);
    fl.connect(g); g.connect(this.leadBus);
    this._saws(fl, midi, 5, 16 + timbre * 12, t, t + dur + 0.06);
    this._later((dur + 0.5) * 1000, fl, g);
  }

  _fmLead(t, midi, dur, filtBoost) {
    const c = this.ctx, f = mtof(midi), timbre = this.track.timbre ?? 0.5;
    const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
    car.type = 'sine'; mod.type = 'sine';
    car.frequency.value = f;
    mod.frequency.value = f * 2;
    mg.gain.setValueAtTime(f * (1.4 + timbre * 2.2) * filtBoost, t);
    mg.gain.exponentialRampToValueAtTime(f * 0.25, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.088, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.04);
    mod.connect(mg); mg.connect(car.frequency);
    car.connect(g); g.connect(this.leadBus);
    car.start(t); mod.start(t);
    car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
    this._end(car, g); this._end(mod, mg);
  }

  _startRiser(t, total) {
    const c = this.ctx;
    const g = this._noiseSrc(t, total + 0.1, 'bandpass', 280, 2.6);
    g.filt.frequency.setValueAtTime(280, t);
    g.filt.frequency.exponentialRampToValueAtTime(9200, t + total);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.20, t + total);
    g.connect(this.drums);
    const o = c.createOscillator(), og = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(1400, t + total);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.042, t + total * 0.94);
    og.gain.linearRampToValueAtTime(0.0001, t + total);
    o.connect(og); og.connect(this.drums);
    o.start(t); o.stop(t + total + 0.1);
    this._end(o, og);
    this.risers.push({ g, og });
  }

  _killRisers(t) {
    for (const r of this.risers) {
      try {
        r.g.gain.cancelScheduledValues(t); r.g.gain.setTargetAtTime(0, t, 0.02);
        r.og.gain.cancelScheduledValues(t); r.og.gain.setTargetAtTime(0, t, 0.02);
      } catch { /* ignore */ }
    }
    this.risers.length = 0;
  }
}
