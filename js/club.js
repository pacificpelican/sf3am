// Foundation Nightclub: interior type 'club', generative DJ engine, DJ-mode UI, dancing crowd with mood, DJ NPC dialogue, cover charge, outside bass leak.
import * as THREE from 'three';
import { G, bus, clamp, damp, lerp, angDiff, RNG, rng, el, esc, money } from './core.js';
import { say, toast, fade } from './ui.js';
import { ai } from './ai.js';
import { input } from './input.js';
import { buildClubRoom, ROOM } from './club/room.js';
import { DJEngine, noteName } from './club/engine.js';
import { buildPinnerClub, tryPinnerDance } from './club/pinner.js';

const COVER = 15, DRINK = 8;
const isOpen = (h = G.clock.hour) => h >= 20 || h < 4;
const nightId = () => (G.clock.hour < 12 ? G.clock.day - 1 : G.clock.day);
const flags = () => (G.state.flags ||= {});

const W = {
  rec: null, room: null, group: null, crowd: [], djs: [], bartender: null, bouncer: null, sprites: [], texCache: new Map(),
  eng: null, djMode: false, inClub: false, registered: false, building: null, b: null, doorPos: null,
  pulse: 0, beatN: 0, beatChanged: false, flash: 0, drops: 0, leakT: 0, leaking: false, activeDJ: 0, gateDone: false, camSaved: null,
};
const M = { mood: 45, interest: 22, peak: 0, tips: { 60: false, 80: false, 95: false }, start: 0, set: false, reactT: 2, lastAct: 0, tempoRef: 124, tempoT: 0, timbreRef: 0.5, timbreAcc: 0, timbreCool: 0, announced: 0 };
const _cam = new THREE.Vector3();
const S = { t: 0, pulse: 0, bass: 0, mood: 0.5, phase: 'groove', buildProg: 0, flash: 0, beatN: 0, beatChanged: false, fbuf: null, on: true, cam: _cam };

// ------------------------------------------------------------------------------------------------ lifecycle
export function init() {
  injectCss();
  tryRegister();
  bus.on('interior:enter', onEnter);
  bus.on('interior:exit', onExit);
  bus.on('btn', n => { if (n === 'stop' && W.djMode) endDJ(); });
  bus.on('state:loaded', () => { stopDance(); if (W.djMode) endDJ(true); if (G.mode !== 'inside') stopEngine(0.3); });
}

function tryRegister() {
  const I = G.mods.interiors;
  if (W.registered || !I || !I.registerType) return false;
  I.registerType('club', buildClub);
  I.registerType('pinner', buildPinnerClub);
  W.registered = true; return true;
}

export const api = {
  isOpen, get inDJMode() { return W.djMode; }, get mood() { return M.mood; },
  startDJ: () => startDJ(), endDJ: () => endDJ(), get engine() { return W.eng; },
  open: () => isOpen(), danceVenue: () => G.mode === 'inside' && (W.inClub || G.interior?.b?.key === 'pinner_club'),
  tryDance: () => tryPinnerDance() || tryDance(),
};
export { isOpen };

let regT = 0;
export function update(dt) {
  if (!W.registered) { regT -= dt; if (regT <= 0) { regT = 1.5; tryRegister(); } }
  S.t += dt;
  if (W.inClub && W.group && G.mode === 'inside') clubFrame(dt);
  else {
    if (W.inClub) leftClub();
    leakFrame(dt);
  }
}

// ------------------------------------------------------------------------------------------------ interior builder
function livePos(group, lx, lz) { return { get x() { return group.position.x + lx; }, get z() { return group.position.z + lz; }, lx, lz }; }

function buildClub(b, apiX) {
  const models = (apiX && apiX.models) || G.models;
  const room = buildClubRoom(models), group = room.group;
  W.room = room; W.group = group; W.b = b; W.crowd.length = 0; W.djs.length = 0; W.sprites.length = 0;
  makeCrowd(models, room);
  makeStaff(models, group);
  makeBubbles(group);
  const I = interactables(group);
  if (apiX && apiX.addInteractable) I.forEach(i => apiX.addInteractable(i));
  const rec = {
    name: 'Foundation Nightclub', size: { w: ROOM.w, d: ROOM.d }, floorY: 0, group, lights: room.lights, mood: room.mood,
    spawn: { x: 0, z: 16.2, heading: Math.PI }, exits: [{ x: 0, z: 18.2, r: 1.9 }],
    colliders: room.colliders, update() { /* module update drives the frame */ },
    dispose() { room.dispose(); W.sprites.forEach(q => q.s.material.dispose()); W.sprites.length = 0; W.room = null; W.group = null; W.crowd.length = 0; },
  };
  W.rec = rec; return rec;
}

function person(models, o) { const p = models.makePerson(o); return p; }

function makeCrowd(models, room) {
  const r = new RNG('foundation-crowd'), F = ROOM.floor, g = room.group;
  const SK = [0xf2cfae, 0xe8b996, 0xd9a47c, 0xc08457, 0x9a6642, 0x75482d, 0x553420];
  const HAIR = [0x1b1411, 0x2e1d14, 0x7a4a26, 0xd4ae6a, 0x8d3b24, 0x2a2a33, 0xbdbdc4, 0x3b2a52, 0xff3cac, 0x4fc3ff];
  const TOP = [0x8a3cff, 0xff8a2b, 0x9ad94a, 0x4fc3ff, 0xff3cac, 0xe9d8a6, 0x2c2c3a, 0xb9a3e3, 0xf0b44c, 0x1c1822];
  const BOT = [0x241e2e, 0x35373f, 0x3b4a6b, 0x1c1822, 0x4b3a6b];
  const cols = 6, rows = 5;
  let n = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (r.chance(0.12)) continue;
    const female = r.chance(0.55);
    const outfit = female ? r.pick(['dress', 'casual', 'hoodie', 'punk', 'hipster', 'casual']) : r.pick(['casual', 'hoodie', 'punk', 'hipster', 'casual', 'coat']);
    const p = person(models, {
      female, outfit, skin: r.pick(SK), hair: r.pick(HAIR), top: r.pick(TOP), bottom: r.pick(BOT), hat: outfit === 'hipster' ? (r.chance(0.5) ? 'beanie' : null) : null,
      hairStyle: female ? r.pick(['bob', 'long', 'bun', 'curly', 'ponytail', 'short']) : r.pick(['short', 'curly', 'bald', 'ponytail', 'short']),
      height: r.range(0.94, 1.08), build: r.range(0.9, 1.12), seed: 100 + n,
    });
    const x = F.x - F.w / 2 + 1 + (i + 0.5) * ((F.w - 2) / cols) + r.range(-0.55, 0.55);
    const z = F.z - F.d / 2 + 1 + (j + 0.5) * ((F.d - 2) / rows) + r.range(-0.55, 0.55) - 0.3;
    p.position.set(x, 0, z); p.rotation.y = Math.PI + r.range(-0.7, 0.7);
    if (p.userData.setPose) p.userData.setPose('dance');
    g.add(p);
    W.crowd.push({ obj: p, x, z, baseRy: p.rotation.y, thr: r.range(0, 0.6), rate: r.range(0.8, 1.25), dancing: true, pose: 'dance', until: 0, bounce: r.range(0.7, 1.3), ph: r.range(0, 6.28), jump: 0 });
    n++;
  }
}

function makeStaff(models, group) {
  const halo = person(models, { female: false, outfit: 'dj', skin: 0xc08457, hair: 0x2a2a33, hairStyle: 'short', accessories: ['headphones', 'glasses'], top: 0x1c1822, seed: 901 });
  const mari = person(models, { female: true, outfit: 'dj', skin: 0xd9a47c, hair: 0xff3cac, hairStyle: 'ponytail', accessories: ['headphones'], top: 0x1c1822, seed: 902 });
  const bar = person(models, { female: false, outfit: 'casual', skin: 0x9a6642, hair: 0x1b1411, hairStyle: 'short', top: 0xf4f0ea, bottom: 0x1c1822, accessories: ['glasses'], seed: 903 });
  const bounce = person(models, { female: false, outfit: 'hoodie', skin: 0x75482d, hair: 0x1b1411, hairStyle: 'bald', top: 0x1c1822, bottom: 0x1c1822, accessories: ['glasses'], height: 1.08, build: 1.22, seed: 904 });
  W.djs = [
    { name: 'DJ Halogen', obj: halo, style: 'house', x: 0, z: -13.0, ry: 0, portrait: '🎧', persona: 'DJ Halogen: laid-back, warm, nerdy about deep house, calls everyone "friend", short sentences' },
    { name: 'DJ Marigold', obj: mari, style: 'trance', x: -3.6, z: -13.3, ry: 0.35, portrait: '🎛️', persona: 'DJ Marigold: bubbly, dramatic, loves trance and big drops, uses a little slang' },
  ];
  for (const d of W.djs) { d.obj.position.set(d.x, 0, d.z); d.obj.rotation.y = d.ry; d.tx = d.x; d.tz = d.z; d.tr = d.ry; group.add(d.obj); d.obj.userData.setPose('stand'); }
  bar.position.set(ROOM.w / 2 - 2.9, 0, -1.6); bar.rotation.y = -Math.PI / 2; group.add(bar); bar.userData.setPose('stand'); W.bartender = bar;
  bounce.position.set(-4.7, 0, 16.4); bounce.rotation.y = Math.PI; group.add(bounce); bounce.userData.setPose('stand'); W.bouncer = bounce;
}

// ------------------------------------------------------------------------------------------------ interactables + dialogue
function interactables(group) {
  const list = [];
  const mk = (id, lx, lz, r, label, talkLabel, actLabel, talk, act, active) => {
    const i = { id, pos: livePos(group, lx, lz), r, label, talkLabel, actLabel, talk, act, active };
    list.push(i); return i;
  };
  const free = () => !W.djMode && !W.gateLock;
  mk('club_dj1', 0.0, -12.0, 3.1, 'DJ Booth', 'Talk to the DJs', 'Take a turn at the controls', () => djTalk(0), () => djTalk(0, true), free);
  mk('club_dj2', -3.6, -13.3, 2.0, 'DJ Marigold', 'Chat', 'Take a turn at the controls', () => djTalk(1), () => djTalk(1, true), free);
  mk('club_bar', ROOM.w / 2 - 3.1, -1.6, 3.0, 'Foundation Bar', 'Chat', `Buy a drink (${money(DRINK)})`, () => barTalk(), () => buyDrink(), free);
  mk('club_door', -4.7, 16.4, 2.4, 'Door staff', 'Chat', null, () => bouncerTalk(), null, free);
  return list;
}

const DJ_CHAT = {
  'DJ Halogen': [
    'Four on the floor, friend. Everything else is decoration.',
    'The trick is the bar line. Change the key right on the one and nobody feels the seam.',
    'I came here for one night in 2019. Still haven\'t left. The fog off the bay does something to the bass.',
    'Keep the pads warm and the kick honest. That\'s the whole secret.',
  ],
  'DJ Marigold': [
    'Build it, build it, hold it... and DROP. Always make them wait for it!',
    'Trance is just house with feelings. A LOT of feelings.',
    'Pro tip: sweep the timbre up during the build. The whole room leans in.',
    'Last week a guy proposed during the second drop. She said yes. I cried into my headphones.',
  ],
};

function djLine(d) { return DJ_CHAT[d.name][(rng.next() * DJ_CHAT[d.name].length) | 0]; }

function status() {
  const e = W.eng; if (!e) return 'The floor is quiet.';
  return `We're at ${Math.round(e.bpmNow)} BPM in ${noteName(e.key)} minor. Crowd's ${M.mood > 75 ? 'losing it' : M.mood > 50 ? 'into it' : M.mood > 28 ? 'warming up' : 'sleepy'}.`;
}

function djTalk(idx, wantTurn) {
  const d = W.djs[idx] || W.djs[0]; if (!d) return;
  if (!isOpen()) { say(d.name, 'We\'re closed! Come back after 8 PM and bring your best key change.', { portrait: d.portrait, tag: 'DJ' }); return; }
  const hist = [];
  const menu = ctl => [
    { label: '🎚 Take a turn at the controls', fn: () => beginSetFlow(d) },
    { label: 'How\'s the crowd?', keep: true, fn: c => c.set(`${status()} ${djLine(d)}`, menu(c)) },
    { label: 'Chat', keep: true, fn: c => aiReply(d, c, 'I just wanted to say hi.', hist, menu) },
    { label: 'Bye' },
  ];
  const f = flags();
  const greet = f.club_friend ? `Hey ${G.state.player.name || 'friend'}! The booth is yours whenever you want it.` : `Hey you. Want to take a turn on the decks? We like new energy up here.`;
  const ctl = say(d.name, wantTurn ? `${greet}` : greet, {
    portrait: d.portrait, tag: 'DJ', choices: [], free: (txt, c) => aiReply(d, c, txt, hist, menu),
  });
  ctl.set(wantTurn ? `${greet} Ready to take over?` : greet, menu(ctl));
}

async function aiReply(d, ctl, userText, hist, menu) {
  const fallback = () => {
    const t = userText.toLowerCase();
    if (/drop|build/.test(t)) return 'Hit BUILD & DROP, let the riser climb, then... boom. Timing is everything.';
    if (/key|note/.test(t)) return 'Stick to sevenths and fifths of the current key and the crowd stays glued. Tritones? Run.';
    if (/tempo|bpm|fast|slow/.test(t)) return 'House likes 120–128, trance 135–142. Glide, don\'t jump.';
    if (/drink|bar/.test(t)) return 'The bar\'s on the east wall. Tip the bartender, he remembers.';
    return djLine(d);
  };
  ctl.set('…', [{ label: '…', keep: true, fn: () => {} }]);
  let text = null;
  if (ai.available) {
    hist.push({ role: 'user', content: userText });
    const sys = `You are ${d.persona}. Setting: Foundation Nightclub, San Francisco, 3 AM. Current set: ${Math.round(W.eng ? W.eng.bpmNow : 124)} BPM, key ${noteName(W.eng ? W.eng.key : 9)} minor, crowd mood ${Math.round(M.mood)}/100. Reply in character in 1-2 short sentences (max 35 words), no emojis, no stage directions.`;
    const r = await ai.chat({ system: sys, messages: hist.slice(-6), max_tokens: 70 });
    if (r && r.text) { text = r.text.replace(/^["']|["']$/g, ''); hist.push({ role: 'assistant', content: text }); }
  }
  ctl.set(text || fallback(), menu(ctl), { ai: !!text });
}

function beginSetFlow(d) {
  if (!isOpen()) return;
  say(d.name, 'Booth\'s all yours. Key, tempo, timbre, style — and when the room is ready, hit BUILD & DROP. I\'ll be right here.', {
    portrait: d.portrait, tag: 'DJ', choices: [{ label: 'Let\'s go!', fn: () => startDJ() }, { label: 'Not yet' }],
  });
}

function barTalk() {
  say('Bartender', `Welcome to Foundation. House special is a Fog Cutter, ${money(DRINK)}.`, { portrait: '🍸', tag: 'Bar', choices: [{ label: `Order a drink (${money(DRINK)})`, fn: () => buyDrink() }, { label: 'No thanks' }] });
}
function buyDrink() {
  if (G.state.player.money < DRINK) { toast('Not enough cash for a drink.'); return; }
  G.addMoney(-DRINK); G.state.stats.drinks = (G.state.stats.drinks || 0) + 1;
  G.audio?.sfx?.('pop'); toast('🍸 Fog Cutter — cheers!');
  bus.emit('log', { icon: '🍸', cat: 'club', text: 'Had a Fog Cutter at Foundation', key: 'drink:club', gap: 2 });
  G.mods.interiors?.drink?.();
}
function bouncerTalk() {
  const f = flags();
  say('Door staff', f.club_friend ? 'The DJs vouched for you. Cover is on the house.' : `Cover is ${money(COVER)}, once a night. Friends of the DJs get in free.`, { portrait: '🕶️', tag: 'Security' });
}

// ------------------------------------------------------------------------------------------------ enter / exit hooks
function isClubInterior(it) { return !!it && ((W.group && it.group === W.group) || it.name === 'Foundation Nightclub'); }

function onEnter(it) {
  if (it?.b?.interior === 'pinner') stopEngine(0.3);
  if (!isClubInterior(it)) return;
  W.inClub = true; W.gateDone = false; W.djMode = false;
  const f = flags(); f.club_visits = (f.club_visits || 0) + 1;
  M.mood = 45; M.interest = 22;
  const leave = () => { W.gateLock = false; G.player.unlock?.(); G.mods.interiors?.exit?.(); };
  const P = G.player;
  if (!isOpen()) {
    W.gateLock = true; P.lock?.('club-gate', 'stand');
    say('Door staff', 'We\'re closed. Foundation opens at 8 PM and runs till 4 AM. Come back after dark!', { portrait: '🕶️', tag: 'Security', onClose: leave });
    return;
  }
  const paid = f.club_friend || f.club_paidNight === nightId();
  if (paid) { W.gateLock = false; startEngineInside(); announceArrival(); return; }
  W.gateLock = true; P.lock?.('club-gate', 'stand');
  const stay = () => { W.gateLock = false; P.unlock?.(); G.addMoney(-COVER); f.club_paidNight = nightId(); G.audio?.sfx?.('coin'); toast(`Cover paid: ${money(COVER)}. Welcome to Foundation.`); startEngineInside(); announceArrival(); };
  if (G.state.player.money < COVER) {
    say('Door staff', `Cover is ${money(COVER)} tonight and you're a little short. Come back with cash — or make friends with the DJs.`, { portrait: '🕶️', tag: 'Security', onClose: leave });
    return;
  }
  const ctl = say('Door staff', `Evening! Cover tonight is ${money(COVER)}.`, {
    portrait: '🕶️', tag: 'Security',
    choices: [{ label: `Pay ${money(COVER)}`, fn: stay }, { label: 'Never mind', fn: leave }],
  });
  ctl.opts.onClose = null;
}

function announceArrival() {
  const f = flags();
  if ((f.club_visits || 0) === 1) {
    setTimeout(() => toast('🎧 Talk to the DJs by the booth to take a turn at the controls.'), 1800);
    setTimeout(() => toast('💃 Walk onto the dance floor and press ; or tap 💃 to dance.'), 6500);
  }
}

function onExit(it) {
  if (!W.inClub && !isClubInterior(it)) return;
  if (W.djMode) endDJ(true);
  stopDance();
  W.gateLock = false; W.inClub = false;
  document.body.classList.remove('dj-mode');
  restoreCrowd();
}
function leftClub() {
  if (W.djMode) endDJ(true);
  stopDance();
  W.inClub = false; W.gateLock = false;
}

// ------------------------------------------------------------------------------------------------ engine management
function ensureEngine() {
  const a = G.audio; if (!a) return null;
  if (!a.ready) { a.init(); a.resume(); }
  if (!a.ready) return null;
  a.resume();
  if (W.eng && W.eng.ctx !== a.ctx) W.eng = null;
  if (!W.eng) {
    const e = W.eng = new DJEngine(a);
    const d = W.djs[W.activeDJ];
    e.setStyle(d ? d.style : 'house', true); e.setBpm(d && d.style === 'trance' ? 138 : 124); e.bpmNow = e.bpm; e.setKey(9, true); e.setTimbre(0.55);
    e.start();
  }
  return W.eng;
}
function startEngineInside() { const e = ensureEngine(); if (e) e.setOutsideMix(22000, 0.58); }
function stopEngine(fade = 0.9) { if (W.eng) { W.eng.stop(fade); W.eng = null; } W.leaking = false; }

// bass thump leaking through the walls when you're near the door
function leakFrame(dt) {
  W.leakT -= dt; if (W.leakT > 0) return; W.leakT = 0.5;
  const w = G.world, a = G.audio;
  if (!w || !a || !a.ready || !G.started) return;
  if (G.mode === 'inside') return;
  if (!W.doorPos) { const b = w.byKey && w.byKey.foundation_club; if (!b) return; W.doorPos = b.door || b; }
  const p = G.player.pos, d = Math.hypot(p.x - W.doorPos.x, p.z - W.doorPos.z);
  if (isOpen() && d < 55 && !a.muted) {
    const e = W.eng || ensureEngine();
    if (!e) return;
    W.leaking = true; e.events.length = 0;
    const k = 1 - d / 55;
    e.setOutsideMix(190 + 260 * k, 0.5 * k * k * 0.8 + 0.01);
    autoDJ();
  } else if (W.eng && (d > 62 || !isOpen() || a.muted)) stopEngine(0.8);
}

// ------------------------------------------------------------------------------------------------ the auto DJ (when the player isn't playing)
let autoBar = -1;
function autoDJ() {
  const e = W.eng; if (!e || W.djMode) return;
  if (e.bar === autoBar) return; autoBar = e.bar;
  const b = e.bar;
  if (b % 16 === 8) e.setKey((e.key + [0, 5, 7, 3, 10][(rng.next() * 5) | 0]) % 12);
  if (b % 24 === 20) e.triggerDrop();
  if (b % 48 === 40) { W.activeDJ = 1 - W.activeDJ; const d = W.djs[W.activeDJ]; if (d) { e.setStyle(d.style); e.setBpm(d.style === 'trance' ? 138 : 124); } }
  e.setTimbre(0.5 + 0.28 * Math.sin(b * 0.17));
}

// ------------------------------------------------------------------------------------------------ per-frame club update
function clubFrame(dt) {
  const room = W.room, e = W.eng;
  if (!isOpen() && !W.closing && !W.gateLock) closeClub();
  // engine events -> visuals / mood
  S.beatChanged = false;
  if (e && e.running) {
    e.drain(e.ctx.currentTime, ev => engineEvent(ev));
    const L = e.level(); S.bass = damp(S.bass, L.bass, 14, dt); S.fbuf = e.fbuf;
    S.phase = e.phase; S.buildProg = e.progress; S.on = true;
    if (!W.djMode) { autoDJ(); autoMood(dt); }
  } else { S.on = false; S.bass = damp(S.bass, 0, 6, dt); S.phase = 'groove'; S.buildProg = 0; }
  W.pulse = Math.max(0, W.pulse - dt * 4.2); W.flash = Math.max(0, W.flash - dt * 2.4);
  S.pulse = W.pulse; S.flash = W.flash; S.mood = M.mood / 100; S.beatN = W.beatN; S.beatChanged = W.beatChanged; W.beatChanged = false;
  G.camera.getWorldPosition(_cam);
  room.update(dt, S);
  if (W.djMode) djFrame(dt);
  danceFrame(dt);
  crowdFrame(dt);
  staffFrame(dt);
  bubblesFrame(dt);
}

function engineEvent(ev) {
  switch (ev.type) {
    case 'beat': W.pulse = 1; W.beatN++; W.beatChanged = true; break;
    case 'build': W.buildStart = W.eng.bar; crowdReact('build'); if (W.djMode) feed('📈 Building… hold it…'); break;
    case 'drop': onDrop(); break;
    case 'key': if (W.djMode) onKeyChange(ev.a.from, ev.a.to); break;
    case 'style': if (W.djMode) { bump(M.mood < 55 ? 6 : 2, 8); feed(`🔀 ${ev.a === 'trance' ? 'Trance' : 'House'} — crowd shifts gears`); crowdReact('cheer', 4); } break;
    case 'bar': if (W.djMode) barEval(); break;
    default: break;
  }
}

function onDrop() {
  const e = W.eng, full = e && W.buildStart != null && (e.bar - W.buildStart) >= 3;
  W.flash = 1; W.drops++;
  crowdReact('drop');
  if (W.djMode) {
    const since = e.bar - (W.lastDropBar ?? -99); W.lastDropBar = e.bar;
    const gain = since < 8 ? 6 : full ? 34 : 20;
    bump(gain, full ? 36 : 20); feed(full ? '💥 THE DROP! The floor erupts.' : '💥 Early drop — still a hit!');
    M.lastAct = S.t;
  } else bump(14, 0);
  const d = W.b && W.b.door; if (d && G.mods.npcs?.reactTo) G.mods.npcs.reactTo(d.x, d.z, 30, 'dj');
}

function onKeyChange(from, to) {
  const iv = (to - from + 12) % 12, good = { 7: 12, 5: 11, 3: 7, 9: 7, 4: 6, 8: 6, 2: 4, 10: 4 }[iv];
  if (good) { bump(good * 0.7, good * 1.2); feed(`🎹 ${noteName(to)} — smooth modulation (+${good})`); crowdReact('cheer', 3); }
  else { bump(-9, -6); M.clashes = (M.clashes || 0) + 1; feed(`😬 ${noteName(to)}… that key change clashed.`); crowdReact('boo'); }
  M.lastAct = S.t;
}

function barEval() {
  const e = W.eng;
  // smooth tempo glides get love, whiplash gets groans
  const dB = e.bpm - M.tempoRef;
  if (Math.abs(dB) >= 2) {
    if (Math.abs(dB) > 8) { bump(-5, -4); feed('😵 Tempo whiplash!'); crowdReact('boo', 2); } else { bump(3, 6); feed(dB > 0 ? '⏩ Pushing the tempo — the crowd climbs with you' : '⏪ Easing down… groovy'); }
    M.tempoRef = e.bpm; M.lastAct = S.t;
  }
  const dT = Math.abs(e.timbre - M.timbreRef);
  if (dT > 0.18 && S.t > M.timbreCool) {
    const bonus = (e.phase !== 'groove') ? 7 : 4;
    bump(bonus, 8); feed('🌊 Filter sweep! Hands in the air.'); crowdReact('cheer', 3); M.timbreCool = S.t + 5; M.lastAct = S.t;
  }
  M.timbreRef = e.timbre;
  if (S.t - M.lastAct > 40 && M.mood > 30) feed('🥱 Same loop for a while… change something!');
}

function bump(dm, di = 0) { M.mood = clamp(M.mood + dm, 0, 100); M.interest = clamp(M.interest + di, 0, 80); M.peak = Math.max(M.peak, M.mood); checkTips(); }

function autoMood(dt) {
  const t = 58 + 14 * Math.sin(S.t * 0.07) + (W.eng.phase === 'drop' ? 20 : 0);
  M.mood = damp(M.mood, clamp(t, 0, 100), 0.4, dt);
}

function djFrame(dt) {
  const e = W.eng; if (!e) return;
  const silent = !e.running || !G.audio?.ready || G.audio.ctx.state !== 'running';
  const sweet = e.style === 'trance' ? [130, 145] : [118, 130];
  const tf = e.bpm < sweet[0] ? -(sweet[0] - e.bpm) * 0.8 : e.bpm > sweet[1] ? -(e.bpm - sweet[1]) * 0.8 : 0;
  const tbf = (e.timbre < 0.06 || e.timbre > 0.97) ? -8 : 0;
  M.interest = Math.max(0, M.interest - 1.3 * dt);
  const target = clamp(22 + M.interest * 0.95 + tf + tbf + (e.phase === 'drop' ? 12 : 0) + (e.phase === 'build' ? 10 : 0), 0, 100);
  M.mood = silent ? Math.max(0, M.mood - 5 * dt) : damp(M.mood, target, 0.35, dt);
  M.peak = Math.max(M.peak, M.mood);
  checkTips();
  M.reactT -= dt;
  if (M.reactT <= 0) {
    M.reactT = 2.2 + Math.random() * 2.4;
    if (M.mood > 72) crowdReact('cheer', 2); else if (M.mood < 24) crowdReact('bored');
    else if (e.bpm < 108) crowdReact('slow'); else if (e.bpm > 146) crowdReact('fast');
  }
  // gentle camera easing toward the booth view when not being dragged
  const c = input.cam;
  if (G.time - c.lastDrag > 2.5) { c.yaw += angDiff(c.yaw, 0) * Math.min(1, 1.6 * dt); c.dist = damp(c.dist, 5.6, 1.5, dt); c.pitch = damp(c.pitch, 0.42, 1.5, dt); }
  // DJ avatar grooves
  const P = G.player, u = P.obj && P.obj.userData;
  if (u && u.setPose) {
    const want = (e.phase === 'drop' || M.mood > 80) ? 'dance' : (M.mood > 55 ? 'wave' : 'stand');
    if (want !== W.djPose && S.t > (W.djPoseT || 0)) { W.djPose = want; W.djPoseT = S.t + 3; u.setPose(want === 'wave' ? 'stand' : want); }
  }
  updateUi();
}
function checkTips() {
  if (!W.djMode) return;
  for (const [th, amt, pts] of [[60, 10, 5], [80, 20, 10], [95, 35, 20]]) {
    if (!M.tips[th] && M.mood >= th) {
      M.tips[th] = true; G.addMoney(amt); G.state.stats.points = (G.state.stats.points || 0) + pts;
      toast(`💸 The crowd tips ${money(amt)}!`); feed(`💸 Tip jar: +${money(amt)} (crowd ${th}%+)`);
    }
  }
}

// ------------------------------------------------------------------------------------------------ crowd
const POS_TXT = ['🔥', '🙌', '💜', '🎉', '🤩', '🔊', '💃', '🕺', 'bass!!', 'play that again!', 'yesss', 'turn it UP', 'who IS this DJ?', 'more more more', 'I love this key 😍'];
const DROP_TXT = ['🤯', '💥', '🙌', 'WHAT A DROP', '🔥', 'AAAAH', '🎆'];
const NEG_TXT = ['😕', '🙄', 'huh?', 'off-key!', 'who changed the key?', '🥱', 'play something else'];
const SLOW_TXT = ['too slow…', 'faster!', '🥱'], FAST_TXT = ['too fast!', 'chill!', '😵'];
const BORED_TXT = ['🥱', 'meh', 'this is flat…', '🙄'];
const BUILD_TXT = ['🙌', '👀', '⏳', 'here it comes…', '😮'];

function crowdReact(kind, count = 5) {
  const C = W.crowd; if (!C.length) return;
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  let txt = POS_TXT, pose = 'wave', hold = 1.3;
  if (kind === 'drop') { txt = DROP_TXT; count = 12; pose = 'dance'; hold = 2; }
  else if (kind === 'build') { txt = BUILD_TXT; count = 6; }
  else if (kind === 'boo') { txt = NEG_TXT; pose = 'talk'; hold = 2; count = Math.max(count, 3); }
  else if (kind === 'slow') { txt = SLOW_TXT; pose = 'talk'; count = 2; hold = 2; }
  else if (kind === 'fast') { txt = FAST_TXT; pose = 'talk'; count = 2; hold = 2; }
  else if (kind === 'bored') { txt = BORED_TXT; pose = 'stand'; count = 2; hold = 3; }
  for (let i = 0; i < count; i++) {
    const d = C[(Math.random() * C.length) | 0]; if (!d) continue;
    d.until = S.t + hold; setDancerPose(d, pose);
    spawnBubble(pick(txt), d.x + (Math.random() - 0.5) * 0.4, 2.15 + Math.random() * 0.2, d.z, kind === 'drop' ? 1.35 : 1);
  }
  if (kind === 'drop') for (const d of C) d.jump = 1;
  if (kind === 'cheer' && Math.random() < 0.5) spawnBubble(pick(POS_TXT), 0, 2.8, -4, 1.1);
}

function setDancerPose(d, pose) { if (d.pose !== pose) { d.pose = pose; d.obj.userData.setPose(pose); } }

function crowdFrame(dt) {
  const C = W.crowd, e = W.eng, t = S.t;
  const mood = M.mood / 100, ph = e ? e.phase : 'groove', on = !!(e && e.running);
  const intensity = on ? clamp(0.3 + mood * 0.8 + (ph === 'drop' ? 0.25 : 0), 0, 1.3) : 0.05;
  const bpmK = e ? e.bpmNow / 124 : 1;
  for (let i = 0; i < C.length; i++) {
    const d = C[i], u = d.obj.userData;
    // who dances depends on the mood (bored people stop, a hot room pulls everyone in)
    if (t > d.until) {
      const dancing = on && (mood >= d.thr || ph !== 'groove');
      const target = dancing ? (ph === 'build' && (i % 2) ? 'wave' : 'dance') : (i % 3 ? 'stand' : 'talk');
      setDancerPose(d, target);
    }
    const dancingNow = d.pose === 'dance' || d.pose === 'wave';
    const rate = dancingNow ? lerp(0.55, 1.7, clamp(intensity, 0, 1.2) / 1.2) * d.rate * (0.7 + 0.3 * bpmK) * (ph === 'drop' ? 1.2 : 1) : 1;
    if (u.animate) u.animate(dt * rate, 0);
    d.jump = Math.max(0, d.jump - dt * 0.7);
    const o = d.obj;
    o.position.y = dancingNow ? W.pulse * 0.07 * intensity * d.bounce + (ph === 'drop' ? Math.abs(Math.sin(t * 6 + d.ph)) * 0.16 * d.jump + 0.04 * d.jump : 0) : 0;
    o.rotation.y = d.baseRy + (dancingNow ? Math.sin(t * 1.4 + d.ph) * 0.25 : Math.sin(t * 0.3 + d.ph) * 0.1);
  }
}

function restoreCrowd() { for (const d of W.crowd) { d.until = 0; } }

// ------------------------------------------------------------------------------------------------ the player dancing on the floor
const onFloor = (p) => {
  const F = ROOM.floor, g = W.group; if (!g) return false;
  return Math.abs(p.x - g.position.x - F.x) <= F.w / 2 + 0.4 && Math.abs(p.z - g.position.z - F.z) <= F.d / 2 + 0.4;
};
/** The dance control on the dance floor: start or stop dancing. Returns true when the press was used. */
function tryDance() {
  const P = G.player;
  if (!W.inClub || G.mode !== 'inside' || !W.group || W.djMode || W.gateLock || P.locked || P.vehicle) return false;
  if (P.dancing) { stopDance(); return true; }
  if (!onFloor(P.pos)) {
    if (S.t - (W.danceHintT || -99) > 6) { W.danceHintT = S.t; toast('🪩 Step onto the dance floor, then press ; or tap 💃 to dance.'); }
    return true;
  }
  P.dancing = true; W.danceBubbleT = 0;
  const f = flags();
  if (!f.club_danced) { f.club_danced = true; toast('💃 Press ; or tap 💃 again (or just walk) to stop dancing.'); bus.emit('log', { icon: '💃', cat: 'club', text: 'Danced on the floor at Foundation' }); }
  crowdReact('cheer', 3);
  return true;
}
function stopDance() { const P = G.player; P.dancing = false; P.danceRate = 1; }
function danceFrame(dt) {
  const P = G.player; if (!P.dancing) return;
  if (W.djMode || W.gateLock || P.locked || !W.group || !onFloor(P.pos)) { stopDance(); return; }
  const e = W.eng, on = !!(e && e.running), ph = e ? e.phase : 'groove', mood = M.mood / 100;
  const intensity = on ? clamp(0.3 + mood * 0.8 + (ph === 'drop' ? 0.25 : 0), 0, 1.3) : 0.05;
  const bpmK = e ? e.bpmNow / 124 : 1;
  P.danceRate = lerp(0.55, 1.7, clamp(intensity, 0, 1.2) / 1.2) * (0.7 + 0.3 * bpmK) * (ph === 'drop' ? 1.2 : 1);
  const o = P.obj;
  o.position.y += W.pulse * 0.07 * intensity + (ph === 'drop' ? Math.abs(Math.sin(S.t * 6)) * 0.1 : 0);
  W.danceBubbleT -= dt;
  if (W.danceBubbleT <= 0 && on) {
    W.danceBubbleT = 3.5 + Math.random() * 3;
    spawnBubble(['💃', '🔥', '✨', '🎶', '🙌'][(Math.random() * 5) | 0], P.pos.x - W.group.position.x, 2.3, P.pos.z - W.group.position.z, 0.9);
  }
}

function staffFrame(dt) {
  const dj = W.djMode, e = W.eng, on = !!(e && e.running);
  W.djs.forEach((d, i) => {
    const u = d.obj.userData;
    let tx, tz, tr, pose;
    if (dj) { tx = i === 0 ? 3.6 : -3.6; tz = -13.3; tr = i === 0 ? -0.35 : 0.35; pose = M.mood > 60 ? 'dance' : 'talk'; }
    else if (i === W.activeDJ) { tx = 0; tz = -13.0; tr = 0; pose = on && M.mood > 40 ? 'dance' : 'stand'; }
    else { tx = i === 0 ? 3.6 : -3.6; tz = -13.3; tr = i === 0 ? -0.35 : 0.35; pose = on ? 'dance' : 'stand'; }
    const o = d.obj;
    const dx = tx - o.position.x, dz = tz - o.position.z, dist = Math.hypot(dx, dz);
    let sp = 0;
    if (dist > 0.05) { sp = Math.min(2.2, dist * 2.5); o.position.x += dx / dist * sp * dt; o.position.z += dz / dist * sp * dt; o.rotation.y += angDiff(o.rotation.y, Math.atan2(dx, dz)) * Math.min(1, 8 * dt); }
    else o.rotation.y += angDiff(o.rotation.y, tr) * Math.min(1, 6 * dt);
    u.setPose(sp > 0.3 ? 'walk' : pose);
    u.animate(dt * (pose === 'dance' && sp < 0.3 ? 0.9 + W.pulse * 0.0 : 1), sp);
    o.position.y = (pose === 'dance' && sp < 0.3) ? W.pulse * 0.04 : 0;
  });
  if (W.bartender) { W.bartender.userData.animate(dt, 0); }
  if (W.bouncer) W.bouncer.userData.animate(dt, 0);
}

// ------------------------------------------------------------------------------------------------ floating bubbles
function bubbleTex(text) {
  let t = W.texCache.get(text); if (t) return t;
  const emoji = [...text].length <= 3 && !/[a-z]/i.test(text);
  const c = document.createElement('canvas'); c.width = emoji ? 128 : 384; c.height = 128;
  const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle';
  if (emoji) { x.font = '84px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; x.fillText(text, 64, 70); }
  else {
    x.font = '800 44px "Segoe UI",system-ui,sans-serif';
    const w = Math.min(372, x.measureText(text).width + 40);
    x.fillStyle = 'rgba(27,16,51,0.88)'; x.strokeStyle = '#ff8a2b'; x.lineWidth = 5;
    const L = 192 - w / 2; x.beginPath(); x.roundRect ? x.roundRect(L, 24, w, 66, 30) : x.rect(L, 24, w, 66); x.fill(); x.stroke();
    x.fillStyle = '#fff'; x.fillText(text, 192, 59);
  }
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData = { aspect: c.width / c.height };
  W.texCache.set(text, t); return t;
}
function makeBubbles(group) {
  for (let i = 0; i < 26; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTex('🔥'), transparent: true, depthTest: false, depthWrite: false, opacity: 0, toneMapped: false }));
    s.visible = false; s.renderOrder = 20; group.add(s); W.sprites.push({ s, life: 0, max: 1, vy: 0, base: 1 });
  }
}
function spawnBubble(text, x, y, z, size = 1) {
  let b = null; for (const q of W.sprites) if (q.life <= 0) { b = q; break; }
  if (!b) return;
  const tex = bubbleTex(text), a = tex.userData.aspect;
  b.s.material.map = tex; b.s.material.needsUpdate = false;
  b.base = size; b.s.scale.set(0.7 * size * a, 0.7 * size, 1); b.s.position.set(x, y, z);
  b.life = b.max = 1.8 + Math.random() * 0.6; b.vy = 0.7 + Math.random() * 0.4; b.s.visible = true;
}
function bubblesFrame(dt) {
  for (const b of W.sprites) {
    if (b.life <= 0) continue;
    b.life -= dt; const k = b.life / b.max;
    b.s.position.y += b.vy * dt; b.s.position.x += Math.sin(S.t * 4 + b.max * 7) * 0.2 * dt;
    b.s.material.opacity = Math.min(1, k * 3) * Math.min(1, (1 - k) * 8);
    if (b.life <= 0) { b.s.visible = false; b.s.material.opacity = 0; }
  }
}

// ------------------------------------------------------------------------------------------------ DJ mode
function startDJ() {
  if (W.djMode || !W.inClub || !W.group) return;
  if (!isOpen()) { toast('The club is closed.'); return; }
  const e = ensureEngine(); if (!e) { toast('Audio is unavailable — the booth is dead silent.'); }
  const P = G.player;
  fade(() => {
    W.djMode = true; W.djPose = null; W.buildStart = null; W.lastDropBar = -99;
    const g = W.group; P.teleport(g.position.x, g.position.z - 13.0, 0);
    P.lock('dj', 'stand');
    W.camSaved = { dist: input.cam.dist, pitch: input.cam.pitch };
    input.cam.yaw = 0; input.cam.dist = 5.6; input.cam.pitch = 0.42;
    M.mood = 40; M.interest = 30; M.peak = 40; M.tips = { 60: false, 80: false, 95: false }; M.start = S.t; M.lastAct = S.t; M.set = true; M.clashes = 0;
    if (e) { e.pendingKey = null; e.pendingStyle = null; e.dropRequested = false; M.tempoRef = e.bpm; M.timbreRef = e.timbre; }
    showUi();
    document.body.classList.add('dj-mode');
    bus.emit('dj:start'); W.drops = 0;
    feed('🎧 You\'re on! Set the key and tempo, then build to a drop.');
  }, 300);
}

function endDJ(silent) {
  if (!W.djMode) return;
  W.djMode = false;
  const P = G.player; P.unlock?.();
  hideUi(); document.body.classList.remove('dj-mode');
  if (W.camSaved) { input.cam.dist = Math.max(W.camSaved.dist, 8); input.cam.pitch = W.camSaved.pitch; }
  if (W.group && G.mode === 'inside' && !silent) P.teleport(W.group.position.x + 0, W.group.position.z - 10.2, 0);
  bus.emit('dj:end');
  const dur = S.t - M.start, f = flags();
  if (silent || dur < 6) return;
  f.club_sets = (f.club_sets || 0) + 1; f.club_best = Math.max(f.club_best || 0, Math.round(M.peak));
  const peak = Math.round(M.peak);
  let bonus = 0;
  if (dur >= 60) { bonus = Math.round(peak * 0.3); if (bonus > 0) G.addMoney(bonus); G.state.stats.points = (G.state.stats.points || 0) + Math.round(peak / 10); }
  const d = W.djs[W.activeDJ] || W.djs[0];
  bus.emit('log', { icon: '🎧', cat: 'club', text: `DJ set at Foundation — crowd peak ${peak}%`, pts: dur >= 60 ? Math.round(peak / 10) : 0, money: bonus });
  let line;
  if (peak >= 85) { line = `UNREAL. Did you see them on that drop? You can play here any night.${bonus ? ` Here's ${money(bonus)} from the door.` : ''}`; if (!f.club_news) { f.club_news = true; bus.emit('news', { title: 'A guest DJ turned Foundation upside down', body: `Regulars at the Foundation Nightclub say a guest DJ took over the booth and had the whole floor on its feet. Peak crowd energy: ${peak}%.` }); } }
  else if (peak >= 60) line = `Solid set! The room was with you.${bonus ? ` Take ${money(bonus)} for the tip jar.` : ''}`;
  else line = 'Rough crowd tonight. Try a build into a drop, and keep your key changes musical — fifths and fourths work.';
  if (peak >= 60 && !f.club_friend) { f.club_friend = true; line += ' You\'re officially a friend of the DJs: no more cover charge.'; bus.emit('news', { title: 'New friend of Foundation', body: 'DJ Halogen and DJ Marigold put a newcomer on the guest list.' }); }
  setTimeout(() => say(d.name, line, { portrait: d.portrait, tag: 'DJ' }), 350);
}

function closeClub() {
  W.closing = true;
  say('DJ Halogen', 'That\'s a wrap, friends — Foundation is closing. Get home safe!', { portrait: '🎧', tag: 'DJ', onClose: () => { W.closing = false; if (W.djMode) endDJ(true); stopEngine(1.2); G.mods.interiors?.exit?.(); } });
}

// ------------------------------------------------------------------------------------------------ DJ UI
let ui = null;
const KEY_LABELS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function injectCss() {
  if (document.getElementById('dj-css')) return;
  const s = document.createElement('style'); s.id = 'dj-css';
  s.textContent = `
#dj-ui{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(10px + var(--safe-b,0px));width:min(96vw,900px);z-index:22;background:linear-gradient(180deg,rgba(27,16,51,.9),rgba(14,6,30,.95));border:1px solid rgba(255,138,43,.7);border-radius:18px;padding:10px 12px;color:#fbf3e6;box-shadow:0 10px 34px rgba(0,0,0,.6),0 0 24px rgba(122,47,143,.5);pointer-events:auto;touch-action:manipulation;max-height:62vh;overflow:auto;font-family:inherit}
#dj-ui.hidden{display:none}
body.dj-mode #controller,body.dj-mode #prompt{display:none!important}
#dj-ui .dj-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
#dj-ui .dj-title{font-weight:900;letter-spacing:.08em;color:#ffb454}
#dj-ui .dj-meter{flex:1;min-width:120px;height:16px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden;border:1px solid rgba(255,255,255,.25)}
#dj-ui .dj-meter i{display:block;height:100%;width:40%;background:linear-gradient(90deg,#7a2f8f,#ff8a2b,#9ad94a);transition:width .25s}
#dj-ui .dj-mood{font-weight:800;min-width:92px;text-align:right}
#dj-ui .dj-feed{min-height:20px;font-size:13px;color:#ffe27a;margin:6px 0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#dj-ui .dj-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}#dj-ui .keysec{grid-column:span 2}#dj-ui .dj-drop{grid-column:span 3}
#dj-ui section{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:6px 8px}
#dj-ui h4{margin:0 0 4px;font-size:12px;letter-spacing:.1em;color:#b9a3e3;display:flex;justify-content:space-between}
#dj-ui h4 b{color:#fff;font-size:13px}
#dj-ui .dj-keys{display:grid;grid-template-columns:repeat(6,1fr);gap:4px}
#dj-ui button{min-height:38px;border-radius:10px;border:1px solid rgba(255,255,255,.3);background:#4b2188;color:#fff;font-weight:700;font-size:13px;cursor:pointer;touch-action:manipulation}
#dj-ui button.on{background:#ff8a2b;color:#1b1033;border-color:#fff}
#dj-ui button.pend{outline:2px dashed #ffe27a}
#dj-ui input[type=range]{width:100%;height:34px;accent-color:#ff8a2b;margin:0}
#dj-ui .dj-row{display:flex;gap:6px}
#dj-ui .dj-row button{flex:1}
#dj-ui .dj-drop{min-height:54px;font-size:18px;font-weight:900;letter-spacing:.06em;background:linear-gradient(90deg,#7a2f8f,#ff8a2b);border:0}
#dj-ui .dj-drop.hot{animation:djhot .35s infinite alternate}
#dj-ui .dj-drop:disabled{opacity:.5}
#dj-ui .dj-x{background:rgba(255,255,255,.12);min-height:30px;padding:0 10px}
@keyframes djhot{from{box-shadow:0 0 6px #ffb454}to{box-shadow:0 0 24px #ff8a2b}}
@media (max-height:640px){#dj-ui{padding:6px 8px;max-height:58vh}#dj-ui button{min-height:30px}#dj-ui .dj-drop{min-height:42px;font-size:16px}#dj-ui input[type=range]{height:26px}#dj-ui section{padding:4px 6px}#dj-ui .dj-feed{margin:3px 0}}
@media (max-width:760px){#dj-ui{padding:8px}#dj-ui .dj-grid{grid-template-columns:1fr 1fr}#dj-ui .keysec{grid-column:1/-1}#dj-ui .dj-drop{grid-column:1/-1}}`;
  document.head.appendChild(s);
}

function showUi() {
  hideUi();
  const e = W.eng;
  const keyBtns = KEY_LABELS.map((n, i) => el('button', { 'data-k': i, onclick: () => uiKey(i) }, n));
  const tempo = el('input', { type: 'range', min: 100, max: 150, step: 1, value: e ? Math.round(e.bpm) : 124, 'aria-label': 'Tempo' });
  tempo.addEventListener('input', () => { if (W.eng) W.eng.setBpm(+tempo.value); ui.tempoV.textContent = `${tempo.value} BPM`; M.lastAct = S.t; });
  tempo.addEventListener('change', () => tempo.blur());
  const timbre = el('input', { type: 'range', min: 0, max: 100, step: 1, value: e ? Math.round(e.timbre * 100) : 55, 'aria-label': 'Timbre' });
  timbre.addEventListener('input', () => { if (W.eng) W.eng.setTimbre(+timbre.value / 100); ui.timbreV.textContent = timbreWord(+timbre.value / 100); M.lastAct = S.t; });
  timbre.addEventListener('change', () => timbre.blur());
  const nudge = d => () => { tempo.value = clamp(+tempo.value + d, 100, 150); tempo.dispatchEvent(new Event('input')); };
  const house = el('button', { 'data-s': 'house', onclick: () => uiStyle('house') }, 'HOUSE');
  const trance = el('button', { 'data-s': 'trance', onclick: () => uiStyle('trance') }, 'TRANCE');
  const drop = el('button', { class: 'dj-drop', onclick: uiDrop }, '🔥 BUILD & DROP');
  const tempoV = el('b', {}, `${tempo.value} BPM`), timbreV = el('b', {}, timbreWord(+timbre.value / 100)), keyV = el('b', {}, 'A');
  const meter = el('i'), moodT = el('span', { class: 'dj-mood' }, 'Crowd 40%'), feedEl = el('div', { class: 'dj-feed' });
  const root = el('div', { id: 'dj-ui' },
    el('div', { class: 'dj-top' }, el('span', { class: 'dj-title' }, '🎧 DJ MODE'), el('div', { class: 'dj-meter' }, meter), moodT, el('button', { class: 'dj-x', onclick: () => endDJ() }, 'Leave booth ( , )')),
    feedEl,
    el('div', { class: 'dj-grid' },
      el('section', { class: 'keysec' }, el('h4', {}, 'KEY', keyV), el('div', { class: 'dj-keys' }, keyBtns)),
      el('section', {}, el('h4', {}, 'TEMPO', tempoV), tempo, el('div', { class: 'dj-row' }, el('button', { onclick: nudge(-4) }, '−4'), el('button', { onclick: nudge(+4) }, '+4'))),
      el('section', {}, el('h4', {}, 'TIMBRE', timbreV), timbre, el('div', { class: 'dj-row' }, el('span', { style: 'font-size:11px;color:#b9a3e3;flex:1' }, 'dark'), el('span', { style: 'font-size:11px;color:#b9a3e3;text-align:right' }, 'bright'))),
      el('section', {}, el('h4', {}, 'STYLE'), el('div', { class: 'dj-row' }, house, trance)),
      drop));
  document.body.appendChild(root);
  ui = { root, meter, moodT, feedEl, keyBtns, keyV, tempo, tempoV, timbre, timbreV, house, trance, drop, last: '' };
  updateUi(true);
}
function hideUi() { if (ui) { ui.root.remove(); ui = null; } }
function timbreWord(v) { return v < 0.2 ? 'Dark' : v < 0.45 ? 'Warm' : v < 0.7 ? 'Bright' : v < 0.9 ? 'Sparkling' : 'Searing'; }
function feed(t) { if (ui) ui.feedEl.textContent = t; }

function uiKey(i) { const e = W.eng; if (!e) return; e.setKey(i); M.lastAct = S.t; G.audio?.sfx?.('ui'); updateUi(true); }
function uiStyle(s) { const e = W.eng; if (!e) return; e.setStyle(s); M.lastAct = S.t; G.audio?.sfx?.('ui'); updateUi(true); }
function uiDrop() {
  const e = W.eng; if (!e) return; const r = e.triggerDrop(); M.lastAct = S.t;
  if (r === 'build') { feed('📈 Building… tap again to drop early, or ride the 4-bar riser.'); crowdReact('build'); }
  else if (r === 'busy') feed('Let the drop breathe for a few bars first.');
  updateUi(true);
}

function updateUi(force) {
  if (!ui) return; const e = W.eng; if (!e) return;
  const sig = `${e.key}|${e.pendingKey}|${e.style}|${e.pendingStyle}|${e.phase}|${e.dropRequested}|${Math.round(M.mood)}|${Math.round(e.bpmNow)}`;
  if (!force && sig === ui.last) return; ui.last = sig;
  ui.keyBtns.forEach((b, i) => { b.classList.toggle('on', i === e.key); b.classList.toggle('pend', e.pendingKey === i); });
  ui.keyV.textContent = `${noteName(e.key)}m${e.pendingKey != null ? ' → ' + noteName(e.pendingKey) : ''}`;
  ui.house.classList.toggle('on', e.style === 'house'); ui.trance.classList.toggle('on', e.style === 'trance');
  ui.house.classList.toggle('pend', e.pendingStyle === 'house'); ui.trance.classList.toggle('pend', e.pendingStyle === 'trance');
  const m = Math.round(M.mood);
  ui.meter.style.width = m + '%'; ui.moodT.textContent = `Crowd ${m}% ${m > 85 ? '🔥' : m > 60 ? '🙌' : m > 30 ? '🙂' : '😴'}`;
  const d = ui.drop;
  if (e.phase === 'build') { d.textContent = '💥 DROP NOW!'; d.classList.add('hot'); d.disabled = false; }
  else if (e.dropRequested) { d.textContent = '⏳ Building on the next bar…'; d.classList.remove('hot'); d.disabled = true; }
  else if (e.phase === 'drop') { d.textContent = '🎆 Ride the drop…'; d.classList.remove('hot'); d.disabled = true; }
  else { d.textContent = '🔥 BUILD & DROP'; d.classList.remove('hot'); d.disabled = false; }
}
