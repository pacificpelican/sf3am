import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('NPC pickup trucks build, drive the streets and show up in random traffic', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const res = await page.evaluate(() => {
    const G = window.SF3AM, T = G.mods.traffic, P = G.player.pos;
    const v = T.spawnVehicle('pickup', P.x + 8, P.z, 0, { driver: 'npc', ai: true, keep: true });
    const u = v.obj.userData, start = { x: v.obj.position.x, z: v.obj.position.z };
    for (let i = 0; i < 120; i++) T.update(1 / 30);
    const moved = Math.hypot(v.obj.position.x - start.x, v.obj.position.z - start.z);
    T.remove(v);
    return { kind: u.kind, dims: u.dims, seats: u.seats.length, wheels: u.wheels.length, moved };
  });
  expect(res).toMatchObject({ kind: 'pickup', dims: { w: 2.1, l: 6.0, h: 1.96 }, seats: 4, wheels: 2 });
  expect(res.moved).toBeGreaterThan(1);

  // Pickups are a small slice of random street traffic.
  const seen = await page.evaluate(async () => {
    const G = window.SF3AM, T = G.mods.traffic, kinds = new Set();
    for (let i = 0; i < 400 && !kinds.has('pickup'); i++) {
      for (const v of [...T.vehicles]) if (v.ai && !v.keep) T.remove(v);
      for (let k = 0; k < 10; k++) T.update(0.5);
      for (const v of T.vehicles) kinds.add(v.kind);
    }
    return [...kinds];
  });
  expect(seen).toContain('pickup');
  expect(errors).toEqual([]);
});
