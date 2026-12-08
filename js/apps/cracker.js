// Cracker app: floating hex codes over NPC heads, profile lookup, and listening in on their text messages.
import * as THREE from 'three';
import { G, el, esc, money, hashStr, RNG, bus } from '../core.js';
import { ai } from '../ai.js';
import { openPhone } from '../phoneshell.js';
import { isInstalled } from './appstore.js';

let layer = null, pool = [], cands = [], candT = 0, view = { mode: 'home', id: null };
const _v = new THREE.Vector3();
const cracked = () => !!G.state.flags.crackerOwned && isInstalled('cracker');
export const isOn = () => cracked() && !!G.state.flags.cracker_on;

export function setOn(v) {
  G.state.flags.cracker_on = !!v;
  if (layer) layer.classList.toggle('hidden', !v);
  if (!v) for (const l of pool) l.style.display = 'none';
}

export function initCracker() {
  layer = document.createElement('div'); layer.id = 'cracker-layer';
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9;overflow:hidden';
  document.body.append(layer);
  layer.classList.toggle('hidden', !isOn());
  bus.on('phone:close', () => { view = { mode: 'home', id: null }; });
  bus.on('interior:enter', clearLabels);
  bus.on('interior:exit', clearLabels);
  bus.on('state:loaded', clearLabels);
  bus.on('game:start', clearLabels);
}

function clearLabels() {
  cands.length = 0;
  candT = 0;
  for (const label of pool) label.style.display = 'none';
  if (layer) layer.style.display = 'none';
}

const npcsList = () => G.mods.npcs?.list || [];
const findNpc = id => npcsList().find(n => n.id === id) || G.mods.npcs?.byId?.(id) || null;
export function lookup(code) {
  const c = String(code || '').trim().replace(/^(#|0x)/i, '').toUpperCase();
  if (!c) return null;
  return G.mods.npcs?.byHex?.(c) || npcsList().find(n => String(n.hex).toUpperCase() === c) || null;
}

function getLabel(i) {
  let l = pool[i];
  if (!l) {
    l = document.createElement('button'); l.className = 'hexcode'; l.type = 'button'; l.style.left = '0'; l.style.top = '0'; l.style.display = 'none';
    l.addEventListener('click', e => { e.stopPropagation(); const n = findNpc(l.dataset.id); if (n) openProfile(n); });
    layer.append(l); pool[i] = l;
  }
  return l;
}

/** per-frame label projection (candidate list refreshed ~3x/second) */
export function updateCracker(dt) {
  if (!layer) return;
  if (!isOn() || G.mode === 'inside' || G.paused) { if (layer.firstChild && layer.style.display !== 'none') layer.style.display = 'none'; return; }
  layer.style.display = '';
  const P = G.player.pos;
  candT -= dt;
  if (candT <= 0) {
    candT = 0.3; cands.length = 0;
    for (const n of npcsList()) {
      const o = n.obj; if (!o || !o.parent || o.visible === false) continue;
      const dx = o.position.x - P.x, dz = o.position.z - P.z, d2 = dx * dx + dz * dz;
      if (d2 > 38 * 38) continue;
      cands.push({ n, d2 });
    }
    cands.sort((a, b) => a.d2 - b.d2);
    if (cands.length > 16) cands.length = 16;
  }
  const cam = G.camera, W = innerWidth, H = innerHeight;
  let used = 0;
  for (let i = 0; i < cands.length; i++) {
    const { n, d2 } = cands[i], o = n?.obj;
    if (!o?.parent || o.visible === false || n.spawned === false) continue;
    const hgt = (o.userData && (o.userData.height || (o.userData.dims && o.userData.dims.h))) || 1.75;
    _v.set(o.position.x, o.position.y + hgt + 0.35, o.position.z).project(cam);
    if (_v.z > 1 || _v.z < -1 || Math.abs(_v.x) > 1.1 || Math.abs(_v.y) > 1.1) continue;
    const l = getLabel(used++);
    if (l.dataset.id !== String(n.id)) { l.dataset.id = n.id; l.textContent = String(n.hex || '????').toUpperCase(); }
    l.style.display = '';
    l.style.transform = `translate(${((_v.x * 0.5 + 0.5) * W).toFixed(1)}px,${((-_v.y * 0.5 + 0.5) * H).toFixed(1)}px) translate(-50%,-50%)`;
    l.style.opacity = String(Math.max(0.25, 1 - d2 / (38 * 38)).toFixed(2));
  }
  for (let i = used; i < pool.length; i++) if (pool[i].style.display !== 'none') pool[i].style.display = 'none';
}

export function openProfile(npc) {
  view = { mode: 'profile', id: npc.id };
  const r = (G.state.flags.cracker_recent ||= []);
  const k = r.findIndex(x => x.id === npc.id); if (k >= 0) r.splice(k, 1);
  r.unshift({ id: npc.id, hex: npc.hex, name: npc.profile?.fullName || npc.name }); if (r.length > 8) r.length = 8;
  bus.emit('cracker:profile', npc);
  openPhone('cracker');
}

// ------------------------------------------------------------------ fallback text threads (used when npcs.getTexts is missing)
const OTHERS = ['Mina Lopez', 'Big Lou', 'Priya N.', 'Jonah B.', 'Ines R.', 'Cousin Theo', 'Dr. Aoki', 'Rosa Marchetti'];
const T_LINES = [
  n => `hey, still on for after ${n.profile?.occupation ? 'work at ' + (n.profile.employer || 'the shop') : 'work'}?`,
  () => 'yep. fog is insane today though',
  n => `i know right. i'm in ${n.profile?.address ? 'my place on ' + String(n.profile.address).replace(/^\d+\s*/, '') : 'the Haight'} watching it roll in`,
  () => 'did you see the light-blue lights near the Marina? someone was racing again',
  () => 'lol of course. SF at 3am is something else',
  n => `anyway i'm ${n.profile?.mood ? String(n.profile.mood).toLowerCase() : 'fine'}. bringing coffee`,
  () => 'ok 🙏 see you soon',
  () => 'ttyl 🚋',
];
function fallbackTexts(npc, more) {
  const seed = hashStr(String(npc.id || npc.name) + (more || 0)), rn = new RNG(seed), other = OTHERS[seed % OTHERS.length];
  const me = npc.profile?.fullName || npc.name || 'Someone', out = [];
  const start = more ? rn.int(0, 2) : 0, len = more ? 3 : 6;
  for (let i = 0; i < len; i++) { const fromMe = (i + start) % 2 === 0; out.push({ from: fromMe ? me : other, to: fromMe ? other : me, text: T_LINES[(i + start) % T_LINES.length](npc) }); }
  return out;
}
async function loadTexts(npc, more) {
  const N = G.mods.npcs;
  try {
    if (more) { await N?.nextTexts?.(npc); }
    const t = await N?.getTexts?.(npc);
    if (Array.isArray(t) && t.length) return t;
  } catch (e) { console.warn('[cracker] getTexts failed', e); }
  return fallbackTexts(npc, more);
}

// ------------------------------------------------------------------ app UI
const FIELDS = [['fullName', 'Name'], ['age', 'Age'], ['occupation', 'Job'], ['employer', 'Employer'], ['address', 'Address'], ['phone', 'Phone'], ['email', 'Email'], ['mood', 'Mood'],
  ['relationship', 'Relationship'], ['relationshipStatus', 'Relationship'], ['interests', 'Interests'], ['vehicle', 'Vehicle'], ['bankBalance', 'Bank balance'], ['lastSeen', 'Last seen'], ['secret', 'Secret']];

function aiBadge() { const on = ai.available && !!G.mods.npcs?.getTexts; return el('span', { class: 'tag', style: `background:${on ? '#2f8f5a' : '#5c4a78'}` }, on ? '✨ AI-enhanced' : 'offline mode'); }

export function renderCracker(root, api) {
  if (view.mode === 'profile') {
    const n = findNpc(view.id);
    if (n) return renderProfile(root, api, n);
    view = { mode: 'home', id: null };
  }
  if (view.mode === 'texts') { const n = findNpc(view.id); if (n) return renderTexts(root, api, n); view = { mode: 'home', id: null }; }
  api.setBack(null);
  const on = isOn();
  root.append(
    el('div', { class: 'row sp' }, el('h3', { style: 'margin:4px 0;color:var(--lime);font-family:Consolas,monospace' }, '#CRACKER'), aiBadge()),
    el('div', { class: 'card', style: 'border-color:var(--lime)' },
      el('div', { class: 'row sp' },
        el('div', {}, el('b', {}, 'Scanner'), el('div', { class: 'fine', style: 'margin:2px 0 0' }, on ? 'ON · tap a hex code above a person' : 'OFF · tap to reveal hex codes nearby')),
        el('button', { class: 'btn small ' + (on ? 'primary' : ''), style: 'min-width:70px', onclick: () => { setOn(!on); api.refresh(); } }, on ? 'ON' : 'OFF'))));
  const inp = el('input', { placeholder: 'Enter code, e.g. A3F9', maxlength: 8, style: 'flex:1;font-family:Consolas,monospace;text-transform:uppercase' });
  const msg = el('div', { class: 'fine', style: 'min-height:16px' });
  const go = () => {
    const n = lookup(inp.value);
    if (!n) { msg.textContent = inp.value.trim() ? `No match for “${inp.value.trim().toUpperCase()}”. Codes are 4 hex characters.` : 'Type a code first.'; return; }
    openProfile(n);
  };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') go(); });
  root.append(el('div', { class: 'card' }, el('b', {}, 'Manual lookup'), el('div', { class: 'row', style: 'margin-top:6px' }, inp, el('button', { class: 'btn small primary', onclick: go }, 'Look up')), msg));
  const near = [...npcsList()].filter(n => n.obj && n.obj.parent).map(n => ({ n, d: Math.hypot(n.obj.position.x - G.player.pos.x, n.obj.position.z - G.player.pos.z) })).sort((a, b) => a.d - b.d).slice(0, 6);
  const recent = G.state.flags.cracker_recent || [];
  if (recent.length) {
    root.append(el('h4', { style: 'margin:10px 0 2px;color:var(--amber)' }, 'Recent'));
    for (const r of recent) root.append(el('button', { class: 'btn small', style: 'display:flex;width:100%;justify-content:space-between;margin:3px 0', onclick: () => { const n = findNpc(r.id); if (n) openProfile(n); else msg.textContent = 'That person is out of range.'; } }, el('span', {}, r.name || r.hex), el('code', { style: 'color:var(--lime)' }, String(r.hex || '').toUpperCase())));
  }
  root.append(el('h4', { style: 'margin:10px 0 2px;color:var(--amber)' }, 'Nearby'));
  if (!near.length) root.append(el('p', { class: 'fine' }, G.mods.npcs ? 'No one in range right now.' : 'No signal: the people module is offline.'));
  for (const { n, d } of near) root.append(el('button', { class: 'btn small', style: 'display:flex;width:100%;justify-content:space-between;margin:3px 0', onclick: () => openProfile(n) }, el('span', {}, n.profile?.fullName || n.name || 'Unknown'), el('span', {}, el('code', { style: 'color:var(--lime)' }, String(n.hex || '').toUpperCase()), ` · ${Math.round(d)} m`)));
}

function fmtVal(k, v) {
  if (Array.isArray(v)) return v.join(', ');
  if (k === 'bankBalance' && typeof v === 'number') return money(v);
  if (typeof v === 'object' && v) return Object.values(v).join(' · ');
  return String(v);
}

function renderProfile(root, api, n) {
  api.setBack(() => { view = { mode: 'home', id: null }; api.refresh(); });
  const pr = n.profile || {};
  root.append(el('div', { class: 'row sp' }, el('b', { style: 'font-size:17px' }, pr.fullName || n.name || 'Unknown'), el('code', { style: 'color:var(--lime);border:1px solid var(--lime);border-radius:6px;padding:1px 8px' }, String(n.hex || '????').toUpperCase())));
  root.append(el('div', { class: 'fine', style: 'margin:0 0 6px' }, [n.title, n.state && `currently ${n.state}`].filter(Boolean).join(' · ')));
  const rows = [], used = new Set();
  for (const [k, label] of FIELDS) {
    if (pr[k] == null || used.has(label)) continue; used.add(label);
    rows.push([label, fmtVal(k, pr[k]), k]);
  }
  for (const k of Object.keys(pr)) if (!FIELDS.some(f => f[0] === k) && pr[k] != null && typeof pr[k] !== 'function') rows.push([k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()), fmtVal(k, pr[k]), k]);
  if (n.personality?.traits) rows.push(['Traits', fmtVal('t', n.personality.traits), 't']);
  if (!rows.length) rows.push(['Profile', 'No records found.', 'x']);
  const tbl = el('table', { class: 'kv' });
  for (const [label, val, k] of rows) {
    const secret = k === 'secret';
    tbl.append(el('tr', {}, el('td', { style: 'opacity:.75;white-space:nowrap;vertical-align:top' }, label),
      el('td', { style: secret ? 'color:var(--amber);text-align:right' : 'text-align:right;word-break:break-word' }, k === 'phone' ? el('a', { href: '#', style: 'color:var(--lime)', onclick: e => { e.preventDefault(); view = { mode: 'texts', id: n.id }; api.refresh(); } }, '📞 ' + val) : val)));
  }
  root.append(tbl);
  root.append(el('button', { class: 'btn primary', onclick: () => { view = { mode: 'texts', id: n.id }; api.refresh(); } }, '💬 Listen in on their texts'));
  root.append(el('p', { class: 'fine' }, 'Everything here is fictional game data.'));
}

function bubbles(box, msgs, npc) {
  box.innerHTML = '';
  const left = msgs[0] ? msgs[0].from : '';
  let last = null;
  for (const m of msgs) {
    if (m.from !== last) { box.append(el('div', { class: 'fine', style: `margin:6px 4px 0;text-align:${m.from === left ? 'left' : 'right'}` }, m.from)); last = m.from; }
    box.append(el('div', { class: 'msg ' + (m.from === left ? 'l' : 'r') }, m.text, m.ai ? el('span', { class: 'ai-tag', title: 'AI-generated' }, 'AI') : null));
  }
}

function renderTexts(root, api, n) {
  api.setBack(() => { view = { mode: 'profile', id: n.id }; api.refresh(); });
  const pr = n.profile || {};
  root.append(el('div', { class: 'row sp' }, el('b', {}, `💬 ${pr.fullName || n.name}`), aiBadge()), el('div', { class: 'fine', style: 'margin:0 0 4px' }, 'Intercepted conversation · live'));
  const box = el('div', { style: 'padding-bottom:6px' }, el('div', { class: 'fine' }, 'Connecting…'));
  const btn = el('button', { class: 'btn small primary', onclick: async () => { btn.disabled = true; btn.textContent = 'Listening…'; const t = await loadTexts(n, true); bubbles(box, t, n); btn.disabled = false; btn.textContent = '↻ Listen for more'; box.scrollIntoView({ block: 'end' }); } }, '↻ Listen for more');
  root.append(box, btn);
  loadTexts(n, false).then(t => { if (box.isConnected) bubbles(box, t, n); });
}
