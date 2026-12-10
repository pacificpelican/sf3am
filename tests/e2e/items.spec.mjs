import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

const PARCEL_TAG = '#9be8b8';

test('bag items show their art or a parcel marker in hand and on the ground, and can be dropped and recovered', async ({ page }) => {
  const errors = [], warnings = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', m => { if (m.type() === 'warning' && m.text().includes('Item icon')) warnings.push(m.text()); });
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  await page.evaluate(() => {
    // Fingerprint a sprite's decoded icon: null until it has visible pixels.
    window.__iconPrint = (sprite) => {
      const img = sprite?.material.map.image;
      if (!(img instanceof HTMLCanvasElement)) return null;
      const d = img.getContext('2d').getImageData(0, 0, img.width, img.height).data;
      let opaque = 0, sum = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0) { opaque++; sum = (sum * 31 + d[i] * 7 + d[i + 1] * 3 + d[i + 2]) % 1e9; }
      return opaque > 500 ? sum : null;
    };
  });

  const cases = [
    { id: 'souvenir_mug', def: 'souvenir_mug', parcel: false },
    { id: 'test_no_shape', def: { id: 'test_no_shape', name: 'Mystery keepsake' }, parcel: true },
    { id: 'test_unknown_shape', def: { id: 'test_unknown_shape', name: 'Odd trinket', shape: 'missing-art' }, parcel: true },
  ];
  const prints = {};
  for (const c of cases) {
    const bag = await page.evaluate(async ({ id, def }) => {
      const items = await import('/js/items.js'), { svg } = await import('/js/items/svg.js');
      items.add(def, { silent: true }); items.hold(id, true);
      const it = items.list().find(i => i.id === id);
      return { shape: it.shape ?? null, bagSvg: svg(it) };
    }, c);
    expect(bag.bagSvg.includes(PARCEL_TAG)).toBe(c.parcel);
    if (c.id === 'test_no_shape') expect(bag.shape).toBeNull();
    await expect.poll(() => page.evaluate(() => window.__iconPrint(window.SF3AM.player.obj.getObjectByName('bag-item-marker')))).not.toBeNull();
    const hand = await page.evaluate(() => window.__iconPrint(window.SF3AM.player.obj.getObjectByName('bag-item-marker')));
    await page.evaluate(async id => { (await import('/js/items.js')).drop(id); }, c.id);
    await expect.poll(() => page.evaluate(() => window.__iconPrint(window.SF3AM.worldGroup.getObjectByName('bag-item-pickup')))).toBe(hand);
    const recovered = await page.evaluate(async id => {
      const G = window.SF3AM, items = await import('/js/items.js');
      const marker = G.worldGroup.getObjectByName('bag-item-pickup');
      const name = G.interact.list.find(i => i.id === 'items_pickup').label;
      G.interact.list.find(i => i.id === 'items_pickup').act();
      return { name, back: items.has(id), cleaned: !marker.parent };
    }, c.id);
    expect(recovered.back && recovered.cleaned).toBe(true);
    prints[c.id] = hand;
  }
  expect(prints.test_no_shape).toBe(prints.test_unknown_shape);
  expect(prints.souvenir_mug).not.toBe(prints.test_no_shape);

  const custom = await page.evaluate(async () => {
    const items = await import('/js/items.js');
    items.add('flashlight', { silent: true }); items.hold('flashlight', true);
    return !!window.SF3AM.player.obj.getObjectByName('bag-item-marker');
  });
  expect(custom).toBe(false);
  await page.evaluate(async () => {
    const items = await import('/js/items.js');
    items.hold('souvenir_mug', true);
  });
  await page.keyboard.press(',');
  await expect.poll(() => page.evaluate(async () => (await import('/js/items.js')).heldItem())).toBeNull();
  expect(await page.evaluate(async () => (await import('/js/items.js')).has('souvenir_mug'))).toBe(true);
  await page.evaluate(async () => (await import('/js/items.js')).hold('souvenir_mug', true));
  await page.keyboard.down(',');
  await expect.poll(() => page.evaluate(async () => (await import('/js/items.js')).has('souvenir_mug'))).toBe(false);
  await page.keyboard.up(',');
  expect(await page.evaluate(() => window.SF3AM.interact.list.some(i => i.id === 'items_pickup'))).toBe(true);
  await page.evaluate(() => window.SF3AM.interact.list.find(i => i.id === 'items_pickup').act());
  expect(await page.evaluate(async () => (await import('/js/items.js')).has('souvenir_mug'))).toBe(true);

  await page.evaluate(async () => (await import('/js/items.js')).hold('souvenir_mug', true));
  await page.keyboard.down(',');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.keyboard.up(',');
  await page.waitForTimeout(700);
  expect(await page.evaluate(async () => (await import('/js/items.js')).heldItem()?.id)).toBe('souvenir_mug');

  const stop = page.locator('.act[data-act="stop"]');
  await stop.dispatchEvent('pointerdown');
  await expect.poll(() => page.evaluate(async () => (await import('/js/items.js')).has('souvenir_mug'))).toBe(false);
  await stop.dispatchEvent('pointerup');
  await page.evaluate(() => window.SF3AM.interact.list.find(i => i.id === 'items_pickup').act());
  await page.keyboard.down(',');
  await page.waitForTimeout(700);
  await page.keyboard.up(',');
  expect(await page.evaluate(async () => (await import('/js/items.js')).has('souvenir_mug'))).toBe(true);
  expect(await page.evaluate(() => window.SF3AM.interact.list.some(i => i.id === 'items_pickup'))).toBe(false);
  expect(warnings).toEqual([]);
  expect(errors).toEqual([]);
});
