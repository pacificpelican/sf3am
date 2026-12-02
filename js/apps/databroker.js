// Data Broker: "everything the system knows about you" — which is a short, timestamped journal of the notable things you did.
// Modules report with G.log({icon, text, cat, pts, money, key, gap}) (bus event 'log'); a few existing events are picked up directly.
import { G, el, esc, bus, clockStr, fileStamp } from '../core.js';
import { toast } from '../ui.js';
import { ai } from '../ai.js';

const MAX = 400;
const JS = () => (G.state.flags.journal ||= { log: [], seq: 0, places: {}, met: {}, profile: null });
export const unread = () => (G.state && G.state.flags ? JS().log.filter(e => !e.read).length : 0);
const hoursNow = () => G.clock.day * 24 + G.clock.hour;
const lastKey = {};
let filter = 'all', rerender = null, crashAt = 0, profileBusy = false;

/** Adds an entry. `key` + `gap` (game hours) suppress repeats of the same thing. */
export function record(e) {
  if (!G.state || !e || !e.text) return;
  const now = hoursNow();
  if (e.key) { if (lastKey[e.key] != null && now - lastKey[e.key] < (e.gap ?? 1)) return; lastKey[e.key] = now; }
  const s = JS();
  s.log.unshift({ id: ++s.seq, day: G.clock.day, hour: G.clock.hour, icon: e.icon || '•', text: String(e.text), cat: e.cat || 'misc', pts: Math.round(e.pts || 0), money: e.money || 0, read: false });
  if (s.log.length > MAX) s.log.length = MAX;
  if (rerender) rerender();
}

export function initBroker() {
  bus.on('log', record);
  bus.on('player:slept', e => {
    const w = e && e.where, h = Math.max(1, Math.round((e && e.hours) || 8));
    record({ icon: '😴', cat: 'misc', text: `Slept ${h} hour${h === 1 ? '' : 's'} ${w === 'hotel' ? 'at the Redwood Hotel' : w === 'tent' ? 'in a tent' : 'at home'}` });
  });
  bus.on('tent:pitched', () => record({ icon: '⛺', cat: 'place', text: `Pitched a tent near ${G.placeName || 'town'}`, key: 'tent', gap: 2 }));
  bus.on('cracker:granted', () => record({ icon: '⌗', cat: 'tech', text: 'Installed the Cracker app from Fillmore Circuits' }));
  bus.on('rental', r => record({ icon: '🚗', cat: 'misc', text: `Rented a ${(r && r.kind) || 'car'}`, key: 'rental', gap: 0.5 }));
  bus.on('news', n => { if (n && /Robotaxi dispatched/i.test(n.title || '')) record({ icon: '🚕', cat: 'misc', text: 'Called a robotaxi', key: 'taxi', gap: 0.3 }); });
  bus.on('crash', () => { const t = Date.now(); if (t - crashAt > 120000) { crashAt = t; record({ icon: '💥', cat: 'misc', text: `Crashed a vehicle near ${G.placeName || 'town'}` }); } });
  bus.on('interior:enter', rec => {
    if (!rec || !rec.name) return;
    const s = JS(); if (s.places[rec.name]) return;
    s.places[rec.name] = 1;
    record({ icon: '📍', cat: 'place', text: `First visit: ${rec.name}` });
  });
  bus.on('npc:talk', n => {
    if (!n || !n.named) return;
    const s = JS(); if (s.met[n.id]) return;
    s.met[n.id] = 1;
    record({ icon: '🗣', cat: 'people', text: `Met ${n.name}${n.title ? ` (${n.title})` : ''}` });
  });
}

// ------------------------------------------------------------------ UI
const fmtMoney = m => `${m < 0 ? '−' : '+'}$${Number.isInteger(m) ? Math.abs(m) : Math.abs(m).toFixed(2)}`;
const FILTERS = [['all', 'All'], ['pts', '🏆 Points'], ['money', '💰 Money'], ['places', '📍 Places & people']];
const PLACEY = new Set(['place', 'people', 'club', 'pet']);
const match = e => filter === 'all' || (filter === 'pts' && e.pts > 0) || (filter === 'money' && e.money) || (filter === 'places' && PLACEY.has(e.cat));

function offlineSummary(log) {
  const n = log.length, days = new Set(log.map(e => e.day)).size;
  const pts = log.reduce((a, e) => a + (e.pts || 0), 0), net = log.reduce((a, e) => a + (e.money || 0), 0);
  const counts = {}; for (const e of log) counts[e.cat] = (counts[e.cat] || 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const label = { race: 'racing', pet: 'dog walking', club: 'nightlife', place: 'wandering', people: 'networking', shop: 'shopping', money: 'moving money around', tech: 'gadget use', misc: 'miscellaneous behavior' };
  return `${n} event${n === 1 ? '' : 's'} on file across ${days} day${days === 1 ? '' : 's'}. ${pts ? `${pts} points traced to logged activity. ` : ''}${net ? `Net cash movement: ${fmtMoney(Math.round(net * 100) / 100)}. ` : ''}${top ? `Primary pattern: ${label[top[0]] || top[0]}. ` : ''}Data shared with: no one (yet).`;
}

async function refreshProfile(s) {
  if (!ai.available || profileBusy || s.log.length < 4) return;
  const p = s.profile; if (p && s.log.length - p.n < 8) return;
  profileBusy = true;
  try {
    const recent = s.log.slice(0, 14).map(e => `D${e.day}: ${e.text}`).join('\n');
    const res = await ai.chat({
      system: `You write the deadpan, slightly ominous summary line for a fictional data-broker app in a lighthearted San Francisco video game. Two short sentences max, 40 words total, no hashtags, no emojis, address the person as "Subject". ${ai.tone}`,
      messages: [{ role: 'user', content: `Summarize this person from their log:\n${recent}` }], max_tokens: 90, timeout: 7000,
    });
    const t = res && res.text ? res.text.replace(/^["'\s]+|["'\s]+$/g, '').replace(/\s+/g, ' ') : '';
    if (t.length > 20 && t.length < 320) { s.profile = { n: s.log.length, text: t }; if (rerender) rerender(); }
  } catch { /* offline summary stays */ } finally { profileBusy = false; }
}

export function renderBroker(root, api) {
  injectCss();
  const s = JS();
  rerender = () => { if (root.isConnected) api.refresh(); else rerender = null; };
  refreshProfile(s);
  root.append(
    el('div', { class: 'row sp' }, el('h3', { style: 'margin:4px 0;color:#9fe3c0;font-family:Consolas,monospace;letter-spacing:.04em' }, '🗂 DATA BROKER'),
      el('div', { class: 'row', style: 'gap:6px;align-items:center' },
        el('button', { class: 'btn small', title: 'Print / save as PDF', 'aria-label': 'Print or save as PDF', onclick: exportBroker }, '🖨'),
        el('span', { class: 'tag', style: `background:${s.profile ? '#2f8f5a' : '#3a3f4d'}` }, s.profile ? '✨ AI summary' : 'on file'))),
    el('div', { class: 'db-motto' }, 'everything the system knows about you'));
  const sum = s.log.length ? (s.profile ? s.profile.text : offlineSummary(s.log)) : 'No records yet. The system is watching and waiting.';
  root.append(el('div', { class: 'db-sum' }, el('div', { class: 'fine', style: 'margin:0 0 3px;letter-spacing:.14em;text-transform:uppercase' }, 'Profile summary'), sum));
  const chips = el('div', { class: 'tabs', style: 'flex-wrap:wrap' });
  for (const [id, label] of FILTERS) chips.append(el('button', { class: filter === id ? 'on' : '', onclick: () => { filter = id; api.refresh(); } }, label));
  root.append(chips);

  const list = s.log.filter(match);
  if (!list.length) root.append(el('p', { class: 'fine' }, s.log.length ? 'Nothing matches that filter yet.' : 'Race, walk a dog, shop, dance, make friends. Notable things end up here.'));
  let day = null;
  for (const e of list) {
    if (e.day !== day) {
      day = e.day;
      root.append(el('div', { class: 'db-day' }, `DAY ${day}`));
    }
    root.append(el('div', { class: 'db-row' + (e.read ? '' : ' new') },
      el('span', { class: 'db-ico' }, e.icon),
      el('div', { style: 'flex:1;min-width:0' }, el('div', { class: 'db-text' }, e.text), el('div', { class: 'fine', style: 'margin:1px 0 0' }, clockStr(e.hour))),
      el('div', { class: 'db-badges' }, e.pts ? el('span', { class: 'db-b pts' }, `+${e.pts} pts`) : null, e.money ? el('span', { class: 'db-b ' + (e.money > 0 ? 'in' : 'out') }, fmtMoney(Math.round(e.money * 100) / 100)) : null)));
  }
  root.append(el('p', { class: 'fine', style: 'text-align:center' }, `Showing the ${MAX} most recent events.`));
  for (const e of s.log) e.read = true;
}

export function closeBroker() { rerender = null; }

const PRINT_CSS = `.sum{border:1px solid #bbb;border-radius:8px;padding:8px 10px;background:#f4f1fa;font-family:Consolas,monospace;font-size:13px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.day{margin:16px 0 4px;font:800 12px Consolas,monospace;letter-spacing:.2em;color:#4b2188;break-after:avoid}
.ev{display:flex;gap:10px;align-items:flex-start;padding:5px 2px;border-bottom:1px solid #eee;break-inside:avoid}
.ev .ico{width:26px;text-align:center;flex:none}.ev .txt{flex:1}.ev .t{color:#777;font-size:11px}
.ev .bd{text-align:right;font:700 12px Consolas,monospace;white-space:nowrap}.pts{color:#a07800}.in{color:#1f7a47}.out{color:#b5541a}`;

/** Prints the whole journal (ignoring the on-screen filter) as a chronological storyline. */
export function exportBroker() {
  const s = JS();
  if (!s.log.length) return toast('Nothing on file to print yet.');
  const log = [...s.log].reverse();
  const summary = s.profile ? s.profile.text : offlineSummary(s.log);
  const days = [];
  for (const e of log) {
    if (!days.length || days[days.length - 1].day !== e.day) days.push({ day: e.day, items: [] });
    days[days.length - 1].items.push(e);
  }
  const row = e => `<div class="ev"><span class="ico">${esc(e.icon)}</span><div class="txt">${esc(e.text)}<div class="t">${esc(clockStr(e.hour))}</div></div><div class="bd">${e.pts ? `<div class="pts">+${e.pts} pts</div>` : ''}${e.money ? `<div class="${e.money > 0 ? 'in' : 'out'}">${esc(fmtMoney(Math.round(e.money * 100) / 100))}</div>` : ''}</div></div>`;
  G.exportPrintable({
    title: 'Data Broker Printout', fileName: `SF3AM__Data_Broker_Printout__${fileStamp()}`, css: PRINT_CSS,
    sections: [
      { h: 'Profile summary', html: `<div class="sum">${esc(summary)}</div>` },
      { h: `Event history (${log.length})`, html: days.map(d => `<div class="day">DAY ${d.day}</div>${d.items.map(row).join('')}`).join('') },
    ],
  });
}

function injectCss() {
  if (document.getElementById('broker-css')) return;
  const s = document.createElement('style'); s.id = 'broker-css';
  s.textContent = `
.db-motto{font:italic 12px/1.3 Georgia,serif;opacity:.75;margin:0 0 8px;letter-spacing:.03em}
.db-sum{font-size:13px;line-height:1.4;border:1px solid rgba(159,227,192,.35);background:rgba(10,30,22,.45);border-radius:12px;padding:9px 11px;margin-bottom:6px;font-family:Consolas,monospace}
.db-day{position:sticky;top:-8px;z-index:1;margin:12px 0 2px;padding:3px 2px;font:800 11px Consolas,monospace;letter-spacing:.2em;color:#9fe3c0;background:linear-gradient(180deg,#1b1033,rgba(27,16,51,.0));}
.db-row{display:flex;gap:10px;align-items:flex-start;padding:7px 4px;border-bottom:1px solid rgba(255,255,255,.08)}
.db-row.new{background:linear-gradient(90deg,rgba(159,227,192,.12),transparent)}
.db-ico{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:rgba(255,255,255,.08);font-size:16px;flex:none}
.db-text{font-size:13px;line-height:1.3}
.db-badges{display:flex;flex-direction:column;gap:3px;align-items:flex-end}
.db-b{font:700 11px Consolas,monospace;white-space:nowrap;border-radius:6px;padding:1px 6px;background:rgba(255,255,255,.1)}
.db-b.pts{color:#ffe36b}.db-b.in{color:#7fe0a8}.db-b.out{color:#ffb36b}`;
  document.head.append(s);
}
