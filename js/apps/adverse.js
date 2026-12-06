// Adverse Incentives: a prediction-markets phone app. Each game day lists five markets: a race card at the Polo Grounds, Lake Shasta's
// midnight level, the SlewCoin (a made-up crypto named for Seattle Slew) close, how many streetcar runs are late, and whether it rains (the real in-game
// weather decides that one). Bets are whole dollars at the odds shown when you place them; payouts are floor(stake x odds).
// Everything settles on the game clock, even while the app is closed or the player sleeps (skipped hours are simulated).
// State: G.state.flags.adverse = { markets, bets, hist, seq, last, coin: {p, hist}, shasta: {level, hist}, wrap, net, slew }.
import { G, el, bus, RNG, clamp, money, clockStr } from '../core.js';
import { ai } from '../ai.js';
import { toast } from '../ui.js';
import { isInstalled } from './appstore.js';

const EDGE = 0.92, LIMIT = 250, STAKES = [5, 10, 25, 50, 100];
const LOCK = 20, SERVICE_FROM = 6, RAIN_FROM = 6, SIGMA = 0.04, RAIN_HAZARD = 0.07, SHASTA_FULL = 1067, SHASTA_SD = 0.9, FORECAST_SD = 0.5;
const HORSES = ['Fog Machine', 'Sourdough Starter', 'Cable Car Cassie', 'Seagull Tax', 'Lombard Lightning', 'Nob Hill Money', 'Outer Sunset', 'Burrito Bandit', 'Twin Peaks Pete', 'Marina Mirage', 'Foggy Bottom', 'Karl\u2019s Revenge', 'Tenderloin Tulip', 'Valencia Vapor'];
const WRAP_BLAME = ['vibes', 'the fog', 'a seagull', 'sourdough prices', 'the Muni gods', 'a podcast', 'someone\u2019s group chat'];

const S = () => renameCoin(G.state.flags.adverse ||= { markets: [], bets: [], hist: [], seq: 0, last: null, coin: { p: 0.42, hist: [] }, shasta: { level: 1021.3, hist: [] }, wrap: null, net: 0, slew: 1 });
// Older saves stored text that says HorseCoin (HRSE); the coin is now SlewCoin (SLEW).
function renameCoin(s) {
  if (s.slew) return s;
  const fix = o => { for (const k of ['title', 'text']) if (o && typeof o[k] === 'string') o[k] = o[k].replace(/HRSE/g, 'SLEW').replace(/HorseCoin/g, 'SlewCoin'); };
  for (const m of s.markets || []) { fix(m); fix(m.res); }
  for (const b of [...(s.bets || []), ...(s.hist || [])]) fix(b);
  fix(s.wrap);
  s.slew = 1;
  return s;
}
const abs = () => G.clock.day * 24 + G.clock.hour;
const sfx = n => G.audio?.sfx?.(n);

// ------------------------------------------------------------------ maths
const gauss = r => (r.next() + r.next() + r.next() + r.next() - 2) * 1.732;
function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}
const Phi = x => 0.5 * (1 + erf(x / Math.SQRT2));
function poissonCdf(n, lam) {
  if (n < 0) return 0;
  let term = Math.exp(-lam), sum = term;
  for (let i = 1; i <= n; i++) { term *= lam / i; sum += term; }
  return Math.min(1, sum);
}
function poisson(lam, r) {
  const L = Math.exp(-lam); let k = 0, p = 1;
  do { k++; p *= r.next(); } while (p > L && k < 30);
  return k - 1;
}
const oddsOf = p => Math.round(clamp(EDGE / clamp(p, 0.03, 0.97), 1.05, 12) * 100) / 100;
const fmtOdds = o => '\u00d7' + (Math.round(o * 100) % 10 ? o.toFixed(2) : o.toFixed(1));
const fmtLevel = v => v.toFixed(1).replace(/\B(?=(\d{3})+\.)/g, ',');
const fmtCoin = p => '$' + p.toFixed(p < 1 ? 3 : 2);

// ------------------------------------------------------------------ markets
function makeDay(day, at) {
  const s = S(), r = new RNG('adverse' + day), base = day * 24;
  const hs = r.shuffle(HORSES).slice(0, 6).map((n, i) => ({ id: 'h' + i, name: n, w: 0.5 + r.next(), form: [1, 2, 3].map(() => r.int(1, 6)).join('-') }));
  const tot = hs.reduce((a, h) => a + h.w * h.w, 0);
  for (const h of hs) { h.p = h.w * h.w / tot; h.odds = clamp(Math.round(0.88 / h.p * 10) / 10, 1.3, 30); }
  const mu = r.range(-1.3, 1.3), muF = mu + gauss(r) * FORECAST_SD, b = 0.35 + r.next() * 0.55, level = s.shasta.level;
  const service = Math.max(1, 24 - Math.max(at - base, SERVICE_FROM)); // a game that starts mid-day only sees the rest of the service day
  const mk = (kind, icon, title, lock, close, extra) => s.markets.push({ id: `${kind}:${day}`, kind, day, icon, title, lock: base + lock, close: base + close, state: 'open', res: null, ...extra });
  mk('horse', '\ud83c\udfc7', 'Race 5 \u00b7 Polo Grounds', 16, 17, { horses: hs });
  mk('coin', '\ud83e\ude99', 'SlewCoin (SLEW) \u00b7 up or down by midnight', LOCK, 24, { open: s.coin.p });
  mk('shasta', '\ud83c\udfde\ufe0f', 'Lake Shasta \u00b7 level at midnight', LOCK, 24, { open: level, line: Math.floor(level + muF / 2) + 0.5, mu, muF });
  mk('streetcar', '\ud83d\ude8b', 'Streetcar \u00b7 late runs today', LOCK, 24, { b, count: 0, line: Math.round(b * service) + 0.5 });
  mk('rain', '\ud83c\udf27\ufe0f', 'Rain \u00b7 will it rain today?', LOCK, 24, {});
}

function ensureDay(day, at) {
  const s = S();
  if (s.markets.some(m => m.day === day)) return;
  makeDay(day, at);
  s.markets = s.markets.filter(m => m.day >= day - 1 || m.state === 'open');
  makeWrap(day);
}

const pair = (p, a, la, b, lb) => [{ id: a, label: la, odds: oddsOf(p) }, { id: b, label: lb, odds: oddsOf(1 - p) }];
function options(m) {
  const now = Math.floor(abs() * 2) / 2; // odds move in half-hour steps so the cards do not churn
  switch (m.kind) {
    case 'horse': return m.horses.map(h => ({ id: h.id, label: h.name, sub: `form ${h.form}`, odds: h.odds }));
    case 'shasta': return pair(1 - Phi((m.line - m.open - m.muF) / Math.hypot(SHASTA_SD, FORECAST_SD)), 'over', `Over ${m.line.toFixed(1)} ft`, 'under', `Under ${m.line.toFixed(1)} ft`);
    case 'coin': {
      const rem = Math.max(0.25, m.close - now);
      return pair(Phi(Math.log(S().coin.p / m.open) / (SIGMA * Math.sqrt(rem))), 'up', `Up from ${fmtCoin(m.open)}`, 'down', 'Down');
    }
    case 'streetcar': {
      const rem = Math.max(0, 24 - Math.max(now - m.close + 24, SERVICE_FROM)), need = Math.floor(m.line) + 1 - m.count;
      return pair(need <= 0 ? 1 : 1 - poissonCdf(need - 1, m.b * 1.15 * rem), 'over', `Over ${m.line.toFixed(1)} late`, 'under', `Under ${m.line.toFixed(1)} late`);
    }
    default: return pair(1 - Math.exp(-RAIN_HAZARD * Math.max(0, m.close - Math.max(now, m.close - 24 + RAIN_FROM))), 'yes', 'Rain', 'no', 'Dry all day');
  }
}
const isOpen = m => m.state === 'open' && abs() < m.lock;

/** Wolfy (the University of the City mascot) and his market "tips": a quirky, mostly losing position on one of today's open markets. */
const WOLFY_RECORD = ['My record this month is, uh, four and nineteen. But that means I\u2019m due.', 'I\u2019ve lost eleven in a row, which statistically means the next one\u2019s a lock.', 'Full disclosure: I\u2019m down about sixty bucks on the year. Character building!', 'I almost won last Tuesday. Almost counts in my heart.'];
const WOLFY_PICK = {
  horse: m => { const h = m.horses.reduce((a, b) => (b.odds > a.odds ? b : a)); return `${m.title}: ${h.name} at ${fmtOdds(h.odds)}. Nobody believes in that horse. I see myself in that horse.`; },
  shasta: m => `Lake Shasta: always the over. ${m.line.toFixed(1)} feet? That lake is full of potential. Like a wolf. Like me.`,
  coin: m => `SlewCoin: up. It\u2019s at ${fmtCoin(S().coin.p)} and it only goes up. Except when it goes down. Which is often.`,
  streetcar: m => `Streetcar: under ${m.line.toFixed(1)} late runs. I believe in Muni. Somebody has to.`,
  rain: () => `Rain: take "Rain". I can feel it in the fur. Although the fur also itches when it\u2019s sunny, so.`,
};
export function wolfyTip() {
  if (!isInstalled('adverse')) return 'You don\u2019t have Adverse Incentives? Get it from the SF3AM Store. Then do the opposite of whatever I say. That\u2019s what my roommate does and he\u2019s up like forty bucks.';
  advance();
  const open = S().markets.filter(m => m.day === G.clock.day && isOpen(m));
  const rec = WOLFY_RECORD[Math.floor(Math.random() * WOLFY_RECORD.length)];
  if (!open.length) return `Markets are locked for the day. Which is honestly when I make my best decisions. ${rec}`;
  const m = open[Math.floor(Math.random() * open.length)];
  return `Okay, insider tip. ${WOLFY_PICK[m.kind](m)} ${rec}`;
}

// ------------------------------------------------------------------ settlement
function settle(m, win, text, extra) {
  if (m.state === 'settled') return;
  const s = S();
  m.state = 'settled'; m.res = { win, text, ...extra };
  const mine = s.bets.filter(b => b.mid === m.id);
  s.bets = s.bets.filter(b => b.mid !== m.id);
  let net = 0;
  for (const b of mine) {
    const out = win === 'push' ? 'push' : b.opt === win ? 'win' : 'lose';
    const pay = out === 'win' ? Math.floor(b.stake * b.odds) : out === 'push' ? b.stake : 0;
    if (pay) G.addMoney(pay);
    net += pay - b.stake;
    s.hist.unshift({ day: m.day, title: m.title, label: b.label, stake: b.stake, odds: b.odds, out, net: pay - b.stake });
  }
  if (!mine.length) return;
  s.net += net; s.hist.length = Math.min(s.hist.length, 40);
  toast(`\ud83d\udcc8 ${m.title}: ${text}. ${net > 0 ? `You won ${money(net)}` : net < 0 ? `You lost ${money(-net)}` : 'You broke even'}.`);
  sfx(net > 0 ? 'win' : net < 0 ? 'lose' : 'ui');
  G.log?.({ icon: net >= 0 ? '\ud83d\udcc8' : '\ud83d\udcc9', cat: 'money', text: `Adverse Incentives: ${m.title} \u2014 ${text}`, money: net });
}

function settleDue(m) {
  const s = S();
  switch (m.kind) {
    case 'horse': {
      const r = new RNG('race' + m.day), pool = m.horses.slice(), order = [];
      while (pool.length) {
        let x = r.next() * pool.reduce((a, h) => a + h.p, 0), i = 0;
        for (; i < pool.length - 1; i++) { x -= pool[i].p; if (x <= 0) break; }
        order.push(pool.splice(i, 1)[0]);
      }
      return settle(m, order[0].id, `${order[0].name} wins at ${fmtOdds(order[0].odds)}`, { order: order.slice(0, 3).map(h => h.name) });
    }
    case 'shasta': {
      const r = new RNG('shasta' + m.day), level = clamp(m.open + m.mu + gauss(r) * SHASTA_SD, 840, SHASTA_FULL);
      s.shasta.level = Math.round(level * 10) / 10; s.shasta.hist.push(s.shasta.level); s.shasta.hist = s.shasta.hist.slice(-12);
      return settle(m, level > m.line ? 'over' : level < m.line ? 'under' : 'push', `Shasta closed at ${fmtLevel(s.shasta.level)} ft`, { close: s.shasta.level });
    }
    case 'coin': {
      const p = s.coin.p;
      return settle(m, p > m.open ? 'up' : p < m.open ? 'down' : 'push', `SlewCoin closed ${fmtCoin(p)}, ${p >= m.open ? 'up' : 'down'} from ${fmtCoin(m.open)}`, { close: p });
    }
    case 'streetcar': return settle(m, m.count > m.line ? 'over' : 'under', `The streetcar ran late ${m.count} time${m.count === 1 ? '' : 's'}`);
    default: return settle(m, 'no', 'It stayed dry');
  }
}

// ------------------------------------------------------------------ clock
function coinStep(k, skipped) {
  const c = S().coin, r = new RNG('hc' + k);
  let mv = SIGMA * gauss(r) - 0.0005;
  if (r.next() < 0.06) mv += (r.next() < 0.5 ? -1 : 1) * r.range(0.08, 0.18);
  const old = c.p; c.p = Math.round(clamp(old * Math.exp(mv), 0.02, 20) * 1000) / 1000;
  c.hist.push([k, c.p]); if (c.hist.length > 96) c.hist.shift();
  if (!skipped && Math.abs(Math.log(c.p / old)) >= 0.1) {
    const up = c.p > old, pct = Math.round(Math.abs(c.p / old - 1) * 100);
    bus.emit('news', { title: `SlewCoin ${up ? 'surges' : 'tumbles'} ${pct}%`, body: up ? 'Traders cite "a feeling" and a horse emoji.' : 'Traders cite "a feeling" and, separately, a different horse emoji.', silent: true });
  }
}

function hourStep(k, skipped) {
  const s = S(), day = Math.floor((k - 1) / 24), h = (k - 1) % 24;
  ensureDay(day, k - 1);
  coinStep(k, skipped);
  const at = kind => s.markets.find(m => m.day === day && m.kind === kind && m.state === 'open');
  const sc = at('streetcar');
  if (sc && h >= SERVICE_FROM) sc.count += poisson(sc.b * (!skipped && G.weather.rain > 0.5 ? 1.8 : 1), new RNG('sc' + k));
  const rn = at('rain');
  if (rn && skipped && h >= RAIN_FROM && new RNG('rn' + k).next() < RAIN_HAZARD) settle(rn, 'yes', 'It rained');
  for (const m of s.markets.slice()) if (m.state === 'open' && m.close <= k) settleDue(m);
  ensureDay(Math.floor(k / 24), k);
}

export function updateAdverse() {
  if (!G.state || !G.state.flags) return;
  const s = G.state.flags.adverse;
  if (!isInstalled('adverse') && !(s && s.bets.length)) return;
  advance();
}

function advance() {
  const s = S(), now = abs(), day = Math.floor(now / 24);
  if (s.last == null || s.last > now) s.last = now;
  const from = Math.floor(s.last), to = Math.floor(now), skipped = now - s.last > 0.6;
  for (let k = from + 1; k <= to && k < from + 24 * 8; k++) hourStep(k, skipped);
  s.last = now;
  ensureDay(day, now);
  for (const m of s.markets) {
    if (m.state !== 'open' || m.day !== day) continue;
    if (m.kind === 'rain' && G.weather.rain > 0.5 && G.clock.hour >= RAIN_FROM) settle(m, 'yes', 'It rained');
    else if (m.kind === 'streetcar' && m.count > m.line) settle(m, 'over', `The streetcar ran late ${m.count} times`);
  }
}

// ------------------------------------------------------------------ the daily wrap (AI when available)
let wrapBusy = false;
function wrapFacts(day) {
  const ms = S().markets.filter(m => m.day === day - 1 && m.state === 'settled' && m.res);
  return ms.map(m => m.res.text).filter(Boolean);
}
function makeWrap(day) {
  const s = S(), facts = wrapFacts(day), r = new RNG('wrap' + day);
  s.wrap = { day, text: facts.length ? `Yesterday: ${r.shuffle(facts).slice(0, 3).join('; ')}. Analysts blame ${r.pick(WRAP_BLAME)}.` : 'Markets are open. Everyone is very confident.', ai: false };
  if (!facts.length || !ai.available || wrapBusy) return;
  wrapBusy = true;
  ai.chat({
    system: `You write one-sentence ticker headlines for a satirical prediction-markets app in a stylised San Francisco. Write one deadpan financial-news sentence (max 30 words) summing up the facts you are given. Use only those facts and numbers, no hashtags, at most one emoji. ${ai.tone}`,
    messages: [{ role: 'user', content: facts.join('. ') }], max_tokens: 70, timeout: 8000,
  }).then(res => {
    const t = res && res.text ? res.text.replace(/^["'\s]+|["'\s]+$/g, '').replace(/\s+/g, ' ').slice(0, 220) : '';
    const cur = S().wrap;
    if (t.length >= 20 && cur && cur.day === day) { cur.text = t; cur.ai = true; }
  }).catch(() => {}).finally(() => { wrapBusy = false; });
}

// ------------------------------------------------------------------ betting
function place(m, optId, stake) {
  const s = S();
  if (!isOpen(m)) { toast('Betting on this market is closed.'); return false; }
  const exposed = s.bets.filter(b => b.mid === m.id).reduce((a, b) => a + b.stake, 0);
  if (exposed + stake > LIMIT) { toast(`Position limit: ${money(LIMIT)} per market.`); return false; }
  if (G.state.player.money < stake) { toast("You can't cover that stake."); return false; }
  const o = options(m).find(x => x.id === optId);
  if (!o) return false;
  G.addMoney(-stake);
  s.bets.push({ id: ++s.seq, mid: m.id, opt: optId, label: o.label, title: m.title, stake, odds: o.odds, day: m.day });
  sfx('coin');
  toast(`Bet placed: ${money(stake)} on ${o.label} at ${fmtOdds(o.odds)}.`);
  return true;
}

// ------------------------------------------------------------------ UI
let tab = 'mk', slip = null, timer = null;

function sparkline(m) {
  const base = m.day * 24, c = S().coin, pts = [[base, m.open], ...c.hist.filter(([k]) => k > base && k <= m.close)];
  if (pts.length < 2) return el('div', { class: 'fine' }, 'Waiting for the first trade…');
  const W = 260, H = 46, ps = pts.map(p => p[1]), lo = Math.min(...ps, m.open), hi = Math.max(...ps, m.open), span = hi - lo || 1;
  const X = k => ((k - base) / 24 * W).toFixed(1), Y = p => (H - 4 - (p - lo) / span * (H - 8)).toFixed(1);
  const up = c.p >= m.open, col = up ? '#4ade80' : '#f87171';
  return el('div', { class: 'adv-spark', html: `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${Y(m.open)}" y2="${Y(m.open)}" stroke="rgba(255,255,255,.3)" stroke-dasharray="3 3"/><polyline fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" points="${pts.map(p => `${X(p[0])},${Y(p[1])}`).join(' ')}"/></svg>` });
}

function detail(m) {
  const s = S();
  switch (m.kind) {
    case 'horse': return el('p', { class: 'fine adv-d' }, m.state === 'settled' ? `Result: ${m.res.order.join(' \u203a ')}` : 'Win bets only. Post time 5:00 PM. Betting closes 4:00 PM.');
    case 'coin': {
      const c = s.coin.p, pct = (c / m.open - 1) * 100;
      return el('div', { class: 'adv-d' }, el('div', { class: 'adv-big' }, fmtCoin(c), el('span', { class: pct >= 0 ? 'up' : 'dn' }, ` ${pct >= 0 ? '\u25b2' : '\u25bc'} ${Math.abs(pct).toFixed(1)}%`)), sparkline(m));
    }
    case 'shasta': {
      const lv = m.res?.close ?? m.open, bars = s.shasta.hist.slice(-10), lo = Math.min(...bars, lv) - 1, hi = Math.max(...bars, lv) + 1;
      return el('div', { class: 'adv-d' },
        el('div', { class: 'fine' }, `Level ${fmtLevel(lv)} ft \u00b7 ${(SHASTA_FULL - lv).toFixed(1)} ft below full pool`),
        el('div', { class: 'fine' }, `Bureau outlook: ${m.muF >= 0 ? '+' : '\u2212'}${Math.abs(m.muF).toFixed(1)} ft by midnight (forecasts are opinions)`),
        bars.length ? el('div', { class: 'adv-bars' }, bars.map(v => el('i', { style: `height:${Math.round(8 + (v - lo) / (hi - lo) * 26)}px` }))) : null);
    }
    case 'streetcar': return el('p', { class: 'fine adv-d' }, `Late runs so far: ${m.count} \u00b7 line ${m.line.toFixed(1)}. Rain makes it worse. Conductors may not bet. Allegedly.`);
    default: return el('p', { class: 'fine adv-d' }, m.state === 'settled' ? m.res.text + '.' : `Dry so far. Rain counts from 6 AM. Pays out the moment it rains, otherwise at midnight.`);
  }
}

function statusPill(m) {
  if (m.state === 'settled') return el('span', { class: 'adv-pill done' }, 'SETTLED');
  return isOpen(m) ? el('span', { class: 'adv-pill open' }, `OPEN \u00b7 closes ${clockStr(m.lock % 24)}`) : el('span', { class: 'adv-pill lock' }, 'LOCKED');
}

function slipEl(m, redraw) {
  const o = options(m).find(x => x.id === slip.opt);
  if (!o) { slip = null; return null; }
  const win = Math.floor(slip.stake * o.odds);
  const chips = el('div', { class: 'adv-chips' }, STAKES.map(v => el('button', { class: 'adv-chip' + (slip.stake === v ? ' on' : ''), onclick: () => { slip.stake = v; redraw(); } }, '$' + v)));
  return el('div', { class: 'adv-slip' }, el('div', { class: 'fine' }, `${o.label} at ${fmtOdds(o.odds)} \u2014 pays ${money(win)} if it lands`), chips,
    el('div', { class: 'row', style: 'gap:6px' },
      el('button', { class: 'btn primary small', onclick: () => { if (place(m, slip.opt, slip.stake)) slip = null; redraw(); } }, `Place ${money(slip.stake)} bet`),
      el('button', { class: 'btn small', onclick: () => { slip = null; redraw(); } }, 'Cancel')));
}

function marketCard(m, redraw) {
  const s = S(), open = isOpen(m), opts = options(m), mine = s.bets.filter(b => b.mid === m.id);
  const list = el('div', { class: 'adv-opts' + (opts.length > 2 ? ' wide' : '') }, opts.map(o => el('button', {
    class: 'adv-opt' + (slip && slip.mid === m.id && slip.opt === o.id ? ' on' : '') + (m.res && m.res.win === o.id ? ' won' : ''), disabled: !open || null,
    onclick: () => { slip = { mid: m.id, opt: o.id, stake: slip?.stake || 10 }; redraw(); },
  }, el('span', {}, o.label, o.sub ? el('small', {}, ' ' + o.sub) : null), el('b', {}, fmtOdds(o.odds)))));
  return el('div', { class: 'adv-card' },
    el('div', { class: 'row sp' }, el('b', {}, `${m.icon} ${m.title}`)), el('div', { style: 'margin:3px 0 4px' }, statusPill(m)),
    detail(m), list,
    slip && slip.mid === m.id && open ? slipEl(m, redraw) : null,
    mine.length ? el('div', { class: 'fine adv-mine' }, 'Your bets: ' + mine.map(b => `${money(b.stake)} on ${b.label} (${fmtOdds(b.odds)})`).join(' \u00b7 ')) : null);
}

function positions() {
  const s = S(), day = G.clock.day, out = [];
  const net = s.net;
  out.push(el('div', { class: 'adv-card' }, el('div', { class: 'row sp' }, el('b', {}, 'Lifetime P/L'), el('b', { class: net >= 0 ? 'up' : 'dn' }, `${net >= 0 ? '+' : '\u2212'}${money(Math.abs(net))}`))));
  out.push(el('h4', { class: 'adv-h' }, 'Open bets'));
  if (!s.bets.length) out.push(el('p', { class: 'fine' }, 'Nothing riding. Suspicious.'));
  for (const b of s.bets) out.push(el('div', { class: 'adv-row' }, el('span', {}, `${b.label} \u00b7 ${b.title}`), el('b', {}, `${money(b.stake)} \u2192 ${money(Math.floor(b.stake * b.odds))}`)));
  const done = s.markets.filter(m => m.state === 'settled' && m.res && m.day >= day - 1);
  if (done.length) { out.push(el('h4', { class: 'adv-h' }, 'Recent results')); for (const m of done) out.push(el('div', { class: 'adv-row' }, el('span', {}, `${m.icon} ${m.res.text}`), el('small', {}, `Day ${m.day}`))); }
  out.push(el('h4', { class: 'adv-h' }, 'Ledger'));
  if (!s.hist.length) out.push(el('p', { class: 'fine' }, 'No settled bets yet.'));
  for (const h of s.hist) out.push(el('div', { class: 'adv-row' }, el('span', {}, `${h.out === 'win' ? '\u2705' : h.out === 'push' ? '\u21a9\ufe0f' : '\u274c'} ${h.label} \u00b7 ${money(h.stake)} ${fmtOdds(h.odds)}`), el('b', { class: h.net >= 0 ? 'up' : 'dn' }, `${h.net >= 0 ? '+' : '\u2212'}${money(Math.abs(h.net))}`)));
  return out;
}

export function renderAdverse(root) {
  injectCss(); advance();
  const cash = el('span', { class: 'tag' }), wrap = el('p', { class: 'adv-wrap' }), bar = el('div', { class: 'tabs' }), body = el('div', {});
  let sig = '';
  const draw = force => {
    const s = S(), day = G.clock.day;
    const next = JSON.stringify([tab, slip, G.state.player.money, s.wrap, Math.floor(abs()), s.coin.p, s.bets.length, s.hist.length, s.markets.map(m => [m.id, m.state, m.count, options(m).map(o => o.odds)])]);
    if (!force && next === sig) return;
    sig = next;
    cash.textContent = money(G.state.player.money);
    wrap.textContent = s.wrap ? `\ud83d\udcf0 ${s.wrap.text}` : '';
    [...bar.children].forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    body.replaceChildren(...(tab === 'mk' ? s.markets.filter(m => m.day === day).map(m => marketCard(m, () => draw(true))) : positions()),
      el('p', { class: 'fine', style: 'text-align:center;margin:10px 0 2px' }, `Position limit ${money(LIMIT)} per market. Odds include the house edge. Not financial advice; not even advice.`));
  };
  for (const [k, label] of [['mk', 'Markets'], ['pos', 'Positions']]) bar.append(el('button', { 'data-t': k, onclick: () => { tab = k; slip = null; draw(true); } }, label));
  root.append(
    el('div', { class: 'row sp' }, el('h3', { style: 'margin:4px 0;color:#ff7a93' }, '\ud83d\udcc9 Adverse Incentives'), cash),
    el('p', { class: 'fine', style: 'margin:0 0 4px' }, 'Everything is a market. Everyone\u2019s incentives are adverse.', ai.available ? el('span', { class: 'tag', style: 'background:#2f8f5a;margin-left:6px' }, '\u2728 AI-enhanced') : null),
    wrap, bar, body);
  draw(true);
  closeAdverse();
  timer = setInterval(() => { if (!root.isConnected) { closeAdverse(); return; } advance(); draw(); }, 1000);
}

export function closeAdverse() { if (timer) { clearInterval(timer); timer = null; } slip = null; }

export function initAdverse() {
  bus.on('state:loaded', () => { if (G.state.flags.adverse) G.state.flags.adverse.last = null; slip = null; });
}

function injectCss() {
  if (document.getElementById('adverse-css')) return;
  const s = document.createElement('style'); s.id = 'adverse-css';
  s.textContent = `
.adv-wrap{font-size:12px;margin:0 0 6px;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,.07);font-style:italic;min-height:18px}
.adv-card{padding:9px;margin:7px 0;border-radius:12px;background:rgba(255,255,255,.07)}
.adv-h{margin:12px 0 4px;color:#ff9fb2;font-size:13px}
.adv-pill{font-size:9px;font-weight:800;padding:1px 7px;border-radius:99px;letter-spacing:.04em}
.adv-pill.open{background:#2f8f5a}.adv-pill.lock{background:#c98a2a;color:#1b1033}.adv-pill.done{background:rgba(255,255,255,.2)}
.adv-d{margin:4px 0}
.adv-d.fine{margin:4px 0}
.adv-big{font-size:20px;font-weight:800}
.adv-big .up,.up{color:#4ade80}.adv-big .dn,.dn{color:#f87171}
.adv-big span{font-size:13px}
.adv-spark{border-radius:8px;background:rgba(0,0,0,.25);padding:2px 0;margin-top:4px}
.adv-bars{display:flex;gap:3px;align-items:flex-end;height:38px;margin-top:4px}
.adv-bars i{flex:1;max-width:24px;background:linear-gradient(#7fdcff,#2f6d8f);border-radius:3px 3px 0 0}
.adv-opts{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.adv-opt{flex:1 1 44%;display:flex;justify-content:space-between;gap:6px;align-items:center;text-align:left;padding:7px 9px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:inherit;font-size:12px}
.adv-opts.wide .adv-opt{flex-basis:100%}
.adv-opt small{opacity:.7}
.adv-opt b{color:#ffd277;white-space:nowrap}
.adv-opt.on{outline:2px solid #ff7a93;background:rgba(255,122,147,.18)}
.adv-opt.won{border-color:#4ade80;background:rgba(74,222,128,.15)}
.adv-opt:disabled{opacity:.55}
.adv-slip{margin-top:8px;padding:8px;border-radius:10px;background:rgba(0,0,0,.28)}
.adv-chips{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
.adv-chip{border-radius:50%;width:42px;height:42px;border:3px dashed rgba(255,255,255,.8);background:#7a1f3d;color:#fff;font-weight:800;font-size:12px}
.adv-chip.on{outline:3px solid #ffe9b8}
.adv-mine{margin-top:6px}
.adv-row{display:flex;justify-content:space-between;gap:8px;padding:6px 8px;margin:3px 0;border-radius:9px;background:rgba(255,255,255,.06);font-size:12px}`;
  document.head.append(s);
}
