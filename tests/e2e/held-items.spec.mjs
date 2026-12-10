import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

const items = (page, fn, arg) => page.evaluate(async ([src, a]) => {
  const I = await import('/js/items.js');
  return new Function('I', 'G', 'a', src)(I, window.SF3AM, a);
}, [fn, arg]);
const heldId = page => items(page, 'return I.heldItem()?.id ?? null');
const has = (page, id) => items(page, 'return I.has(a)', id);
const toast = (page, text) => page.locator('#toasts .toast', { hasText: text });

test('held items: . uses or describes, bag buttons hold/put away/drop, , respects vehicles and interiors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game', exact: true }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();

  // Open grass on the polo field, so . has no interactable to prefer over the held item.
  await page.evaluate(() => { const G = window.SF3AM; G.player.teleport(-1150, 700, 0); });
  await expect.poll(() => page.evaluate(() => window.SF3AM.player.candidate)).toBeNull();

  // . with empty hands points at the bag; with a plain item it shows the description and keeps it.
  await page.keyboard.press('.');
  await expect(toast(page, 'Nothing in hand')).toBeVisible();
  await items(page, "I.add('souvenir_mug', { silent: true }); I.hold('souvenir_mug', true);");
  await page.keyboard.press('.');
  await expect(toast(page, await items(page, 'return I.heldItem().desc'))).toBeVisible();
  expect(await heldId(page)).toBe('souvenir_mug');

  // . with a drink uses it up and empties the hand.
  await items(page, "I.add('hot_coffee', { silent: true }); I.hold('hot_coffee', true);");
  await page.keyboard.press('.');
  await expect(toast(page, 'You sip the hot coffee')).toBeVisible();
  expect(await has(page, 'hot_coffee')).toBe(false);
  expect(await heldId(page)).toBeNull();

  // Bag modal: select the mug, Hold, Put away, then Drop it on the ground.
  await page.keyboard.press("'");
  const bag = page.locator('#sf-bag');
  await expect(bag).toBeVisible();
  await bag.locator('.tile', { hasText: 'Fog City Mug' }).click();
  await bag.getByRole('button', { name: '✋ Hold' }).click();
  expect(await heldId(page)).toBe('souvenir_mug');
  await bag.getByRole('button', { name: 'Put away' }).click();
  expect(await heldId(page)).toBeNull();
  await bag.getByRole('button', { name: 'Drop' }).click();
  expect(await has(page, 'souvenir_mug')).toBe(false);
  await page.keyboard.press("'");
  await expect(bag).toBeHidden();

  // . near the dropped mug picks it up (the pickup outranks using a held item).
  await items(page, "I.add('hot_coffee', { silent: true }); I.hold('hot_coffee', true);");
  await expect.poll(() => page.evaluate(() => window.SF3AM.player.candidate?.id)).toBe('items_pickup');
  await page.keyboard.press('.');
  expect(await has(page, 'souvenir_mug')).toBe(true);
  expect(await has(page, 'hot_coffee')).toBe(true);

  // , while riding gets off the vehicle and leaves the held item alone, even when held long.
  await page.evaluate(() => {
    const G = window.SF3AM, v = G.mods.traffic.spawnVehicle('scooter', G.player.pos.x, G.player.pos.z);
    G.player.board(v, { driver: true });
  });
  await page.keyboard.down(',');
  await page.waitForTimeout(800);
  await page.keyboard.up(',');
  expect(await page.evaluate(() => !!window.SF3AM.player.vehicle)).toBe(false);
  expect(await heldId(page)).toBe('hot_coffee');

  // Long , indoors refuses to litter; the item stays in hand.
  await page.evaluate(async () => { const G = window.SF3AM; G.clock.hour = 10; await G.mods.interiors.enter(G.world.byKey.oregon_coffee); });
  await expect.poll(() => page.evaluate(() => window.SF3AM.mode)).toBe('inside');
  await page.keyboard.down(',');
  await expect(toast(page, 'Better not litter in here.')).toBeVisible();
  await page.keyboard.up(',');
  expect(await heldId(page)).toBe('hot_coffee');
  expect(await page.evaluate(() => window.SF3AM.interact.list.some(i => i.id === 'items_pickup'))).toBe(false);

  expect(errors).toEqual([]);
});
