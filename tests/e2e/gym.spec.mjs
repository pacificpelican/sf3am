import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('gym benches rack their barbells and both bench press and mat stretching animate the player for an hour', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && /\[interiors\]|\[sf3am\]/.test(message.text())) errors.push(message.text()); });
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  await page.evaluate(async () => {
    const G = window.SF3AM;
    G.clock.hour = 10;
    await G.mods.interiors.enter(G.world.buildings.find(b => b.interior === 'gym' && b.door));
  });

  // racked bars rest on the J-hooks, across the bench rather than floating along it
  const racked = await page.evaluate(() => {
    const G = window.SF3AM, I = G.interior, ids = I.interactables.map(i => i.id);
    const bar = I.group.children.find(o => o.position.y > 1 && o.position.y < 1.05 && Math.abs(o.rotation.y + Math.PI / 2) < 1e-6);
    return { ids, barY: bar?.position.y, hours: G.clock.hour, workouts: G.state.stats.workouts || 0 };
  });
  expect(racked.ids).toEqual(expect.arrayContaining(['gym_mat', 'gym_bench0', 'gym_bench1', 'gym_bench2']));
  expect(racked.barY).toBeCloseTo(1.014, 3);

  await page.evaluate(() => window.SF3AM.interact.list.find(i => i.id === 'gym_bench1').act());
  await page.waitForTimeout(1500);
  const lifting = await page.evaluate(() => {
    const G = window.SF3AM, P = G.player, u = P.obj.userData, I = G.interior;
    P.obj.updateMatrixWorld(true);
    const a = u.handL.getWorldPosition(new P.obj.position.constructor()), b = u.handR.getWorldPosition(new P.obj.position.constructor());
    const mid = a.add(b).multiplyScalar(0.5), bar = I.group.children.filter(o => o.position.y > 0.6).map(o => o.getWorldPosition(new P.obj.position.constructor()))
      .sort((p, q) => p.distanceTo(mid) - q.distanceTo(mid))[0];
    return { pose: u.pose, locked: P.lockReason, handGap: bar.distanceTo(mid), handY: mid.y };
  });
  expect(lifting).toMatchObject({ pose: 'bench', locked: 'gym' });
  expect(lifting.handGap).toBeLessThan(0.05);
  expect(lifting.handY).toBeGreaterThan(0.7);
  await expect.poll(() => page.evaluate(() => window.SF3AM.player.locked), { timeout: 10_000 }).toBe(false);

  await page.evaluate(() => window.SF3AM.interact.list.find(i => i.id === 'gym_mat').act());
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => window.SF3AM.player.obj.userData.pose)).toBe('stretch');
  await expect.poll(() => page.evaluate(() => window.SF3AM.player.locked), { timeout: 10_000 }).toBe(false);

  const after = await page.evaluate(() => ({ pose: window.SF3AM.player.obj.userData.pose, workouts: window.SF3AM.state.stats.workouts, hours: window.SF3AM.clock.hour }));
  expect(after.pose).toBe('stand');
  expect(after.workouts).toBe(racked.workouts + 2);
  expect(after.hours - racked.hours).toBeGreaterThan(1.9);
  expect(errors).toEqual([]);
});
