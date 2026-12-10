import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Golden Gate Park entrance across from the Seattle Gallery is walkable and its walks stay tree-free', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const result = await page.evaluate(async () => {
    const G = window.SF3AM, cfg = G.data.world;
    const { buildLayout } = await import('/js/world/layout.js');
    const { createTerrain } = await import('/js/world/terrain.js');
    const L = buildLayout(cfg, createTerrain(cfg)), P = L.parkGate, [hx, hz] = P.hub.at;
    const blocked = [];
    const check = (x, z, what) => { const c = G.world.collide(x, z, 0.45); if (Math.hypot(c.x - x, c.z - z) > 0.01 || G.world.isWater(x, z)) blocked.push([what, +x.toFixed(1), +z.toFixed(1)]); };
    for (let x = -679; x > hx + P.hub.fountain.r + 1; x -= 0.5) check(x, hz, 'apron');
    for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2; check(hx + Math.cos(a) * 5, hz + Math.sin(a) * 5, 'hub'); }
    P.paths.forEach((p, i) => p.pts.forEach(([x, z]) => check(x, z, 'path' + i)));
    const onWalk = L.trees.filter(t => Math.hypot(t.x - hx, t.z - hz) < P.hub.r + 1 || P.paths.some(p => p.pts.some(([x, z]) => Math.hypot(t.x - x, t.z - z) < p.w / 2 + 0.5)));
    const gallery = G.world.byKey.seattle_gallery;
    return {
      blocked, onWalk: onWalk.length,
      handTrees: P.trees.filter(([x, z]) => L.trees.some(t => t.x === x && t.z === z)).length,
      galleryGap: Math.abs(gallery.z - P.wolf.at[1]),
      poi: !!G.world.pois.find(q => q.name === P.name && q.kind === 'landmark'),
      pathsReachRoads: P.paths.map(p => p.pts.at(-1)).map(([x, z]) => L.roads.edges.some(e => {
        const a = L.roads.nodes[e.a], b = L.roads.nodes[e.b], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
        return Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < e.width / 2 + 4;
      })),
    };
  });
  expect(result.blocked).toEqual([]);
  expect(result.onWalk).toBe(0);
  expect(result.handTrees).toBeGreaterThanOrEqual(6);
  expect(result.galleryGap).toBeLessThan(10);
  expect(result.poi).toBe(true);
  expect(result.pathsReachRoads).toEqual([true, false, true]);
  expect(errors).toEqual([]);
});
