// Parties: a few evenings a week (mostly Fridays and Saturdays) an underused venue or a friend's home hosts a party from 7 PM to 3 AM.
// Planning is deterministic per day (js/parties/plan.js + data/parties.json). Friends text invites, acquaintances spread the word,
// flyers land in the News app. Parties are "lazy": only decorated when the player walks in; otherwise they resolve after the fact
// into incidents that feed NextGossip (and sometimes the News). AI invents an extra theme now and then.
import { G, bus, RNG, hashStr, rng } from './core.js';
import { toast } from './ui.js';
import { ai } from './ai.js';
import { planDay, discover, isActive, isOver, incidentsFor, validTheme, weekday, fillT, partyWindow, absHour, allThemes } from './parties/plan.js';
import { decorate, stopMusic as stopPartyMusic } from './parties/decor.js';
import { registerType } from './interiors.js';
import { buildRailroadFlat, buildVictorianParlor } from './interiors/residences.js';

export { WEEKDAYS, weekday } from './parties/plan.js';
export const stopMusic = stopPartyMusic;

const RESIDENCES = new Set(['party_flat', 'party_victorian']);
const HISTORY = 20, MAX_AI_THEMES = 12;
const D = () => G.data.parties || {};
const S = () => {
  const f = G.state.flags;
  const s = f.parties || (f.parties = {});
  s.seed ??= rng.int(1, 1e9);
  for (const k of ['plans', 'known', 'acquaint', 'announced', 'resolved', 'attended']) s[k] ||= {};
  s.history ||= []; s.themes ||= [];
  return s;
};
const npcs = () => G.mods.npcs;
const apps = () => G.mods.apps;
const npcById = (id) => (id && npcs()?.byId?.(id)) || null;
const nameOf = (id) => npcById(id)?.name || (G.data.npcs?.named || []).find(n => n.id === id)?.name || 'a friend';
const firstName = (id) => nameOf(id).split(' ')[0];
const building = (key) => G.world?.byKey?.[key] || null;
export const venueName = (key) => building(key)?.name || key;
const districtOf = (key) => { const b = building(key); return (b && G.world.district?.(b.x, b.z)) || 'the city'; };
const now = () => ({ day: G.clock.day, hour: G.clock.hour });

// ------------------------------------------------------------------------------------------------ plans
function guestPool() {
  const hosts = new Set((D().venues || []).map(v => v.host).filter(Boolean));
  return (npcs()?.named || []).filter(n => n.role !== 'cop' && !n.pet && !hosts.has(n.id)).map(n => n.id).sort();
}
/** Plans for a day (created once and saved, so later AI themes don't reshuffle a day already announced). */
export function plansFor(day) {
  const s = S();
  if (!s.plans[day]) {
    const venues = (D().venues || []).map(v => v.key).filter(k => building(k));
    s.plans[day] = planDay(day, D(), { seed: s.seed, themes: s.themes, pool: guestPool(), venues });
  }
  return s.plans[day];
}
const recent = () => { const d = G.clock.day; return [...plansFor(d - 1), ...plansFor(d)]; };
const themeOf = (p) => allThemes(D(), S().themes).find(t => t.id === p.theme) || {};
export const activeNow = () => recent().filter(p => isActive(p, D(), G.clock.day, G.clock.hour));
export const activeAt = (key) => activeNow().find(p => p.venue === key) || null;
export const isKnown = (p) => !!S().known[p.id];

function slots(p) {
  const t = themeOf(p);
  return { host: p.host ? nameOf(p.host) : 'Somebody', venue: venueName(p.venue), theme: p.themeName, weekday: weekday(p.day), blurb: t.blurb || '', district: districtOf(p.venue), n: p.guests };
}

// ------------------------------------------------------------------------------------------------ door hooks (called by interiors.js)
/** null = no opinion, true = let the player in regardless of opening hours, string = refusal message. */
export function doorGate(b) {
  if (!b || !b.key) return null;
  const p = activeAt(b.key);
  if (p) return p.private && !isKnown(p) ? `Music and laughter inside, but you're not on the list. (${firstName(p.host)}'s private party — you need an invite.)` : true;
  if (RESIDENCES.has(b.interior)) {
    const v = (D().venues || []).find(x => x.key === b.key);
    return `Nobody answers the door.${v?.host ? ` (${nameOf(v.host)} lives here and throws parties some evenings.)` : ''}`;
  }
  return null;
}
export function doorLabel(b) {
  if (!b || !b.key) return null;
  const p = activeAt(b.key);
  if (p) return p.private && !isKnown(p) ? 'Private party' : 'Join party';
  return RESIDENCES.has(b.interior) ? 'Knock' : null;
}

// ------------------------------------------------------------------------------------------------ word of mouth
function contactsSet() { const c = G.state.flags.messages?.contacts || {}; return new Set(Object.keys(c)); }

function announce(p) {
  const s = S(), d = D();
  s.announced[p.id] = true;
  if (s.known[p.id]) return;
  const r = new RNG(hashStr(`disc:${s.seed}:${p.id}`));
  const res = discover(p, d, { contacts: contactsSet(), known: new Set(Object.keys(s.acquaint)), rnd: () => r.next() });
  if (!res) return;
  const sl = slots(p);
  if (res.how === 'invite') {
    const text = fillT(r.pick(d.invites || ['{theme} at {venue} tonight, come by after 7!']), sl);
    if (!apps()?.postToContact?.(res.from, text)) return;
  } else if (res.how === 'word') {
    apps()?.gossipPost?.({ author: res.from, kind: 'chat', text: fillT(r.pick(d.word || ['{theme} at {venue} tonight.']), sl), proof: 'There really is a party tonight.', delay: 1500 });
  } else {
    const f = r.pick(d.flyers || [{ title: '🎉 {theme}', body: '{venue}, tonight from 7.' }]);
    apps()?.notify?.({ title: fillT(f.title, sl), body: fillT(f.body, sl) });
  }
  s.known[p.id] = { how: res.how, from: res.from || null, day: G.clock.day };
}

function onTalk(n) {
  if (!n || !n.id || !G.state) return;
  const s = S();
  s.acquaint[n.id] = G.clock.day;
  for (const p of recent()) {
    if (s.known[p.id] || isOver(p, D(), G.clock.day, G.clock.hour)) continue;
    if (p.host !== n.id && !(p.named || []).includes(n.id)) continue;
    s.known[p.id] = { how: 'word', from: n.id, day: G.clock.day };
    setTimeout(() => toast(`🎉 ${n.name.split(' ')[0]} mentioned a ${p.themeName} at ${venueName(p.venue)} tonight — it's in Plus One.`), 1200);
  }
}

// ------------------------------------------------------------------------------------------------ resolve (lazy simulation)
function resolve(p, quiet) {
  const s = S(), d = D();
  s.resolved[p.id] = true;
  const named = (p.named || []).filter(id => npcById(id));
  const r = new RNG(hashStr(`res:${s.seed}:${p.id}`));
  const gp = d.guests?.first || ['Sam'];
  const a = named[0] ? nameOf(named[0]) : r.pick(gp), b = named[1] ? nameOf(named[1]) : r.pick(gp.filter(x => x !== a));
  const incidents = incidentsFor(p, d, { a, b, host: p.host ? nameOf(p.host) : 'The host', venue: venueName(p.venue), themes: s.themes }, s.seed);
  s.history.unshift({ id: p.id, day: p.day, venue: p.venue, name: venueName(p.venue), theme: p.themeName, size: p.size, guests: p.guests, incidents, attended: !!s.attended[p.id], known: !!s.known[p.id] });
  if (s.history.length > HISTORY) s.history.length = HISTORY;
  if (quiet) return;
  // attendees post about it on NextGossip (a few hours of in-game delay feels natural; real delay is seconds)
  const authors = [...named, p.host].filter(Boolean);
  incidents.slice(0, 2).forEach((text, i) => {
    const author = authors[i % Math.max(1, authors.length)];
    apps()?.gossipPost?.({ author, kind: 'seen', text, proof: `There really was a ${p.themeName} at ${venueName(p.venue)}.`, delay: 2000 + i * 9000,
      instruction: `You were at a party last night (${p.themeName} at ${venueName(p.venue)}). Post about this moment in your own voice: "${text}"` });
  });
  if (p.size === 'packed' && r.chance(0.5) && (d.news || []).length) {
    const t = r.pick(d.news), sl = slots(p);
    apps()?.notify?.({ title: fillT(t.title, sl), body: fillT(t.body, sl) });
  }
}

// ------------------------------------------------------------------------------------------------ AI themes
let aiBusy = false;
async function inventTheme() {
  const s = S();
  if (aiBusy || !ai.available || s.themes.length >= MAX_AI_THEMES || s.aiDay === G.clock.day) return;
  aiBusy = true; s.aiDay = G.clock.day;
  try {
    const have = allThemes(D(), s.themes).map(t => t.name).join(', ');
    const res = await ai.chat({
      json: true, max_tokens: 380, timeout: 20000,
      system: `You invent house-party themes for a cozy San Francisco life-sim game (think mid-2000s SF: indie bands, thrift stores, fog, burritos). ${ai.tone} Reply with JSON only.`,
      messages: [{ role: 'user', content: `Invent ONE new, specific, fun party theme that is not one of: ${have}. JSON: {"name": "2-5 words", "sign": "short banner text", "blurb": "one sentence describing the party", "lines": ["3 short things a guest might say"], "incidents": ["2 short funny things that happened at the party, using {a} and {b} for guests and {venue} for the place"]}` }],
    });
    const t = validTheme(ai.parseJSON(res?.text), allThemes(D(), s.themes));
    if (t) { s.themes.push(t); console.info('[parties] new AI theme:', t.name); }
  } catch (e) { console.warn('[parties] theme invention failed', e); } finally { aiBusy = false; }
}

// ------------------------------------------------------------------------------------------------ inside a party
function guestDef(id, p) {
  const n = npcById(id); if (!n) return null;
  const greets = [`Hey, you made it! Isn't this ${p.themeName} great?`, `Oh hi! I didn't know you'd be here. Grab a drink!`, `Fancy meeting you here. ${venueName(p.venue)} cleans up nice, huh?`];
  return {
    id, name: n.name, title: n.title, look: n.look, lines: (n.def && n.def.lines) || n.lines || [],
    persona: `You are ${n.name}, ${n.title}. Personality: ${(n.personality?.traits || []).join(', ')}; you talk ${n.personality?.style || 'casually'}.`,
    partyGreet: greets[hashStr(id + p.id) % greets.length],
  };
}
function buyDrink(free, soda) {
  if (soda) { toast('🥤 A cold soda. Very responsible.'); return; }
  if (!free) {
    if ((G.state.player.money || 0) < 6) { toast('Six bucks for a drink — you\'re a little short.'); return; }
    G.addMoney(-6);
  }
  G.mods.interiors?.drink?.(1);
  G.state.stats.drinks = (G.state.stats.drinks || 0) + 1;
  toast(free ? '🍹 The host\'s mystery punch. Strong.' : '🍹 One pop-up cocktail, -$6.');
}

function onBuilt({ b, interior: rec }) {
  if (!b || !b.key || !rec) return;
  const p = activeAt(b.key); if (!p || (p.private && !isKnown(p))) return;
  const s = S(), t = themeOf(p);
  const host = p.host ? guestDef(p.host, p) : null;
  if (host) {
    host.lines = [...(t.lines || []).slice(0, 2), ...host.lines.slice(0, 2)];
    host.partyGreet = p.private ? `You came! Welcome to my place. ${t.blurb || ''} Make yourself at home.` : `Welcome to the ${p.themeName}! ${t.blurb || ''} Glad you found us.`;
  }
  try {
    decorate(rec, p, {
      theme: t, data: D(), host, guestDefs: (p.named || []).map(id => guestDef(id, p)).filter(Boolean),
      onTalk: (id) => { s.acquaint[id] = G.clock.day; }, drink: buyDrink,
      isOver: () => !isActive(p, D(), G.clock.day, G.clock.hour),
    });
  } catch (e) { console.error('[parties] decorate failed', e); return; }
  if (!s.known[p.id]) s.known[p.id] = { how: 'walk-in', from: null, day: G.clock.day };
  if (s.attended[p.id]) return;
  s.attended[p.id] = true;
  const st = G.state.stats; st.partiesAttended = (st.partiesAttended || 0) + 1;
  const first = st.partiesAttended === 1, pts = first ? 10 : 3;
  st.points = (st.points || 0) + pts;
  toast(`🎉 ${p.themeName} at ${venueName(p.venue)} — ${D().sizeLabel?.[p.size] || p.size}. +${pts} points`);
  G.log({ icon: '🎉', cat: 'people', text: `Went to a ${p.themeName} at ${venueName(p.venue)}`, pts });
}

// ------------------------------------------------------------------------------------------------ module lifecycle
let tick = 0;
export function init() {
  registerType('party_flat', buildRailroadFlat);
  registerType('party_victorian', buildVictorianParlor);
  bus.on('npc:talk', onTalk);
  bus.on('interior:built', onBuilt);
}

export function update(dt) {
  if (!G.started || !G.state) return;
  tick -= dt; if (tick > 0) return;
  tick = 2;
  const s = S(), day = G.clock.day, hour = G.clock.hour, nowAbs = absHour(day, hour);
  // word gets around from late morning (or right away if you only got up in the evening)
  if (hour >= 10) for (const p of plansFor(day)) if (!s.announced[p.id] && !isOver(p, D(), day, hour)) announce(p);
  for (const p of [...plansFor(day - 2), ...plansFor(day - 1), ...plansFor(day)]) {
    if (s.resolved[p.id] || !isOver(p, D(), day, hour)) continue;
    resolve(p, nowAbs - partyWindow(p.day, D()).end > 30);
  }
  for (const k of Object.keys(s.plans)) if (+k < day - 3) delete s.plans[k];
  for (const k of ['announced', 'resolved', 'known', 'attended']) for (const id of Object.keys(s[k])) { const m = /^d(\d+)-/.exec(id); if (m && +m[1] < day - 7) delete s[k][id]; }
  if (hour >= 12 && hour < 18) inventTheme();
}

/** What the Plus One app lists: known parties today (or still running from last night), soonest first. */
export function listing() {
  const s = S(), d = D(), day = G.clock.day, hour = G.clock.hour;
  return recent().filter(p => s.known[p.id] && !isOver(p, d, day, hour)).map(p => {
    const w = partyWindow(p.day, d), t = themeOf(p);
    const friends = [p.host, ...(p.named || [])].filter(id => id && (s.acquaint[id] || contactsSet().has(id))).map(nameOf);
    return { p, theme: t, how: s.known[p.id], venue: venueName(p.venue), b: building(p.venue), live: isActive(p, d, day, hour), startsIn: w.start - absHour(day, hour), friends, host: p.host ? nameOf(p.host) : null, attended: !!s.attended[p.id] };
  });
}
export const history = () => S().history;
export const badge = () => listing().filter(x => !x.attended).length;
export const fromName = nameOf;
