// Party planning, discovery and incident rules. Pure functions (no THREE, no DOM) so they can be unit-tested.
import { RNG, hashStr } from '../core.js';

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Day 1 is a Monday. */
export const weekdayIndex = (day) => (((day - 1) % 7) + 7) % 7;
export const weekday = (day) => WEEKDAYS[weekdayIndex(day)];
export const absHour = (day, hour) => (day - 1) * 24 + hour;

/** {start, end} in absolute hours: from `window[0]` on `day` until `window[1]` the next morning. */
export function partyWindow(day, data) {
  const [s, e] = data.window || [19, 3];
  return { start: absHour(day, s), end: absHour(day + (e <= s ? 1 : 0), e) };
}
export const isActive = (p, data, day, hour) => { const w = partyWindow(p.day, data), t = absHour(day, hour); return t >= w.start && t < w.end; };
export const isOver = (p, data, day, hour) => absHour(day, hour) >= partyWindow(p.day, data).end;

const weighted = (r, items, w) => {
  const tot = items.reduce((a, it) => a + Math.max(0, w(it)), 0); if (tot <= 0) return null;
  let x = r.next() * tot;
  for (const it of items) { x -= Math.max(0, w(it)); if (x < 0) return it; }
  return items[items.length - 1];
};
const take = (r, arr, n) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, Math.max(0, n)); };

export const allThemes = (data, extra = []) => [...(data.themes || []), ...(extra || [])];
const fitsVenue = (t, kind) => !t.venues || !t.venues.length || t.venues.includes(kind);

/**
 * planDay(day, data, o) -> parties for that evening (deterministic for a given seed, day and theme list).
 * o: {seed, themes (extra AI themes), pool: [npc ids that can be guests], venues: [keys that exist in the world]}
 */
export function planDay(day, data, o = {}) {
  const r = new RNG(hashStr(`party:${o.seed || 0}:${day}`)), wd = weekdayIndex(day);
  const out = [];
  let count = r.next() < (data.odds?.[wd] ?? 0) ? 1 : 0;
  if (count && r.next() < (data.second?.[wd] ?? 0)) count = 2;
  const venues = (data.venues || []).filter(v => !o.venues || o.venues.includes(v.key));
  const themes = allThemes(data, o.themes);
  const used = new Set();
  for (let i = 0; i < count; i++) {
    const v = weighted(r, venues.filter(x => !used.has(x.key)), x => x.weight ?? 1); if (!v) break;
    const fits = themes.filter(t => fitsVenue(t, v.kind)); if (!fits.length) continue;
    used.add(v.key);
    const t = weighted(r, fits, x => (x.ai ? 1.5 : 1));
    const sw = { cozy: 3, lively: 4, packed: 2 + (wd === 4 || wd === 5 ? 2 : 0) };
    const size = weighted(r, ['cozy', 'lively', 'packed'], s => sw[s]);
    const [lo, hi] = data.sizes?.[size] || [4, 8];
    const guests = Math.min(v.cap || 99, r.int(lo, hi));
    const host = v.host || (data.promoters?.length ? data.promoters[r.int(0, data.promoters.length - 1)] : null);
    const nNamed = Math.min(guests - 1, { cozy: r.int(1, 2), lively: r.int(2, 3), packed: r.int(3, 5) }[size]);
    const named = take(r, (o.pool || []).filter(id => id !== host), nNamed);
    const music = t.music && t.music.length ? t.music[r.int(0, t.music.length - 1)] : null;
    out.push({
      id: `d${day}-${i}`, day, venue: v.key, kind: v.kind, private: !!v.private,
      theme: t.id, themeName: t.name, sign: t.sign || t.name.toUpperCase(), size, guests, host, named,
      music: music || null, art: r.next() < (t.art || 0), bar: t.bar !== false,
    });
  }
  return out;
}

/**
 * How the player hears about a party, or null. ctx: {contacts: Set, known: Set (people the player has talked to), rnd: () => [0,1)}.
 * Friends (contacts) text an invite, acquaintances spread the word, otherwise maybe a flyer.
 */
export function discover(p, data, ctx) {
  const people = [p.host, ...(p.named || [])].filter(Boolean);
  const friend = people.find(id => ctx.contacts?.has(id));
  if (friend) return { how: 'invite', from: friend };
  const acq = people.find(id => ctx.known?.has(id));
  if (acq && ctx.rnd() < (data.discovery?.tip ?? 0.85)) return { how: 'word', from: acq };
  const chance = p.private ? (data.discovery?.privateFlyer ?? 0.15) : (data.discovery?.flyer ?? 0.35);
  if (ctx.rnd() < chance) return { how: 'flyer' };
  return null;
}

/** Fill {slots}; unknown slots are dropped. */
export const fillT = (t, s) => String(t).replace(/\{(\w+)\}/g, (_, k) => (s[k] ?? '')).replace(/\s+/g, ' ').trim();

/** 1-3 things that happened at a finished party (more at busier ones). names: {a, b, host, venue, themes (extra)}. */
export function incidentsFor(p, data, names, seed = 0) {
  const r = new RNG(hashStr(`incidents:${seed}:${p.id}`));
  const t = allThemes(data, names.themes).find(x => x.id === p.theme) || {};
  const pool = [...new Set([...(t.incidents || []), ...(data.incidents || [])])];
  const n = { cozy: 1, lively: r.int(1, 2), packed: r.int(2, 3) }[p.size] || 1;
  const s = { a: names.a, b: names.b, host: names.host, venue: names.venue, theme: p.themeName, n: p.guests };
  // theme-specific incidents first, so the party's flavor always shows up
  const own = take(r, t.incidents || [], 1), rest = take(r, pool.filter(x => !own.includes(x)), n - own.length);
  return [...own, ...rest].map(x => fillT(x, s));
}

const str = (v, lo, hi) => (typeof v === 'string' && v.trim().length >= lo && v.trim().length <= hi ? v.trim() : null);
const SLOTS = new Set(['a', 'b', 'host', 'venue', 'theme', 'n']);
/** Validates an AI-invented theme ({name, blurb, sign, lines[], incidents[]}) into a theme record, or null. */
export function validTheme(j, existing = []) {
  if (!j || typeof j !== 'object') return null;
  const name = str(j.name, 3, 40), blurb = str(j.blurb, 10, 180);
  if (!name || !blurb || /[{}<>]/.test(name + blurb)) return null;
  const id = 'ai_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);
  if (existing.some(t => t.id === id || String(t.name).toLowerCase() === name.toLowerCase())) return null;
  const lines = (Array.isArray(j.lines) ? j.lines : []).map(l => str(l, 4, 140)).filter(l => l && !/[{}<>]/.test(l)).slice(0, 4);
  const incidents = (Array.isArray(j.incidents) ? j.incidents : []).map(l => str(l, 10, 200))
    .filter(l => l && !/[<>]/.test(l) && [...l.matchAll(/\{(\w+)\}/g)].every(m => SLOTS.has(m[1]))).slice(0, 3);
  if (!lines.length) return null;
  const sign = (str(j.sign, 2, 24) || name.slice(0, 24)).toUpperCase().replace(/[{}<>]/g, '');
  return { id, name, sign, blurb, lines, incidents, venues: ['home', 'arcade', 'gallery', 'music_school'], music: ['newark', 'portland', 'detroit', null], art: 0.3, dance: 0.35, props: [], ai: true };
}
