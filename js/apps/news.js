// News app: notification log (bus 'news') + a deterministic daily headline set built from data/news.json (AI-rewritten when available).
import { G, el, esc, RNG, hashStr, clockStr, bus } from '../core.js';
import { ai } from '../ai.js';

let tab = 'today', rerender = null;
const NS = () => (G.state.flags.news ||= { log: [], daily: null, seen: 0 });
export const unread = () => NS().log.filter(n => !n.read).length;
const NEWS = () => G.data.news || {};

export function pushNews(n) {
  const s = NS();
  s.log.unshift({ id: Date.now() + Math.random(), day: G.clock.day, hour: G.clock.hour, title: String(n.title || 'News'), body: String(n.body || ''), read: false });
  if (s.log.length > 90) s.log.length = 90;
  if (rerender) rerender();
}

function slots(rn) {
  const W = G.world, T = NEWS().tokens || {};
  const pick = a => (a && a.length ? rn.pick(a) : '');
  const streets = W.roads.edges.filter(e => e.type !== 'alley' && e.name).map(e => e.name);
  const pois = (W.pois || []).filter(p => p.kind === 'landmark' || p.kind === 'park');
  const x = rn.range(W.bounds.minX * 0.8, W.bounds.maxX * 0.8), z = rn.range(W.bounds.minZ * 0.8, W.bounds.maxZ * 0.8);
  return {
    street: pick(streets), place: pick(pois).name || 'Alamo Square', district: W.district(x, z) || 'the Haight',
    weather: pick(T.weather), adj: pick(T.adj), food: pick(T.food), animal: pick(T.animal), hobby: pick(T.hobby), number: pick(T.number),
  };
}
const fill = (t, s) => t.replace(/\{(\w+)\}/g, (_, k) => s[k] ?? '');

export function fillText(t, seed) { return fill(t, slots(new RNG(seed || 1))); }

export function ensureDaily() {
  const s = NS(), day = G.clock.day;
  if (s.daily && s.daily.day === day) return s.daily;
  const H = NEWS().headlines;
  if (!H) { s.daily = { day, items: [] }; return s.daily; }
  const rn = new RNG(hashStr('news-day-' + day)), cats = rn.shuffle(Object.keys(H)).slice(0, NEWS().daily?.count || 5);
  const items = cats.map(c => ({ cat: c, title: fill(rn.pick(H[c]), slots(rn)) }));
  s.daily = { day, items, ai: false };
  if (ai.available) enhance(s.daily);
  return s.daily;
}

async function enhance(d) {
  const r = await ai.chat({
    system: 'You write short, witty newspaper headlines for a fictional, gently quirky San Francisco video game. Reply with JSON only.',
    messages: [{ role: 'user', content: 'Rewrite each headline to be fresher and funnier, max 14 words each, keep the same meaning. Return {"headlines":["...","..."]} with exactly ' + d.items.length + ' items.\n' + d.items.map((i, k) => `${k + 1}. ${i.title}`).join('\n') }],
    json: true, max_tokens: 260, cacheKey: 'news-day-' + d.day,
  });
  const j = r && ai.parseJSON(r.text);
  if (j && Array.isArray(j.headlines) && j.headlines.length === d.items.length && j.headlines.every(h => typeof h === 'string' && h.length > 8 && h.length < 140)) {
    d.items.forEach((it, k) => { it.title = j.headlines[k].trim(); });
    d.ai = true;
    if (rerender) rerender();
  }
}

export function renderNews(root, api) {
  const s = NS();
  rerender = () => { if (root.isConnected) api.refresh(); else rerender = null; };
  const daily = ensureDaily();
  root.append(el('div', { class: 'row sp' }, el('h3', { style: 'margin:4px 0;color:var(--amber)' }, '📰 SF3AM News'), el('span', { class: 'tag', style: `background:${daily.ai ? '#2f8f5a' : '#5c4a78'}` }, daily.ai ? '✨ AI-enhanced' : 'offline')));
  const tabs = el('div', { class: 'tabs' });
  for (const [id, label] of [['today', `Today · Day ${G.clock.day}`], ['alerts', `Alerts${unread() ? ' (' + unread() + ')' : ''}`]]) {
    tabs.append(el('button', { class: tab === id ? 'on' : '', onclick: () => { tab = id; api.refresh(); } }, label));
  }
  root.append(tabs);
  if (tab === 'today') {
    if (!daily.items.length) root.append(el('p', { class: 'fine' }, 'No headlines yet.'));
    daily.items.forEach((it, i) => root.append(el('div', { class: 'card' },
      el('div', { class: 'fine', style: 'margin:0 0 2px;text-transform:uppercase;letter-spacing:1px;color:var(--lime)' }, it.cat),
      el('div', { style: `font-weight:${i === 0 ? 800 : 600};font-size:${i === 0 ? 16 : 14}px;line-height:1.3` }, it.title))));
    root.append(el('p', { class: 'fine' }, 'Headlines refresh each morning.'));
  } else {
    if (!s.log.length) root.append(el('p', { class: 'fine' }, 'No alerts yet. Race results, store restocks and city events appear here.'));
    for (const n of s.log) root.append(el('div', { class: 'card', style: n.read ? '' : 'border-color:var(--orange)' },
      el('div', { class: 'row sp' }, el('b', {}, n.title), el('span', { class: 'fine', style: 'margin:0;white-space:nowrap' }, `D${n.day} ${clockStr(n.hour)}`)),
      n.body ? el('div', { style: 'font-size:13px;opacity:.9;margin-top:3px' }, n.body) : null));
    for (const n of s.log) n.read = true;
  }
}
export function onNewsClose() { rerender = null; }
