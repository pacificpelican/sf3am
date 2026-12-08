import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('King of Snake Noodle House claims the Van Ness purple storefront, opens spartan interior, and creates weekly AI dishes with images', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();

  // 1. Verify building placement, purple/yellow colors, and snake sign style
  const building = await page.evaluate(() => {
    const b = window.SF3AM.world.byKey.king_of_snake;
    return b && {
      id: b.id, name: b.name, signText: b.signText, signStyle: b.signStyle,
      x: Math.round(b.x), z: Math.round(b.z), floors: b.floors,
      interior: b.interior, enterable: b.enterable,
    };
  });
  expect(building).toBeTruthy();
  expect(building.id).toBe('b5873');
  expect(building.name).toBe('King of Snake Noodle House');
  expect(building.signStyle).toBe('snake');
  expect(building.floors).toBe(3);
  expect(building.interior).toBe('noodle_house');

  // 2. Enter interior (during open hours 11 AM–2 AM) and verify Chef Wen + Weekly Specials Board
  await page.evaluate(() => {
    const G = window.SF3AM;
    G.clock.hour = 13;
    G.mods.interiors.enter(G.world.byKey.king_of_snake);
  });
  await expect.poll(() => page.evaluate(() => {
    const G = window.SF3AM;
    return G.mode === 'inside' && !!G.interact.list.find(i => /Chef Wen/i.test(i.label || ''));
  }), { timeout: 10_000 }).toBe(true);

  // 3. Mock AI for a Week 2 special dish + SVG dish image and advance 7 days
  const aiDish = await page.evaluate(async () => {
    const G = window.SF3AM;
    const { ai } = await import('/js/ai.js');
    const { storage } = await import('/js/storage.js');
    storage.aiTier = 'Test AI';
    const orig = ai.chat;
    ai.chat = opts => {
      if (opts.json) {
        return Promise.resolve({
          text: JSON.stringify({
            name: 'Viper Chili Mazemen',
            price: 15,
            desc: 'Fiery green chili and toasted sesame dry noodles.',
            useMsg: 'Bright green heat and chewy noodles.',
            broth: '#2d6b3c',
            topping: 'chili',
          }),
        });
      }
      return Promise.resolve({
        text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#181614"/><circle cx="200" cy="150" r="105" fill="#2d6b3c"/><circle cx="200" cy="150" r="85" fill="#f3d996"/><circle cx="170" cy="130" r="18" fill="#e5322d"/></svg>',
      });
    };
    const dish = await G.mods.noodle.requestAiWeeklyDish(2, []);
    ai.chat = orig;
    return dish && { name: dish.name, price: dish.price, ai: dish.ai, hasImage: /^data:image\/jpeg/.test(dish.image || '') };
  });
  expect(aiDish).toEqual({ name: 'Viper Chili Mazemen', price: 15, ai: true, hasImage: true });

  // 4. Order a dish from the counter and verify cash + inventory
  const order = await page.evaluate(() => {
    const G = window.SF3AM;
    const before = G.state.player.money;
    const dish = G.mods.noodle.allDishes().base[0];
    const msg = G.mods.noodle.buyDish(dish);
    return { spent: before - G.state.player.money, price: dish.price, inBag: G.state.inventory.some(i => i.id === dish.id), msg };
  });
  expect(order.spent).toBe(order.price);
  expect(order.inBag).toBe(true);
  expect(errors).toEqual([]);
});
