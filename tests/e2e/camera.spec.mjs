import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('point and shoot aims at eye level, zooms, previews photos and restores the normal camera', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  await page.evaluate(async () => {
    const { openPhone } = await import('/js/phoneshell.js');
    openPhone();
  });
  const homeApps = await page.locator('#phone-screen .apps .app').evaluateAll(els =>
    els.map(b => [...b.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(''))
  );
  expect(homeApps).toEqual([
    'Settings', 'SF3AM Store', 'Car Rental', 'Map',
    'Camera', 'News', 'Messages', 'Helper',
    'Life Coach', 'Bag', 'Bird Monitor', 'Scaffold',
    'Comedy Decentralized', 'Data Broker', 'NextGossip', 'Plus One',
    'BlackHorse',
  ]);
  await page.evaluate(async () => {
    const { openPhone } = await import('/js/phoneshell.js');
    openPhone('camera');
  });
  await expect(page.getByRole('button', { name: 'Take photo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Black & white' })).toBeVisible();
  const before = await page.evaluate(async () => {
    const G = window.SF3AM, { input } = await import('/js/input.js');
    window.cameraBefore = { orbit: { ...input.cam }, fov: G.camera.fov, near: G.camera.near, visible: G.player.obj.visible };
    return { ...window.cameraBefore, pos: G.player.pos.toArray(), heading: G.player.heading };
  });
  await page.getByRole('button', { name: 'Point and shoot', exact: true }).click();
  await expect(page.locator('#camera-view')).toBeVisible();
  await expect(page.locator('.camera-frame')).toBeVisible();
  await expect(page.locator('.camera-bullseye')).toBeVisible();
  await expect(page.locator('#phone-root')).toBeHidden();
  const first = await page.evaluate(() => {
    const G = window.SF3AM, dir = G.camera.getWorldDirection(G.camera.position.clone());
    return { eye: G.camera.position.y - G.player.pos.y, distance: Math.hypot(G.camera.position.x - G.player.pos.x, G.camera.position.z - G.player.pos.z),
      dir: dir.toArray(), visible: G.player.obj.visible, fov: G.camera.fov };
  });
  expect(first.eye).toBeCloseTo(1.65);
  expect(first.distance).toBeCloseTo(0);
  expect(first.visible).toBe(false);
  expect(first.dir[0]).toBeCloseTo(Math.sin(before.heading));
  expect(first.dir[2]).toBeCloseTo(Math.cos(before.heading));
  await page.keyboard.down('w');
  await page.waitForTimeout(250);
  await page.keyboard.up('w');
  expect(await page.evaluate(() => window.SF3AM.player.pos.toArray())).toEqual(before.pos);
  await page.mouse.move(400, 280);
  await page.mouse.down();
  await page.mouse.move(530, 180, { steps: 5 });
  await page.mouse.up();
  const aimed = await page.evaluate(() => {
    const G = window.SF3AM;
    return G.camera.getWorldDirection(G.camera.position.clone()).toArray();
  });
  expect(aimed[1]).toBeGreaterThan(0.1);
  expect(Math.abs(aimed[0] - first.dir[0]) + Math.abs(aimed[2] - first.dir[2])).toBeGreaterThan(0.3);
  const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true });
  for (let i = 0; i < 7; i++) await zoomIn.click();
  await expect(zoomIn).toBeDisabled();
  await expect(page.getByLabel('Camera zoom')).toHaveText('4.0x');
  const fov = await page.evaluate(() => window.SF3AM.camera.fov);
  expect(Math.tan(before.fov * Math.PI / 360) / Math.tan(fov * Math.PI / 360)).toBeCloseTo(4);
  await page.getByRole('button', { name: 'Shoot', exact: true }).click();
  await expect(page.locator('#modal-title')).toHaveText('Point and Shoot');
  await expect(page.locator('#modal-body img.shot')).toBeVisible();
  const photo = await page.locator('#modal-body img.shot').evaluate(async img => {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const colors = new Set();
    for (let i = 0; i < data.length; i += 400) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    return { width: c.width, height: c.height, colors: colors.size };
  });
  expect(photo.width).toBeGreaterThan(300);
  expect(photo.height).toBeGreaterThan(200);
  expect(photo.colors).toBeGreaterThan(20);
  const downloadEvent = page.waitForEvent('download');
  await page.locator('#modal-foot').getByRole('button', { name: 'Save', exact: true }).click();
  expect((await downloadEvent).suggestedFilename()).toMatch(/^SF3AM_.*\.png$/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal-root')).toBeHidden();
  await expect(page.locator('#camera-view')).toBeVisible();
  const zoomOut = page.getByRole('button', { name: 'Zoom out', exact: true });
  for (let i = 0; i < 7; i++) await zoomOut.click();
  await expect(zoomOut).toBeDisabled();
  await expect(page.getByLabel('Camera zoom')).toHaveText('1.0x');
  await page.getByRole('button', { name: 'Exit camera', exact: true }).click();
  await expect(page.locator('#camera-view')).toHaveCount(0);
  expect(await page.evaluate(async () => {
    const G = window.SF3AM, { input } = await import('/js/input.js');
    return { orbit: { ...input.cam }, fov: G.camera.fov, near: G.camera.near, visible: G.player.obj.visible };
  })).toEqual({ orbit: before.orbit, fov: before.fov, near: before.near, visible: before.visible });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => (await import('/js/apps/camera.js')).openPointAndShoot());
  for (const name of ['Shoot', 'Zoom in', 'Zoom out', 'Exit camera']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeInViewport();
  }
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 300 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 240, y: 240 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => page.evaluate(() => {
    const G = window.SF3AM;
    return G.camera.getWorldDirection(G.camera.position.clone()).y;
  })).toBeGreaterThan(0.1);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 8, x: 100, y: 300 }, { id: 9, x: 200, y: 300 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 8, x: 100, y: 300 }, { id: 9, x: 300, y: 300 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.detach();
  await expect(page.getByLabel('Camera zoom')).toHaveText('2.0x');
  await page.keyboard.press('Escape');
  await expect(page.locator('#camera-view')).toHaveCount(0);
  await expect(page.locator('#pause')).toBeHidden();
  await expect(page.locator('#hud')).toBeVisible();
  expect(errors).toEqual([]);
});
