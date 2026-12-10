import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Rose Garden Rush runs from the Presidio to a walkable Rose Garden off Fulton at Cherry, with woods and a sidewalk to Kennedy Dr', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const result = await page.evaluate(async () => {
    const G = window.SF3AM, cfg = G.data.world, R = G.mods.races;
    const { buildLayout } = await import('/js/world/layout.js');
    const { createTerrain } = await import('/js/world/terrain.js');
    const L = buildLayout(cfg, createTerrain(cfg)), P = L.roseGarden;
    const blocked = [];
    const check = (x, z, what) => { const c = G.world.collide(x, z, 0.45); if (Math.hypot(c.x - x, c.z - z) > 0.01) blocked.push([what, +x.toFixed(1), +z.toFixed(1)]); };
    const [x0, z0, x1, z1] = P.rect;
    for (let z = z0 - 2; z <= z1 + 2; z += 0.5) if (Math.abs(z - P.cz) > P.r + 0.6) check(P.cx, z, 'north-south walk');
    for (let x = x0 - 2; x <= x1 + 2; x += 0.5) if (Math.abs(x - P.cx) > P.r + 0.6) check(x, P.cz, 'east-west walk');
    for (const [x, z] of P.path.pts) check(x, z, 'woods sidewalk');
    const pathEnd = P.path.pts.at(-1);
    const woodsTrees = L.trees.filter(t => P.inWoods(t.x, t.z)).length;
    const woodsArea = P.woods.rects.reduce((a, r) => a + (r[2] - r[0]) * (r[3] - r[1]), 0);
    const steeple = R.previewRoute('gg_park_steeplechase');
    const route = R.previewRoute('rose_garden_rush');
    const host = G.mods.npcs.named.find(n => n.raceId === 'rose_garden_rush');
    const listed = R.list().find(r => r.id === 'rose_garden_rush');
    const ok = await R.start('rose_garden_rush');
    const racing = R.isRacing();
    R.abandon();
    return {
      blocked,
      treesInGarden: L.trees.filter(t => P.near(t.x, t.z, 1)).length,
      woodsDensity: woodsTrees / woodsArea,
      pathReachesDrive: G.world.surfaceAt(pathEnd[0], pathEnd[1] + 2.5)[0] === 'r',
      steeplechaseBlocked: steeple.blocked,
      poi: !!G.world.pois.find(q => q.name === P.name && q.kind === 'landmark'),
      route: { len: route.len, blocked: route.blocked, water: route.water },
      hostToStart: Math.hypot(host.post.x - route.start.x, host.post.z - route.start.z),
      listed: listed && { vehicle: listed.vehicle, unlocked: listed.unlocked },
      ok, racing,
      goal: G.mods.story.tips().some(t => /rose/i.test(t.id + t.text)),
    };
  });
  expect(result.blocked).toEqual([]);
  expect(result.treesInGarden).toBe(0);
  expect(result.woodsDensity).toBeGreaterThan(1 / 60);
  expect(result.pathReachesDrive).toBe(true);
  expect(result.steeplechaseBlocked).toBe(0);
  expect(result.poi).toBe(true);
  expect(result.route).toMatchObject({ blocked: 0, water: 0 });
  expect(result.route.len).toBeGreaterThan(900);
  expect(result.hostToStart).toBeLessThan(25);
  expect(result.listed).toEqual({ vehicle: 'bike', unlocked: true });
  expect(result).toMatchObject({ ok: true, racing: true, goal: false });

  await page.evaluate(async () => (await import('/js/phoneshell.js')).openApp('lifecoach'));
  await expect(page.getByText('Rose Garden Rush', { exact: true })).toBeAttached();
  expect(errors).toEqual([]);
});
