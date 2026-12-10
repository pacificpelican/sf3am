// SF3AM Store: lists every phone app with Download / Delete. A deleted app is only hidden from the home screen (its data is kept)
// until it is downloaded again. Apps you "find" (Cracker, Bloopy) show up here once found, tagged SIDELOADED. Over time an AI
// developer publishes small generated apps (games, chat, lifestyle toys) that appear here as downloads (see genapps.js).
// State: G.state.flags.store = { own: {id: bool}, ai: [concept], lastGen: day, data: {id: appData} }. Catalog: data/appstore.json.
import { G, bus, el } from '../core.js';
import { ai } from '../ai.js';
import { registerApp, unregisterApp, getApp, openApp, setInstalledGate } from '../phoneshell.js';
import { toast } from '../ui.js';
import { renderGenApp } from './genapps.js';

const CATS = ['game', 'chat', 'oracle'];
const CAT_LABEL = { game: 'Games', chat: 'Chat', oracle: 'Lifestyle' };
const CAT_ICON = { game: '🎮', chat: '💬', oracle: '✨' };
const COLORS = ['#4a6a8a', '#a33a2f', '#2f8f5a', '#6a3f8f', '#c98a2a', '#1f6fb5', '#b5367a', '#14503a'];
export const MAX_AI = 9, GAP_DAYS = 3, ROTATE_DAYS = 7;

const st = () => { const s = (G.state.flags.store ||= {}); s.own ||= {}; s.ai ||= []; return s; };
const catalog = () => G.data.appstore?.catalog || [];
const def = id => catalog().find(d => d.id === id);
const aiApp = id => st().ai.find(a => a.id === id);

export function isInstalled(id) {
  const o = st().own[id];
  if (id.startsWith('ai_')) return !!aiApp(id) && o === true;
  const d = def(id);
  if (!d) return true;
  if (d.found && !G.state.flags[d.found]) return false;
  if (d.core) return true;
  return o !== undefined ? o : d.start !== 'available';
}

export function install(id) {
  if (isInstalled(id)) return;
  st().own[id] = true;
  bus.emit('store:install', id);
}

export function remove(id) {
  if (def(id)?.core || !isInstalled(id)) return false;
  st().own[id] = false;
  bus.emit('store:remove', id);
  return true;
}

function ensureRegistered(c) {
  if (getApp(c.id)) return;
  registerApp({ id: c.id, name: c.name, icon: c.icon, color: c.color, render: (root, api) => { const cur = aiApp(c.id); if (cur) renderGenApp(cur, root, api); } });
}
const syncAi = () => st().ai.forEach(ensureRegistered);

function entries() {
  syncAi();
  const out = [];
  for (const d of catalog()) {
    const app = getApp(d.id);
    if (!app || (d.found && !G.state.flags[d.found])) continue;
    out.push({ id: d.id, app, desc: d.desc, category: d.category, core: !!d.core, tags: d.found ? ['SIDELOADED'] : [] });
  }
  for (const c of st().ai) out.push({ id: c.id, app: getApp(c.id), desc: c.tagline, category: CAT_LABEL[c.category], core: false, tags: ['SUBSCRIPTION'] });
  return out;
}

/** Store listings that are not installed yet: [{id, name, category, desc}]. */
export const available = () => entries().filter(e => e.app && !isInstalled(e.id)).map(e => ({ id: e.id, name: e.app.name, category: e.category, desc: e.desc || '' }));

// ------------------------------------------------------------------ store app
let tab = 'all';

export function renderStore(root, api) {
  const bar = el('div', { class: 'tabs' }), list = el('div', {}), head = el('p', { class: 'fine', style: 'margin:0 0 6px' });
  const draw = () => {
    const all = entries(), have = all.filter(e => isInstalled(e.id));
    const shown = all.filter(e => tab === 'all' || (tab === 'on') === isInstalled(e.id));
    head.textContent = `${have.length} installed · ${all.length - have.length} available to download`;
    [...bar.children].forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    list.innerHTML = '';
    for (const e of shown) list.append(card(e));
    if (!shown.length) list.append(el('p', { class: 'fine', style: 'text-align:center;margin:24px 0' }, tab === 'on' ? 'Nothing installed.' : 'Everything is downloaded.'));
  };
  const card = e => {
    const on = isInstalled(e.id), a = e.app;
    const tags = [...e.tags, e.core ? 'BUILT-IN' : null, !on && e.tags.includes('SUBSCRIPTION') ? 'NEW' : null].filter(Boolean);
    const act = el('div', { class: 'row', style: 'gap:4px;margin-top:6px' });
    if (on) {
      act.append(el('button', { class: 'btn small', onclick: () => openApp(e.id) }, 'Open'));
      if (!e.core) act.append(el('button', { class: 'btn small danger', onclick: () => { if (remove(e.id)) { toast(`🗑 ${a.name} deleted. Download it again any time.`); draw(); } } }, 'Delete'));
    } else {
      const dl = el('button', { class: 'btn small primary', onclick: () => {
        dl.disabled = true; dl.textContent = 'Downloading…';
        setTimeout(() => { install(e.id); toast(`⬇ ${a.name} downloaded.`); if (root.isConnected) draw(); }, 700);
      } }, 'Download');
      act.append(dl);
    }
    return el('div', { style: 'display:flex;gap:10px;padding:8px;margin:6px 0;border-radius:12px;background:rgba(255,255,255,.07)' },
      el('span', { style: `flex:none;width:46px;height:46px;border-radius:13px;display:grid;place-items:center;font-size:22px;background:${a.color || '#7a2f8f'};${a.iconStyle || ''}` }, a.icon || '📱'),
      el('div', { style: 'flex:1;min-width:0' },
        el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;align-items:center' }, el('b', {}, a.name),
          ...tags.map(t => el('span', { style: `font-size:9px;font-weight:800;padding:1px 6px;border-radius:99px;background:${t === 'NEW' ? 'var(--orange)' : 'rgba(255,255,255,.18)'};color:${t === 'NEW' ? '#1b1033' : 'inherit'}` }, t))),
        el('div', { class: 'fine', style: 'margin:2px 0 0' }, `${e.category} · ${e.desc || ''}`), act));
  };
  for (const [k, label] of [['all', 'All'], ['on', 'Installed'], ['off', 'Not installed']]) bar.append(el('button', { 'data-t': k, onclick: () => { tab = k; draw(); } }, label));
  root.append(el('h3', { style: 'margin:4px 0;color:var(--amber)' }, '🛍 SF3AM Store'), head, bar, list);
  draw();
}

// ------------------------------------------------------------------ the AI developer
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const clip = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);

function firstEmoji(s, category) {
  const str = String(s || '');
  const g = typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter().segment(str)][0]?.segment : Array.from(str)[0];
  return g && /[^\x00-\x7f]/.test(g) ? g : CAT_ICON[category];
}

/** Turns AI/seed JSON into a store concept; null when it is unusable or a duplicate. */
function sanitize(j, category, by) {
  const name = clip(j.name, 22);
  if (!name || !slug(name)) return null;
  const id = 'ai_' + slug(name);
  const taken = new Set([...st().ai.map(a => a.name.toLowerCase()), ...catalog().map(d => getApp(d.id)?.name?.toLowerCase())]);
  if (aiApp(id) || taken.has(name.toLowerCase())) return null;
  const color = /^#[0-9a-f]{6}$/i.test(j.color || '') ? j.color : COLORS[Math.floor(Math.random() * COLORS.length)];
  const tagline = clip(j.tagline, 60) || CAT_LABEL[category];
  const lines = (Array.isArray(j.lines) ? j.lines : []).map(l => clip(l, 120)).filter(Boolean).slice(0, 4);
  return { id, name, icon: firstEmoji(j.icon, category), color, category, tagline, premise: clip(j.premise, 260) || tagline, persona: clip(j.persona, 260) || tagline, lines, by, day: G.clock.day };
}

async function fromAI(category) {
  const kind = {
    game: 'a tiny text-adventure game (fill "premise" with its setup)',
    chat: 'a chat companion (fill "persona" with who they are)',
    oracle: 'a one-tap generator toy (fill "premise" with what it generates each tap)',
  }[category];
  const names = st().ai.map(a => a.name).join(', ') || 'none';
  const res = await ai.chat({
    system: `You are an indie app developer in San Francisco at 3 AM. Invent one new phone app. Reply ONLY with JSON: {"name":"max 22 chars","icon":"one emoji","tagline":"max 50 chars","premise":"","persona":"","lines":["three short in-character lines"]}. Keep it funny and original. ${ai.tone}`,
    messages: [{ role: 'user', content: `Invent ${kind}. Do not repeat these existing apps: ${names}.` }],
    json: true, max_tokens: 320, timeout: 15000,
  });
  const j = res && ai.parseJSON(res.text);
  return j ? sanitize(j, category, 'ai') : null;
}

function fromSeed(category) {
  const seeds = (G.data.appstore?.seeds || []).slice().sort(() => Math.random() - 0.5);
  seeds.sort((a, b) => (b.category === category) - (a.category === category));
  for (const s of seeds) { const c = sanitize(s, CATS.includes(s.category) ? s.category : 'oracle', 'seed'); if (c) return c; }
  return null;
}

let developing = false;
/** Publishes one new generated app: every 3 days up to MAX_AI, then weekly rotating out the oldest generated app. */
export async function develop(force = false) {
  const s = st();
  const full = s.ai.length >= MAX_AI;
  const gap = full ? ROTATE_DAYS : GAP_DAYS;
  if (developing || (!force && G.clock.day - (s.lastGen || 0) < gap)) return null;
  developing = true;
  try {
    const pool = full ? s.ai.slice(1) : s.ai;
    const count = c => pool.filter(a => a.category === c).length;
    const category = CATS.slice().sort((a, b) => count(a) - count(b))[0];
    const concept = (await fromAI(category)) || fromSeed(category);
    if (!concept) return null;
    const cur = st();
    let retired = null;
    if (cur.ai.length >= MAX_AI) {
      retired = cur.ai.shift();
      delete cur.own[retired.id];
      if (cur.data) delete cur.data[retired.id];
      unregisterApp(retired.id);
    }
    cur.ai.push(concept); cur.lastGen = G.clock.day;
    ensureRegistered(concept);
    toast(`🛍 New in the SF3AM Store: ${concept.name}`);
    bus.emit('news', { title: `New app: ${concept.name}`, body: `${concept.tagline}. Now in the SF3AM Store subscription rotation.`, silent: true });
    G.log?.({ icon: '🛍', cat: 'tech', text: retired ? `${concept.name} rotated in (${retired.name} left the SF3AM Store)` : `${concept.name} joined the SF3AM Store subscription rotation` });
    return concept;
  } finally { developing = false; }
}

export function initStore() {
  setInstalledGate(isInstalled);
  registerApp({ id: 'appstore', name: 'SF3AM Store', icon: '🛍', color: '#e0457b', render: renderStore });
  bus.on('newday', () => { develop(); });
  bus.on('state:loaded', syncAi);
  bus.on('game:start', syncAi);
  bus.on('phone:open', syncAi);
}
