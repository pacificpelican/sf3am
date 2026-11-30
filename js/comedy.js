// Giggles Comedy Club show: comedians rotate on stage (open mic 10a-5p, headliners 5p-2a), what they say streams into a translucent chat overlay,
// and when you sit at a table the camera zooms in on the stage and a subtle reply box appears. A comic may do crowd work on you, ignore you,
// or have the cops come over. Material and reactions are AI-written when the AI engine is available, with deterministic fallbacks from data/comedy.json.
import * as THREE from 'three';
import { G, bus, rng, el, clamp, damp, angDiff, money, isTouch } from './core.js';
import { say, toast } from './ui.js';
import { ai } from './ai.js';
import { input } from './input.js';
import { CLUB, isProHour } from './interiors/comedy.js';
import { cyl, sphere } from './interiors/kit.js';

const CPS = 30;                       // typewriter speed, characters per second
const ZOOM_FOV = 30;
const RUDE = /\b(boring|suck|sucks|bad|not funny|trash|terrible|awful|lame|garbage|worst|go home|get off|shut up|stop|boo+|hate|stupid|unfunny|cringe|loser|dumb|idiot)\b/i;
const SEVERE = /\b(kill|bomb|shoot|stab|gun|punch|beat you|hurt you|fight you|set fire|burn this)\b/i;
const FRIENDLY = /\b(funny|love|great|haha+|lol|hilarious|more|good|amazing|best|awesome|nice|bravo|encore)\b/i;
const LAUGH = { big: 1, medium: 0.7, small: 0.35, groan: 0.5, flat: 0 };

const W = {
  on: false, rec: null, C: null, perf: null, obj: null, nextPerf: null, lastId: null, tier: 'open',
  state: 'idle', t: 0, act: 0, bits: [], inserts: [], line: null, beat: 0, delivered: 0, pending: false, strikes: 0, strikeT: 0, hecks: [],
  seat: null, laugh: 0, cop: null, copHold: false, closing: 0, faceY: 0, baseFov: 52, fovOn: false, copLine: null,
};
let ui = null, noiseBuf = null;

const D = () => G.data.comedy || {};
const flags = () => (G.state.flags ||= {});
const absH = () => (G.clock.day - 1) * 24 + G.clock.hour;
const pick = (a) => a[Math.floor(rng.next() * a.length) % a.length];
const shuffle = (a) => a.slice().sort(() => rng.next() - 0.5);
const clean = (s, n) => String(s || '').replace(/\s+/g, ' ').replace(/^["'\s]+|["'\s]+$/g, '').slice(0, n);
const tierNow = () => (isProHour() ? 'pro' : 'open');
const shortName = (n) => { const p = n.split(' '); return p[0] === 'Dr.' ? 'Dr. ' + p[p.length - 1] : p[0]; };
const tierLabel = (t) => (D().tiers && D().tiers[t] && D().tiers[t].label) || (t === 'pro' ? 'Headliner set' : 'Open mic');

// ------------------------------------------------------------------------------------------------ lifecycle
export function init() {
  injectCss();
  bus.on('interior:enter', onEnter);
  bus.on('interior:exit', onExit);
  bus.on('btn', n => { if (n === 'stop' && W.seat) standUp(); });
}

/** Returns a message while the club's security keeps the player out (after being escorted out by the cops). */
export function entryBlocked(b) {
  if (!b || b.interior !== 'comedy') return null;
  return (flags().giggles_banUntil || 0) > absH() ? "Giggles' security shakes their head: you're 86'd for now. Try again in a few hours." : null;
}
export const isSeated = () => !!W.seat;

function onEnter(rec) {
  if (!rec || !rec.comedy || !(D().comedians || []).length) return;
  Object.assign(W, { on: true, rec, C: rec.comedy, seat: null, strikes: 0, hecks: [], pending: false, cop: null, copHold: false, closing: 0, inserts: [], bits: [], line: null, laugh: 0, delivered: 0 });
  W.act++;
  ensureUi(); ui.root.classList.remove('hidden'); ui.log.textContent = ''; ui.setSeated(false);
  addChat('sys', '', `Welcome to ${D().venue?.name || 'Giggles Comedy Club'}. Take a free seat at a table to settle in and join the fun.`);
  beginAct(true);
}

function onExit() {
  if (!W.on) return;
  standUp(true);
  W.act++; W.on = false; W.state = 'idle'; W.cop = null; W.obj = null; W.pending = false;
  G.camFocus = null;
  if (ui) ui.root.classList.add('hidden');
}

// ------------------------------------------------------------------------------------------------ acts
function pickPerf(tier, not) {
  const all = D().comedians || [], pool = all.filter(c => c.tier === tier && c.id !== not);
  return pick(pool.length ? pool : (all.filter(c => c.tier === tier).length ? all.filter(c => c.tier === tier) : all));
}

function makeComedian(perf) {
  if (W.obj) W.obj.parent && W.obj.parent.remove(W.obj);
  const o = G.models.makePerson({ ...perf.look });
  const mic = new THREE.Group();
  mic.add(cyl(0, 0.03, 0, 0.016, 0.14, 0x1a1a22), sphere(0, 0.12, 0, 0.032, 0.036, 0.032, 0x555560, { metal: 0.6 }));
  if (o.userData.handR) o.userData.handR.add(mic);
  o.visible = false; W.C && W.rec.group.add(o);
  W.obj = o;
}

function beginAct(midSet) {
  const tier = tierNow();
  const perf = (W.nextPerf && W.nextPerf.tier === tier && W.nextPerf.id !== W.lastId) ? W.nextPerf : pickPerf(tier, W.lastId);
  W.perf = perf; W.lastId = perf.id; W.tier = tier; W.nextPerf = pickPerf(tier, perf.id);
  makeComedian(perf);
  W.C.drawBoard({ now: perf.name, style: perf.style, tier: tierLabel(tier), next: W.nextPerf.name });
  ui.setHeader(perf, tier);
  if (midSet) {
    const m = CLUB.mic; W.obj.position.set(m.x + 0.85, CLUB.stage.y, m.z - 0.15); W.obj.visible = true; W.faceY = 0;
    startSet(true);
  } else {
    const w = CLUB.wings.on; W.obj.position.set(w.x, CLUB.stage.y, w.z); W.obj.rotation.y = -Math.PI / 2; W.obj.visible = true;
    addChat('host', 'Host', pick(D().hosts || ['Please welcome {name}!']).replace('{name}', perf.name));
    W.state = 'walkOn'; W.t = 0;
  }
}

function startSet(skipOpener) {
  const perf = W.perf, n = ((D().tiers || {})[W.tier] || {}).bits || 5;
  const first = perf.bits[0], last = perf.bits[perf.bits.length - 1];
  const mid = shuffle(perf.bits.slice(1, -1)).slice(0, Math.max(1, n - 2));
  W.bits = [first, ...mid, last].map(text => ({ kind: 'bit', text }));
  if (skipOpener) W.bits.splice(0, 1 + (rng.next() < 0.5 ? 1 : 0));
  W.inserts = []; W.line = null; W.beat = skipOpener ? 1.2 : 0.8; W.delivered = skipOpener ? 1 : 0; W.state = 'set'; W.t = 0;
  if (ai.available) fetchAiSet(perf, W.tier, W.act, n);
}

async function fetchAiSet(perf, tier, tok, n) {
  const sys = `You write stand-up material for ${perf.name}, ${perf.persona}. Style: ${perf.style}. Tonight they do a ${tierLabel(tier).toLowerCase()} at Giggles Comedy Club in San Francisco. `
    + `Write ${n} short, original bits in their voice, each 1-2 sentences (max 40 words), PG-13, no slurs, no real people or brands. Use San Francisco life (fog, hills, robotaxis, the streetcar, sea lions, rent) where it fits. `
    + `The first bit is an opener, the last is a closer. Respond ONLY as JSON: {"bits":["...","..."]}`;
  const r = await ai.chat({ system: sys, messages: [{ role: 'user', content: `Day ${G.clock.day}, about ${Math.floor(G.clock.hour)}:00. Write the set.` }], json: true, max_tokens: 420, timeout: 15000 });
  if (!r || tok !== W.act || W.perf !== perf || W.state !== 'set') return;
  const j = ai.parseJSON(r.text), bits = j && Array.isArray(j.bits) ? j.bits.map(b => clean(b, 280)).filter(b => b.length > 12 && !/as an ai/i.test(b)) : [];
  if (bits.length < 3) return;
  W.bits = bits.slice(W.delivered > 0 ? 1 : 0, n + 1).map(text => ({ kind: 'bit', text, ai: true }));
}

function endSet() {
  W.state = 'bow'; W.t = 0; W.line = null;
  W.obj.userData.setPose('wave'); W.faceY = 0;
  addChat('aud', '', '👏 Big applause as ' + W.perf.name + ' takes a bow.');
  addChat('host', 'Host', pick(D().outros || ['Give it up for {name}!']).replace('{name}', W.perf.name));
  laughSfx(0.8);
  W.laugh = Math.max(W.laugh, 0.8);
}

function react(item) {
  if (item.kind === 'dir') return;
  const p = W.perf, R = D().reactions || {};
  let s = p.skill + (item.kind === 'work' ? 0.14 : 0) + (rng.next() - 0.5) * 0.5;
  let cat = s > 0.82 ? 'big' : s > 0.6 ? 'medium' : s > 0.4 ? 'small' : 'flat';
  if (/dad/.test(p.style) && cat !== 'big' && rng.next() < 0.55) cat = 'groan';
  const lines = R[cat]; if (lines && lines.length) addChat('aud', '', (cat === 'flat' ? '🦗 ' : cat === 'groan' ? '😩 ' : '😂 ') + pick(lines));
  W.laugh = Math.max(W.laugh, LAUGH[cat]); laughSfx(LAUGH[cat]);
}

// ------------------------------------------------------------------------------------------------ heckling
async function heckle(raw) {
  const text = clean(raw, 140); if (!text) return;
  addChat('you', 'You', text);
  if (!W.on || W.state !== 'set' || !W.perf) { addChat('sys', '', 'Nobody is on stage to hear that.'); return; }
  if (W.pending || W.cop) return;
  const tok = W.act, p = W.perf, now = G.time;
  W.pending = true; ui.setBusy(true);
  const severe = SEVERE.test(text), rude = RUDE.test(text) && !FRIENDLY.test(text);
  if (now - W.strikeT > 80) W.strikes = Math.max(0, W.strikes - 1);
  if (severe || rude) { W.strikes += severe ? 2 : 1; W.strikeT = now; }
  W.hecks.push(text); if (W.hecks.length > 4) W.hecks.shift();
  let out = null;
  if (ai.available) out = await aiReact(p, text, W.strikes);
  if (tok !== W.act || !W.on) return;
  if (out && out.rude && !rude && !severe) { W.strikes++; W.strikeT = now; }
  if (!out) out = ruleReact(p, text, rude, severe);
  let action = out.action;
  if (severe || W.strikes >= 3) action = 'cops';
  else if (action === 'cops' && W.strikes < 2) action = 'crowd_work';
  const say1 = text.length > 50 ? text.slice(0, 47) + '…' : text;
  let line = clean(out.line, 300).replace('{say}', say1);
  if (action === 'cops' && out.action !== 'cops') line = '';
  if (!line) line = pick((action === 'cops' ? p.cops : action === 'ignore' ? p.ignore : p.crowd) || ['…']).replace('{say}', say1);
  if (action === 'cops') { W.inserts.push({ kind: 'dir', text: line, ai: !!out.viaAi && out.action === 'cops', face: true }); callCops(); }
  else if (action === 'ignore') W.inserts.push({ kind: 'dir', text: line, ai: !!out.viaAi });
  else W.inserts.push({ kind: 'work', text: line, ai: !!out.viaAi, face: true });
  W.pending = false; ui.setBusy(false);
}

function ruleReact(p, text, rude, severe) {
  const friendly = FRIENDLY.test(text) && !rude;
  const loves = /crowd/.test(p.style) ? 0.3 : 0;
  if (severe) return { action: 'cops', line: pick(p.cops) };
  if (rude) {
    if (W.strikes >= 2 && rng.next() > p.patience) return { action: 'cops', line: pick(p.cops) };
    return rng.next() < 0.7 + loves * 0.3 ? { action: 'crowd_work', line: pick(p.roast) } : { action: 'ignore', line: pick(p.ignore) };
  }
  if (friendly) return rng.next() < 0.6 + loves ? { action: 'crowd_work', line: pick(p.friendly) } : { action: 'ignore', line: pick(p.ignore) };
  return rng.next() < 0.45 + loves ? { action: 'crowd_work', line: pick(p.crowd) } : { action: 'ignore', line: pick(p.ignore) };
}

async function aiReact(p, text, strikes) {
  const sys = `You are ${p.name}, a stand-up comedian at Giggles Comedy Club in San Francisco, performing a ${tierLabel(W.tier).toLowerCase()}. Style: ${p.style}. Persona: ${p.persona}. `
    + `An audience member (a woman in a professional blazer at one of the tables) just said something to you mid-set. Choose how to react: "crowd_work" (riff on her, 1-3 short sentences, playful, in character), "ignore" (keep going; the line is a brief muttered "anyway" or a stage direction in parentheses), `
    + `or "cops" (only if she has been seriously disruptive or threatening; strikes so far: ${strikes}; the line demands someone call the police). Keep it PG-13: no slurs, no real people, nothing sexual or hateful. Set "rude" true if she was hostile. `
    + `Respond ONLY as JSON: {"action":"crowd_work|ignore|cops","line":"...","rude":true|false}`;
  const last = W.line ? W.line.item.text : '';
  const r = await ai.chat({ system: sys, messages: [{ role: 'user', content: `Your last bit: "${clean(last, 200)}". She says: "${text}"` }], json: true, max_tokens: 160, timeout: 9000 });
  const j = r && ai.parseJSON(r.text);
  if (!j || !['crowd_work', 'ignore', 'cops'].includes(j.action)) return null;
  return { action: j.action, line: clean(j.line, 300), rude: !!j.rude, viaAi: true };
}

// ------------------------------------------------------------------------------------------------ the law
function callCops() {
  W.cop = { state: 'wait', t: 4.5 + rng.next() * 2, obj: null, path: [], i: 0, resolved: false };
  W.copHold = true;
  addChat('sys', '', '🚓 Someone by the bar is already on the phone…');
  const c = D().cop || {};
  W.copLine = pick(c.lines || ['Ma\'am, I need a word.']);
  if (ai.available) {
    ai.chat({
      system: `You are ${c.name || 'Officer Banks'}, a tired but fair SFPD officer called to a comedy club because a comedian says an audience member (a woman in a blazer) was disruptive. Say 1-2 sentences (max 35 words), firm but not cruel, no emojis, no stage directions.`,
      messages: [{ role: 'user', content: `What she shouted: ${W.hecks.map(h => '"' + h + '"').join(', ')}` }], max_tokens: 80,
    }).then(r => { if (r && r.text) W.copLine = clean(r.text, 240); });
  }
}

function updateCop(dt) {
  const K = W.cop; if (!K) return;
  const P = G.player, me = W.rec.toLocal(P.pos.x, P.pos.z);
  if (K.state === 'wait') {
    K.t -= dt; if (K.t > 0) return;
    const o = G.models.makePerson({ female: rng.next() < 0.4, outfit: 'cop', seed: 31 });
    const d = W.C.door; o.position.set(d.x, 0, d.z); o.rotation.y = Math.PI; W.rec.group.add(o); K.obj = o;
    o.userData.setPose('walk');
    const s = W.seat, ax = s ? s.aisleX : CLUB.aisles[3];
    K.path = s ? [{ x: d.x, z: 4.9 }, { x: ax, z: 4.9 }, { x: ax, z: s.standZ }, { x: s.x, z: s.standZ }] : [{ x: d.x, z: 4.9 }];
    K.state = 'walk'; K.i = 0;
    addChat('sys', '', '🚓 An officer walks in and heads for you.');
    return;
  }
  if (K.state === 'walk') {
    const o = K.obj, tgt = K.i < K.path.length ? K.path[K.i] : me, dx = tgt.x - o.position.x, dz = tgt.z - o.position.z, d = Math.hypot(dx, dz);
    const last = K.i >= K.path.length;
    if (d < (last ? 1.4 : 0.25)) {
      if (!last) { K.i++; return; }
      K.state = 'talk'; o.userData.setPose('stand'); o.rotation.y = Math.atan2(me.x - o.position.x, me.z - o.position.z);
      copTalk(); return;
    }
    const sp = 1.9 * dt; o.position.x += dx / d * sp; o.position.z += dz / d * sp;
    o.rotation.y += angDiff(o.rotation.y, Math.atan2(dx, dz)) * Math.min(1, 8 * dt);
    o.userData.animate(dt, 1.9);
  } else if (K.state === 'leave') {
    const o = K.obj, d0 = W.C.door, dx = d0.x - o.position.x, dz = d0.z - o.position.z, d = Math.hypot(dx, dz);
    if (d < 0.4) { o.parent && o.parent.remove(o); W.cop = null; return; }
    const sp = 2.0 * dt; o.position.x += dx / d * sp; o.position.z += dz / d * sp;
    o.rotation.y += angDiff(o.rotation.y, Math.atan2(dx, dz)) * Math.min(1, 8 * dt);
    o.userData.animate(dt, 2.0);
  } else if (K.state === 'talk') K.obj.userData.animate(dt, 0);
}

function copTalk() {
  const K = W.cop, c = D().cop || {}, name = c.name || 'Officer Banks';
  const done = (fn) => () => { if (K.resolved) return; K.resolved = true; fn(); K.state = 'leave'; K.obj.userData.setPose('walk'); };
  const calm = done(() => {
    W.strikes = 0; toast('The officer tips their cap and walks off.');
    addChat('sys', '', `${W.perf.name} waves the officer off. “We're good. Thank you, officer.”`);
    W.copHold = false;
  });
  const toss = (fine, hours, msg) => done(() => {
    if (fine && G.state.player.money >= fine) { G.addMoney(-fine); toast(`🚓 Disorderly conduct: ${money(fine)} fine.`); }
    flags().giggles_banUntil = absH() + hours;
    toast(msg); setTimeout(() => G.mods.interiors && G.mods.interiors.exit && G.mods.interiors.exit(), 400);
  });
  say(name, W.copLine, {
    portrait: '👮', tag: 'SFPD',
    choices: [
      { label: 'Sorry. I\'ll behave.', fn: calm },
      { label: 'It\'s a comedy club!', fn: toss(20, 8, '🚓 "Funny. Walk with me." You are escorted out.') },
      { label: 'I\'ll just leave.', fn: toss(0, 4, 'You head out quietly. Security notes your face.') },
    ],
    onClose: () => setTimeout(calm, 0), // runs after a choice's own handler, so only an Esc/close counts as "sorry"
  });
}

// ------------------------------------------------------------------------------------------------ seating
export function sitDown(seat) {
  if (!W.on || W.seat || !seat || seat.npc || seat.player || G.player.locked) return;
  const P = G.player, w = W.rec.toWorld(seat.x, seat.z);
  W.seat = seat; seat.player = true;
  P.lock('comedy', 'sit');
  P.pos.set(w.x, seat.y, w.z); P.vx = P.vz = 0; P.speed = 0;
  if (!W.fovOn) { W.baseFov = G.camera.fov; W.fovOn = true; }
  ui.setSeated(true);
  addChat('sys', '', 'You settle in. Type below to talk to the room, or tap Stand up to leave your seat.');
}

function standUp(silent) {
  const s = W.seat; if (!s) return;
  W.seat = null; s.player = false; G.camFocus = null;
  if (ui) ui.setSeated(false);
  if (silent) return;
  const P = G.player, w = W.rec.toWorld(s.x, s.standZ);
  P.teleport(w.x, w.z, Math.PI, 0); P.unlock();
  input.cam.yaw = Math.PI; input.cam.pitch = 0.72; input.cam.dist = 8.5;
}

// ------------------------------------------------------------------------------------------------ frame
export function update(dt) {
  if (G.mode === 'inside' && W.on && W.rec === G.interior) frame(dt); else fovRestore(dt);
}

function frame(dt) {
  const t = G.time, C = W.C, st = CLUB.stage;
  // closing time
  if (!W.closing && G.mods.interiors && !G.mods.interiors.isOpen(W.rec.b)) {
    W.closing = 4; addChat('host', 'Host', "That's last call, folks. Thank you for coming to Giggles!");
  }
  if (W.closing > 0) { W.closing -= dt; if (W.closing <= 0) { W.closing = -1; G.mods.interiors.exit(); return; } }
  if (W.strikes > 0 && G.time - W.strikeT > 80) { W.strikes--; W.strikeT = G.time; }

  stage(dt);
  updateCop(dt);

  // audience reactions
  W.laugh = Math.max(0, W.laugh - dt * 0.45);
  for (const a of C.audience) {
    const o = a.rec.obj, k = W.laugh * (0.65 + 0.35 * Math.sin(a.ph));
    o.position.y = a.baseY + Math.abs(Math.sin(t * 13 + a.ph)) * 0.035 * k; o.rotation.x = -0.12 * k * Math.abs(Math.sin(t * 6.5 + a.ph));
  }

  // seated: pin the player to the chair, aim the camera at the comic and narrow the lens
  const P = G.player;
  if (W.seat) {
    const s = W.seat, w = W.rec.toWorld(s.x, s.z), o = W.obj && W.obj.visible ? W.obj : null;
    const tx = o ? W.rec.toWorld(o.position.x, o.position.z) : W.rec.toWorld(CLUB.mic.x, CLUB.mic.z);
    P.pos.set(w.x, s.y, w.z); P.speed = 0; P.vx = P.vz = 0;
    P.heading = Math.atan2(tx.x - w.x, tx.z - w.z); P.obj.position.copy(P.pos); P.obj.rotation.y = P.heading;
    G.camFocus = { x: tx.x, y: st.y + 0.85, z: tx.z, eye: 1.0, back: 1.2, side: 0.3, up: 0.3 };
  }
  fovStep(dt, !!W.seat);
}

function fovStep(dt, zoom) {
  if (!zoom && !W.fovOn) return;
  const want = zoom ? ZOOM_FOV : W.baseFov, c = G.camera;
  if (Math.abs(c.fov - want) > 0.05) { c.fov = damp(c.fov, want, 3, dt); c.updateProjectionMatrix(); }
  else if (!zoom) { c.fov = want; c.updateProjectionMatrix(); W.fovOn = false; }
}
function fovRestore(dt) { if (W.fovOn) fovStep(dt, false); }

function stage(dt) {
  const o = W.obj, p = W.perf; if (!o || !p) return;
  const u = o.userData, st = CLUB.stage, m = CLUB.mic, home = { x: m.x + 0.85, z: m.z - 0.15 };
  W.t += dt;
  const walk = (to, speed) => {
    const dx = to.x - o.position.x, dz = to.z - o.position.z, d = Math.hypot(dx, dz);
    if (d < 0.12) return true;
    const sp = Math.min(d, speed * dt); o.position.x += dx / d * sp; o.position.z += dz / d * sp;
    o.rotation.y += angDiff(o.rotation.y, Math.atan2(dx, dz)) * Math.min(1, 9 * dt);
    u.setPose('walk'); u.animate(dt, speed); return false;
  };
  switch (W.state) {
    case 'walkOn': if (walk(home, 1.6)) { W.state = 'set'; startSet(false); } return;
    case 'bow': u.animate(dt, 0); o.rotation.y = damp(o.rotation.y, 0, 5, dt); if (W.t > 2.4) { W.state = 'walkOff'; W.t = 0; } return;
    case 'walkOff': if (walk(CLUB.wings.off, 1.7) || W.t > 6) { o.visible = false; W.state = 'gap'; W.t = 0; W.C.drawBoard({ now: 'Intermission', style: '', tier: tierLabel(tierNow()), next: W.nextPerf && W.nextPerf.name }); } return;
    case 'gap': if (W.t > 3.4 + (W.copHold ? 99 : 0)) beginAct(false); return;
    case 'set': break;
    default: return;
  }
  // performing
  const L = W.line;
  let face = 0;
  if (L && L.item.face && W.seat) { const me = W.rec.toLocal(G.player.pos.x, G.player.pos.z); face = Math.atan2(me.x - o.position.x, me.z - o.position.z); }
  else face = Math.sin(G.time * 0.35) * 0.22;
  o.rotation.y += angDiff(o.rotation.y, face) * Math.min(1, 5 * dt);
  if (L) {
    if (!L.done) {
      L.shown += CPS * dt;
      const n = Math.min(L.item.text.length, Math.floor(L.shown));
      if (n !== L.n) { L.n = n; L.txt.textContent = L.item.text.slice(0, n); ui.scroll(); }
      u.setPose('talk');
      if (n >= L.item.text.length) { L.done = true; L.hold = clamp(L.item.text.length * 0.028, 1.2, 3.2); }
    } else {
      u.setPose('stand'); L.hold -= dt;
      if (L.hold <= 0) { react(L.item); W.line = null; W.beat = 0.9 + rng.next() * 0.8; }
    }
    u.animate(dt, 0); return;
  }
  u.setPose('stand'); u.animate(dt, 0);
  if (W.beat > 0) { W.beat -= dt; return; }
  if (W.pending) return;
  const next = W.inserts.shift() || (W.copHold ? null : W.bits.shift());
  if (next) startLine(next);
  else if (!W.copHold) endSet();
}

function startLine(item) {
  W.delivered++;
  const dir = item.kind === 'dir' && item.text.startsWith('(');
  const row = addChat(dir ? 'dir' : 'perf', dir ? '' : shortName(W.perf.name), '', { ai: item.ai });
  W.line = { item, shown: 0, n: -1, done: false, hold: 0, txt: row.txt };
}

// ------------------------------------------------------------------------------------------------ overlay UI
function addChat(kind, who, text, o = {}) {
  ensureUi();
  const txt = el('span', { class: 'cm-txt' }, text);
  const row = el('div', { class: 'cm-line cm-' + kind }, who ? el('b', {}, who + ' ') : null, txt, o.ai ? el('span', { class: 'ai-tag', title: 'AI-generated' }, 'AI') : null);
  ui.log.append(row);
  while (ui.log.children.length > 14) ui.log.firstChild.remove();
  ui.scroll();
  return { row, txt };
}

function ensureUi() {
  if (ui) return ui;
  const who = el('b', { class: 'cm-who' }, 'Giggles Comedy Club'), tier = el('span', { class: 'cm-tier' });
  const stand = el('button', { class: 'cm-stand hidden', type: 'button', onclick: () => standUp() }, 'Stand up');
  const log = el('div', { class: 'cm-log' });
  const inp = el('input', { type: 'text', maxlength: '140', placeholder: 'Say something to the room…', autocomplete: 'off', 'aria-label': 'Respond to the comedian' });
  const send = () => { const v = inp.value; inp.value = ''; if (v.trim()) heckle(v); };
  inp.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); send(); }
    else if (e.key === 'Escape') inp.blur();
    else if (e.key === ',' && !inp.value) { e.preventDefault(); standUp(); } // the "stop" key still leaves your seat while the box is empty
  });
  const form = el('div', { class: 'cm-reply hidden' }, inp, el('button', { type: 'button', 'aria-label': 'Send', onclick: send }, '↩'));
  const hint = el('div', { class: 'cm-hint' });
  const root = el('div', { id: 'comedy-ui', class: 'hidden' }, el('div', { class: 'cm-head' }, el('span', {}, '🎤'), who, tier, stand), log, form, hint);
  document.body.append(root);
  ui = {
    root, log, inp, form,
    scroll() { log.scrollTop = log.scrollHeight; },
    setHeader(p, t) { who.textContent = p.name; tier.textContent = `${p.style} · ${tierLabel(t)}`; },
    setSeated(s) {
      form.classList.toggle('hidden', !s); stand.classList.toggle('hidden', !s);
      hint.textContent = s ? 'Heckle, cheer or answer back. The comic might notice. Tap Stand up (or press , in the empty box) to leave your seat.' : 'Free seats let you sit and watch up close (. to sit).';
      if (s && !isTouch) setTimeout(() => inp.focus({ preventScroll: true }), 50); else inp.blur();
    },
    setBusy(b) { inp.disabled = b; form.classList.toggle('busy', b); if (!b && W.seat && !isTouch) inp.focus({ preventScroll: true }); },
  };
  return ui;
}

function injectCss() {
  if (document.getElementById('sf-comedy-css')) return;
  const s = document.createElement('style'); s.id = 'sf-comedy-css';
  s.textContent = `
#comedy-ui{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(58px + var(--safe-b,0px));width:min(94vw,480px);z-index:9;pointer-events:none;display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--cream,#fbf3e6)}
@media (max-width:780px){#comedy-ui{bottom:calc(172px + var(--safe-b,0px))}}
@media (max-height:560px){#comedy-ui .cm-log{max-height:min(20vh,96px)!important}#comedy-ui .cm-hint{display:none}}
#comedy-ui .cm-head{display:flex;align-items:center;gap:8px;padding:5px 10px;border-radius:12px;background:rgba(14,8,28,.5);backdrop-filter:blur(3px);border:1px solid rgba(255,255,255,.14)}
#comedy-ui .cm-who{color:var(--amber,#ffb454)}
#comedy-ui .cm-tier{font-size:11px;opacity:.8;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#comedy-ui .cm-stand{pointer-events:auto;font-size:12px;padding:3px 10px;border-radius:99px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.3);color:inherit}
#comedy-ui .cm-log{display:flex;flex-direction:column;gap:4px;max-height:min(22vh,150px);overflow:hidden;padding:8px 10px;border-radius:14px;background:rgba(14,8,28,.42);backdrop-filter:blur(3px);border:1px solid rgba(255,255,255,.12);-webkit-mask-image:linear-gradient(transparent,#000 22%);mask-image:linear-gradient(transparent,#000 22%)}
#comedy-ui .cm-line{line-height:1.4;word-break:break-word}
#comedy-ui .cm-line b{color:var(--amber,#ffb454)}
#comedy-ui .cm-perf{background:rgba(255,180,84,.12);border-radius:10px;padding:3px 8px}
#comedy-ui .cm-you{align-self:flex-end;text-align:right;color:#bfe3ff;font-size:13px;max-width:85%}
#comedy-ui .cm-you b{color:#8fd0ff}
#comedy-ui .cm-aud,#comedy-ui .cm-dir{font-style:italic;opacity:.8;font-size:13px;color:#d9c8ff}
#comedy-ui .cm-sys,#comedy-ui .cm-host{font-size:12px;opacity:.75}
#comedy-ui .cm-host b{color:#ff9ad0}
#comedy-ui .cm-reply{pointer-events:auto;display:flex;gap:6px;padding:4px 6px;border-radius:12px;background:rgba(10,6,20,.34);border:1px solid rgba(255,255,255,.12)}
#comedy-ui .cm-reply input{flex:1;min-width:0;background:transparent;border:0;outline:0;color:inherit;font-size:13px;padding:4px 6px}
#comedy-ui .cm-reply input::placeholder{color:rgba(251,243,230,.45)}
#comedy-ui .cm-reply button{background:rgba(255,255,255,.12);border:0;border-radius:8px;color:inherit;padding:0 10px}
#comedy-ui .cm-reply.busy{opacity:.55}
#comedy-ui .cm-hint{font-size:11px;opacity:.55;text-align:center}
`;
  document.head.append(s);
}

// ------------------------------------------------------------------------------------------------ audio
function laughSfx(level) {
  const A = G.audio; if (!A || !A.ready || A.muted || level <= 0) return;
  const ctx = A.ctx, t0 = ctx.currentTime, dur = 0.9 + level * 1.5;
  if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650 + Math.random() * 350; bp.Q.value = 0.9;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0);
  const n = Math.max(3, Math.floor(dur * 6));
  for (let i = 0; i < n; i++) { const at = t0 + (i * dur) / n; g.gain.setTargetAtTime(0.05 * level * (0.5 + Math.random() * 0.5), at, 0.03); g.gain.setTargetAtTime(0.004, at + 0.07, 0.04); }
  g.gain.setTargetAtTime(0.0001, t0 + dur, 0.2);
  src.connect(bp); bp.connect(g); g.connect(A.master); src.start(t0); src.stop(t0 + dur + 0.8);
}
