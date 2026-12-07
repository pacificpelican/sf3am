// Giggles Comedy Club show. The show is a standalone simulation (S) that runs whenever the club is open, whether or not anyone is in the room:
// comedians rotate on stage (open mic 10a-5p, headliners 5p-2a) and everything they say goes into a shared log. Two views render that same state:
//  - the 3D room (when you are inside): comedian model, audience reactions, a translucent chat overlay, sitting/zoom, heckling (crowd work, ignoring, cops);
//  - the Comedy Decentralized phone app (apps/comedy.js), which streams it from anywhere.
// Material and reactions are AI-written when the AI engine is available (and someone is watching), with fallbacks from data/comedy.json.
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
const ARCHIVE_MAX = 6;

/** The show itself (view-independent). pos is the comedian's spot on the stage in room coordinates. */
const S = {
  booted: false, open: false, state: 'closed', t: 0, serial: 0, act: 0,
  perf: null, nextPerf: null, lastId: null, tier: 'open',
  bits: [], inserts: [], line: null, beat: 0, delivered: 0, pending: false, copHold: false, rec: null,
  pos: { x: CLUB.wings.on.x, z: CLUB.wings.on.z }, face: 0, pose: 'stand', speed: 0, visible: false, laugh: 0, lookAt: null,
  log: [], logId: 0, aiAct: -1, aiRetry: 0,
};
/** What the player is doing in the room (only while inside). */
const W = {
  on: false, rec: null, C: null, obj: null, perfId: null, viewKey: -1, seat: null, strikes: 0, strikeT: 0, hecks: [], tok: 0,
  cop: null, closing: 0, baseFov: 52, fovOn: false, copLine: null,
};
let ui = null, logView = null, noiseBuf = null, watchers = 0;

const D = () => G.data.comedy || {};
const flags = () => (G.state.flags ||= {});
const absH = () => (G.clock.day - 1) * 24 + G.clock.hour;
const pick = (a) => a[Math.floor(rng.next() * a.length) % a.length];
const shuffle = (a) => a.slice().sort(() => rng.next() - 0.5);
const clean = (s, n) => String(s || '').replace(/\s+/g, ' ').replace(/^["'\s]+|["'\s]+$/g, '').slice(0, n);
const shortName = (n) => { const p = n.split(' '); return p[0] === 'Dr.' ? 'Dr. ' + p[p.length - 1] : p[0]; };
export const tierNow = () => (isProHour() ? 'pro' : 'open');
export const tierLabel = (t) => (D().tiers && D().tiers[t] && D().tiers[t].label) || (t === 'pro' ? 'Headliner set' : 'Open mic');
const watched = () => W.on || watchers > 0;

// ------------------------------------------------------------------------------------------------ public api
export const show = S;
/** Views that stream the show (the phone app) call watch(+1) / watch(-1) so AI material is only written when someone is looking. */
export const watch = (d) => { watchers = Math.max(0, watchers + d); };
export function isOpenNow() {
  const b = G.world && G.world.byKey && G.world.byKey.giggles_comedy_club;
  if (b && G.mods.interiors && G.mods.interiors.isOpen) return G.mods.interiors.isOpen(b);
  const h = G.clock.hour, v = D().venue || { open: 10, close: 2 };
  return v.open < v.close ? h >= v.open && h < v.close : h >= v.open || h < v.close;
}
/** Saved recordings of finished sets (newest last): [{perfId,name,style,tier,day,hour,items:[{text,react}]}] */
export const archive = () => (flags().comedy_archive || []);

/** Returns a message while the club's security keeps the player out (after being escorted out by the cops). */
export function entryBlocked(b) {
  if (!b || b.interior !== 'comedy') return null;
  return (flags().giggles_banUntil || 0) > absH() ? "Giggles' security shakes their head: you're 86'd for now. Try again in a few hours." : null;
}
export const isSeated = () => !!W.seat;

// ------------------------------------------------------------------------------------------------ shared log + views
function post(kind, who, text, o = {}) {
  const e = { id: ++S.logId, kind, who, full: text, shown: o.typed ? 0 : text.length, ai: !!o.ai, local: !!o.local };
  S.log.push(e); if (S.log.length > 60) S.log.shift();
  return e;
}

/** Renders chat rows for a list of log entries into box (typewriter via entry.shown). entries() -> array. */
export function makeLogView(box, entries, { max = 14, app = false } = {}) {
  const rows = new Map();
  const mk = (e) => {
    const who = e.kind === 'you' && app ? 'Someone in the room' : e.who;
    const txt = el('span', { class: 'cm-txt' }, '');
    const row = el('div', { class: 'cm-line cm-' + e.kind }, who ? el('b', {}, who + ' ') : null, txt, e.ai ? el('span', { class: 'ai-tag', title: 'AI-generated' }, 'AI') : null);
    return { row, txt, n: -1 };
  };
  return {
    update() {
      const list = entries().filter(e => !(app && e.local)).slice(-max), keep = new Set();
      let dirty = false;
      for (const e of list) {
        keep.add(e.id);
        let r = rows.get(e.id);
        if (!r) { r = mk(e); rows.set(e.id, r); box.append(r.row); dirty = true; }
        if (r.n !== e.shown) { r.n = e.shown; r.txt.textContent = e.full.slice(0, e.shown); dirty = true; }
      }
      for (const [id, r] of rows) if (!keep.has(id)) { r.row.remove(); rows.delete(id); }
      if (dirty) box.scrollTop = box.scrollHeight;
    },
    reset() { rows.clear(); box.textContent = ''; },
  };
}

// ------------------------------------------------------------------------------------------------ lifecycle
export function init() {
  injectCss();
  bus.on('interior:enter', onEnter);
  bus.on('interior:exit', onExit);
  bus.on('btn', n => { if (n === 'stop' && W.seat) standUp(); });
}

function onEnter(rec) {
  if (!rec || !rec.comedy || !(D().comedians || []).length) return;
  Object.assign(W, { on: true, rec, C: rec.comedy, obj: null, perfId: null, viewKey: -1, seat: null, strikes: 0, hecks: [], cop: null, closing: 0 });
  W.tok++; S.pending = false;
  ensureUi(); ui.root.classList.remove('hidden'); logView.reset(); ui.setSeated(false);
  post('sys', '', `Welcome to ${D().venue?.name || 'Giggles Comedy Club'}. Take a free seat at a table to settle in and join the fun.`, { local: true });
}

function onExit() {
  if (!W.on) return;
  standUp(true);
  W.tok++; W.on = false; W.cop = null; W.obj = null; S.pending = false; S.copHold = false; S.lookAt = null;
  G.camFocus = null;
  if (ui) ui.root.classList.add('hidden');
}

// ------------------------------------------------------------------------------------------------ the show (simulation)
function pickPerf(tier, not) {
  const all = D().comedians || [], ofTier = all.filter(c => c.tier === tier), pool = ofTier.filter(c => c.id !== not);
  return pick(pool.length ? pool : (ofTier.length ? ofTier : all));
}

const HOME = () => ({ x: CLUB.mic.x + 0.85, z: CLUB.mic.z - 0.15 });

function beginAct(midSet) {
  const tier = tierNow(), perf = (S.nextPerf && S.nextPerf.tier === tier && S.nextPerf.id !== S.lastId) ? S.nextPerf : pickPerf(tier, S.lastId);
  S.perf = perf; S.lastId = perf.id; S.tier = tier; S.nextPerf = pickPerf(tier, perf.id); S.serial++;
  S.visible = true; S.line = null; S.pose = 'stand'; S.speed = 0;
  if (midSet) {
    const h = HOME(); S.pos.x = h.x; S.pos.z = h.z; S.face = 0;
    startSet(true);
  } else {
    S.pos.x = CLUB.wings.on.x; S.pos.z = CLUB.wings.on.z; S.face = -Math.PI / 2;
    post('host', 'Host', pick(D().hosts || ['Please welcome {name}!']).replace('{name}', perf.name));
    S.state = 'walkOn'; S.t = 0;
  }
}

function startSet(skipOpener) {
  const perf = S.perf, n = ((D().tiers || {})[S.tier] || {}).bits || 5;
  const first = perf.bits[0], last = perf.bits[perf.bits.length - 1];
  const mid = shuffle(perf.bits.slice(1, -1)).slice(0, Math.max(1, n - 2));
  S.bits = [first, ...mid, last].map(text => ({ kind: 'bit', text }));
  if (skipOpener) S.bits.splice(0, 1 + (rng.next() < 0.5 ? 1 : 0));
  S.inserts = []; S.line = null; S.beat = skipOpener ? 1.2 : 0.8; S.delivered = skipOpener ? 1 : 0; S.state = 'set'; S.t = 0; S.act++;
  S.rec = skipOpener ? null : { perfId: perf.id, name: perf.name, style: perf.style, tier: S.tier, day: G.clock.day, hour: G.clock.hour, items: [] };
  S.aiAct = -1; S.aiRetry = 0;
  maybeAiSet();
}

/** Asks for AI material for the current set once someone is watching; retried after a failure and when a viewer joins mid-set. */
function maybeAiSet() {
  if (S.state !== 'set' || !S.perf || S.aiAct === S.act || S.bits.length < 3 || G.time < S.aiRetry || !ai.available || !watched()) return;
  const act = S.act, perf = S.perf;
  S.aiAct = act;
  fetchAiSet(perf, S.tier, act, S.bits.length).then(ok => { if (!ok && S.act === act) { S.aiAct = -1; S.aiRetry = G.time + 12; } });
}

async function fetchAiSet(perf, tier, tok, n) {
  const sys = `You write stand-up material for ${perf.name}, ${perf.persona}. Style: ${perf.style}. Tonight they do a ${tierLabel(tier).toLowerCase()} at Giggles Comedy Club in San Francisco. `
    + `Write ${n} short, original bits in their voice, each 1-2 sentences (max 40 words), PG-13, no slurs, no real people or brands. Use San Francisco life (fog, hills, robotaxis, the streetcar, sea lions, rent) where it fits. `
    + `The first bit is an opener, the last is a closer. Respond ONLY as JSON: {"bits":["...","..."]}`;
  const r = await ai.chat({ system: sys, messages: [{ role: 'user', content: `Day ${G.clock.day}, about ${Math.floor(G.clock.hour)}:00. Write the set.` }], json: true, max_tokens: 420, timeout: 15000 });
  if (!r) return false;
  if (tok !== S.act || S.perf !== perf || S.state !== 'set') return true;
  const j = ai.parseJSON(r.text), bits = j && Array.isArray(j.bits) ? j.bits.map(b => clean(b, 280)).filter(b => b.length > 12 && !/as an ai/i.test(b)) : [];
  const cur = S.bits.length;
  if (bits.length < Math.min(3, cur)) return false;
  // Replace the bits still to come; later in a set, the tail of the written set (ending on the closer) is used.
  const take = (S.delivered > 0 ? bits.slice(-cur) : bits.slice(0, cur)).map(text => ({ kind: 'bit', text, ai: true }));
  S.bits.splice(0, take.length, ...take);
  return true;
}

function endSet() {
  S.state = 'bow'; S.t = 0; S.line = null; S.pose = 'wave'; S.face = 0; S.speed = 0;
  post('aud', '', '👏 Big applause as ' + S.perf.name + ' takes a bow.');
  post('host', 'Host', pick(D().outros || ['Give it up for {name}!']).replace('{name}', S.perf.name));
  laughSfx(0.8); S.laugh = Math.max(S.laugh, 0.8);
  if (S.rec && S.rec.items.length >= 3) {
    const a = (flags().comedy_archive ||= []);
    a.push(S.rec); while (a.length > ARCHIVE_MAX) a.shift();
  }
  S.rec = null;
}

function react(item) {
  if (item.kind === 'dir') return;
  const p = S.perf, R = D().reactions || {};
  const s = p.skill + (item.kind === 'work' ? 0.14 : 0) + (rng.next() - 0.5) * 0.5;
  let cat = s > 0.82 ? 'big' : s > 0.6 ? 'medium' : s > 0.4 ? 'small' : 'flat';
  if (/dad/.test(p.style) && cat !== 'big' && rng.next() < 0.55) cat = 'groan';
  const lines = R[cat]; if (lines && lines.length) post('aud', '', (cat === 'flat' ? '🦗 ' : cat === 'groan' ? '😩 ' : '😂 ') + pick(lines));
  if (S.rec && item.kind === 'bit') S.rec.items.push({ text: item.text, react: cat, ai: !!item.ai });
  S.laugh = Math.max(S.laugh, LAUGH[cat]); laughSfx(LAUGH[cat]);
}

function closeShow() {
  if (S.perf) post('host', 'Host', "That's last call, folks. Thank you for coming to Giggles!");
  Object.assign(S, { state: 'closed', perf: null, visible: false, line: null, bits: [], inserts: [], copHold: false, rec: null, pose: 'stand', speed: 0, serial: S.serial + 1, act: S.act + 1 });
}

function simUpdate(dt) {
  const open = isOpenNow();
  if (!S.booted) { S.booted = true; S.open = open; if (open && (D().comedians || []).length) beginAct(true); return; }
  if (open !== S.open) { S.open = open; if (open) { S.state = 'gap'; S.t = 0; S.serial++; } else closeShow(); }
  if (!S.open || !S.perf && S.state !== 'gap') return;
  S.laugh = Math.max(0, S.laugh - dt * 0.45);
  S.t += dt;
  const walk = (to, speed) => {
    const dx = to.x - S.pos.x, dz = to.z - S.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.12) return true;
    const sp = Math.min(d, speed * dt); S.pos.x += dx / d * sp; S.pos.z += dz / d * sp;
    S.face = Math.atan2(dx, dz); S.pose = 'walk'; S.speed = speed; return false;
  };
  switch (S.state) {
    case 'walkOn': if (walk(HOME(), 1.6)) { S.speed = 0; startSet(false); } return;
    case 'bow': if (S.t > 2.4) { S.state = 'walkOff'; S.t = 0; } return;
    case 'walkOff': if (walk(CLUB.wings.off, 1.7) || S.t > 6) { S.visible = false; S.speed = 0; S.pose = 'stand'; S.state = 'gap'; S.t = 0; S.serial++; } return;
    case 'gap': if (S.t > 3.4 + (S.copHold ? 99 : 0)) { if ((D().comedians || []).length) beginAct(false); } return;
    case 'set': maybeAiSet(); break;
    default: return;
  }
  // performing
  S.speed = 0;
  const L = S.line;
  S.face = L && L.item.face && S.lookAt ? Math.atan2(S.lookAt.x - S.pos.x, S.lookAt.z - S.pos.z) : Math.sin(G.time * 0.35) * 0.22;
  if (L) {
    if (!L.done) {
      L.shown += CPS * dt;
      const n = Math.min(L.item.text.length, Math.floor(L.shown));
      L.entry.shown = n; S.pose = 'talk';
      if (n >= L.item.text.length) { L.done = true; L.hold = clamp(L.item.text.length * 0.028, 1.2, 3.2); }
    } else {
      S.pose = 'stand'; L.hold -= dt;
      if (L.hold <= 0) { react(L.item); S.line = null; S.beat = 0.9 + rng.next() * 0.8; }
    }
    return;
  }
  S.pose = 'stand';
  if (S.beat > 0) { S.beat -= dt; return; }
  if (S.pending) return;
  const next = S.inserts.shift() || (S.copHold ? null : S.bits.shift());
  if (next) startLine(next);
  else if (!S.copHold) endSet();
}

function startLine(item) {
  S.delivered++;
  const dir = item.kind === 'dir' && item.text.startsWith('(');
  const entry = post(dir ? 'dir' : 'perf', dir ? '' : shortName(S.perf.name), item.text, { ai: item.ai, typed: true });
  S.line = { item, entry, shown: 0, done: false, hold: 0 };
}

// ------------------------------------------------------------------------------------------------ heckling
async function heckle(raw) {
  const text = clean(raw, 140); if (!text) return;
  post('you', 'You', text, { local: false });
  if (!W.on || S.state !== 'set' || !S.perf) { post('sys', '', 'Nobody is on stage to hear that.', { local: true }); return; }
  if (S.pending || W.cop) return;
  const tok = W.tok, p = S.perf, now = G.time;
  S.pending = true; ui.setBusy(true);
  const severe = SEVERE.test(text), rude = RUDE.test(text) && !FRIENDLY.test(text);
  if (now - W.strikeT > 80) W.strikes = Math.max(0, W.strikes - 1);
  if (severe || rude) { W.strikes += severe ? 2 : 1; W.strikeT = now; }
  W.hecks.push(text); if (W.hecks.length > 4) W.hecks.shift();
  let out = null;
  if (ai.available) out = await aiReact(p, text, W.strikes);
  if (tok !== W.tok || !W.on) return;
  if (out && out.rude && !rude && !severe) { W.strikes++; W.strikeT = now; }
  if (!out) out = ruleReact(p, text, rude, severe);
  let action = out.action;
  if (severe || W.strikes >= 3) action = 'cops';
  else if (action === 'cops' && W.strikes < 2) action = 'crowd_work';
  const say1 = text.length > 50 ? text.slice(0, 47) + '…' : text;
  let line = clean(out.line, 300).replace('{say}', say1);
  if (action === 'cops' && out.action !== 'cops') line = '';
  if (!line) line = pick((action === 'cops' ? p.cops : action === 'ignore' ? p.ignore : p.crowd) || ['…']).replace('{say}', say1);
  if (action === 'cops') { S.inserts.push({ kind: 'dir', text: line, ai: !!out.viaAi && out.action === 'cops', face: true }); callCops(); }
  else if (action === 'ignore') S.inserts.push({ kind: 'dir', text: line, ai: !!out.viaAi });
  else S.inserts.push({ kind: 'work', text: line, ai: !!out.viaAi, face: true });
  S.pending = false; ui.setBusy(false);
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
  const sys = `You are ${p.name}, a stand-up comedian at Giggles Comedy Club in San Francisco, performing a ${tierLabel(S.tier).toLowerCase()}. Style: ${p.style}. Persona: ${p.persona}. `
    + `An audience member (a woman in a professional blazer at one of the tables) just said something to you mid-set. Choose how to react: "crowd_work" (riff on her, 1-3 short sentences, playful, in character), "ignore" (keep going; the line is a brief muttered "anyway" or a stage direction in parentheses), `
    + `or "cops" (only if she has been seriously disruptive or threatening; strikes so far: ${strikes}; the line demands someone call the police). Keep it PG-13: no slurs, no real people, nothing sexual or hateful. Set "rude" true if she was hostile. `
    + `Respond ONLY as JSON: {"action":"crowd_work|ignore|cops","line":"...","rude":true|false}`;
  const last = S.line ? S.line.item.text : '';
  const r = await ai.chat({ system: sys, messages: [{ role: 'user', content: `Your last bit: "${clean(last, 200)}". She says: "${text}"` }], json: true, max_tokens: 160, timeout: 9000 });
  const j = r && ai.parseJSON(r.text);
  if (!j || !['crowd_work', 'ignore', 'cops'].includes(j.action)) return null;
  return { action: j.action, line: clean(j.line, 300), rude: !!j.rude, viaAi: true };
}

// ------------------------------------------------------------------------------------------------ the law
function callCops() {
  W.cop = { state: 'wait', t: 4.5 + rng.next() * 2, obj: null, path: [], i: 0, resolved: false };
  S.copHold = true;
  post('sys', '', '🚓 Someone by the bar is already on the phone…', { local: true });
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
    post('sys', '', '🚓 An officer walks in and heads for you.', { local: true });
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
    post('sys', '', `${S.perf ? S.perf.name : 'The comic'} waves the officer off. “We're good. Thank you, officer.”`, { local: true });
    S.copHold = false;
  });
  const toss = (fine, hours, msg) => done(() => {
    if (fine && G.state.player.money >= fine) { G.addMoney(-fine); toast(`🚓 Disorderly conduct: ${money(fine)} fine.`); }
    flags().giggles_banUntil = absH() + hours;
    S.copHold = false;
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
  post('sys', '', 'You settle in. Type below to talk to the room, or tap Stand up to leave your seat.', { local: true });
}

function standUp(silent) {
  const s = W.seat; if (!s) return;
  W.seat = null; s.player = false; G.camFocus = null; S.lookAt = null;
  if (ui) ui.setSeated(false);
  if (silent) return;
  const P = G.player, w = W.rec.toWorld(s.x, s.standZ);
  P.teleport(w.x, w.z, Math.PI, 0); P.unlock();
  input.cam.yaw = Math.PI; input.cam.pitch = 0.72; input.cam.dist = 8.5;
}

// ------------------------------------------------------------------------------------------------ frame
export function update(dt) {
  if (!G.world || !G.state) return;
  simUpdate(dt);
  if (G.mode === 'inside' && W.on && W.rec === G.interior) frame(dt); else fovRestore(dt);
}

function makeComedian(perf) {
  if (W.obj && W.obj.parent) W.obj.parent.remove(W.obj);
  W.obj = null; W.perfId = perf ? perf.id : null;
  if (!perf) return;
  const o = G.models.makePerson({ ...perf.look });
  const mic = new THREE.Group();
  mic.add(cyl(0, 0.03, 0, 0.016, 0.14, 0x1a1a22), sphere(0, 0.12, 0, 0.032, 0.036, 0.032, 0x555560, { metal: 0.6 }));
  if (o.userData.handR) o.userData.handR.add(mic);
  o.rotation.y = S.face; W.rec.group.add(o); W.obj = o;
}

function frame(dt) {
  const t = G.time, C = W.C, st = CLUB.stage;
  // keep the room in step with the show
  if (W.viewKey !== S.serial) {
    W.viewKey = S.serial;
    if (W.perfId !== (S.perf && S.perf.id)) makeComedian(S.perf);
    const gap = !S.perf || S.state === 'gap';
    C.drawBoard(gap ? { now: 'Intermission', tier: tierLabel(tierNow()), next: S.nextPerf && S.nextPerf.name } : { now: S.perf.name, style: S.perf.style, tier: tierLabel(S.tier), next: S.nextPerf && S.nextPerf.name });
    ui.setHeader(gap ? null : S.perf, S.tier);
  }
  const o = W.obj;
  if (o) {
    o.visible = S.visible; o.position.set(S.pos.x, st.y, S.pos.z);
    o.rotation.y += angDiff(o.rotation.y, S.face) * Math.min(1, 8 * dt);
    o.userData.setPose(S.pose); o.userData.animate(dt, S.speed);
  }
  // closing time
  if (!S.open && !W.closing && !G.mods.parties?.activeAt?.('giggles_comedy_club')) W.closing = 4;
  if (W.closing > 0) { W.closing -= dt; if (W.closing <= 0) { W.closing = -1; G.mods.interiors.exit(); return; } }
  if (W.strikes > 0 && G.time - W.strikeT > 80) { W.strikes--; W.strikeT = G.time; }
  updateCop(dt);
  logView.update();

  // audience reactions
  for (const a of C.audience) {
    const ao = a.rec.obj, k = S.laugh * (0.65 + 0.35 * Math.sin(a.ph));
    ao.position.y = a.baseY + Math.abs(Math.sin(t * 13 + a.ph)) * 0.035 * k; ao.rotation.x = -0.12 * k * Math.abs(Math.sin(t * 6.5 + a.ph));
  }

  // seated: pin the player to the chair, aim the camera at the comic and narrow the lens
  const P = G.player;
  if (W.seat) {
    const s = W.seat, w = W.rec.toWorld(s.x, s.z), vis = o && o.visible;
    const tx = vis ? W.rec.toWorld(o.position.x, o.position.z) : W.rec.toWorld(CLUB.mic.x, CLUB.mic.z);
    P.pos.set(w.x, s.y, w.z); P.speed = 0; P.vx = P.vz = 0;
    P.heading = Math.atan2(tx.x - w.x, tx.z - w.z); P.obj.position.copy(P.pos); P.obj.rotation.y = P.heading;
    S.lookAt = W.rec.toLocal(P.pos.x, P.pos.z);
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

// ------------------------------------------------------------------------------------------------ overlay UI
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
  logView = makeLogView(log, () => S.log, { max: 14 });
  ui = {
    root, log, inp, form,
    setHeader(p, t) { who.textContent = p ? p.name : 'Giggles Comedy Club'; tier.textContent = p ? `${p.style} · ${tierLabel(t)}` : 'Intermission'; },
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
.cm-line{line-height:1.4;word-break:break-word}
.cm-line b{color:var(--amber,#ffb454)}
.cm-perf{background:rgba(255,180,84,.12);border-radius:10px;padding:3px 8px}
.cm-you{align-self:flex-end;text-align:right;color:#bfe3ff;font-size:13px;max-width:85%}
.cm-you b{color:#8fd0ff}
.cm-aud,.cm-dir{font-style:italic;opacity:.8;font-size:13px;color:#d9c8ff}
.cm-sys,.cm-host{font-size:12px;opacity:.75}
.cm-host b{color:#ff9ad0}
#comedy-ui{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(58px + var(--safe-b,0px));width:min(94vw,480px);z-index:9;pointer-events:none;display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--cream,#fbf3e6)}
@media (max-width:780px){#comedy-ui{bottom:calc(172px + var(--safe-b,0px))}}
@media (max-height:560px){#comedy-ui .cm-log{max-height:min(20vh,96px)!important}#comedy-ui .cm-hint{display:none}}
#comedy-ui .cm-head{display:flex;align-items:center;gap:8px;padding:5px 10px;border-radius:12px;background:rgba(14,8,28,.5);backdrop-filter:blur(3px);border:1px solid rgba(255,255,255,.14)}
#comedy-ui .cm-who{color:var(--amber,#ffb454)}
#comedy-ui .cm-tier{font-size:11px;opacity:.8;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#comedy-ui .cm-stand{pointer-events:auto;font-size:12px;padding:3px 10px;border-radius:99px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.3);color:inherit}
#comedy-ui .cm-log{display:flex;flex-direction:column;gap:4px;max-height:min(22vh,150px);overflow:hidden;padding:8px 10px;border-radius:14px;background:rgba(14,8,28,.42);backdrop-filter:blur(3px);border:1px solid rgba(255,255,255,.12);-webkit-mask-image:linear-gradient(transparent,#000 22%);mask-image:linear-gradient(transparent,#000 22%)}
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
  const A = G.audio; if (!W.on || !A || !A.ready || A.muted || level <= 0) return;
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
