// Creative DJ performance sequencer for Scaffold's LA Pride (house) and Bruxelles Central (trance) channels.
// Drives DJEngine's existing public controls (setKey, setBpm, setTimbre, setStyle, triggerDrop) bar-by-bar
// without modifying the underlying Foundation Nightclub engine.

function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

class LocalRNG {
  constructor(seed) { this.s = (typeof seed === 'string' ? hashStr(seed) : (seed >>> 0)) || 1; }
  next() { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x >>> 0; return (this.s & 0xfffffff) / 0x10000000; }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length) % arr.length]; }
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const CLUBMIX_ARCS = {
  sunrise:       { label: 'sunrise sweep',  base: 0.24, span: 0.66 },
  filterSweep:   { label: 'filter sweep',   base: 0.50, span: 0.36 },
  peakHour:      { label: 'peak hour',      base: 0.68, span: 0.26 },
  hypnotic:      { label: 'hypnotic',       base: 0.42, span: 0.24 },
  rollercoaster: { label: 'rollercoaster',  base: 0.36, span: 0.54 },
};

export const CLUBMIX_ARC_NAMES = Object.keys(CLUBMIX_ARCS);
const VALID_STYLES = ['house', 'trance'];
const VALID_ACTIONS = ['drop', 'earlyDrop', 'key', 'timbre', 'bpm', 'style'];
const MOD_STEPS = [5, 7, 3, 10, 2, 9]; // 4th, 5th, relative minor/major, whole step, etc.

function parseKeyVal(v, baseKey) {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return ((Math.round(v) % 12) + 12) % 12;
  }
  const s = String(v || '').trim();
  if (/^[+-]\d+$/.test(s)) {
    return ((baseKey + parseInt(s, 10)) % 12 + 12) % 12;
  }
  const m = /^([A-Ga-g])\s*([#b♯♭]?)/.exec(s);
  if (!m) return null;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
  return (base + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0) + 12) % 12;
}

function bpmBoundsFor(ch) {
  const lo = Math.max(104, (ch?.bpm?.[0] ?? 120) - 6);
  const hi = Math.min(148, (ch?.bpm?.[1] ?? 138) + 6);
  return [lo, hi];
}

function sanitizeCues(rawCues, ch, baseKey, len) {
  if (!Array.isArray(rawCues) || !rawCues.length) return null;
  const [bpmLo, bpmHi] = bpmBoundsFor(ch);
  const out = [];
  for (const c of rawCues.slice(0, 24)) {
    if (!c || typeof c !== 'object') continue;
    const bar = Math.round(+c.bar);
    const action = c.action;
    if (!Number.isFinite(bar) || bar < 1 || bar >= len - 1) continue;
    if (!VALID_ACTIONS.includes(action)) continue;
    if (action === 'drop' || action === 'earlyDrop') {
      out.push({ bar, action });
    } else if (action === 'key') {
      const k = parseKeyVal(c.value, baseKey);
      if (k != null) out.push({ bar, action: 'key', value: k });
    } else if (action === 'timbre') {
      const t = +c.value;
      if (Number.isFinite(t)) out.push({ bar, action: 'timbre', value: clamp(t, 0.05, 0.98) });
    } else if (action === 'bpm') {
      const b = Math.round(+c.value);
      if (Number.isFinite(b)) out.push({ bar, action: 'bpm', value: clamp(b, bpmLo, bpmHi) });
    } else if (action === 'style') {
      if (VALID_STYLES.includes(c.value)) out.push({ bar, action: 'style', value: c.value });
    }
  }
  out.sort((a, b) => a.bar - b.bar);
  return out.length ? out : null;
}

function generateLocalCues(rng, ch, baseKey, baseBpm, len) {
  const isHouse = ch.engine === 'house';
  const [bpmLo, bpmHi] = bpmBoundsFor(ch);
  const cues = [];

  // 1. Varied drop timing (1 or 2 drops, with occasional early-drop punch)
  if (isHouse) {
    const d1 = rng.int(12, 22);
    cues.push({ bar: d1, action: 'drop' });
    if (rng.chance(0.32)) cues.push({ bar: d1 + rng.pick([2, 3]), action: 'earlyDrop' });
    if (rng.chance(0.55) && d1 + 18 < len - 6) {
      const d2 = rng.int(Math.max(d1 + 14, 30), len - 10);
      cues.push({ bar: d2, action: 'drop' });
    }
  } else {
    const d1 = rng.int(8, 16);
    cues.push({ bar: d1, action: 'drop' });
    if (rng.chance(0.25)) cues.push({ bar: d1 + 2, action: 'earlyDrop' });
    const d2 = rng.int(Math.max(d1 + 16, 30), len - 12);
    cues.push({ bar: d2, action: 'drop' });
    if (rng.chance(0.35)) cues.push({ bar: d2 + rng.pick([2, 3]), action: 'earlyDrop' });
  }

  // 2. Mid-track key modulation (70% chance) — modulates and optionally resolves home
  if (rng.chance(0.72)) {
    const modBar = rng.pick([12, 16, 20, 24, 28]);
    if (modBar < len - 12) {
      const modKey = (baseKey + rng.pick(MOD_STEPS)) % 12;
      cues.push({ bar: modBar, action: 'key', value: modKey });
      if (rng.chance(0.6) && modBar + 16 < len - 4) {
        cues.push({ bar: modBar + rng.pick([12, 16]), action: 'key', value: baseKey });
      }
    }
  }

  // 3. Tempo push or breather (50% chance)
  if (rng.chance(0.5)) {
    const shiftBar = rng.pick([16, 24, 28]);
    const delta = rng.pick([-4, -3, 3, 4, 5]);
    const nextBpm = clamp(baseBpm + delta, bpmLo, bpmHi);
    if (nextBpm !== baseBpm && shiftBar < len - 10) {
      cues.push({ bar: shiftBar, action: 'bpm', value: nextBpm });
      if (shiftBar + 16 < len - 4) cues.push({ bar: shiftBar + 16, action: 'bpm', value: baseBpm });
    }
  }

  // 4. Expressive timbre dips/flares
  const dipBar = rng.pick([8, 12, 24, 32]);
  if (dipBar < len - 8) {
    cues.push({ bar: dipBar, action: 'timbre', value: +(0.12 + rng.next() * 0.16).toFixed(2) });
    cues.push({ bar: Math.min(len - 4, dipBar + 6), action: 'timbre', value: +(0.78 + rng.next() * 0.18).toFixed(2) });
  }

  // 5. Occasional style crossover section (house <-> trance) for 8–12 bars, always returning to home style
  if (rng.chance(0.38)) {
    const alt = isHouse ? 'trance' : 'house';
    const start = rng.pick([16, 20, 24, 28]);
    const dur = rng.pick([8, 12]);
    if (start + dur < len - 4) {
      cues.push({ bar: start, action: 'style', value: alt });
      cues.push({ bar: start + dur, action: 'style', value: ch.engine });
    }
  }

  cues.sort((a, b) => a.bar - b.bar);
  return cues;
}

/** Build a validated performance plan for a LA Pride or Bruxelles Central track. */
export function makeClubMix(id, ch, baseTrack, aiMix = null) {
  const rng = new LocalRNG(id);
  const len = ch.len || (ch.engine === 'trance' ? 56 : 48);
  const baseKey = ((baseTrack?.key ?? 9) % 12 + 12) % 12;
  const baseBpm = baseTrack?.bpm ?? (ch.engine === 'trance' ? 137 : 123);

  const arc = aiMix && CLUBMIX_ARCS[aiMix.arc] ? aiMix.arc : rng.pick(CLUBMIX_ARC_NAMES);
  const aiCues = aiMix ? sanitizeCues(aiMix.cues, ch, baseKey, len) : null;
  const cues = aiCues || generateLocalCues(rng, ch, baseKey, baseBpm, len);
  const hasCrossover = cues.some(c => c.action === 'style' && c.value !== ch.engine);
  const baseLabel = CLUBMIX_ARCS[arc].label;

  return {
    arc,
    label: hasCrossover ? `${baseLabel} · crossover` : baseLabel,
    len,
    baseStyle: ch.engine,
    baseKey,
    baseBpm,
    baseTimbre: clamp(baseTrack?.timbre ?? 0.5, 0.08, 0.95),
    phaseOffset: rng.next() * Math.PI * 2,
    cues,
    ai: !!aiCues,
  };
}

/** Compute the continuous timbre value (0..1) for relative bar `rb`, blending the track's arc with live DJ phase. */
export function timbreAt(mix, rb, phase = 'groove', phaseBar = 0, overrideTimbre = null) {
  const len = Math.max(1, mix.len || 48);
  const p = clamp(rb / len, 0, 1);
  let t = mix.baseTimbre;
  switch (mix.arc) {
    case 'sunrise':
      t = 0.16 + 0.76 * Math.sin(p * Math.PI * 0.85);
      break;
    case 'filterSweep':
      t = 0.5 + 0.36 * Math.sin(rb * 0.42 + mix.phaseOffset);
      break;
    case 'peakHour':
      t = 0.68 + 0.2 * Math.sin(rb * 0.28 + mix.phaseOffset);
      break;
    case 'hypnotic':
      t = 0.38 + 0.22 * Math.sin(rb * 0.2 + mix.phaseOffset);
      break;
    case 'rollercoaster':
      t = (Math.floor(rb / 8) % 2 === 0 ? 0.22 : 0.82) + 0.1 * Math.sin(rb * 0.6);
      break;
    default:
      t = mix.baseTimbre;
  }
  if (overrideTimbre != null) t = t * 0.35 + overrideTimbre * 0.65;
  if (phase === 'build') t = clamp(t + 0.12 + phaseBar * 0.08, 0.15, 0.98);
  else if (phase === 'drop') t = clamp(t + 0.18, 0.3, 0.98);
  return clamp(+t.toFixed(3), 0.08, 0.98);
}

/** Execute any cues scheduled for bar `rb` and update the engine's timbre contour. */
export function stepClubMix(engine, mix, rb, state) {
  if (!engine || !mix) return;
  for (let i = 0; i < mix.cues.length; i++) {
    const c = mix.cues[i];
    if (c.bar > rb) break;
    if (state.fired.has(i)) continue;
    state.fired.add(i);
    if (c.action === 'drop') {
      if (engine.phase === 'groove') engine.triggerDrop();
    } else if (c.action === 'earlyDrop') {
      if (engine.phase === 'build') engine.triggerDrop();
    } else if (c.action === 'key') {
      engine.setKey(c.value, false);
    } else if (c.action === 'bpm') {
      engine.setBpm(c.value);
    } else if (c.action === 'style') {
      engine.setStyle(c.value, false);
    } else if (c.action === 'timbre') {
      state.overrideTimbre = c.value;
    }
  }
  engine.setTimbre(timbreAt(mix, rb, engine.phase, engine.phaseBar || 0, state.overrideTimbre));
}

/** Prompt instructions for the AI when programming LA Pride or Bruxelles Central. */
export function clubMixPrompt(ch) {
  const [bpmLo, bpmHi] = bpmBoundsFor(ch);
  const alt = ch.engine === 'house' ? 'trance' : 'house';
  return `You are playing Foundation Nightclub's live DJ deck for "${ch.name}" (${ch.genre}, ${ch.len} bars per track). `
    + `Compose 3 creative, distinct tracks as {"tracks":[{"title":"2-4 words","artist":"made-up artist, not a real musician","key":"e.g. A or Bb or F#","bpm":${bpmLo}-${bpmHi},"mood":"warm|bright|dark|dreamy","mix":{"arc":"${CLUBMIX_ARC_NAMES.join('|')}","cues":[{"bar":12,"action":"timbre","value":0.2},{"bar":16,"action":"drop"},{"bar":24,"action":"key","value":"+5"}]}}]}. `
    + `Be inventive with the live sequencer! Give each of the 3 tracks a different arc and different cue choreography using actions: `
    + `"drop" (starts 4-bar build into 8-bar drop), "earlyDrop" (2-3 bars after a drop to drop early), `
    + `"key" (note name like "D" or semitone shift like "+5"/"-2"), `
    + `"timbre" (0.08 dark/deep to 0.96 bright/searing filter+detune sweep), `
    + `"bpm" (${bpmLo}-${bpmHi} tempo push/pull), `
    + `and optionally "style" ("${alt}" for a crossover section, then back to "${ch.engine}"). `
    + `Keep bars between 1 and ${ch.len - 2} (4-10 cues per track). Flavor: ${ch.blurb}`;
}
