// Messages app: contacts (NPCs who swapped numbers + system senders), per-contact chat threads,
// replies and unprompted texts. Layout: contact header + input at the top, newest message right below it, older ones float downward.
import { G, bus, el, clockStr, clamp } from '../core.js';
import { toast, confirmModal } from '../ui.js';


const MAX_CONTACTS = 15, MAX_THREAD = 120, PAGE = 25;
const SYS_PREFIX = 'sys:';

const S = () => {
  const f = G.state.flags;
  const m = f.messages || (f.messages = { contacts: {}, blocked: {} });
  m.contacts ||= {}; m.blocked ||= {};
  return m;
};
const npcs = () => G.mods.npcs;
let view = { mode: 'list' };          // or {mode:'thread', id}
let live = null;                      // handles of the open thread view: {id, drawStream, rowEl}
let phoneApi = null;
let incomingT = 90;                   // seconds until the next unprompted text
const pending = new Set();            // contact ids with a reply on the way

// ------------------------------------------------------------------------------------------------ store
const now = () => ({ day: G.clock.day, hour: G.clock.hour });
export const contactList = () => Object.values(S().contacts);
export const isContact = (id) => !!S().contacts[id];
export const isBlocked = (id) => !!S().blocked[id];
export function canOfferContact(id) {
  return !isContact(id) && !isBlocked(id) && contactList().filter(c => !c.sys).length < MAX_CONTACTS;
}
export function unreadCount() { return contactList().reduce((a, c) => a + (c.muted ? 0 : c.unread || 0), 0); }

function addMsg(c, msg) {
  c.thread.push({ ...msg, ...now() });
  if (c.thread.length > MAX_THREAD) c.thread.splice(0, c.thread.length - MAX_THREAD);
  c.last = { day: G.clock.day, hour: G.clock.hour, t: Date.now() };
}

/** addContact(info, {greet}) -> contact. `info` comes from npcs.contactInfo(n). */
export function addContact(info, o = {}) {
  if (!info || !info.id || isBlocked(info.id)) return null;
  const st = S();
  if (st.contacts[info.id]) return st.contacts[info.id];
  if (contactList().filter(c => !c.sys).length >= MAX_CONTACTS) { toast('Your contacts list is full.'); return null; }
  const c = { id: info.id, name: info.name, title: info.title, info, muted: false, unread: 0, thread: [], last: { day: G.clock.day, hour: G.clock.hour, t: Date.now() } };
  st.contacts[info.id] = c;
  toast(`📱 ${info.name} saved to your contacts`);
  bus.emit('log', { icon: '📇', cat: 'people', text: `Saved ${info.name}'s number` });
  G.audio?.sfx?.('pop');
  if (o.greet) setTimeout(() => deliver(c, { text: o.greetText || pickLine([`hey it's ${info.name.split(' ')[0]}, saving your number :)`, `${info.name.split(' ')[0]} here. now you have my number, use it`, 'got you in my phone. text me!']), ai: false }), 4000 + Math.random() * 4000);
  return c;
}

/** Messages from the game itself (City Hall, the News desk...). pushMessage({from,text}) keeps the old API. */
export function pushMessage(m) {
  const id = SYS_PREFIX + (m.from || 'SF City Hall');
  const st = S();
  const c = st.contacts[id] || (st.contacts[id] = { id, name: m.from || 'SF City Hall', title: 'Official', sys: true, muted: false, unread: 0, thread: [], last: { day: G.clock.day, hour: G.clock.hour, t: Date.now() } });
  deliver(c, { text: m.text || '', ai: false }, m.toast === false);
}

const pickLine = (a) => a[Math.floor(Math.random() * a.length)];

/** Lets other apps (Sendro) put a line in an existing contact's thread. o: {me, ai, silent}. Returns false when there is no such contact. */
export function postToContact(id, text, o = {}) {
  const c = S().contacts[id];
  if (!c || c.blocked || !text) return false;
  if (o.me) { addMsg(c, { me: true, text, ai: false }); if (live && live.id === id) live.drawStream(); return true; }
  deliver(c, { text, ai: !!o.ai }, !!o.silent);
  return true;
}

/** Sends a text from the player to a contact (used by the Helper agent); the contact answers like a typed message. */
export function sendText(id, text) {
  const c = S().contacts[id];
  text = String(text || '').trim().slice(0, 160);
  if (!c || c.sys || c.blocked || !text) return false;
  addMsg(c, { me: true, text, ai: false });
  if (live && live.id === id) live.drawStream();
  reply(c, text);
  return true;
}

function deliver(c, msg, silent) {
  if (!S().contacts[c.id] || c.blocked) return;
  addMsg(c, { me: false, text: msg.text, ai: !!msg.ai });
  const open = live && live.id === c.id && isPhoneOnMessages();
  if (open) { live.drawStream(); c.unread = 0; }
  else c.unread = (c.unread || 0) + 1;
  if (!c.muted && !silent && !open) {
    const snip = msg.text.length > 46 ? msg.text.slice(0, 44) + '…' : msg.text;
    toast(`💬 ${c.name}: ${snip}`);
    G.audio?.sfx?.('ui');
  }
  if (!open && view.mode === 'list' && isPhoneOnMessages() && phoneApi) phoneApi.refresh();
}
const isPhoneOnMessages = () => !!document.querySelector('#phone-screen .msgs-root') && !document.getElementById('phone-root').classList.contains('hidden');

// ------------------------------------------------------------------------------------------------ starting contacts / lifecycle
export function init() {
  bus.on('game:start', ({ cont }) => {
    migrateLegacy();
    if (!cont) seedNewGame();
    incomingT = 60 + Math.random() * 60;
  });
  bus.on('state:loaded', () => { migrateLegacy(); live = null; view = { mode: 'list' }; });
}

function migrateLegacy() {
  const old = G.state.flags.apps_messages;
  if (!Array.isArray(old)) return;
  for (const m of old.slice().reverse()) pushMessage({ from: m.from === 'SF3AM' ? 'SF City Hall' : m.from, text: m.text, toast: false });
  delete G.state.flags.apps_messages;
}

function seedNewGame() {
  const st = S();
  const w = G.data.news?.welcome || { from: 'SF City Hall', text: 'Welcome to San Francisco!' };
  if (!Object.values(st.contacts).some(c => c.welcome)) {
    pushMessage({ from: w.from, text: w.text, toast: false });
    const c = st.contacts[SYS_PREFIX + w.from]; if (c) c.welcome = true;
    setTimeout(() => toast('💬 New message: ' + w.from), 3500);
  }
  // prime the pump: two friendly neighbors already have your number
  const N = npcs();
  const seeds = [
    ['cass_mulroney', 'morning, neighbor! cass from the coffee cart. first one is always on the house if you say the magic word. (the word is "oat")'],
    ['mr_abernathy', 'Abernathy. The new tenant, yes? Mind the third step. It complains. That is all.'],
  ];
  seeds.forEach(([id, text], i) => {
    const n = N && N.byId && N.byId(id); if (!n || !N.contactInfo || st.contacts[id] || isBlocked(id)) return;
    const info = N.contactInfo(n);
    const c = { id, name: info.name, title: info.title, info, muted: false, unread: 0, thread: [], last: { day: 1, hour: G.clock.hour, t: Date.now() } };
    st.contacts[id] = c;
    addMsg(c, { me: false, text, ai: false });
    c.unread = i === 0 ? 1 : 0;
  });
}

// ------------------------------------------------------------------------------------------------ per-frame
export function update(dt) {
  if (!G.started || G.paused) return;
  incomingT -= dt;
  if (incomingT > 0) return;
  incomingT = 75 + Math.random() * 110;
  if (G.mods.races?.isRacing?.() || G.mode === 'inside' && G.interior?.name === 'Foundation Nightclub') return;
  const pool = contactList().filter(c => !c.sys && !c.blocked && !pending.has(c.id) && c.info);
  if (!pool.length) return;
  const c = pool[Math.floor(Math.random() * pool.length)];
  const N = npcs();
  if (!N || !N.textOpener) return;
  pending.add(c.id);
  N.textOpener(c.info).then(r => { if (r && r.text) deliver(c, r); }).catch(() => {}).finally(() => pending.delete(c.id));
}

// ------------------------------------------------------------------------------------------------ UI
export function renderMessages(root, api) {
  phoneApi = api;
  root.append(el('div', { class: 'msgs-root' }));
  const host = root.lastChild;
  if (view.mode === 'thread' && S().contacts[view.id]) drawThread(host, api, S().contacts[view.id]);
  else { view = { mode: 'list' }; drawList(host, api); }
}

const when = (m) => m ? `D${m.day} ${clockStr(m.hour)}` : '';
const initial = (c) => (c.name || '?').replace(/^(Mr\.|Ms\.|Mrs\.|Officer|Dr\.)\s+/, '')[0].toUpperCase();

function drawList(host, api) {
  host.innerHTML = '';
  host.append(el('h3', { style: 'margin:4px 0 8px;color:var(--amber)' }, '💬 Messages'));
  const all = contactList().filter(c => !c.blocked).sort((a, b) => (b.last?.t || 0) - (a.last?.t || 0));
  if (!all.length) host.append(el('p', { class: 'fine' }, 'No conversations yet. Chat with someone for a while — they might offer to swap numbers.'));
  for (const c of all) {
    const m = c.thread[c.thread.length - 1];
    const snip = m ? (m.me ? 'You: ' : '') + m.text : 'No messages yet';
    host.append(el('button', { class: 'contact-row', onclick: () => { view = { mode: 'thread', id: c.id }; api.refresh(); } },
      el('span', { class: 'avatar' + (c.sys ? ' sys' : '') }, c.sys ? '🏛' : initial(c)),
      el('span', { class: 'ct-main' }, el('span', { class: 'row sp', style: 'gap:6px' }, el('b', {}, c.name + (c.muted ? ' 🔕' : '')), el('span', { class: 'fine', style: 'margin:0' }, when(c.last))),
        el('span', { class: 'ct-snip' }, snip)),
      c.unread && !c.muted ? el('span', { class: 'ct-badge' }, String(c.unread)) : (c.unread ? el('span', { class: 'ct-dot' }) : null)));
  }
  const blocked = contactList().filter(c => c.blocked);
  if (blocked.length) {
    host.append(el('h4', { style: 'margin:14px 0 4px;color:#b9b9c2;font-size:12px' }, `Blocked (${blocked.length})`));
    for (const c of blocked) host.append(el('div', { class: 'row sp card', style: 'padding:6px 10px' }, el('span', {}, c.name), el('button', { class: 'btn small', onclick: () => { c.blocked = false; delete S().blocked[c.id]; api.refresh(); } }, 'Unblock')));
  }
}

function drawThread(host, api, c) {
  host.innerHTML = '';
  api.setBack(() => { view = { mode: 'list' }; live = null; api.refresh(); });
  c.unread = 0;
  const sys = !!c.sys;
  // header + controls
  const bell = el('button', { class: 'btn small', title: 'Mute notifications', onclick: () => { c.muted = !c.muted; bell.textContent = c.muted ? '🔕 Unmute' : '🔔 Mute'; toast(c.muted ? `${c.name} muted` : `${c.name} unmuted`); } }, c.muted ? '🔕 Unmute' : '🔔 Mute');
  const ctrls = el('div', { class: 'row', style: 'gap:4px;flex-wrap:wrap;margin:6px 0' }, bell);
  if (!sys) {
    ctrls.append(
      el('button', { class: 'btn small', onclick: () => confirmModal('Delete contact?', `Remove ${c.name} and this conversation? They may offer to swap numbers again later.`, () => { delete S().contacts[c.id]; view = { mode: 'list' }; live = null; api.refresh(); }, 'Delete', true) }, '🗑 Delete'),
      el('button', { class: 'btn small', onclick: () => confirmModal('Block contact?', `Block ${c.name}? They won't be able to text you and won't offer their number again. You can unblock them from the Messages list.`, () => { c.blocked = true; S().blocked[c.id] = true; view = { mode: 'list' }; live = null; api.refresh(); }, 'Block', true) }, '🚫 Block'));
  }
  host.append(el('div', { class: 'row', style: 'gap:10px;align-items:center' }, el('span', { class: 'avatar' + (sys ? ' sys' : '') }, sys ? '🏛' : initial(c)), el('div', {}, el('b', {}, c.name), el('div', { class: 'fine', style: 'margin:0' }, c.title))), ctrls);

  // input at the top
  const typing = el('div', { class: 'fine msgs-typing hidden' }, `${c.name.split(' ')[0]} is typing…`);
  const inp = el('input', { placeholder: sys ? 'This sender doesn’t accept replies' : 'Message…', maxlength: 160, disabled: sys || null });
  const send = () => {
    const text = inp.value.trim(); if (!text || sys) return;
    inp.value = '';
    addMsg(c, { me: true, text, ai: false });
    drawStream();
    inp.focus({ preventScroll: true });
    reply(c, text);
  };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') send(); });
  host.append(el('div', { class: 'free', style: 'margin:6px 0' }, inp, el('button', { class: 'btn small', disabled: sys || null, onclick: send }, 'Send')), typing);

  // newest-first stream
  const stream = el('div', { class: 'msgs-stream' });
  host.append(stream);
  let shown = PAGE;
  function drawStream() {
    stream.innerHTML = '';
    const th = c.thread;
    const lo = Math.max(0, th.length - shown);
    for (let i = th.length - 1; i >= lo; i--) {
      const m = th[i];
      stream.append(el('div', { class: 'msg-wrap ' + (m.me ? 'r' : 'l') },
        el('div', { class: 'msg ' + (m.me ? 'r' : 'l'), style: 'margin:0' }, m.text, m.ai ? el('span', { class: 'ai-tag', title: 'AI-generated' }, 'AI') : null),
        el('div', { class: 'fine msg-time' }, when(m))));
    }
    if (!th.length) stream.append(el('p', { class: 'fine' }, sys ? 'No messages.' : `Say hi to ${c.name.split(' ')[0]}!`));
    if (lo > 0) stream.append(el('button', { class: 'btn small', style: 'display:block;margin:8px auto', onclick: () => { shown += PAGE; drawStream(); } }, `Show older (${lo} more)`));
    typing.classList.toggle('hidden', !pending.has(c.id));
  }
  live = { id: c.id, drawStream };
  drawStream();
  if (!sys) setTimeout(() => inp.focus({ preventScroll: true }), 50);
}

async function reply(c, text) {
  const N = npcs();
  if (!N || !N.textReply || pending.has(c.id) || c.blocked) return;
  pending.add(c.id);
  if (live && live.id === c.id) live.drawStream();
  const t0 = performance.now();
  let r = null;
  try { r = await N.textReply(c.info, c.thread.slice(-8), text); } catch { r = null; }
  const wait = clamp(1400 - (performance.now() - t0), 0, 1400); // a believable typing pause
  await new Promise(res => setTimeout(res, wait + Math.random() * 900));
  pending.delete(c.id);
  if (!r || !r.text) { if (live && live.id === c.id) live.drawStream(); return; }
  deliver(c, r);
  if (live && live.id === c.id) live.drawStream();
}
