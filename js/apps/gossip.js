// NextGossip: the neighborhood app. Locals post what they saw (real things that happened around you), what they heard (news),
// and what they made up (rumors). AI rewrites posts in each person's voice when available; templates cover offline mode.
import { G, el, bus, rng, clockStr, hashStr } from '../core.js';
import { ai } from '../ai.js';
import { toast } from '../ui.js';
import { PLAYER_DESC, SEEN, RUMORS, JOB, STYLE } from './gossipdata.js';

const MAX = 80;
const GS = () => (G.state.flags.gossip ||= { posts: [], seq: 0 });
export const unread = () => (G.state && G.state.flags ? GS().posts.filter(p => !p.read).length : 0);

const FOODS = ['sourdough', 'burritos', 'dumplings', 'ramen', 'crab', 'oat milk', 'pho', 'chocolate'];
const ANIMALS = ['pelican', 'sea lion', 'raccoon', 'coyote', 'seagull', 'pigeon', 'parrot'];
const BREEDS = { golden: 'golden retriever', poodle: 'standard poodle', dalmatian: 'Dalmatian', pitbull: 'Staffordshire terrier' };
const PROOF = {
  crash: 'A real collision happened near you.', race: 'You started a race around then.', racewin: 'You won that race.', racelose: 'You finished that race.',
  dogwalk: 'You really were out walking a shelter dog.', dj: 'You really took the booth at Foundation.', tent: 'You pitched that tent.',
  sleepHotel: 'You did check into the hotel.', sleepHome: 'You did go to bed.', sleepTent: 'You did sleep in the tent.', enter: 'You walked in there.',
  rental: 'You did pick up a ride.', robotaxi: 'You called that robotaxi.', honk: 'You did honk.', talk: 'You did chat with them.', ar: 'You really did put on the AR headset.',
};

let feedBox = null, tab = 'everywhere', refreshFeed = null;
let ambientT = 25, pendingAI = 0, lastToastAt = 0, streets = null;
const gate = {};
const lastPos = { x: 0, z: 0 };

const npcs = () => G.mods.npcs;
const named = () => (npcs() && npcs().named) || [];
const clean = t => String(t).replace(/^["'\s]+|["'\s]+$/g, '').replace(/\s+/g, ' ').slice(0, 230);

function here() {
  const W = G.world; if (!W) return { place: 'the neighborhood', district: 'San Francisco' };
  let best = null, bd = 80 * 80;
  for (const p of W.pois || []) { if (!p.name || p.key === 'player_apartment') continue; const d = (p.x - lastPos.x) ** 2 + (p.z - lastPos.z) ** 2; if (d < bd) { bd = d; best = p; } }
  const district = (W.district && W.district(lastPos.x, lastPos.z)) || 'San Francisco';
  return { place: best ? best.name : district, district };
}
function streetName() {
  if (!streets) streets = [...new Set(((G.world && G.world.roads && G.world.roads.edges) || []).filter(e => e.type !== 'alley' && e.name && !e.special).map(e => e.name))];
  return streets.length ? rng.pick(streets) : 'Fillmore St';
}
function authorRec(n) {
  const W = G.world, p = n.pos;
  return { id: n.id, name: n.name, title: n.title || 'Local', district: (p && W && W.district && W.district(p.x, p.z)) || n.district || 'San Francisco', style: (n.personality && n.personality.style) || '', traits: (n.personality && n.personality.traits) || [], mood: (n.profile && n.profile.mood) || '' };
}
function pickAuthor(nearPlayer) {
  const N = npcs(); if (!N) return null;
  const near = nearPlayer && N.nearest ? N.nearest(lastPos.x, lastPos.z, 45) : null;
  if (near && near.profile) return authorRec(near);
  const pool = named().filter(n => n.role !== 'cop' || rng.chance(0.3));
  return pool.length ? authorRec(rng.pick(pool)) : null;
}
function fill(t, a, extra = {}) {
  const h = here(), other = named().filter(n => n.name !== (a && a.name));
  const s = { who: rng.pick(PLAYER_DESC), place: h.place, place2: h.district, street: streetName(), n2: other.length ? rng.pick(other).name : 'a neighbor', animal: rng.pick(ANIMALS), food: rng.pick(FOODS), time: clockStr(G.clock.hour), venue: 'a local spot', kind: 'car', hours: 8, ...extra };
  const out = String(t).replace(/\{(\w+)\}/g, (_, k) => (s[k] ?? ''));
  return out.charAt(0).toUpperCase() + out.slice(1);
}
const voice = (t, a) => { const f = a && STYLE[a.style]; return f ? f(t) : t; };

function persona(a) {
  return `You are ${a.name}, a ${String(a.title).toLowerCase()} in a stylised San Francisco video game (SF3AM), posting on NextGossip, the neighborhood app. Personality: ${(a.traits || []).join(', ') || 'friendly'}; you write ${a.style || 'casually'}. ` +
    `Write ONE short post (max 30 words), casual, no hashtags, at most one emoji, never mention being an AI, no real people or brands. ${ai.tone}`;
}
async function aiText(a, instruction) {
  if (!ai.available || pendingAI >= 2) return null;
  pendingAI++;
  try {
    const res = await ai.chat({ system: persona(a), messages: [{ role: 'user', content: instruction }], max_tokens: 70, timeout: 6000 });
    const t = res && res.text ? clean(res.text) : '';
    return t.length >= 12 ? t : null;
  } catch { return null; } finally { pendingAI--; }
}

/** Adds a post to the feed (and live-prepends it when the app is open). */
function publish(p) {
  const s = GS();
  s.posts.unshift({ id: ++s.seq, read: false, you: null, checked: false, r: { like: rng.int(0, 5), wow: rng.int(0, 3), sus: rng.int(0, 3) }, day: G.clock.day, hour: G.clock.hour, ...p });
  if (s.posts.length > MAX) s.posts.length = MAX;
  if (refreshFeed) refreshFeed(s.posts[0]);
  if (p.about && performance.now() - lastToastAt > 45000) { lastToastAt = performance.now(); toast(`🗣️ ${p.a.name} posted about you on NextGossip`); }
}

async function compose({ a, kind, text, proof, about = false, instruction }) {
  if (!a) return;
  let out = voice(text, a), used = false;
  const t = await aiText(a, instruction || `Post about this in your own voice: "${text}"`);
  if (t) { out = t; used = true; }
  publish({ a: { id: a.id, name: a.name, title: a.title }, district: a.district, text: out, kind, proof, ai: used, about });
}

/** Lets other systems (parties) post as a specific named NPC. o: {author: npc id, text, kind, proof, instruction, delay}. Returns false without a matching NPC. */
export function postAs(o) {
  const n = named().find(x => x.id === o.author);
  const a = n ? authorRec(n) : pickAuthor(false); if (!a || !o.text) return false;
  setTimeout(() => compose({ a, kind: o.kind || 'seen', text: o.text, proof: o.proof, about: false, instruction: o.instruction }), o.delay ?? 0);
  return true;
}

function rateOk(key, ms, chance = 1) {
  const now = performance.now();
  if (gate[key] && now - gate[key] < ms) return false;
  if (!rng.chance(chance)) return false;
  gate[key] = now; return true;
}

/** A post about a real event that just happened to the player. */
function seen(type, o = {}) {
  const a = o.author || pickAuthor(true); if (!a) return;
  const text = fill(rng.pick(SEEN[type]), a, o.slots);
  setTimeout(() => compose({ a, kind: 'seen', text, proof: PROOF[type], about: o.about !== false }), o.delay ?? rng.int(1500, 7000));
}

function rumor(a) {
  a ||= pickAuthor(false); if (!a) return;
  const text = fill(rng.pick(RUMORS), a);
  compose({ a, kind: 'rumor', text, proof: 'No record of this anywhere.', instruction: `Post a made-up, harmless, funny rumor as hearsay, loosely about: "${text}". Make it your own.` });
}
function chatter(a) {
  a ||= pickAuthor(false); if (!a) return;
  const job = JOB.find(j => j.re.test(a.title));
  if (!job) return rumor(a);
  const text = fill(rng.pick(job.lines), a);
  compose({ a, kind: 'chat', text, proof: 'Just a neighbor being a neighbor.', instruction: `Post a light, work-flavored thought for a ${a.title}, inspired by: "${text}".` });
}
function weatherPost() {
  if (!G.weather || G.weather.rain <= 0.4) return false;
  const a = pickAuthor(true); if (!a) return false;
  compose({ a, kind: 'seen', text: fill('It is pouring over {place}. Everyone is getting soggy and a little philosophical.', a), proof: 'It was raining when this was posted.', about: false });
  return true;
}
function ambient() {
  const r = rng.next();
  if (r < 0.15 && weatherPost()) return;
  if (r < 0.6) rumor(); else chatter();
}

function seedFeed() {
  const s = GS(); if (s.posts.length || !named().length) return;
  for (let i = 0; i < 6; i++) {
    const a = pickAuthor(false); if (!a) break;
    const job = i % 3 === 2 ? JOB.find(j => j.re.test(a.title)) : null;
    const text = fill(job ? rng.pick(job.lines) : rng.pick(RUMORS), a);
    let hour = G.clock.hour - (i + 1) * 0.8, day = G.clock.day; if (hour < 0) { hour += 24; day--; }
    s.posts.push({ id: ++s.seq, read: false, you: null, checked: false, r: { like: rng.int(0, 9), wow: rng.int(0, 4), sus: rng.int(0, 4) }, day, hour, a: { id: a.id, name: a.name, title: a.title }, district: a.district, text: voice(text, a), kind: job ? 'chat' : 'rumor', proof: job ? 'Just a neighbor being a neighbor.' : 'No record of this anywhere.', ai: false });
  }
}

export function initGossip() {
  const p = G.player && G.player.pos; if (p) { lastPos.x = p.x; lastPos.z = p.z; }
  bus.on('game:start', () => { ambientT = 20; seedFeed(); });
  bus.on('state:loaded', () => { ambientT = 25; seedFeed(); });
  bus.on('crash', () => { if (rateOk('crash', 90000, 0.8)) seen('crash'); });
  bus.on('race:start', () => { if (rateOk('race', 60000, 0.9)) seen('race'); });
  bus.on('race:end', r => { if (r && r.completed && rateOk('raceend', 60000)) seen(r.won ? 'racewin' : 'racelose', { delay: rng.int(3000, 9000) }); });
  bus.on('dogs:walkstart', d => { if (rateOk('dog', 120000, 0.8)) seen('dogwalk', { slots: { dog: d && d.name ? d.name : 'a good dog', breed: (d && BREEDS[d.breed]) || (d && d.breed) || 'dog' } }); });
  bus.on('dj:start', () => { if (rateOk('dj', 120000)) seen('dj'); });
  bus.on('tent:pitched', () => { if (rateOk('tent', 120000)) seen('tent'); });
  bus.on('player:slept', e => { const w = e && e.where; if (rateOk('sleep', 120000, 0.7)) seen(w === 'hotel' ? 'sleepHotel' : w === 'tent' ? 'sleepTent' : 'sleepHome', { delay: rng.int(4000, 12000) }); });
  bus.on('interior:enter', rec => { if (rec && rec.name && rateOk('enter', 150000, 0.35)) seen('enter', { slots: { venue: rec.name } }); });
  bus.on('rental', r => { if (rateOk('rental', 120000, 0.7)) seen('rental', { slots: { kind: (r && r.kind) || 'car' } }); });
  bus.on('player:honk', () => { if (rateOk('honk', 150000, 0.4)) seen('honk'); });
  bus.on('ar:on', () => { if (rateOk('ar', 120000, 0.8)) seen('ar', { delay: rng.int(8000, 20000) }); });
  bus.on('npc:talk', n => {
    if (!n || !n.profile || !rateOk('talk', 60000, 0.5)) return;
    seen('talk', { author: authorRec(n), delay: rng.int(15000, 40000) });
  });
  bus.on('news', n => {
    if (!n || n.silent || n.fromApps || !rateOk('news', 70000, 0.6)) return;
    const a = pickAuthor(false); if (!a) return;
    if (/Robotaxi dispatched/i.test(n.title || '')) { seen('robotaxi', { author: pickAuthor(true) || a }); return; }
    const title = String(n.title || '').slice(0, 90);
    setTimeout(() => compose({ a, kind: 'heard', text: `Did you all see this? ${title}.`, proof: 'It really made the News app.', instruction: `Post your reaction to this local news headline: "${title}".` }), rng.int(3000, 10000));
  });
}

export function updateGossip(dt) {
  const p = G.player && G.player.pos;
  if (p && G.mode !== 'inside') { lastPos.x = p.x; lastPos.z = p.z; }
  if (!G.started || G.paused || !named().length) return;
  ambientT -= dt;
  if (ambientT <= 0) { ambientT = 55 + rng.next() * 70; ambient(); }
}

// ------------------------------------------------------------------ UI
const KIND = { seen: ['👀 Saw', '#2f8f5a'], heard: ['👂 Heard', '#3a63d8'], rumor: ['🤷 Unverified', '#8a5a2b'], chat: ['💬 Chatter', '#5c4a78'] };
const REACT = [['like', '👍'], ['wow', '😮'], ['sus', '🤨']];

function verdict(p) {
  if (p.kind === 'rumor') return ['✗ Nothing on record. Probably made up.', '#ff9a7a'];
  if (p.kind === 'chat') return ['Just a neighbor being a neighbor. Nothing to check.', '#b9a8d8'];
  return [`✓ Checks out. ${p.proof}`, '#9ad94a'];
}

function card(p) {
  const hue = hashStr(p.a.name) % 360, initials = p.a.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const [kLabel, kColor] = KIND[p.kind] || KIND.rumor;
  const c = el('div', { class: 'ng-post' + (p.about ? ' about' : '') });
  const react = el('div', { class: 'ng-react' });
  const check = el('div', { class: 'ng-check' });
  const drawReacts = () => {
    react.replaceChildren(...REACT.map(([k, ico]) => el('button', { class: 'ng-r' + (p.you === k ? ' on' : ''), 'aria-label': k, onclick: () => { p.you = p.you === k ? null : k; drawReacts(); } }, `${ico} ${p.r[k] + (p.you === k ? 1 : 0)}`)));
    if (!p.checked) react.append(el('button', { class: 'ng-r ng-fc', onclick: () => { p.checked = true; if (G.state.stats) { G.state.stats.points = (G.state.stats.points || 0) + 1; G.state.stats.gossipChecked = (G.state.stats.gossipChecked || 0) + 1; } drawReacts(); drawCheck(); } }, '🔎 Fact-check'));
  };
  const drawCheck = () => {
    check.replaceChildren();
    if (!p.checked) return;
    const [t, col] = verdict(p); check.append(el('div', { style: `color:${col}` }, t));
  };
  c.append(
    el('div', { class: 'row', style: 'gap:10px;align-items:flex-start' },
      el('div', { class: 'ng-av', style: `background:hsl(${hue} 55% 42%)` }, initials),
      el('div', { style: 'flex:1;min-width:0' },
        el('div', { class: 'row sp' }, el('b', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, p.a.name), el('span', { class: 'fine', style: 'margin:0;white-space:nowrap' }, `D${p.day} · ${clockStr(p.hour)}`)),
        el('div', { class: 'fine', style: 'margin:0 0 4px' }, `${p.a.title} · ${p.district}`),
        el('div', { class: 'ng-text' }, p.text),
        el('div', { class: 'row', style: 'gap:6px;margin-top:6px;flex-wrap:wrap' },
          el('span', { class: 'tag', style: `background:${kColor};margin:0` }, kLabel),
          p.ai ? el('span', { class: 'tag', style: 'background:#2f8f5a;margin:0' }, '✨ AI') : null,
          p.about ? el('span', { class: 'tag', style: 'background:#c1389a;margin:0' }, 'about you') : null))),
    react, check);
  drawReacts(); drawCheck();
  return c;
}

function currentDistrict() { return here().district; }

export function renderGossip(root, api) {
  injectCss();
  const s = GS();
  root.append(el('div', { class: 'row sp' }, el('h3', { style: 'margin:4px 0;color:#ffb36b' }, '🗣️ NextGossip'), el('span', { class: 'tag', style: `background:${ai.available ? '#2f8f5a' : '#5c4a78'}` }, ai.available ? '✨ AI-enhanced' : 'offline')),
    el('p', { class: 'fine', style: 'margin:0 0 6px' }, 'Your neighbors post what they saw, what they heard, and what they made up. Fact-check to find out which is which.'));
  const tabs = el('div', { class: 'tabs' });
  const dist = currentDistrict();
  for (const [id, label] of [['everywhere', 'Everywhere'], ['near', `Near me · ${dist}`]]) tabs.append(el('button', { class: tab === id ? 'on' : '', onclick: () => { tab = id; api.refresh(); } }, label));
  feedBox = el('div', {});
  root.append(tabs, feedBox);
  const match = p => tab === 'everywhere' || p.district === dist;
  const list = s.posts.filter(match);
  if (!list.length) feedBox.append(el('p', { class: 'fine ng-empty' }, tab === 'near' ? `Quiet in ${dist}. Check Everywhere or wait a bit.` : 'Quiet out there. Give the neighbors a minute.'));
  for (const p of list) feedBox.append(card(p));
  for (const p of s.posts) p.read = true;
  refreshFeed = p => {
    if (!root.isConnected || !feedBox) { refreshFeed = null; return; }
    if (!match(p)) return;
    const empty = feedBox.querySelector('.ng-empty'); if (empty) empty.remove();
    p.read = true; feedBox.prepend(card(p));
  };
}

export function closeGossip() { refreshFeed = null; feedBox = null; }

function injectCss() {
  if (document.getElementById('gossip-css')) return;
  const s = document.createElement('style'); s.id = 'gossip-css';
  s.textContent = `
.ng-post{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:10px;margin:8px 0;animation:ng-in .35s ease-out}
.ng-post.about{border-color:#c1389a;box-shadow:0 0 12px rgba(193,56,154,.3)}
@keyframes ng-in{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}
.ng-av{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:13px;flex:none;color:#fff}
.ng-text{font-size:14px;line-height:1.35}
.ng-react{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.ng-r{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);border-radius:99px;padding:3px 10px;font-size:12px;color:inherit}
.ng-r.on{background:rgba(255,179,107,.25);border-color:#ffb36b}
.ng-fc{margin-left:auto}
.ng-check{font-size:12px;margin-top:6px}`;
  document.head.append(s);
}
