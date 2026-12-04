import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('standalone murals attach to generated buildings and fit inside the exposed base', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const m = await page.evaluate(() => {
    const G = window.SF3AM, w = G.world, mesh = G.worldGroup.getObjectByName('australia_galahs');
    const b = w.byId.b1262, { width, height } = mesh.geometry.parameters, p = mesh.position;
    const tx = Math.cos(mesh.rotation.y), tz = -Math.sin(mesh.rotation.y);
    const ground = [-0.5, 0, 0.5].map(s => w.heightAt(p.x + tx * width * s, p.z + tz * width * s));
    return { name: b.name, x: p.x - b.x, angle: mesh.rotation.y, bottomClear: p.y - height / 2 - Math.max(...ground), topGap: b.y - (p.y + height / 2),
      aspect: width / height, imageAspect: mesh.material.map.image.width / mesh.material.map.image.height, width };
  });
  expect(m.name).toBe('');
  expect(m.x).toBeLessThan(0);
  expect(m.angle).toBeCloseTo(-Math.PI / 2);
  expect(m.bottomClear).toBeGreaterThan(0.2);
  expect(m.topGap).toBeGreaterThan(0.1);
  expect(m.aspect).toBeCloseTo(m.imageAspect);
  expect(m.width).toBeGreaterThan(2.5);
});
