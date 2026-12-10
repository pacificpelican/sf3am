import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('the Marigold Market customer tips off the Open Road Run to Quill Roasters', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();

  const setup = await page.evaluate(() => {
    const G = window.SF3AM, R = G.mods.races;
    const market = G.world.buildings.find(b => b.name === 'Marigold Market');
    const quill = G.world.buildings.find(b => b.name === 'Quill Roasters' && b.z < -1000);
    const route = R.previewRoute('open_road_run');
    const host = R.list().find(r => r.id === 'open_road_run');
    R.offer(G.mods.npcs.named.find(n => n.raceId === 'open_road_run'));
    return {
      goals: G.mods.story.tips().map(t => t.id).slice(-7),
      unlocked: host.unlocked, locked: document.querySelector('#dialogue').textContent,
      hostToMarket: Math.hypot(host.x - market.door.x, host.z - market.door.z),
      startToMarket: Math.hypot(route.start.x - market.door.x, route.start.z - market.door.z),
      len: route.len, blocked: route.blocked, water: route.water, quillDoor: quill.door,
    };
  });
  expect(setup.goals).toEqual(['nightlife', 'shelter', 'store', 'bloopy_taggers', 'openroad', 'collie_delivery', 'kites']);
  expect(setup.unlocked).toBe(false);
  expect(setup.locked).toContain('Marigold Market');
  expect(setup.hostToMarket).toBeLessThan(8);
  expect(setup.startToMarket).toBeLessThan(15);
  expect(setup.len).toBeGreaterThan(2000);
  expect(setup).toMatchObject({ blocked: 0, water: 0 });

  await page.evaluate(async () => {
    const G = window.SF3AM;
    G.mods.story && (await import(new URL('js/ui.js', location.href).href)).closeDialogue();
    G.clock.hour = 11;
    await G.mods.interiors.enter(G.world.buildings.find(b => b.name === 'Marigold Market'));
    G.interact.list.find(i => i.id === 'npc_Customer').talk();
  });
  await page.getByRole('button', { name: '🏁 Heard about any races?' }).click();
  await expect(page.locator('#dialogue')).toContainText('Cass Moreno');
  const tipped = await page.evaluate(() => ({ flag: window.SF3AM.state.flags.races_openRoadTip, waypoint: window.SF3AM.waypoint?.name }));
  expect(tipped).toEqual({ flag: true, waypoint: 'Cass Moreno · Open Road Run' });
  await page.getByRole('button', { name: 'Thanks for the tip!' }).click();

  const raced = await page.evaluate(async () => {
    const G = window.SF3AM, R = G.mods.races;
    await G.mods.interiors.exit(true);
    const ok = await R.start('open_road_run');
    const p = G.player.pos, res = { ok, x: p.x, z: p.z, racing: R.isRacing() };
    R.abandon();
    return res;
  });
  expect(raced.ok).toBe(true);
  expect(raced.racing).toBe(true);
  expect(Math.hypot(raced.x - 1529, raced.z - 1074)).toBeLessThan(12);

  const nextStep = await page.evaluate(() => {
    const G = window.SF3AM, s = G.state.flags.story, ids = G.mods.story.tips().map(t => t.id);
    s.step = ids.indexOf('openroad');
    G.state.flags.races.done.open_road_run = 1;
    return ids.indexOf('openroad') + 1;
  });
  await expect.poll(() => page.evaluate(() => window.SF3AM.state.flags.story.step), { timeout: 15_000 }).toBe(nextStep);
  expect(errors).toEqual([]);
});

test('old saves that finished the explore goal pick up the four new goals, and the shelter/library goal ignores early visits and Cervantes', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const result = await page.evaluate(async () => {
    const G = window.SF3AM, { bus } = await import(new URL('js/core.js', location.href).href);
    const ids = G.mods.story.tips().map(t => t.id);
    const v5 = [5, 6, 7, 18, 19].map(step => {
      G.state.flags.story = { step, wp: { finish: true }, hidden: 'finish', goalsVersion: 5 };
      G.mods.story.tips();
      const current = G.mods.story.tips().find(t => t.state === 'now')?.id;
      const s = G.state.flags.story;
      return [current, s.goalsVersion, !!s.hidden, !!s.wp.finish];
    });
    G.state.flags.story = { step: 15, wp: {}, next: 0, goalsVersion: 3, startDay: 1, explored: false };
    bus.emit('state:loaded');
    const migrated = G.mods.story.tips().find(t => t.state === 'now')?.id;
    G.clock.hour = 11;
    await G.mods.interiors.enter(G.world.byKey.uni_library);
    await G.mods.interiors.exit(true);
    const earlyLibrary = !!G.state.flags.story.shelterOrLibrary;
    G.state.flags.story.step = ids.indexOf('shelter');
    await G.mods.interiors.enter(G.world.byKey.uni_library);
    await G.mods.interiors.exit(true);
    const cervantes = !!G.state.flags.story.shelterOrLibrary;
    await G.mods.interiors.enter(G.world.byKey.golden_sun_library);
    await G.mods.interiors.exit(true);
    bus.emit('store:install', 'harbor');
    return { v5, migrated, earlyLibrary, cervantes };
  });
  expect(result).toEqual({
    v5: ['race', 'horse', 'horse', 'bloopy_taggers', 'collie_delivery'].map(id => [id, 8, false, false]),
    migrated: 'nightlife', earlyLibrary: false, cervantes: false,
  });
  await expect.poll(() => page.evaluate(() => window.SF3AM.mods.story.tips().find(t => t.state === 'now')?.id), { timeout: 15_000 }).toBe('bloopy_taggers');
});

test('version 6 saves recheck the swapped goals without losing completed missions', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const result = await page.evaluate(async () => {
    const G = window.SF3AM, { bus } = await import('/js/core.js');
    G.paused = true;
    const cases = [
      { step: 15 }, { step: 16 }, { step: 17, road: true },
      { step: 16, taggers: true }, { step: 17, road: true, taggers: true },
      { step: 18 }, { step: 19 }, { step: 20 },
    ];
    return cases.map(({ step, road = false, taggers = false }) => {
      G.state.flags.story = { step, wp: {}, goalsVersion: 6 };
      G.state.flags.races = { done: { open_road_run: Number(road) } };
      G.state.flags.bloopyTaggers = { done: taggers };
      bus.emit('state:loaded');
      G.mods.story.update(1);
      const tips = G.mods.story.tips();
      return {
        current: tips.find(t => t.state === 'now')?.id || null,
        version: G.state.flags.story.goalsVersion,
        road: G.state.flags.races.done.open_road_run, taggers: G.state.flags.bloopyTaggers.done,
      };
    });
  });
  expect(result).toEqual([
    { current: 'store', version: 8, road: 0, taggers: false },
    { current: 'bloopy_taggers', version: 8, road: 0, taggers: false },
    { current: 'bloopy_taggers', version: 8, road: 1, taggers: false },
    { current: 'openroad', version: 8, road: 0, taggers: true },
    { current: 'collie_delivery', version: 8, road: 1, taggers: true },
    { current: 'collie_delivery', version: 8, road: 0, taggers: false },
    { current: 'kites', version: 8, road: 0, taggers: false },
    { current: null, version: 8, road: 0, taggers: false },
  ]);
});
