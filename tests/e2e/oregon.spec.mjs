import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Oregon Coffee stands on McAllister with its cat mural above the door, a poster inside and coffee for sale', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /\[oregon\]|\[interiors\]|\[world\]|\[sf3am\]/.test(message.text())) errors.push(message.text());
  });
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const site = await page.evaluate(() => {
    const G = window.SF3AM, b = G.world.byKey.oregon_coffee;
    const mural = G.worldGroup.getObjectByName('murals').getObjectByName('oregon_coffee_front');
    return {
      x: b.x, z: b.z, floors: b.floors, style: b.style, doorFacesStreet: b.door.z < b.z,
      kind: G.world.pois.find(p => p.key === b.key).kind,
      muralBottom: mural.position.y - mural.geometry.parameters.height / 2 - b.y,
      muralTop: mural.position.y + mural.geometry.parameters.height / 2 - b.y, wallTop: b.floors * b.floorH,
      aspect: mural.geometry.parameters.width / mural.geometry.parameters.height,
      imageAspect: mural.material.map.image.width / mural.material.map.image.height,
    };
  });
  expect(site).toMatchObject({ x: -583, z: 368.5, floors: 4, style: 'oregon', doorFacesStreet: true, kind: 'cafe' });
  expect(site.muralBottom).toBeCloseTo(3.75);
  expect(site.muralTop).toBeLessThan(site.wallTop);
  expect(site.aspect).toBeCloseTo(site.imageAspect);

  await page.evaluate(async () => {
    const G = window.SF3AM;
    G.clock.hour = 10;
    await G.mods.interiors.enter(G.world.byKey.oregon_coffee);
  });
  await expect.poll(() => page.evaluate(() => !!window.SF3AM.interior.group.getObjectByName('oregon_poster').children[1].material.map?.image)).toBe(true);
  await page.evaluate(() => window.SF3AM.interact.list.find(i => i.id === 'oregon_counter').act());
  await page.getByRole('button', { name: '☕ Order' }).click();
  await page.getByRole('button', { name: /americano/ }).click();
  const after = await page.evaluate(() => ({
    money: window.SF3AM.state.player.money,
    item: window.SF3AM.state.inventory.find(i => i.id === 'oregon_americano')?.fn,
  }));
  expect(after).toEqual({ money: 246, item: 'drink' });
  expect(errors).toEqual([]);
});
