// Scaffold: channel controller for the in-game music streaming app.
// 'sfo' (Music for SFO) is the untouched default bed from audio.js. The other channels run a generative engine on audio.music,
// feeding it an endless queue of "tracks" (key, tempo, feel, title, artist) that the AI writes when available and a local generator otherwise.
import { G, bus, rng } from '../core.js';
import { ai } from '../ai.js';
import { DJEngine } from '../club/engine.js';
import { JazzEngine, FORMS } from './jazz.js';
import { PortlandJazzEngine, GROOVES, LEADS, PROGRESSIONS, parseProgression } from './portland.js';
import { NewarkEngine, NEWARK_BARS, BEAT_CHOICES, makeBeat } from './newark.js';
import { DetroitEngine, DETROIT_STYLES, DETROIT_CHOICES, makeTrackSpec } from './detroit.js';
import { ChamberEngine, CHAMBER_BARS } from './chamber.js';
import { makeClubMix, stepClubMix, clubMixPrompt, timbreAt } from './clubmix.js';
import { Pipeline } from './pipeline.js';
import { Literature } from './literature.js';
import { DivisionStreet } from './division.js';

export const DEFAULT_CHANNEL = 'sfo';
export const CHANNELS = [
  { id: 'sfo', name: 'Music for SFO', genre: 'Ambient', icon: '🌉', color: '#2f6d8f', blurb: 'The default sound of the city: fog, wind and a low drone.' },
  {
    id: 'detroit', name: 'Detroit Fire', genre: 'Tech house & electronic', icon: '🔥', color: '#d9481f',
    blurb: 'Long-form warehouse tech house, electro, deep house, trance and occasional hardstyle.',
    engine: 'detroit', bpm: [120, 152], keys: [9, 2, 4, 7, 0, 5, 10], len: 96,
    place: ['Woodward', 'Belle Isle', 'Corktown', 'Eastern Market', 'Greektown', 'Midtown', 'Eight Mile', 'Riverfront'],
    words: ['Furnace', 'Afterburner', 'Assembly', 'Circuit', 'Overdrive', 'Foundry', 'Heatwave', 'Pulse', 'Turbine', 'Ignition'],
    artists: ['Kendra Cole', 'Motor City Unit', 'Devon Hayes', '313 Telemetry', 'Tasha Bell', 'Foundry Works', 'Lamar & Vex'],
  },
  {
    id: 'portland', name: 'Portland Vintage', genre: 'Modern jazz', icon: '🎹', color: '#2a7f6b', blurb: 'Rainy-night Rhodes, fretless bass, breathy horns and 80s-tinged modern grooves.',
    engine: 'portland', bpm: [80, 122], keys: [2, 5, 10, 0, 7, 3, 9], len: 32,
    place: ['Hawthorne', 'Burnside', 'Willamette', 'Division', 'Alberta', 'St. Johns', 'Laurelhurst', 'Pearl District'],
    words: ['Rainlight', 'Overcast', 'Velvet', 'Drift', 'Skyline', 'Cedar', 'Nocturne', 'Afterglow', 'Bridge', 'Glass'],
    artists: ['Milo Vance Trio', 'Soraia & the Keys', 'The Burnside Collective', 'Nolan Reyes Quartet', 'Cascadia Electric', 'Tessa Park Ensemble'],
  },
  {
    id: 'lapride', name: 'LA Pride', genre: 'House', icon: '🏳️‍🌈', color: '#c1389a', blurb: 'Sunny four-on-the-floor house with big stabs and bigger hearts.',
    engine: 'house', bpm: [120, 126], keys: [9, 2, 7, 4, 0, 11, 5], len: 48, drops: [20],
    place: ['Silver Lake', 'Venice', 'Sunset Strip', 'Echo Park', 'Santa Monica', 'Weho', 'Culver City'],
    words: ['Golden Hour', 'Parade', 'Heartbeat', 'Skyline', 'Glitter', 'Block Party', 'Neon Palms', 'Late Brunch', 'Lights', 'Rainbow Road'],
    artists: ['Lola Vega', 'Coral Echo', 'The Strobes', 'Kai Moreno', 'Sunset Choir', 'Marina Bay', 'Dane Alvarez'],
  },
  { id: 'pipeline', name: 'The Pipeline', genre: 'Local talk radio', icon: '🎙️', color: '#287f83', blurb: 'Maya & Jules talk News, NextGossip and neighborhood sponsors. Device voices; factual updates when AI is offline.' },
  {
    id: 'venice', name: 'Venice Chamber', genre: 'Classical', icon: '🎻', color: '#88523c',
    blurb: 'Bowed strings trade themes above a plucked continuo, with an occasional crooked dance.',
    engine: 'chamber', bpm: [92, 126], keys: [0, 2, 4, 5, 7, 9], len: CHAMBER_BARS,
    place: ['Lagoon', 'Glassworks', 'Bell Tower', 'Canal', 'Lantern'],
    words: ['Concerto', 'Variations', 'Procession', 'Dialogues', 'Masquerade'],
    artists: ['The Lantern Consort', 'Glass Court Players', 'San Polo Chamber Ensemble'],
  },
  {
    id: 'rocksalt', name: 'Rock Salt', genre: 'Rock', icon: '🤘', color: '#b33d2e', blurb: 'Gritty guitars, steady backbeats and riffs with a little San Francisco edge.',
    engine: 'rock', bpm: [102, 138], keys: [4, 9, 7, 2, 0, 11, 5], len: 48, drops: [16, 36],
    place: ['Mission', 'Ocean Beach', 'The Embarcadero', 'Potrero Hill', 'Bay Bridge', 'Twin Peaks', 'The Castro'],
    words: ['Voltage', 'Aftershock', 'Static', 'Redline', 'Feedback', 'Midnight', 'Open Road', 'Riptide', 'Last Exit', 'Salt Stain'],
    artists: ['The Fault Lines', 'Mercury Static', 'June & the Breakers', 'Redwood Riot', 'Signal Fires', 'Motel Comet'],
  },
  { id: 'division', name: 'Division Street', genre: 'Driving alt rock', icon: '🎸', color: '#3f5fa8', blurb: 'Fast 80s and early-90s alt rock: verses, big choruses, bridges and solos. Rocker DJs Duke & Raven chime in when AI is on.' },
  { id: 'literature', name: 'Classic Literature', genre: 'Dramatic readings', icon: '📚', color: '#80603b', blurb: 'Fifty classic excerpts, device-voice performances, optional literary host chatter and short New Orleans Depot jazz interludes.' },
  {
    id: 'bruxelles', name: 'Bruxelles Central', genre: 'Trance', icon: '🚉', color: '#3a63d8', blurb: 'Night-train trance: rolling arps, long builds, huge drops.',
    engine: 'trance', bpm: [134, 140], keys: [9, 2, 4, 7, 11, 6, 0], len: 56, drops: [12, 36],
    place: ['Gare du Midi', 'Grand-Place', 'Ixelles', 'Atomium', 'Schuman', 'Sablon', 'Saint-Gilles'],
    words: ['Night Train', 'Departure', 'Platform Nine', 'Aurora', 'Horizon', 'Ascension', 'Signal', 'Voltage', 'Lumière', 'Euphoria'],
    artists: ['Luc Verhaegen', 'Anouk Vandamme', 'Midi Express', 'Elise Dumont', 'Aurore', 'Tomas Peeters'],
  },
  {
    id: 'newark', name: 'Newark Path', genre: 'Old-school hip hop', icon: '📻', color: '#a34c29',
    blurb: 'Swinging boom-bap, dusty soul chops and crossfader cuts from a homemade sampler.',
    engine: 'newark', bpm: [84, 99], keys: [0, 1, 3, 5, 7, 8], len: NEWARK_BARS,
    place: ['Brick City', 'Broad Street', 'Ironbound', 'Market Street', 'Branch Brook', 'South Ward'],
    words: ['Side B', 'Dub Plate', 'Pocket', 'Last Transfer', 'Crate', 'Basement', 'Block Tape', 'Night Shift'],
    artists: ['The Switchyard Crew', 'DJ Meter Dial', 'Crate Union', 'Marlo Static', 'Copper Fader', 'Platform Figures'],
  },
  {
    id: 'neworleans', name: 'New Orleans Depot', genre: 'Old-school jazz', icon: '🎺', color: '#b8862b', blurb: 'Smoky swing from a trio and a muted horn, crackle included.',
    engine: 'jazz', bpm: [104, 156], keys: [10, 5, 3, 0, 7, 8, 2], len: 0,
    place: ['Bourbon Street', 'Frenchmen Street', 'Treme', 'Rampart Street', 'Magazine Street', 'The Bayou'],
    words: ['Rendezvous', 'Stomp', 'Shuffle', 'Lullaby', 'Strut', 'Blues', 'Second Line', 'After Hours', 'Mood', 'Parade'],
    artists: ['The Rampart Five', 'Delphine Marchand Trio', 'Big Eddie Thibodeaux', 'Cora Lee Dupree Quartet', 'Louis Fontenot Sextet', 'Sweets Beaumont'],
  },
];
export const byId = id => CHANNELS.find(c => c.id === id) || CHANNELS[0];
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const keyName = (k, flats = false) => (flats ? FLAT_NAMES : NOTE_NAMES)[((k % 12) + 12) % 12];
const MOOD_TIMBRE = { warm: 0.35, bright: 0.75, dark: 0.22, dreamy: 0.5 };
const ADJ = {
  chamber: ['Gilded', 'Winter', 'Reflected', 'Twilight', 'Hidden'],
  house: ['Sunny', 'Velvet', 'Midnight', 'Electric', 'Soft', 'Hot'], trance: ['Endless', 'Distant', 'Silver', 'Hollow', 'Rising', 'Last'],
  jazz: ['Blue', 'Lazy', 'Smoky', 'Sweet', 'Back Alley', 'Satin'],
  portland: ['Misty', 'Amber', 'Electric', 'Velvet', 'Midnight', 'Rainy'],
  newark: ['Dusty', 'Spliced', 'Corner', 'Bootleg', 'Nightline', 'Copper'],
  rock: ['Burning', 'Broken', 'Chrome', 'Heavy', 'Live Wire', 'Wild'],
  detroit: ['Warehouse', 'Molten', 'Analog', 'Steel', 'Subterranean', 'High-Voltage'],
};
const PORTLAND_MOTIFS = [
  [0, 2, 4, 3, 1], [0, 3, 2, 4, 5], [2, 1, 0, 3, 2],
  [0, 1, 3, 5, 4], [4, 2, 1, 0, 2], [0, 2, 1, 4, 3],
];

const S = { channel: DEFAULT_CHANNEL, volume: 0.8, engine: null, engineChannel: null, track: null, queue: [], startBar: 0, dropped: new Set(), mixState: { fired: new Set(), overrideTimbre: null, lastBar: -1 }, level: -1, fetching: false, coolUntil: 0, clubActive: false };
const isClubMix = ch => !!ch && (ch.id === 'lapride' || ch.id === 'bruxelles');
const pipeline = new Pipeline();
const literature = new Literature();
const division = new DivisionStreet();
const spokenStation = () => ({ pipeline, literature, division })[S.channel] || null;
const stopSpoken = () => { pipeline.stop(); literature.stop(); division.stop(); };

const flagsOf = () => (G.state && G.state.flags ? (G.state.flags.scaffold ||= { channel: DEFAULT_CHANNEL, volume: 0.8 }) : null);

function parseKey(s) {
  const m = /^\s*([A-Ga-g])\s*([#b♯♭]?)/.exec(String(s || '')); if (!m) return null;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
  return (base + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0) + 12) % 12;
}

function localTrack(ch) {
  const kind = ch.engine, r = rng;
  const title = r.chance(0.5) ? `${r.pick(ch.place)} ${r.pick(ch.words)}` : `${r.pick(ADJ[kind])} ${r.pick(ch.words)}`;
  const t = { id: `${ch.id}:${Math.floor(r.next() * 1e9).toString(36)}`, title, artist: r.pick(ch.artists), key: r.pick(ch.keys), bpm: r.int(ch.bpm[0], ch.bpm[1]), timbre: 0.3 + r.next() * 0.5, ai: false };
  return finishTrack(ch, t);
}
function finishTrack(ch, t) {
  if (ch.engine === 'jazz') {
    t.form = rng.pick(['blues', 'standard', 'minor']);
    t.len = FORMS[t.form].length * (t.form === 'blues' ? 3 : 4);
  } else if (ch.engine === 'portland') {
    const grooveKeys = Object.keys(GROOVES);
    t.groove = GROOVES[t.groove] ? t.groove : rng.pick(grooveKeys);
    const g = GROOVES[t.groove];
    if (!t.ai) t.bpm = rng.int(g.bpm[0], g.bpm[1]);
    t.lead = LEADS.includes(t.lead) ? t.lead : rng.pick(LEADS);
    if (!Array.isArray(t.progression) || t.progression.length < 4) t.progression = rng.pick(PROGRESSIONS[t.groove]);
    if (!Array.isArray(t.motif) || t.motif.length < 3) t.motif = rng.pick(PORTLAND_MOTIFS);
    t.swing = typeof t.swing === 'number' ? t.swing : g.swing;
    t.len = ch.len;
  } else if (ch.engine === 'newark') {
    t.beat = makeBeat(t.id, t.beat);
    t.len = ch.len;
  } else if (ch.engine === 'detroit') {
    t.spec = makeTrackSpec(t.id, t.spec);
    const [lo, hi] = DETROIT_STYLES[t.spec.style].bpm;
    t.bpm = t.ai ? Math.max(lo, Math.min(hi, t.bpm)) : rng.int(lo, hi);
    t.len = t.spec.bars;
  } else if (isClubMix(ch)) {
    t.mix = makeClubMix(t.id, ch, t, t.mix);
    t.len = t.mix.len;
    t.drops = null;
  } else { t.len = ch.len; t.drops = ch.drops; }
  return t;
}

async function fetchAITracks(ch) {
  if (S.fetching || !ai.available || performance.now() < S.coolUntil) return;
  S.fetching = true;
  try {
    const isPortland = ch.engine === 'portland';
    const isNewark = ch.engine === 'newark';
    const isDetroit = ch.engine === 'detroit';
    const isClub = isClubMix(ch);
    const beatFields = isNewark ? JSON.stringify(BEAT_CHOICES) : '';
    const beatExample = isNewark ? `,"beat":${JSON.stringify(Object.fromEntries(Object.entries(BEAT_CHOICES).map(([field, options]) => [field, options[0]])))}` : '';
    const detroitFields = isDetroit ? JSON.stringify(DETROIT_CHOICES) : '';
    const detroitExample = isDetroit ? `,"spec":${JSON.stringify(Object.fromEntries(Object.entries(DETROIT_CHOICES).map(([field, options]) => [field, options[0]])))}` : '';
    const prompt = isPortland
      ? `Compose 3 original modern jazz tracks for "${ch.name}" as {"tracks":[{"title":"2-4 words","artist":"made-up modern jazz artist or trio, not a real musician","key":"e.g. D or Bb or F#","bpm":${ch.bpm[0]}-${ch.bpm[1]},"mood":"warm|bright|dark|dreamy","groove":"nu-jazz|fusion80s|modal|waltz","lead":"flugel|vibes|flute|rhodes","chords":["4 to 8 modern jazz chord symbols like Dm11, G13, Cmaj9, A7alt"],"motif":[4 to 6 integer scale-degree steps between -3 and 5]}]}. Flavor: ${ch.blurb}`
      : isClub
        ? clubMixPrompt(ch)
        : `Invent 3 new tracks for this channel as {"tracks":[{"title":"2-4 words","artist":"made-up artist, not a real musician","key":"e.g. A or Bb or F#","bpm":${ch.bpm[0]}-${ch.bpm[1]},"mood":"warm|bright|dark|dreamy"${beatExample}${detroitExample}}]}. Flavor: ${ch.blurb}`
          + (isNewark ? ` For each beat object, choose one value per field from ${beatFields}. breakAt is the bar where the drums take over for four bars. Give all three tracks different pockets and different combinations of chop rhythm, sample source, and bass phrasing.` : '')
          + (isDetroit ? ` For each spec object, choose one value per field from ${detroitFields}. Vary the styles across the 3 tracks (mostly techhouse/deephouse/electro, with occasional trance or hardstyle) and match BPM to the style.` : '');
    const res = await ai.chat({
      system: `You are the programmer of "${ch.name}", a fictional ${ch.genre} radio channel inside a San Francisco video game. Reply with JSON only.`,
      messages: [{ role: 'user', content: prompt }],
      json: true, max_tokens: isClub ? 680 : isPortland || isNewark || isDetroit ? 460 : 260, timeout: isClub ? 12000 : isPortland || isNewark || isDetroit ? 11000 : 9000,
    });
    if (S.channel !== ch.id) return;
    const j = res && ai.parseJSON(res.text);
    const bpmLo = isClub ? Math.max(104, ch.bpm[0] - 6) : ch.bpm[0];
    const bpmHi = isClub ? Math.min(148, ch.bpm[1] + 6) : ch.bpm[1];
    for (const x of (j && Array.isArray(j.tracks) ? j.tracks : [])) {
      const key = parseKey(x && x.key), bpm = Math.round(+(x && x.bpm));
      if (!x || typeof x.title !== 'string' || typeof x.artist !== 'string' || key == null || !Number.isFinite(bpm)) continue;
      const title = x.title.trim().slice(0, 40), artist = x.artist.trim().slice(0, 40);
      if (title.length < 2 || artist.length < 2) continue;
      const base = { id: `${ch.id}:ai:${Math.floor(Math.random() * 1e9).toString(36)}`, title, artist, key, bpm: Math.max(bpmLo, Math.min(bpmHi, bpm)), timbre: MOOD_TIMBRE[x.mood] ?? 0.5, ai: true };
      if (isPortland) {
        if (GROOVES[x.groove]) base.groove = x.groove;
        if (LEADS.includes(x.lead)) base.lead = x.lead;
        const prog = parseProgression(x.chords, key);
        if (prog) base.progression = prog;
        if (Array.isArray(x.motif)) {
          const m = x.motif.map(n => Math.round(+n)).filter(n => Number.isFinite(n)).map(n => Math.max(-4, Math.min(6, n))).slice(0, 6);
          if (m.length >= 3) base.motif = m;
        }
      }
      if (isNewark) base.beat = x.beat;
      if (isDetroit) base.spec = x.spec;
      if (isClub) base.mix = x.mix;
      S.queue.push(finishTrack(ch, base));
    }
  } catch { /* the local generator keeps the music going */ }
  finally { S.fetching = false; S.coolUntil = performance.now() + 20000; }
}

function nextTrackFor(ch) {
  if (S.queue.length < 2) fetchAITracks(ch);
  return S.queue.length && S.queue[0].id.startsWith(ch.id + ':') ? S.queue.shift() : localTrack(ch);
}

function applyTrack(e, ch, t, initial) {
  S.track = t; S.dropped = new Set(); S.mixState = { fired: new Set(), overrideTimbre: null, lastBar: -1 };
  if (ch.engine === 'jazz') {
    if (initial) { e.setKey(t.key); e.bpm = e.bpmNow = t.bpm; e.setTimbre(t.timbre); e.form = t.form; e.formStart = 0; }
    else e.setTrack({ key: t.key, bpm: t.bpm, timbre: t.timbre, form: t.form });
  } else if (ch.engine === 'portland') {
    e.setTrack({ key: t.key, bpm: t.bpm, timbre: t.timbre, groove: t.groove, lead: t.lead, progression: t.progression, motif: t.motif, swing: t.swing }, initial);
  } else if (ch.engine === 'newark' || ch.engine === 'detroit' || ch.engine === 'chamber') {
    e.setTrack(t, initial);
  } else if (t.mix) {
    e.setStyle(ch.engine, initial);
    e.setKey(t.key, initial);
    e.setBpm(t.bpm);
    e.setTimbre(timbreAt(t.mix, 0, 'groove', 0));
    if (initial) e.bpmNow = t.bpm;
  } else {
    e.setKey(t.key, initial); e.setBpm(t.bpm); e.setTimbre(t.timbre);
    if (initial) e.bpmNow = t.bpm;
  }
  S.startBar = initial ? e.bar : e.bar + 1;
}

function startEngine(ch) {
  const a = G.audio; if (!a || !a.ready) return;
  a.resume();
  let e;
  if (ch.engine === 'jazz') e = new JazzEngine(a);
  else if (ch.engine === 'portland') e = new PortlandJazzEngine(a);
  else if (ch.engine === 'newark') e = new NewarkEngine(a);
  else if (ch.engine === 'detroit') e = new DetroitEngine(a);
  else if (ch.engine === 'chamber') e = new ChamberEngine(a);
  else { e = new DJEngine(a); e.setStyle(ch.engine, true); }
  e.setOutsideMix(22000, Math.max(0, S.level));
  S.engine = e; S.engineChannel = ch.id; S.queue = S.queue.filter(t => t.id.startsWith(ch.id + ':'));
  applyTrack(e, ch, nextTrackFor(ch), true);
  e.start();
  a.setDrone(0, 1.2);
}

function dropEngine(fade = 1.2) {
  if (S.engine) { try { S.engine.stop(fade); } catch { /* ignore */ } }
  S.engine = null; S.engineChannel = null; S.track = null; S.level = -1;
}

export function init() {
  const sync = () => { stopSpoken(); dropEngine(); const f = flagsOf(); if (f) { S.channel = byId(f.channel).id; S.volume = typeof f.volume === 'number' ? f.volume : 0.8; } S.queue = []; if (G.audio) G.audio.setDrone(S.channel === DEFAULT_CHANNEL ? 1 : 0, 1.2); };
  bus.on('state:loaded', sync);
  bus.on('game:start', sync);
}

export function setChannel(id) {
  const ch = byId(id); S.channel = ch.id;
  stopSpoken();
  const f = flagsOf(); if (f) f.channel = ch.id;
  if (G.audio && G.audio.sfx) G.audio.sfx('ui');
  G.log({ icon: '🎧', cat: 'tech', text: `Tuned Scaffold to ${ch.name}`, key: 'scaffold', gap: 0.05 });
  if (ch.id === DEFAULT_CHANNEL) { dropEngine(1.2); if (G.audio && G.audio.setDrone) G.audio.setDrone(1, 1.5); }
  else if (S.engineChannel !== ch.id) { dropEngine(0.8); if (G.audio) { G.audio.init(); G.audio.resume(); } }
  const spoken = spokenStation();
  if (spoken) { if (G.audio) G.audio.setDrone(0, 0.8); spoken.volume = S.volume; spoken.start(); }
}
export function setVolume(v) { S.volume = Math.max(0, Math.min(1, v)); const f = flagsOf(); if (f) f.volume = S.volume; spokenStation()?.update(S.volume); }
export function skip() {
  const spoken = spokenStation();
  if (spoken) { spoken.skip(); return; }
  const ch = byId(S.channel), e = S.engine; if (!e || !ch.engine) return;
  applyTrack(e, ch, nextTrackFor(ch), false);
}

/** Snapshot for the UI. */
export function nowPlaying() {
  const ch = byId(S.channel), e = S.engine;
  const spoken = spokenStation();
  if (spoken) {
    const talk = spoken.snapshot();
    return { channel: ch, level: null, ...talk, volume: S.volume, clubActive: !!G.mods?.club?.api?.engine, held: !!G.musicHold };
  }
  const rb = e && S.track ? Math.max(0, e.bar - S.startBar) : 0;
  return { channel: ch, track: e ? S.track : null, progress: S.track && S.track.len ? Math.min(1, rb / S.track.len) : 0, volume: S.volume, clubActive: S.clubActive, held: !!S.held, level: e ? e.level() : null };
}

export function update() {
  const a = G.audio; if (!a || !a.ready || !G.started || !G.state) return;
  const ch = byId(S.channel);
  const spoken = spokenStation();
  if (spoken) { if (S.engine) dropEngine(); spoken.start(); spoken.update(S.volume); return; }
  if (ch.id === DEFAULT_CHANNEL) { if (S.engine) dropEngine(); return; }
  if (S.engine && (S.engine.ctx !== a.ctx || S.engineChannel !== ch.id)) dropEngine(0.5);
  S.clubActive = !!(G.mods.club && G.mods.club.api && G.mods.club.api.engine);
  S.held = !!G.musicHold; // e.g. the School of Music studio is playing its own engine
  const level = S.clubActive || S.held ? 0 : 0.2 + 0.28 * S.volume;
  if (!S.engine) { S.level = level; startEngine(ch); }
  const e = S.engine; if (!e) return;
  if (Math.abs(level - S.level) > 0.004) { S.level = level; e.setOutsideMix(22000, level); }
  if (e.events) e.events.length = 0;
  const rb = e.bar - S.startBar, t = S.track;
  if (!t) return;
  if (t.mix) {
    if (rb >= 0 && rb !== S.mixState.lastBar) {
      S.mixState.lastBar = rb;
      stepClubMix(e, t.mix, rb, S.mixState);
    }
  } else if (t.drops) {
    for (const d of t.drops) if (!S.dropped.has(d) && rb >= d && e.phase === 'groove') { e.triggerDrop(); S.dropped.add(d); }
  }
  // Engines with queued track changes need the next track during their final bar.
  if (rb >= t.len - (['newark', 'detroit', 'chamber'].includes(ch.engine) ? 1 : 0)) applyTrack(e, ch, nextTrackFor(ch), false);
}
