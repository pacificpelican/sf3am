// Sales desk at Bloopy Labs: text the owners of businesses around the city and pitch Bloopy. Each lead gets up to three messages;
// replies come from the AI engine when it is available and from the written lines in data/startup.json (scored on the pitch) otherwise.
// Every pitch pays a wage, a closed deal adds commission (a few per day), and a business only ever signs up once.
import { G, bus, el, hashStr, money, clamp } from '../core.js';
import { openModal, toast } from '../ui.js';
import { ai } from '../ai.js';

const D = () => G.data.startup || {};
const S = () => D().sales || {};
const PAY = () => ({ min: 18, max: 45, perDay: 3, maxMessages: 3, perAttempt: 50, weeklySalary: 500, salaryEveryDays: 7, ...(D().pay || {}) });
const fl = () => G.state.flags;
const pick = (a, h = Math.floor(Math.random() * 1e6)) => a[h % a.length];
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
const KINDS = new Set(['shop', 'cafe', 'bakery', 'bookstore', 'pawn', 'electronics', 'bar', 'gym', 'hotel', 'museum', 'library', 'cardroom', 'comedy', 'club']);
const meName = () => String(G.state.player.name || '').trim() || 'your rep';

let leadsDay = 0, leads = [], threads = new Map();
export function resetSales() { leadsDay = 0; leads = []; threads = new Map(); }

export function activateSalary() {
  if (!G.state?.flags) return;
  const f = fl();
  if (f.startup_salary && typeof f.startup_salary === 'object') return;
  const interval = Math.max(1, PAY().salaryEveryDays || 7);
  f.startup_salary = { startedOn: G.clock.day, nextDay: G.clock.day + interval, checks: 0 };
}

export function salaryChecksDue(nextDay, day, interval = 7) {
  const every = Math.max(1, Number(interval) || 7);
  const due = Number(nextDay), current = Number(day);
  if (!Number.isFinite(due) || !Number.isFinite(current) || current < due) return 0;
  return Math.floor((current - due) / every) + 1;
}

export function settleSalary() {
  if (!G.state?.flags?.startup_met) return 0;
  activateSalary();
  const p = PAY(), salary = fl().startup_salary;
  const interval = Math.max(1, p.salaryEveryDays || 7);
  const next = Number(salary.nextDay);
  if (!Number.isFinite(next)) {
    salary.startedOn = G.clock.day;
    salary.nextDay = G.clock.day + interval;
    salary.checks = salary.checks || 0;
    return 0;
  }
  const checks = salaryChecksDue(next, G.clock.day, interval);
  if (!checks) return 0;
  const pay = Math.max(0, p.weeklySalary || 0) * checks;
  salary.nextDay += checks * interval;
  salary.checks = (salary.checks || 0) + checks;
  if (pay) {
    G.addMoney(pay);
    G.log?.({ icon: '💵', cat: 'work', text: checks === 1 ? 'Received the weekly Bloopy Labs paycheck' : `Received ${checks} weekly Bloopy Labs paychecks`, money: pay });
    toast(`💵 Bloopy Labs paycheck: +${money(pay)}.`);
  }
  return pay;
}

let salaryBound = false;
export function initSales() {
  if (salaryBound) return;
  salaryBound = true;
  bus.on('newday', settleSalary);
  bus.on('state:loaded', settleSalary);
}

/** {total, today, perDay}: deals you closed overall and today. */
export function dealStats() {
  const d = fl().startup_day;
  return { total: fl().startup_deals || 0, today: d && d.day === G.clock.day ? d.n : 0, perDay: PAY().perDay };
}

function makeLead(b) {
  const h = hashStr(`${b.key || b.id}|${G.clock.day}`), s = S();
  const kind = (b.shopKind && s.pain?.[b.shopKind]) ? b.shopKind : (b.interior || 'shop');
  const pains = s.pain?.[kind] || s.pain?.[b.interior] || s.pain?.default || ['wasted time'];
  return { id: String(b.key || b.id), biz: b.name, kind, contact: pick(s.contacts || ['Sam'], h), role: s.roles?.[b.interior] || s.roles?.default || 'manager', pain: pick(pains, h >> 3), hard: 0.1 + ((h >> 5) % 40) / 100 };
}

function refreshLeads() {
  if (leadsDay === G.clock.day && leads.length) return;
  leadsDay = G.clock.day; threads = new Map();
  const closed = new Set(fl().startup_closed || []);
  const pool = (G.world?.buildings || []).filter(b => b.enterable && b.name && b.key !== 'player_apartment' && b.key !== 'bloopy_labs' && KINDS.has(b.interior) && !closed.has(String(b.key || b.id)));
  pool.sort((a, b) => hashStr(`${a.id}|${G.clock.day}`) - hashStr(`${b.id}|${G.clock.day}`));
  leads = pool.slice(0, 4).map(makeLead);
  const r = S().rival;
  if (r) leads.push({ id: 'rival', rival: true, biz: r.biz, kind: r.kind, contact: r.contact, role: r.role, pain: (r.pain || [''])[0], hard: 1 });
}

const thread = lead => { let t = threads.get(lead.id); if (!t) threads.set(lead.id, t = { msgs: [], interest: 2, done: null, pay: 0 }); return t; };
const sent = th => th.msgs.filter(m => m.me).length;

/** Offline scoring of a pitch: specific, friendly, short and about their needs scores well; spam and rudeness do not. */
function score(lead, text) {
  const t = text.toLowerCase(), s = S(), words = t.split(/\s+/).filter(Boolean).length;
  let sc = words < 5 ? -2 : words <= 50 ? 1 : -0.5;
  const has = (tok, min = 4) => tok.length >= min && t.includes(tok);
  if (lead.biz.toLowerCase().split(/\W+/).some(w => has(w)) || has(lead.contact.toLowerCase(), 3)) sc += 1;
  if (lead.pain.toLowerCase().split(/\W+/).some(w => has(w))) sc += 2;
  sc += Math.min(2, (s.benefits || []).filter(w => t.includes(w)).length * 0.7);
  if (t.includes('?')) sc += 0.5;
  if ((s.spam || []).some(w => t.includes(w))) sc -= 2;
  if ((s.rude || []).some(w => t.includes(w))) sc -= 4;
  return sc;
}

async function aiReply(lead, th) {
  const sys = `You are ${lead.contact}, the ${lead.role} of ${lead.biz}, a ${lead.kind} in San Francisco. A sales rep from Bloopy Labs is texting you to pitch Bloopy, an AI phone assistant app. You are busy and a bit skeptical, and your main pain point is ${lead.pain}. Reply to the latest text in character in at most 30 words, no emojis. Then rate how convinced you are from 0 to 10 (be stingy: vague or pushy pitches get 3 or less; specific, friendly ones about your pain point get 7 or more). JSON only: {"reply":"...","interest":0}`;
  const r = await ai.chat({ system: sys, messages: th.msgs.map(m => ({ role: m.me ? 'user' : 'assistant', content: m.t })), json: true, max_tokens: 120, timeout: 15000 });
  const j = r && ai.parseJSON(r.text);
  if (!j || typeof j.reply !== 'string' || !j.reply.trim()) return null;
  const n = Math.round(Number(j.interest));
  return { reply: j.reply.trim().slice(0, 220), interest: Number.isFinite(n) ? clamp(n, 0, 10) : null };
}

async function respond(lead, th, text) {
  const vars = { contact: lead.contact, biz: lead.biz, pain: lead.pain, me: meName() };
  if (lead.rival) {
    const r = S().rival, last = sent(th) >= PAY().maxMessages;
    return { reply: last ? r.final : pick(r.replies), interest: 0 };
  }
  const heur = clamp(Math.round(th.interest + Math.max(-2, score(lead, text) * 1.1 - lead.hard * 2.5 + (Math.random() - 0.5))), 0, 10);
  const a = await aiReply(lead, th);
  const interest = a && a.interest != null ? Math.round((a.interest + heur) / 2) : heur;
  if (a) return { reply: a.reply, interest, ai: true };
  const band = interest >= 7 ? 'warm' : interest >= 4 ? 'lukewarm' : 'cold';
  return { reply: fill(pick(S().reply?.[band] || ['Hmm.']), vars), interest };
}

function win(lead, th) {
  const p = PAY(), pay = p.min + Math.floor(Math.random() * (p.max - p.min + 1)), v = { biz: lead.biz, contact: lead.contact, pay: money(pay) };
  th.done = 'won'; th.pay = pay;
  G.addMoney(pay);
  const d = dealStats();
  fl().startup_deals = d.total + 1; fl().startup_day = { day: G.clock.day, n: d.today + 1 };
  fl().startup_closed = [...(fl().startup_closed || []), lead.id];
  G.log?.({ icon: '💼', cat: 'work', text: `Closed a Bloopy deal with ${lead.biz}`, money: pay });
  toast(`💼 ${fill(pick(S().won || ['Deal closed! +{pay}']), v)}`);
}

async function send(lead, text, ctl) {
  const th = thread(lead);
  th.msgs.push({ me: true, t: text });
  G.advanceTime(0.25);
  const attemptPay = Math.max(0, PAY().perAttempt || 0);
  if (attemptPay) {
    G.addMoney(attemptPay);
    G.log?.({ icon: '💼', cat: 'work', text: `Made a Bloopy sales pitch to ${lead.biz}`, money: attemptPay });
    toast(`💼 Sales attempt: +${money(attemptPay)}.`);
  }
  ctl.busy = true; ctl.draw();
  const r = await respond(lead, th, text);
  th.msgs.push({ t: fill(r.reply, { contact: lead.contact, biz: lead.biz, pain: lead.pain, me: meName() }), ai: !!r.ai });
  th.interest = r.interest;
  ctl.busy = false;
  const last = sent(th) >= PAY().maxMessages;
  if (!lead.rival && (r.interest >= 8 || (last && r.interest >= 7))) {
    if (dealStats().today >= PAY().perDay) { th.done = 'quota'; } else win(lead, th);
  } else if (last) {
    th.done = 'lost';
    th.msgs.push({ sys: true, t: lead.rival ? 'Seen. (She is typing a joke about you.)' : fill(pick(S().decline || ['No thanks.']), { biz: lead.biz, me: meName() }) });
  }
  if (th.done === 'won') th.msgs.push({ t: fill(pick(S().accept || ['Deal.']), { biz: lead.biz, me: meName(), contact: lead.contact }) });
  ctl.draw();
}

export function openSalesDesk() {
  refreshLeads();
  const body = el('div', { class: 'sd' });
  const ctl = { busy: false, draw: null, sel: null };
  let box = null;
  ctl.draw = () => {
    const keep = box && box.value, st = dealStats(), p = PAY();
    body.innerHTML = '';
    body.append(el('div', { class: 'sd-top' }, el('span', {}, `Deals today ${st.today}/${st.perDay}`), el('span', {}, `Pitch ${money(p.perAttempt)} · Commission ${money(p.min)}–${money(p.max)}`), el('span', {}, `Closed ${st.total}`)));
    const row = el('div', { class: 'sd-leads' });
    for (const l of leads) {
      const th = threads.get(l.id), cls = 'sd-lead' + (ctl.sel === l ? ' sel' : '') + (th?.done === 'won' ? ' won' : th?.done ? ' lost' : '');
      row.append(el('button', { class: cls, type: 'button', onclick: () => { ctl.sel = l; ctl.draw(); } }, el('b', {}, l.biz), el('span', {}, th?.done === 'won' ? '✔ signed' : th?.done ? '✖ passed' : l.rival ? 'rival' : l.kind)));
    }
    body.append(row);
    if (!leads.length) { body.append(el('p', { class: 'fine' }, 'No leads left today. Check back tomorrow.')); return; }
    const l = ctl.sel;
    if (!l) { body.append(el('p', { class: 'fine' }, S().intro || 'Pick a lead.')); return; }
    const th = thread(l), tl = el('div', { class: 'sd-thread' });
    tl.append(el('div', { class: 'sd-who' }, `${l.contact} · ${l.role} at ${l.biz}`));
    for (const m of th.msgs) tl.append(el('div', { class: 'sd-msg' + (m.me ? ' me' : m.sys ? ' sys' : ''), title: m.ai ? 'AI-generated' : '' }, m.t, m.ai ? el('i', { class: 'ai-tag' }, 'AI') : null));
    if (ctl.busy) tl.append(el('div', { class: 'sd-msg typing' }, '…'));
    if (th.done === 'won') tl.append(el('div', { class: 'sd-end won' }, `Deal closed · +${money(th.pay)}`));
    else if (th.done === 'quota') tl.append(el('div', { class: 'sd-end' }, `They're in! No commission, though. ${S().quota || 'You hit today\'s quota.'}`));
    else if (th.done) tl.append(el('div', { class: 'sd-end lost' }, 'No deal.'));
    body.append(tl);
    tl.scrollTop = tl.scrollHeight;
    if (th.done) return;
    if (dealStats().today >= p.perDay) { body.append(el('p', { class: 'fine' }, S().quota || 'Quota reached.')); return; }
    const vars = { contact: l.contact, biz: l.biz, me: meName() };
    const chips = el('div', { class: 'sd-chips' });
    for (const t of (th.msgs.length ? S().follow : S().openers) || []) chips.append(el('button', { class: 'btn small', type: 'button', onclick: () => { box.value = fill(t, vars); box.focus(); } }, fill(t, vars).slice(0, 34) + '…'));
    box = el('textarea', { class: 'sd-in', rows: 2, maxlength: 240, placeholder: `Text ${l.contact}…` });
    box.value = keep || '';
    box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } });
    const go = () => { const v = box.value.trim(); if (!v || ctl.busy) return; box.value = ''; send(l, v, ctl); };
    body.append(chips, el('div', { class: 'sd-row' }, box, el('button', { class: 'btn small primary', type: 'button', onclick: go }, 'Send')), el('p', { class: 'fine' }, `Message ${sent(th) + 1} of ${p.maxMessages}. Each text costs 15 minutes and pays ${money(p.perAttempt)}.`));
  };
  ctl.draw();
  openModal('💼 Sales Desk', body, { buttons: [{ label: 'Close' }] });
}
