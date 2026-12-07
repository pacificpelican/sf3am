import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { querySelector: () => ({ addEventListener() {} }), hidden: false };
const { weekday, weekdayIndex, planDay, discover, incidentsFor, validTheme, isActive, isOver, partyWindow } = await import('../../js/parties/plan.js');
const data = JSON.parse(readFileSync(new URL('../../data/parties.json', import.meta.url), 'utf8'));
const pool = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'];

test('day 1 is a Monday and the week wraps', () => {
  assert.equal(weekday(1), 'Monday');
  assert.equal(weekday(6), 'Saturday');
  assert.equal(weekday(8), 'Monday');
  assert.equal(weekdayIndex(14), 6);
});

test('the party window runs 7 PM to 3 AM the next morning', () => {
  const p = { day: 5 };
  assert.equal(isActive(p, data, 5, 18.9), false);
  assert.equal(isActive(p, data, 5, 19), true);
  assert.equal(isActive(p, data, 6, 2.5), true);
  assert.equal(isActive(p, data, 6, 3), false);
  assert.equal(isOver(p, data, 6, 3), true);
  assert.equal(partyWindow(5, data).end - partyWindow(5, data).start, 8);
});

test('planning is deterministic per seed and day', () => {
  const a = planDay(13, data, { seed: 7, pool }), b = planDay(13, data, { seed: 7, pool });
  assert.deepEqual(a, b);
  const days = Array.from({ length: 60 }, (_, i) => i + 1);
  assert.notDeepEqual(days.map(d => planDay(d, data, { seed: 7, pool }).length), days.map(d => planDay(d, data, { seed: 8, pool }).length));
});

test('about two parties a week, Saturdays far more likely than weekdays', () => {
  const perDay = Array(7).fill(0), withParty = Array(7).fill(0);
  let total = 0;
  const weeks = 400;
  for (let d = 1; d <= weeks * 7; d++) {
    const ps = planDay(d, data, { seed: 42, pool });
    total += ps.length; perDay[weekdayIndex(d)] += ps.length; if (ps.length) withParty[weekdayIndex(d)]++;
    for (const p of ps) {
      const v = data.venues.find(x => x.key === p.venue);
      assert.ok(p.guests >= 4 && p.guests <= (v.cap || 99));
      assert.ok(!p.named.includes(p.host) && p.named.length < p.guests);
      const t = data.themes.find(x => x.id === p.theme);
      assert.ok(!t.venues || t.venues.includes(p.kind), `${t.id} at ${p.kind}`);
      if (v.private) assert.equal(p.host, v.host);
    }
    if (ps.length === 2) assert.notEqual(ps[0].venue, ps[1].venue);
  }
  const perWeek = total / weeks;
  assert.ok(perWeek > 2 && perWeek < 3, `parties per week ${perWeek}`);
  assert.ok(withParty[5] / weeks > 0.75, 'Saturday usually has a party');
  assert.ok(perDay[5] > 3 * perDay[3], 'Saturday beats Thursday by a lot');
  assert.ok(withParty[0] / weeks < 0.12, 'Mondays are quiet');
});

test('venue filter keeps parties at buildings that exist', () => {
  for (let d = 1; d <= 200; d++) for (const p of planDay(d, data, { seed: 3, pool, venues: ['penny_arcade'] })) assert.equal(p.venue, 'penny_arcade');
});

test('friends invite, acquaintances tip, strangers maybe see a flyer', () => {
  const p = { host: 'h', named: ['x', 'y'], private: false };
  assert.deepEqual(discover(p, data, { contacts: new Set(['y']), known: new Set(['x']), rnd: () => 0.99 }), { how: 'invite', from: 'y' });
  assert.deepEqual(discover(p, data, { contacts: new Set(), known: new Set(['x']), rnd: () => 0.1 }), { how: 'word', from: 'x' });
  assert.deepEqual(discover(p, data, { contacts: new Set(), known: new Set(), rnd: () => 0.2 }), { how: 'flyer' });
  assert.equal(discover({ ...p, private: true }, data, { contacts: new Set(), known: new Set(), rnd: () => 0.2 }), null);
  assert.equal(discover(p, data, { contacts: new Set(), known: new Set(), rnd: () => 0.9 }), null);
});

test('incidents fill every slot and scale with party size', () => {
  const base = { id: 'd6-0', theme: 'karaoke_rager', themeName: 'Karaoke Rager', guests: 12 };
  const names = { a: 'Ana', b: 'Bo', host: 'Rosa', venue: 'Rosa\'s Flat' };
  const cozy = incidentsFor({ ...base, size: 'cozy' }, data, names), packed = incidentsFor({ ...base, size: 'packed' }, data, names);
  assert.equal(cozy.length, 1);
  assert.ok(packed.length >= 2);
  assert.ok(data.themes.find(t => t.id === 'karaoke_rager').incidents.some(t => packed.includes(t.replace(/\{a\}/g, 'Ana').replace(/\{b\}/g, 'Bo').replace(/\{venue\}/g, 'Rosa\'s Flat').replace(/\{n\}/g, '12'))));
  for (const t of [...cozy, ...packed]) assert.doesNotMatch(t, /[{}]/);
});

test('AI themes are validated before use', () => {
  const ok = validTheme({ name: 'Sourdough Starter Swap', blurb: 'Bring a jar, leave with a jar, argue about hydration.', lines: ['Mine is named Doug.', ''], incidents: ['{a} traded {b} a starter at {venue}.', '{evil} slot', '<b>html</b> here'] }, data.themes);
  assert.equal(ok.id, 'ai_sourdough_starter_swap');
  assert.deepEqual(ok.lines, ['Mine is named Doug.']);
  assert.deepEqual(ok.incidents, ['{a} traded {b} a starter at {venue}.']);
  assert.equal(validTheme({ name: 'Karaoke Rager', blurb: 'Same name as a built-in theme here.', lines: ['hi there'] }, data.themes), null);
  assert.equal(validTheme({ name: 'No Lines', blurb: 'A party with nothing to say at all.', lines: [] }, data.themes), null);
  assert.equal(validTheme('nope', data.themes), null);
});
