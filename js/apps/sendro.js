// Sendro: the phone's peer-to-peer money app. Pay your contacts or ask them for money. Roughly 3 in 10 locals are generous,
// a quarter are penny-wise oddballs who also send tiny, oddly specific requests ($0.90 for a coffee pod), and the rest are fair.
// Cash stays in whole dollars: cents live in a "pocket change" jar so the HUD never shows fractions.
import { G, el, bus, rng, hashStr, clockStr } from '../core.js';
import { ai } from '../ai.js';
import { toast } from '../ui.js';
import { contactList, postToContact } from './messages.js';

const SS = () => (G.state.flags.sendro ||= { jar: 0, people: {}, incoming: [], outgoing: [], history: [], seq: 0, got: { day: 0, total: 0 }, reqT: null });
export const pendingRequests = () => (G.state && G.state.flags ? SS().incoming.length : 0);

const PERSONA_OVERRIDE = { cass_mulroney: 'generous' };
const personaOf = id => {
  if (PERSONA_OVERRIDE[id]) return PERSONA_OVERRIDE[id];
  const r = (hashStr('sendro:' + id) % 1000) / 1000;
  return r < 0.3 ? 'generous' : r < 0.55 ? 'quirky' : 'steady';
};
const KNOWN = { generous: ['💚 Generous', '#2f8f5a'], quirky: ['🪙 Penny-wise', '#8a5a2b'], steady: ['🙂 Fair', '#5c4a78'] };
const hoursNow = () => G.clock.day * 24 + G.clock.hour;
const first = n => String(n || 'Someone').replace(/^(Mr\.|Ms\.|Mrs\.|Officer|Dr\.|Big|Old|Fast)\s+/, '').split(' ')[0];

// ------------------------------------------------------------------ money (integer cents)
export const usd = c => `$${c % 100 ? (c / 100).toFixed(2) : c / 100}`;
const balanceC = () => Math.round(G.state.player.money * 100) + SS().jar;
function spend(c) {
  const s = SS();
  if (s.jar >= c) { s.jar -= c; return true; }
  const dollars = Math.ceil((c - s.jar) / 100);
  if (G.state.player.money < dollars) return false;
  G.addMoney(-dollars); s.jar = s.jar + dollars * 100 - c; return true;
}
function receive(c) {
  const s = SS(), t = s.jar + c, d = Math.floor(t / 100);
  s.jar = t % 100;
  if (d) G.addMoney(d); else if (G.audio && G.audio.sfx) G.audio.sfx('coin');
}
const person = id => (SS().people[id] ||= { lastOk: -999, lastAsk: -999, goodwill: 0, known: null, paidBack: 0, bonus: false });
const contacts = () => contactList().filter(c => !c.sys && !c.blocked);
const byId = id => contacts().find(c => c.id === id) || null;
function log(entry) {
  const s = SS();
  s.history.unshift({ id: ++s.seq, day: G.clock.day, hour: G.clock.hour, ...entry });
  if (s.history.length > 60) s.history.length = 60;
}

// ------------------------------------------------------------------ voices (AI when available, templates otherwise)
let pendingAI = 0;
/** AI text may only mention dollar amounts the game actually used. */
const amountsOk = (t, allowed) => (t.match(/\$\d+(?:\.\d{1,2})?/g) || []).every(m => allowed.includes(Math.round(parseFloat(m.slice(1)) * 100)));
async function aiLine(c, instruction, allowed = []) {
  if (!ai.available || pendingAI >= 2 || !c.info) return null;
  const i = c.info; pendingAI++;
  try {
    const res = await ai.chat({
      system: `You are ${i.name}, a ${String(i.title || 'local').toLowerCase()} in a stylised San Francisco video game, texting the player about a Sendro money request. Personality: ${(i.traits || []).join(', ') || 'friendly'}; you write ${i.style || 'casually'}. One short casual sentence (max 22 words), no hashtags, at most one emoji, no signature, never mention being an AI, nothing offensive. Only mention dollar amounts given to you.`,
      messages: [{ role: 'user', content: instruction }], max_tokens: 60, timeout: 6000,
    });
    const t = res && res.text ? res.text.replace(/^["'\s]+|["'\s]+$/g, '').replace(/\s+/g, ' ').replace(/\s*[-—]\s*[A-Z][\w.' ]{2,24}$/, '').slice(0, 200) : '';
    return t.length >= 6 && amountsOk(t, allowed) ? t : null;
  } catch { return null; } finally { pendingAI--; }
}
const pickOf = a => a[Math.floor(Math.random() * a.length)];
const FALLBACK = {
  ok: {
    generous: a => [`Sent! Pay it forward 💸`, `Of course. Don't mention it.`, `Done. Treat yourself, friend.`, `Sent you ${a}. Go be great.`],
    steady: a => [`${a} is what I can do. Don't spend it all in one place.`, `Here you go, ${a}. Good luck out there.`],
    quirky: a => [`Sent exactly ${a}. Do not ask how I got that number.`, `${a}. It's what my couch cushions yielded.`, `${a}, no more, no less. The universe is precise.`],
  },
  partial: { generous: a => [`That's the chunk I can spare this week: ${a}.`], steady: a => [`I can only swing ${a} right now, sorry.`], quirky: a => [`${a} is all I've got. Take it or leave it, but you can't leave it.`] },
  declined: {
    generous: () => [`Ugh, I'm tapped out right now. Rain check?`],
    steady: () => [`Tight week, sorry!`, `Can't swing it right now, rain check?`],
    quirky: () => [`I would, but my wallet is on a spiritual retreat.`, `Not today. The coins and I are not speaking.`],
  },
  cooldown: () => [`Ha, you literally just asked. Give me a day?`, `Easy there. Try me tomorrow.`],
  limit: () => [`Can't do it right now, sorry. Big week.`],
};
const thanks = { generous: ['Aw, you didn\u2019t have to! 💚', 'You\u2019re the best. Seriously.'], steady: ['Thanks!', 'Got it, thanks.'], quirky: ['Logged. Balance restored.', 'Received. I feel whole again.'] };

// ------------------------------------------------------------------ you ask them
function decide(c, ask) {
  const id = c.id, pr = personaOf(id), p = person(id), nowH = hoursNow(), s = SS();
  const sinceOk = nowH - p.lastOk, sinceAsk = nowH - p.lastAsk;
  p.lastAsk = nowH;
  if (sinceAsk < 3 || sinceOk < (pr === 'quirky' ? 12 : 36)) return { pay: 0, reason: 'cooldown', pr };
  const got = s.got.day === G.clock.day ? s.got.total : 0;
  let pay = 0, reason = 'declined';
  if (pr === 'generous') {
    const cap = (60 + (hashStr(id + G.clock.day) % 120)) * 100;
    if (Math.random() < 0.9) { pay = Math.min(ask, cap); reason = ask > cap ? 'partial' : 'ok'; }
  } else if (pr === 'steady') {
    const chance = (ask <= 2000 ? 0.75 : 0.5) + Math.min(0.2, p.goodwill * 0.07);
    if (Math.random() < chance) { pay = Math.min(ask, rng.int(10, 35) * 100); reason = pay < ask ? 'partial' : 'ok'; }
  } else if (Math.random() < 0.65) {
    pay = Math.min(ask, rng.int(110, 685)); reason = 'ok';
  }
  if (pay > 0 && got + pay > 30000) return { pay: 0, reason: 'limit', pr };
  return { pay, reason, pr };
}

function requestFrom(c, cents, note) {
  const s = SS(), o = decide(c, cents);
  s.outgoing.push({ id: ++s.seq, cid: c.id, name: c.name, asked: cents, note, due: Date.now() + rng.int(2500, 6500), out: o });
  postToContact(c.id, `Sendro request: ${usd(cents)}${note ? ' (' + note + ')' : ''}`, { me: true });
}

async function settleOutgoing(o) {
  const c = byId(o.cid), p = person(o.cid), a = usd(o.out.pay);
  if (o.out.pay > 0) {
    receive(o.out.pay);
    p.lastOk = hoursNow(); p.goodwill = Math.max(0, p.goodwill - 1);
    const s = SS(); if (s.got.day !== G.clock.day) s.got = { day: G.clock.day, total: 0 }; s.got.total += o.out.pay;
    log({ type: 'got', cid: o.cid, name: o.name, c: o.out.pay, note: o.note || 'Request' });
    bus.emit('log', { icon: '💸', cat: 'money', text: `${o.name} sent you ${a} on Sendro`, money: o.out.pay / 100 });
    toast(`💸 ${first(o.name)} sent you ${a}`);
  } else {
    log({ type: 'declined', cid: o.cid, name: o.name, c: o.asked, note: o.note || 'Request' });
    toast(`${first(o.name)} couldn't send anything this time`);
  }
  p.known = o.out.pr;
  if (!c) return;
  const key = o.out.reason, fb = key === 'cooldown' || key === 'limit' ? FALLBACK[key]() : FALLBACK[key][o.out.pr](a);
  const what = o.out.pay > 0 ? `You decided to send ${a}${o.out.reason === 'partial' ? ` (they asked for ${usd(o.asked)}, it is all you can spare)` : ''}.` : key === 'cooldown' ? 'They asked again too soon; tell them to wait a day.' : 'You decided not to send money this time.';
  const t = await aiLine(c, `The player asked you for ${usd(o.asked)} on Sendro${o.note ? ` ("${o.note}")` : ''}. ${what} Reply to them.`, [o.asked, o.out.pay]);
  postToContact(o.cid, t || pickOf(fb), { ai: !!t, silent: true });
}

// ------------------------------------------------------------------ you pay them
function sendTo(c, cents, note) {
  if (!spend(cents)) { toast("You don't have enough for that."); return false; }
  const p = person(c.id);
  if (cents >= 500) p.goodwill++;
  p.lastOk = Math.min(p.lastOk, hoursNow() - 36); // a thank-you resets their "you just asked" cooldown
  log({ type: 'sent', cid: c.id, name: c.name, c: cents, note: note || 'Payment' });
  bus.emit('log', { icon: '💸', cat: 'money', text: `Paid ${c.name} ${usd(cents)} on Sendro`, money: -cents / 100 });
  postToContact(c.id, `Sendro payment: ${usd(cents)}${note ? ' (' + note + ')' : ''}`, { me: true });
  toast(`💸 Sent ${usd(cents)} to ${first(c.name)}`);
  setTimeout(async () => {
    const t = await aiLine(c, `The player just paid you ${usd(cents)} on Sendro${note ? ` ("${note}")` : ''}. Say thanks in your voice.`, [cents]);
    postToContact(c.id, t || pickOf(thanks[personaOf(c.id)]), { ai: !!t, silent: true });
  }, rng.int(2500, 6000));
  return true;
}

// ------------------------------------------------------------------ they ask you
const QUIRKY = [['the coffee pod you borrowed', 90], ['a splash of oat milk', 140], ['your half of a bridge toll', 235], ['that one sticker', 75], ['a single dumpling', 120], ['one (1) avocado', 189], ['a pickle from the deli', 99], ['the tea bag you borrowed', 45], ['half a bus fare', 115], ['parking meter time', 175]];
const STEADY = [['your share of dinner', 1800], ['the concert ticket split', 2500], ['gas money', 1200], ['the pizza', 1400]];
const NOTE_FB = { quirky: item => [`for ${item}, no rush (small rush)`, `${item}. exactly this amount. thank you.`], steady: item => [`for ${item}, whenever you can`], generous: item => [`for ${item}, no pressure at all`] };

async function maybeRequest() {
  const s = SS(); if (s.incoming.length >= 2) return;
  const pool = contacts().filter(c => c.info && !s.incoming.some(r => r.cid === c.id));
  if (!pool.length) return;
  const wts = pool.map(c => ({ generous: 0.1, quirky: 1.4, steady: 0.7 }[personaOf(c.id)]));
  let r = Math.random() * wts.reduce((a, b) => a + b, 0), c = pool[0];
  for (let i = 0; i < pool.length; i++) { r -= wts[i]; if (r <= 0) { c = pool[i]; break; } }
  const pr = personaOf(c.id);
  const [item, base] = pr === 'quirky' ? pickOf(QUIRKY) : pickOf(STEADY);
  const cents = pr === 'quirky' ? base : Math.round(base * (0.8 + Math.random() * 0.5) / 50) * 50;
  const t = await aiLine(c, `Write a Sendro note asking the player for ${usd(cents)} to cover ${item}. Specific, ${pr === 'quirky' ? 'oddly precise and quirky' : 'friendly'}.`, [cents]);
  const note = t || pickOf(NOTE_FB[pr](item));
  const st = SS();
  if (st.incoming.length >= 2) return;
  st.incoming.unshift({ id: ++st.seq, cid: c.id, name: c.name, c: cents, item, note, ai: !!t, day: G.clock.day, hour: G.clock.hour, exp: hoursNow() + 72 });
  toast(`💸 ${first(c.name)} requested ${usd(cents)} on Sendro`);
  postToContact(c.id, `sent you a Sendro request for ${usd(cents)}. ${pr === 'quirky' ? 'it is a very specific number. thank you.' : 'no rush!'}`, { silent: true });
}

function payRequest(rq) {
  const c = byId(rq.cid);
  if (!spend(rq.c)) { toast("You don't have enough for that."); return false; }
  const s = SS(); s.incoming = s.incoming.filter(r => r.id !== rq.id);
  const p = person(rq.cid); p.goodwill++; p.paidBack++; p.known = personaOf(rq.cid);
  log({ type: 'sent', cid: rq.cid, name: rq.name, c: rq.c, note: rq.item });
  bus.emit('log', { icon: '💸', cat: 'money', text: `Paid ${rq.name} ${usd(rq.c)} for ${rq.item}`, money: -rq.c / 100 });
  toast(`💸 Paid ${first(rq.name)} ${usd(rq.c)}`);
  if (c) setTimeout(async () => {
    const t = await aiLine(c, `The player just paid your ${usd(rq.c)} request for ${rq.item}. Thank them in your voice.`, [rq.c]);
    postToContact(c.id, t || pickOf(thanks[personaOf(c.id)]), { ai: !!t, silent: true });
    // reliable payers earn a small thank-you gift once
    if (p.paidBack >= 3 && !p.bonus) { p.bonus = true; setTimeout(() => { const gift = pickOf([777, 555, 1111]); receive(gift); log({ type: 'got', cid: c.id, name: c.name, c: gift, note: 'Reliability bonus' }); bus.emit('log', { icon: '💸', cat: 'money', text: `${c.name} sent a ${usd(gift)} reliability bonus`, money: gift / 100 }); postToContact(c.id, `bonus for being so reliable: ${usd(gift)}. do not tell the others.`, { silent: true }); toast(`💸 ${first(c.name)} sent you ${usd(gift)}`); }, 5000); }
  }, rng.int(2500, 6000));
  return true;
}
function declineRequest(rq) {
  const s = SS(); s.incoming = s.incoming.filter(r => r.id !== rq.id);
  log({ type: 'declined-by-you', cid: rq.cid, name: rq.name, c: rq.c, note: rq.item });
  if (byId(rq.cid)) setTimeout(() => postToContact(rq.cid, pickOf(['no worries!', 'all good. forget I asked.', 'fair enough.']), { silent: true }), rng.int(2000, 5000));
}

// ------------------------------------------------------------------ lifecycle
export function initSendro() {
  const reset = () => { const s = G.state && G.state.flags ? SS() : null; if (s) s.reqT = null; };
  bus.on('game:start', reset);
  bus.on('state:loaded', reset);
}

export function updateSendro(dt) {
  if (!G.started || G.paused || !G.state || !G.state.flags) return;
  const s = SS(), now = Date.now();
  for (const o of s.outgoing.filter(x => x.due <= now)) { s.outgoing = s.outgoing.filter(x => x.id !== o.id); settleOutgoing(o); refresh(); }
  for (const r of s.incoming.filter(x => hoursNow() > x.exp)) {
    s.incoming = s.incoming.filter(x => x.id !== r.id);
    log({ type: 'expired', cid: r.cid, name: r.name, c: r.c, note: r.item });
    refresh();
  }
  if (s.reqT == null) s.reqT = 150 + Math.random() * 150;
  s.reqT -= dt;
  if (s.reqT <= 0) {
    s.reqT = 360 + Math.random() * 420; // every 6-13 minutes of play: not often
    if (!(G.mods.races && G.mods.races.isRacing && G.mods.races.isRacing()) && !(G.mode === 'inside' && G.interior && G.interior.name === 'Foundation Nightclub')) maybeRequest().then(refresh);
  }
}

// ------------------------------------------------------------------ UI
let tab = 'activity', sel = null, rerender = null;
const refresh = () => { if (rerender) rerender(); };
const CHIPS = [1, 5, 10, 25, 50, 100];

export function renderSendro(root, api) {
  injectCss();
  rerender = () => { if (root.isConnected && !sel) api.refresh(); else if (!root.isConnected) rerender = null; };
  if (sel && !byId(sel)) sel = null;
  if (sel) return drawForm(root, api, byId(sel));
  api.setBack(null);
  const s = SS(), bal = balanceC();
  root.append(
    el('div', { class: 'row sp' }, el('h3', { style: 'margin:4px 0;color:#7fe0a8' }, '💸 Sendro'), el('span', { class: 'tag', style: 'background:#1f6b46' }, 'friends & favors')),
    el('div', { class: 'sd-bal' }, el('div', { class: 'fine', style: 'margin:0' }, 'Your balance'), el('div', { class: 'sd-amt' }, usd(bal)), el('div', { class: 'fine', style: 'margin:0' }, 'Cash plus pocket change')));
  const tabs = el('div', { class: 'tabs' });
  for (const [id, label] of [['activity', `Activity${s.incoming.length ? ' (' + s.incoming.length + ')' : ''}`], ['send', 'Pay / Request']]) tabs.append(el('button', { class: tab === id ? 'on' : '', onclick: () => { tab = id; api.refresh(); } }, label));
  root.append(tabs);
  if (tab === 'send') return drawPeople(root, api);
  drawActivity(root, api, s, bal);
}

function drawActivity(root, api, s, bal) {
  if (s.incoming.length) root.append(el('h4', { style: 'margin:8px 0 2px;color:var(--amber)' }, 'Requests for you'));
  for (const r of s.incoming) {
    const can = bal >= r.c;
    root.append(el('div', { class: 'card sd-req' },
      el('div', { class: 'row sp' }, el('b', {}, r.name), el('span', { class: 'sd-money' }, usd(r.c))),
      el('div', { style: 'font-size:13px;margin:4px 0 8px' }, r.note, r.ai ? el('span', { class: 'ai-tag', title: 'AI-generated' }, 'AI') : null),
      el('div', { class: 'row', style: 'gap:8px' },
        el('button', { class: 'btn small primary', style: 'flex:1', disabled: can ? null : 'disabled', onclick: () => { if (payRequest(r)) api.refresh(); } }, `Pay ${usd(r.c)}`),
        el('button', { class: 'btn small', style: 'flex:1', onclick: () => { declineRequest(r); api.refresh(); } }, 'Decline')),
      can ? null : el('div', { class: 'fine', style: 'color:#ff9a7a' }, 'Not enough funds right now.')));
  }
  for (const o of s.outgoing) root.append(el('div', { class: 'card fine', style: 'margin:6px 0' }, `⏳ Waiting on ${first(o.name)} to answer your ${usd(o.asked)} request…`));
  root.append(el('h4', { style: 'margin:12px 0 2px;color:var(--amber)' }, 'Recent'));
  if (!s.history.length) root.append(el('p', { class: 'fine' }, 'Nothing yet. Pay a friend, or ask one for a hand. Some neighbors are more generous than others.'));
  const LABEL = { sent: 'You paid', got: 'Paid you', declined: 'Said no to your request', 'declined-by-you': 'You declined', expired: 'Request expired' };
  for (const h of s.history.slice(0, 25)) {
    const sign = h.type === 'got' ? '+' : h.type === 'sent' ? '−' : '';
    root.append(el('div', { class: 'sd-row' },
      el('div', { style: 'min-width:0;flex:1' }, el('b', {}, h.name), el('div', { class: 'fine', style: 'margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, `${LABEL[h.type] || ''} · ${h.note}`), el('div', { class: 'fine', style: 'margin:0' }, `D${h.day} ${clockStr(h.hour)}`)),
      el('span', { class: 'sd-money', style: `color:${h.type === 'got' ? '#7fe0a8' : h.type === 'sent' ? '#ffb36b' : '#9d93b5'}` }, `${sign}${usd(h.c)}`)));
  }
}

function drawPeople(root, api) {
  const list = contacts();
  if (!list.length) { root.append(el('p', { class: 'fine' }, 'No contacts yet. Chat with locals for a while; some will offer to swap numbers, and then they will show up here.')); return; }
  root.append(el('p', { class: 'fine', style: 'margin:8px 0 4px' }, 'Pick someone to pay or ask for money.'));
  for (const c of list) {
    const k = person(c.id).known && KNOWN[person(c.id).known];
    root.append(el('button', { class: 'contact-row', onclick: () => { sel = c.id; api.refresh(); } },
      el('span', { class: 'avatar' }, (c.name || '?')[0].toUpperCase()),
      el('span', { class: 'ct-main' }, el('b', {}, c.name), el('span', { class: 'ct-snip' }, c.title || '')),
      k ? el('span', { class: 'tag', style: `background:${k[1]}` }, k[0]) : null));
  }
}

function drawForm(root, api, c) {
  api.setBack(() => { sel = null; api.refresh(); });
  const k = person(c.id).known && KNOWN[person(c.id).known];
  root.append(el('div', { class: 'row', style: 'gap:10px;align-items:center' }, el('span', { class: 'avatar' }, (c.name || '?')[0].toUpperCase()), el('div', {}, el('b', {}, c.name), el('div', { class: 'fine', style: 'margin:0' }, c.title || '')), k ? el('span', { class: 'tag', style: `background:${k[1]};margin-left:auto` }, k[0]) : null));
  const amt = el('input', { type: 'number', min: 0.01, step: 0.01, max: 500, placeholder: '0.00', 'aria-label': 'Amount in dollars', style: 'width:100%;font-size:22px;text-align:center;margin:10px 0 4px' });
  const note = el('input', { placeholder: 'What\u2019s it for? (optional)', maxlength: 60, style: 'width:100%' });
  const msg = el('div', { class: 'fine', style: 'min-height:16px;color:#ff9a7a' });
  const chips = el('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' });
  for (const v of CHIPS) chips.append(el('button', { class: 'sd-chip', onclick: () => { amt.value = v; } }, '$' + v));
  for (const inp of [amt, note]) inp.addEventListener('keydown', e => e.stopPropagation());
  const read = () => {
    const v = parseFloat(amt.value), cents = Math.round(v * 100);
    if (!Number.isFinite(v) || cents < 1 || cents > 50000) { msg.textContent = 'Enter an amount between $0.01 and $500.'; return null; }
    return cents;
  };
  const done = t => { sel = null; tab = 'activity'; toast(t); api.refresh(); };
  root.append(amt, chips, el('div', { style: 'margin:10px 0 4px' }, note), msg,
    el('div', { class: 'row', style: 'gap:8px;margin-top:6px' },
      el('button', { class: 'btn primary', style: 'flex:1;margin:0', onclick: () => { const v = read(); if (v == null) return; if (v > balanceC()) { msg.textContent = "You don't have enough for that."; return; } if (sendTo(c, v, note.value.trim())) { sel = null; tab = 'activity'; api.refresh(); } } }, 'Pay'),
      el('button', { class: 'btn', style: 'flex:1;margin:0', onclick: () => { const v = read(); if (v == null) return; requestFrom(c, v, note.value.trim()); done(`Request sent to ${first(c.name)}`); } }, 'Request')),
    el('p', { class: 'fine' }, 'People answer in their own time. Their reply also shows up in Messages.'));
}

function injectCss() {
  if (document.getElementById('sendro-css')) return;
  const s = document.createElement('style'); s.id = 'sendro-css';
  s.textContent = `
.sd-bal{border-radius:16px;padding:12px;text-align:center;background:linear-gradient(150deg,#1f8f5a,#0d2a1d 85%);border:1px solid rgba(255,255,255,.18);box-shadow:0 6px 20px rgba(0,0,0,.4);margin-bottom:6px}
.sd-amt{font-size:32px;font-weight:800;color:#d7ffe8}
.sd-money{font-weight:800;white-space:nowrap}
.sd-req{border-color:#7fe0a8;box-shadow:0 0 12px rgba(127,224,168,.25)}
.sd-row{display:flex;gap:10px;align-items:center;padding:8px 2px;border-bottom:1px solid rgba(255,255,255,.08)}
.sd-chip{border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);border-radius:99px;padding:5px 14px;color:inherit;font-weight:700}`;
  document.head.append(s);
}
