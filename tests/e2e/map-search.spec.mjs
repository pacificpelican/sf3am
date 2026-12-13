import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Map search finds generated camping stores by shop type and tent keywords', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();

  const campingStores = await page.evaluate(async () => {
    const G = window.SF3AM;
    const shops = G.world.pois.filter(p => p.search?.includes('camping'));
    (await import('/js/phoneshell.js')).openPhone('map');
    return shops.map(p => p.name);
  });
  expect(campingStores.length).toBeGreaterThan(0);
  const search = page.locator('#phone-screen input[type="search"]');
  const screen = page.locator('#phone-screen');

  for (const query of ['camp', 'tent']) {
    await search.fill(query);
    await expect.poll(() => screen.innerText()).toContain(campingStores[0]);
    for (const name of campingStores) await expect(screen).toContainText(name);
  }
});
