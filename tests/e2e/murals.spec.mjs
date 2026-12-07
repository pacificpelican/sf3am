import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('standalone murals attach to generated buildings and fit inside the exposed base', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const murals = await page.evaluate(() => {
    const G = window.SF3AM, w = G.world;
    const inspect = (name) => {
      const mesh = G.worldGroup.getObjectByName(name);
      const b = w.byId.b1262, { width, height } = mesh.geometry.parameters, p = mesh.position;
      const tx = Math.cos(mesh.rotation.y), tz = -Math.sin(mesh.rotation.y);
      const ground = [-0.5, 0, 0.5].map(s => w.heightAt(p.x + tx * width * s, p.z + tz * width * s));
      return { name: b.name, x: p.x - b.x, angle: mesh.rotation.y, bottomClear: p.y - height / 2 - Math.max(...ground), topGap: b.y - (p.y + height / 2),
        aspect: width / height, imageAspect: mesh.material.map.image.width / mesh.material.map.image.height, width };
    };
    const australia = inspect('australia_galahs');
    const floridaMesh = G.worldGroup.getObjectByName('florida_seabird');
    const floridaBuilding = w.buildings.find(b => b.murals?.some(m => m.name === 'florida_seabird'));
    const { width, height } = floridaMesh.geometry.parameters, p = floridaMesh.position;
    const tx = Math.cos(floridaMesh.rotation.y), tz = -Math.sin(floridaMesh.rotation.y);
    const ground = [-0.5, 0, 0.5].map(s => w.heightAt(p.x + tx * width * s, p.z + tz * width * s));
    const florida = { id: floridaBuilding.id, x: floridaBuilding.x, angle: floridaMesh.rotation.y,
      bottom: p.y - height / 2, top: p.y + height / 2, buildingY: floridaBuilding.y,
      height, ground: Math.max(...ground),
      aspect: width / height, imageAspect: floridaMesh.material.map.image.width / floridaMesh.material.map.image.height, width };
    const chickenMesh = G.worldGroup.getObjectByName('chicken');
    const chickenBuilding = w.buildings.find(b => b.murals?.some(m => m.name === 'chicken'));
    const chicken = {
      id: chickenBuilding.id,
      x: chickenBuilding.x,
      angle: chickenMesh.rotation.y,
      width: chickenMesh.geometry.parameters.width,
      height: chickenMesh.geometry.parameters.height,
      bottom: chickenMesh.position.y - chickenMesh.geometry.parameters.height / 2,
      top: chickenMesh.position.y + chickenMesh.geometry.parameters.height / 2,
      buildingY: chickenBuilding.y,
    };
    const balooMesh = G.worldGroup.getObjectByName('good_boy_baloo');
    const balooBuilding = w.buildings.find(b => b.murals?.some(m => m.name === 'good_boy_baloo'));
    const { width: balooWidth, height: balooHeight } = balooMesh.geometry.parameters;
    const bp = balooMesh.position, ba = balooMesh.rotation.y;
    const balooGround = Array.from({ length: 11 }, (_, i) => {
      const along = (i / 10 - 0.5) * balooWidth;
      return w.heightAt(bp.x + Math.cos(ba) * along, bp.z - Math.sin(ba) * along);
    });
    const baloo = {
      id: balooBuilding.id, angle: ba,
      streetOffset: balooBuilding.x - balooBuilding.w / 2 - bp.x,
      width: balooWidth, height: balooHeight,
      bottomClear: bp.y - balooHeight / 2 - Math.max(...balooGround),
      topGap: balooBuilding.y - (bp.y + balooHeight / 2),
      imageAspect: balooMesh.material.map.image.width / balooMesh.material.map.image.height,
    };
    return { australia, florida, chicken, baloo };
  });
  const m = murals.australia;
  expect(m.name).toBe('');
  expect(m.x).toBeLessThan(0);
  expect(m.angle).toBeCloseTo(-Math.PI / 2);
  expect(m.bottomClear).toBeGreaterThan(0.2);
  expect(m.topGap).toBeGreaterThan(0.1);
  expect(m.aspect).toBeCloseTo(m.imageAspect);
  expect(m.width).toBeGreaterThan(2.5);
  expect(murals.florida.id).toBe('b3013');
  expect(murals.florida.x).toBeCloseTo(120.452017);
  expect(murals.florida.angle).toBeCloseTo(Math.PI / 2);
  expect(murals.florida.bottom).toBeGreaterThan(murals.florida.ground);
  expect(murals.florida.top).toBeLessThan(murals.florida.buildingY);
  expect(murals.florida.height).toBeLessThanOrEqual(3);
  expect(murals.florida.aspect).toBeCloseTo(murals.florida.imageAspect);
  expect(murals.florida.width).toBeGreaterThan(2);

  expect(murals.chicken.id).toBe('b2994');
  expect(murals.chicken.x).toBeCloseTo(123.559058);
  expect(murals.chicken.angle).toBeCloseTo(Math.PI / 2);
  expect(murals.chicken.width).toBeLessThanOrEqual(8);
  expect(murals.chicken.height).toBeLessThanOrEqual(3);
  expect(murals.chicken.top).toBeLessThan(murals.chicken.buildingY);
  expect(murals.chicken.bottom).toBeLessThan(murals.chicken.top);

  expect(murals.baloo.id).toBe('b1475');
  expect(murals.baloo.angle).toBeCloseTo(3 * Math.PI / 2);
  expect(murals.baloo.streetOffset).toBeCloseTo(0.09);
  expect(murals.baloo.bottomClear).toBeGreaterThan(0.2);
  expect(murals.baloo.topGap).toBeGreaterThan(0.1);
  expect(murals.baloo.width).toBeGreaterThan(3);
  expect(murals.baloo.width).toBeLessThanOrEqual(12);
  expect(murals.baloo.height).toBeLessThanOrEqual(3);
  expect(murals.baloo.width / murals.baloo.height).toBeCloseTo(murals.baloo.imageAspect);
});
