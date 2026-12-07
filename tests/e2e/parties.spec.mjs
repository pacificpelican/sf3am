import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('parties: private homes need an invite, venues open after hours, guests + bar + music inside, and the night resolves into gossip', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();

  const setup = await page.evaluate(async () => {
    const G = window.SF3AM, P = G.mods.parties, W = G.world;
    const keys = ['railroad_flat', 'haight_victorian', 'penny_arcade'];
    const where = Object.fromEntries(keys.map(k => [k, W.byKey[k] ? { district: W.district(W.byKey[k].x, W.byKey[k].z), interior: W.byKey[k].interior, enterable: W.byKey[k].enterable } : null]));
    G.clock.hour = 14;
    const closedDoor = P.doorGate(W.byKey.haight_victorian);
    const refused = await G.mods.interiors.enter(W.byKey.haight_victorian);
    const day = G.clock.day, pid = `d${day}-0`;
    P.plansFor(day);
    const f = G.state.flags.parties;
    f.plans[day] = [{ id: pid, day, venue: 'haight_victorian', kind: 'home', private: true, theme: 'jazz_salon', themeName: 'Jazz & Records Salon', sign: 'JAZZ SALON', size: 'lively', guests: 9, host: 'theo_marchetti', named: ['moss_hallett', 'cass_mulroney'], music: 'portland', art: true, bar: true }];
    f.announced[pid] = true;
    G.clock.hour = 21;
    const gate = P.doorGate(W.byKey.haight_victorian), label = P.doorLabel(W.byKey.haight_victorian);
    const crashed = await G.mods.interiors.enter(W.byKey.haight_victorian);
    // Moss mentions it when you chat with him
    const { bus } = await import('/js/core.js');
    bus.emit('npc:talk', G.mods.npcs.byId('moss_hallett'));
    return { where, closedDoor, refused, gate, label, crashed, known: f.known[pid], listed: P.listing().map(x => x.p.id), pid, day };
  });
  expect(setup.where.railroad_flat).toMatchObject({ district: 'Hayes Valley', interior: 'party_flat', enterable: true });
  expect(setup.where.haight_victorian).toMatchObject({ district: 'Haight', interior: 'party_victorian', enterable: true });
  expect(setup.where.penny_arcade).toBeTruthy();
  expect(setup.closedDoor).toContain('Nobody answers');
  expect(setup.refused).toBe(false);
  expect(setup.gate).toContain('not on the list');
  expect(setup.label).toBe('Private party');
  expect(setup.crashed).toBe(false);
  expect(setup.known).toMatchObject({ how: 'word', from: 'moss_hallett' });
  expect(setup.listed).toEqual([setup.pid]);

  await page.evaluate(async () => { const G = window.SF3AM; await G.mods.interiors.enter(G.world.byKey.haight_victorian); });
  await expect.poll(() => page.evaluate(() => !!window.SF3AM.interior?.party)).toBe(true);
  await expect.poll(() => page.evaluate(() => !!window.SF3AM.interior.party.music?.engine?.running)).toBe(true);
  const inside = await page.evaluate(() => {
    const G = window.SF3AM, r = G.interior, { w, d } = r.size;
    const names = r.persons.map(p => p.name);
    const out = r.persons.filter(p => Math.abs(p.x) > w / 2 - 0.4 || Math.abs(p.z) > d / 2 - 0.4).map(p => p.name);
    const crowded = [];
    for (let i = 0; i < r.persons.length; i++) for (let j = i + 1; j < r.persons.length; j++) {
      const a = r.persons[i], b = r.persons[j]; if (Math.hypot(a.x - b.x, a.z - b.z) < 0.45) crowded.push([a.name, b.name]);
    }
    return {
      names, out, crowded, engine: r.party.music.engine.constructor.name, hold: G.musicHold,
      bar: G.interact.list.some(i => i.actLabel === 'Get a drink'), art: G.interact.list.filter(i => /^painting_/.test(i.id)).length,
      banner: !!r.group.getObjectByName('party_banner'), attended: G.state.stats.partiesAttended,
    };
  });
  expect(inside.names).toEqual(expect.arrayContaining(['Theo Marchetti', 'Moss Hallett', 'Cass Mulroney', 'Friend on drinks']));
  expect(inside.names.length).toBeGreaterThanOrEqual(9);
  expect(inside.out).toEqual([]);
  expect(inside.crowded).toEqual([]);
  expect(inside).toMatchObject({ engine: 'PortlandJazzEngine', hold: true, bar: true, banner: true, attended: 1 });
  expect(inside.art).toBeGreaterThan(0);

  const left = await page.evaluate(async () => {
    const G = window.SF3AM, engine = G.interior.party.music.engine;
    await G.mods.interiors.exit();
    return { stopped: !engine.running, hold: G.musicHold, mode: G.mode };
  });
  expect(left).toEqual({ stopped: true, hold: false, mode: 'outside' });

  // a public party opens the arcade after hours
  const arcade = await page.evaluate(async ({ day }) => {
    const G = window.SF3AM, f = G.state.flags.parties;
    f.plans[day].push({ id: `d${day}-1`, day, venue: 'penny_arcade', kind: 'arcade', private: false, theme: 'pinball_league', themeName: 'Midnight Pinball League', sign: 'TILT', size: 'packed', guests: 12, host: 'kiki_tanaka', named: [], music: 'detroit', art: false, bar: true });
    f.announced[`d${day}-1`] = true;
    G.clock.hour = 23.5;
    const ok = await G.mods.interiors.enter(G.world.byKey.penny_arcade);
    return { ok, label: G.mods.parties.doorLabel(G.world.byKey.penny_arcade) };
  }, setup);
  expect(arcade).toEqual({ ok: true, label: 'Join party' });
  await expect.poll(() => page.evaluate(() => window.SF3AM.interior?.party?.music?.engine?.constructor.name)).toBe('DetroitEngine');
  // closing time at 3 AM sends everyone home
  await page.evaluate(() => { const G = window.SF3AM; G.clock.day += 1; G.clock.hour = 3.2; });
  await expect.poll(() => page.evaluate(() => window.SF3AM.mode), { timeout: 15_000 }).toBe('outside');

  await expect.poll(() => page.evaluate(({ pid }) => window.SF3AM.mods.parties.history().find(h => h.id === pid)?.incidents.length || 0, setup), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => (window.SF3AM.state.flags.gossip?.posts || []).filter(p => ['theo_marchetti', 'moss_hallett', 'cass_mulroney', 'kiki_tanaka'].includes(p.a?.id) && p.kind === 'seen').length), { timeout: 30_000 }).toBeGreaterThan(0);
  const hist = await page.evaluate(({ pid }) => window.SF3AM.mods.parties.history().find(h => h.id === pid), setup);
  expect(hist).toMatchObject({ attended: true, known: true, name: "Theo's Victorian" });
  for (const t of hist.incidents) expect(t).not.toMatch(/[{}]/);
  expect(errors).toEqual([]);
});
