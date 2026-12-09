import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Glass Pyramid fits the Presidio–Marina plot and keeps its forecourt and roads clear', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const result = await page.evaluate(async () => {
    const G = window.SF3AM, cfg = G.data.world, p = cfg.landmarks.glass_pyramid;
    const { buildLayout } = await import('/js/world/layout.js');
    const { createTerrain } = await import('/js/world/terrain.js');
    const { SURF } = await import('/js/world/collide.js');
    const THREE = await import('three');
    const terrain = createTerrain(cfg), L = buildLayout(cfg, terrain);
    const pyramid = G.worldGroup.getObjectByName('glass-pyramid');
    const glass = pyramid.getObjectByName('pyramid-glass');
    glass.geometry.computeBoundingBox();
    const size = glass.geometry.boundingBox.getSize(new THREE.Vector3());
    const poi = G.world.pois.find(q => q.name === p.name);
    const approach = { ...G.world.collide(poi.x, poi.z, 0.6) };
    const blocked = G.world.collide(p.x + p.w / 2 - 1, p.z, 0.6);
    const hw = p.w / 2 + p.plaza, hd = p.d / 2 + p.plaza;
    const clear = [];
    for (const edge of L.roads.edges) {
      const a = L.roads.nodes[edge.a], b = L.roads.nodes[edge.b];
      for (let j = 0; j <= 20; j++) {
        const t = j / 20, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        if (Math.abs(x - p.x) > hw + edge.width || Math.abs(z - p.z) > hd + edge.width) continue;
        if (Math.abs(x - p.x) < hw + edge.width / 2 && Math.abs(z - p.z) < hd + edge.width / 2) clear.push(edge.name);
      }
    }
    const groundHeights = [];
    for (const dx of [-hw, 0, hw]) for (const dz of [-hd, 0, hd]) groundHeights.push(terrain.heightAt(p.x + dx, p.z + dz));
    return {
      size: size.toArray(), opacity: glass.material.opacity,
      structure: !!pyramid.getObjectByName('pyramid-structure'),
      approachDistance: Math.hypot(approach.x - poi.x, approach.z - poi.z),
      blockedX: blocked.x, eastWall: p.x + p.w / 2,
      plaza: L.raster.get(poi.x, poi.z) === SURF.plaza,
      trees: L.trees.filter(t => Math.abs(t.x - p.x) < hw && Math.abs(t.z - p.z) < hd).length,
      buildings: L.buildings.filter(b => Math.abs(b.x - p.x) < hw + b.w / 2 && Math.abs(b.z - p.z) < hd + b.d / 2).length,
      clear, groundRange: Math.max(...groundHeights) - Math.min(...groundHeights),
      dry: !G.world.isWater(poi.x, poi.z),
    };
  });
  expect(result.size).toEqual([72, 72, 88]);
  expect(result.opacity).toBeGreaterThan(0);
  expect(result.opacity).toBeLessThan(0.5);
  expect(result.structure).toBe(true);
  expect(result.approachDistance).toBeLessThan(0.01);
  expect(result.blockedX).toBeGreaterThan(result.eastWall);
  expect(result.plaza).toBe(true);
  expect(result.dry).toBe(true);
  expect(result.trees).toBe(0);
  expect(result.buildings).toBe(0);
  expect(result.clear).toEqual([]);
  expect(result.groundRange).toBeLessThan(0.1);
  expect(errors).toEqual([]);
});
