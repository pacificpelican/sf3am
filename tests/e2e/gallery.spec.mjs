import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Seattle Gallery occupies the vacant plot, displays real art, sells prints and persists a rotating collection', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /\[gallery\]|\[interiors\]|\[sf3am\]/.test(message.text())) errors.push(message.text());
  });
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const site = await page.evaluate(() => {
    const G = window.SF3AM, b = G.world.byKey.seattle_gallery;
    const murals = G.worldGroup.getObjectByName('murals').children.filter(m => m.name.startsWith('seattle_gallery'));
    return {
      x: b.x, z: b.z, floors: b.floors, w: b.w, d: b.d, style: b.style, body: b.colors.body,
      blocked: !!G.world.buildingAt(b.x, b.z), doorBlocked: !!G.world.buildingAt(b.door.x, b.door.z),
      kind: G.world.pois.find(p => p.key === b.key).kind,
      murals: murals.map(m => ({ name: m.name, x: m.position.x, angle: m.rotation.y,
        aspect: m.geometry.parameters.width / m.geometry.parameters.height,
        imageAspect: m.material.map.image.width / m.material.map.image.height })),
    };
  });
  expect(site).toMatchObject({ x: -655, z: 746, floors: 3, w: 9, d: 16, style: 'gallery', body: 1184535, blocked: true, doorBlocked: false, kind: 'gallery' });
  expect(site.murals).toHaveLength(2);
  expect(site.murals[0].x).toBeLessThan(site.x);
  expect(site.murals[0].angle).toBeCloseTo(-Math.PI / 2);
  expect(site.murals[1].x).toBeGreaterThan(site.x);
  for (const mural of site.murals) expect(mural.aspect).toBeCloseTo(mural.imageAspect);

  await page.evaluate(async () => {
    const G = window.SF3AM;
    G.clock.hour = 12;
    await G.mods.interiors.enter(G.world.byKey.seattle_gallery);
  });
  await expect.poll(() => page.evaluate(() => {
    const rec = window.SF3AM.interior;
    return rec?.group.children.filter(g => g.name.startsWith('gallery_frame_') && g.children.find(p => p.name.startsWith('gallery_image_'))?.material.map?.image?.complete).length;
  })).toBe(6);
  const dan = await page.evaluate(() => {
    const G = window.SF3AM, dan = G.interior.persons.find(p => p.name === 'Dan');
    return { visible: dan.obj.visible, look: dan.def.look, greet: dan.def.greet, width: dan.obj.userData.dims.w };
  });
  expect(dan.visible).toBe(true);
  expect(dan.look).toMatchObject({ outfit: 'hoodie', hat: 'cap', top: 0x34754b, accent: 0xf3f2e9 });
  expect(dan.width).toBeGreaterThan(0.7);
  expect(dan.greet).toContain('concept factory');

  await page.evaluate(() => window.SF3AM.interact.list.find(i => i.id === 'gallery_counter').act());
  await page.getByRole('button', { name: 'Space Needle - $24', exact: true }).click();
  await expect(page.locator('#modal-body img')).toHaveAttribute('src', 'art/IMG_4652--compressed.jpg');
  await page.getByRole('button', { name: 'Buy print - $24', exact: true }).click();
  await page.evaluate(() => window.SF3AM.interact.list.find(i => i.id === 'gallery_counter').act());
  await page.getByRole('button', { name: 'Gallery coffee - $4', exact: true }).click();
  const purchases = await page.evaluate(() => ({
    money: window.SF3AM.state.player.money,
    items: window.SF3AM.state.inventory.map(i => ({ id: i.id, image: i.image, fn: i.fn })),
  }));
  expect(purchases.money).toBe(222);
  expect(purchases.items).toContainEqual({ id: 'print_space_needle', image: 'art/IMG_4652--compressed.jpg', fn: 'gallery_print' });
  expect(purchases.items).toContainEqual({ id: 'gallery_coffee', fn: 'drink' });

  await page.evaluate(() => {
    const items = window.SF3AM.mods.items;
    items.hold('print_space_needle'); items.useHeld();
  });
  await expect(page.locator('.lightbox img')).toHaveAttribute('src', 'art/IMG_4652--compressed.jpg');
  await page.keyboard.press('Escape');
  await expect(page.locator('.lightbox')).toHaveCount(0);

  await page.evaluate(() => window.SF3AM.mods.items.openBag());
  await page.locator('#modal-body').getByRole('button', { name: '🖼 View', exact: true }).click();
  await expect(page.locator('.lightbox img')).toHaveAttribute('src', 'art/IMG_4652--compressed.jpg');
  await expect(page.locator('.lightbox-cap')).toHaveText('Space Needle - print');
  await page.keyboard.press('Escape');
  await expect(page.locator('.lightbox')).toHaveCount(0);
  await expect(page.locator('#modal-root')).not.toHaveClass(/hidden/);
  await page.evaluate(() => window.SF3AM.mods.items.closeBag());
  const rejected = await page.evaluate(() => {
    const G = window.SF3AM, work = G.mods.gallery.SPACE_NEEDLE, balance = G.state.player.money;
    G.state.player.money = 0;
    const broke = G.mods.gallery.buy(work);
    const brokeBalance = G.state.player.money;
    G.state.player.money = balance;
    while (G.state.inventory.length < 12) G.mods.items.add({ id: 'test_filler', name: 'Test item', shape: 'postcard' }, { silent: true });
    const full = G.mods.gallery.buy(work);
    return { broke, brokeBalance, full, balance: G.state.player.money };
  });
  expect(rejected).toEqual({ broke: false, brokeBalance: 0, full: false, balance: 222 });

  const rotated = await page.evaluate(async () => {
    const G = window.SF3AM;
    const opening = G.mods.gallery.collection().works.map(w => w.id);
    const state = G.mods.gallery.collection();
    G.clock.day = Math.floor(state.lastDay);
    G.clock.hour = (state.lastDay % 1) * 24;
    G.advanceTime(72);
    G.mods.gallery.update();
    const at72 = state.rotations;
    G.advanceTime(11.99);
    G.mods.gallery.update();
    const before84 = state.rotations;
    G.advanceTime(0.01);
    G.mods.gallery.update();
    G.interior.update();
    await G.actions.save(true);
    const { loadGame } = await import('/js/storage.js');
    const saved = await loadGame();
    return {
      at72, before84, changed: state.works.filter((w, i) => w.id !== opening[i]).length,
      count: state.works.length, rotations: state.rotations,
      image: state.works[0].image.slice(0, 23),
      savedSame: saved.flags.seattleGallery.works[0].image === state.works[0].image,
      savedPrint: saved.inventory.find(i => i.id === 'print_space_needle').image,
    };
  });
  expect(rotated).toEqual({ at72: 0, before84: 0, changed: 1, count: 6, rotations: 1, image: 'data:image/jpeg;base64,', savedSame: true, savedPrint: 'art/IMG_4652--compressed.jpg' });
  await expect.poll(() => page.evaluate(() => window.SF3AM.interior.group.getObjectByName('gallery_image_0').material.map.image.src.startsWith('data:image/jpeg'))).toBe(true);
  await page.evaluate(() => {
    const G = window.SF3AM;
    G.clock.day = 7; G.clock.hour = 12; G.interior.update();
  });
  expect(await page.evaluate(() => window.SF3AM.interact.list.find(i => i.id === 'npc_Dan').active())).toBe(false);
  await page.evaluate(async () => {
    const G = window.SF3AM;
    await G.mods.interiors.exit(true);
    G.clock.day = 8; G.clock.hour = 12;
    await G.mods.interiors.enter(G.world.byKey.seattle_gallery);
  });
  expect(await page.evaluate(() => window.SF3AM.interior.persons.find(p => p.name === 'Dan').obj.visible)).toBe(true);
  expect(errors).toEqual([]);
});
