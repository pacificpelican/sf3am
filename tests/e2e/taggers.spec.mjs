import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Bloopy Labs nighttime taggers mission: offer, stakeout, Cracker ID, tagger & SUV photos, $1000 bonus, and Life Coach Goal #19', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();

  // 1. Verify Life Coach has 19 goals and Goal #19 is bloopy_taggers
  const goals = await page.evaluate(() => window.SF3AM.mods.story.tips().map(t => t.id));
  expect(goals.length).toBe(19);
  expect(goals[18]).toBe('bloopy_taggers');

  // 2. Enter Bloopy Labs and talk to CEO Daphne Rourke: decline once, then accept
  await page.evaluate(() => {
    const G = window.SF3AM;
    G.mods.interiors.enter(G.world.byKey.bloopy_labs);
  });
  await expect.poll(() => page.evaluate(() => {
    const G = window.SF3AM;
    return G.mode === 'inside' && !!G.interact.list.find(i => /Daphne Rourke/i.test(i.label || ''));
  }), { timeout: 10_000 }).toBe(true);
  await page.evaluate(() => {
    const G = window.SF3AM;
    const daphne = G.interact.list.find(i => /Daphne Rourke/i.test(i.label || ''));
    daphne.talk();
  });
  await page.getByRole('button', { name: /Nighttime taggers/i }).click();
  await page.getByRole('button', { name: /Not right now/i }).click();
  expect(await page.evaluate(() => window.SF3AM.state.flags.bloopyTaggers.declined)).toBe(true);
  expect(await page.evaluate(() => window.SF3AM.state.flags.bloopyTaggers.status)).toBe('idle');

  await page.getByRole('button', { name: /Nighttime taggers/i }).click();
  await page.getByRole('button', { name: /Accept stakeout/i }).click();
  expect(await page.evaluate(() => window.SF3AM.state.flags.bloopyTaggers.status)).toBe('accepted');

  // Exit Bloopy Labs
  await page.evaluate(() => {
    const G = window.SF3AM;
    G.mods.interiors.exit(true);
  });

  // 3. Test Cracker bonus + tagger photo bonus during tagging phase
  const moneyBefore = await page.evaluate(() => window.SF3AM.state.player.money);
  const ptsBefore = await page.evaluate(() => window.SF3AM.state.stats.points);

  const crackerRes = await page.evaluate(async () => {
    const G = window.SF3AM;
    G.clock.hour = 22.8;
    G.state.flags.crackerOwned = true;
    const b = G.mods.taggers.info().bloopyInfo;
    // Move across the street before tagging starts so we don't spook the taggers
    G.player.teleport(b.stake.x, b.stake.z, 0);
    G.mods.taggers._testJump('tagging');
    // Step a couple of seconds so taggers walk up to the wall
    for (let i = 0; i < 30; i++) G.mods.taggers.update(0.1);
    const info = G.mods.taggers.info();
    const t0 = info.taggers[0];
    // Connect to tagger's phone via Cracker
    const { openProfile } = await import('/js/apps/cracker.js');
    openProfile(t0);
    // Point camera at tagger from across the street and trigger checkPhoto
    G.camera.position.set(b.stake.x, G.world.groundAt(b.stake.x, b.stake.z) + 1.7, b.stake.z);
    G.camera.lookAt(t0.pos.x, t0.pos.y + 1.0, t0.pos.z);
    G.camera.updateMatrixWorld();
    const photoRes = G.mods.taggers.checkPhoto(G.camera);
    return { crackedName: G.state.flags.bloopyTaggers.crackedName, photoRes };
  });
  expect(crackerRes.crackedName).toBe('Vex Morales');
  expect(crackerRes.photoRes.taggers).toBe(true);

  // 4. Drive the full chase across midnight (Day 1 -> Day 2) so the SUV parks at the east-edge tower,
  // taggers walk into the locked door, and the SUV stays parked ready for its photo.
  const finishRes = await page.evaluate(() => {
    const G = window.SF3AM;
    G.clock.hour = 22.8;
    const seenPhases = [];
    for (let i = 0; i < 2000; i++) {
      G.advanceTime(0.1 / (600 / 24));
      const inf = G.mods.taggers.info();
      if (inf.suv && inf.phase === 'tailing') G.player.teleport(inf.suv.x - 15, inf.suv.z + 25, 0);
      G.mods.taggers.update(0.1);
      const p = G.mods.taggers.currentPhase();
      if (seenPhases[seenPhases.length - 1] !== p) seenPhases.push(p);
      if (p === 'photo') break;
    }
    // Set story step to goal #19 to verify automatic Life Coach completion
    G.state.flags.story.step = 18;
    const info = G.mods.taggers.info();
    const s = info.suv;
    const camX = s.x - 10, camZ = s.z;
    G.player.teleport(camX, camZ, Math.PI / 2);
    G.camera.position.set(camX, G.world.groundAt(camX, camZ) + 1.7, camZ);
    G.camera.lookAt(s.x, s.y + 0.95, s.z);
    G.camera.updateMatrixWorld();
    const photoRes = G.mods.taggers.checkPhoto(G.camera);
    return {
      seenPhases,
      crossedMidnight: G.clock.day >= 2,
      photoRes,
      doorLocked: info.doorLocked,
      towerFloors: info.hideout.tower.floors,
      done: G.state.flags.bloopyTaggers.done,
      money: G.state.player.money,
      points: G.state.stats.points,
    };
  });

  expect(finishRes.crossedMidnight).toBe(true);
  expect(finishRes.seenPhases).toContain('tailing');
  expect(finishRes.seenPhases).toContain('walking_door');
  expect(finishRes.seenPhases[finishRes.seenPhases.length - 1]).toBe('photo');
  expect(finishRes.towerFloors).toBeGreaterThanOrEqual(16);
  expect(finishRes.doorLocked).toBe(true);
  expect(finishRes.photoRes.car).toBe(true);
  expect(finishRes.done).toBe(true);
  expect(finishRes.money - moneyBefore).toBe(1000);
  expect(finishRes.points - ptsBefore).toBe(300); // 100 base + 100 tagger photo + 100 Cracker ID

  // Life Coach Goal #19 should now show as done!
  await expect.poll(() => page.evaluate(() => {
    const g19 = window.SF3AM.mods.story.tips().find(t => t.id === 'bloopy_taggers');
    return g19 && g19.state;
  }), { timeout: 10_000 }).toBe('done');
  expect(errors).toEqual([]);
});
