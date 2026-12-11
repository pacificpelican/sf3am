import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('PHP AI upgrades wait until launch instead of blocking the final module', async ({ page }) => {
  const errors = [];
  const aiRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.route('**/api/probe.php', route => route.fulfill({
    json: { ok: true, php: true, version: 'test', driver: 'file', ai: 'ollama', aiModel: 'test-model' },
  }));
  await page.route('**/api/auth.php', route => route.fulfill({ json: { ok: true, username: null } }));
  await page.route('**/api/ai.php', async route => {
    aiRequests.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: false, tier: 'fallback' } });
  });
  await page.goto(gameOrigin);
  await expect(page.locator('#title-menu')).toBeVisible({ timeout: 60_000 });
  expect(aiRequests).toEqual([]);
  expect(await page.evaluate(() => window.SF3AM.bootMetrics.modules.kites)).toBeLessThan(1000);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await expect.poll(() => aiRequests.length).toBe(2);
  expect(errors).toEqual([]);
});

test('splash keeps the menu hidden until graphics are prepared, then launches with audio', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.addInitScript(() => {
    let game;
    window.graphicsStarted = false;
    const graphicsGate = new Promise(resolve => { window.releaseGraphics = resolve; });
    Object.defineProperty(window, 'SF3AM', {
      get: () => game,
      set: g => {
        game = g;
        const compile = g.renderer.compileAsync.bind(g.renderer);
        g.renderer.compileAsync = async (...args) => {
          window.graphicsStarted = true;
          await graphicsGate;
          return compile(...args);
        };
      },
    });
  });
  await page.goto(gameOrigin);
  await page.waitForFunction(() => window.graphicsStarted, { timeout: 60_000 });
  await expect(page.locator('#title-status')).toHaveText('Preparing city view…');
  await expect(page.locator('#title-load')).toBeVisible();
  await expect(page.locator('#title-menu')).toBeHidden();
  expect(await page.evaluate(() => !!window.SF3AM.booted)).toBe(false);
  await page.evaluate(() => window.releaseGraphics());
  await expect(page.locator('#title-menu')).toBeVisible({ timeout: 60_000 });
  expect(await page.evaluate(() => ({
    booted: window.SF3AM.booted,
    rendered: window.SF3AM.renderer.info.render.calls > 0,
    started: window.SF3AM.started,
  }))).toEqual({ booted: true, rendered: true, started: false });
  const bootMetrics = await page.evaluate(() => window.SF3AM.bootMetrics);
  expect(bootMetrics.modules.kites).toBeLessThan(1000);
  expect(bootMetrics.phases.firstRender).toBeGreaterThan(0);
  expect(bootMetrics.phases.firstPresentation).toBeGreaterThanOrEqual(bootMetrics.phases.firstRender);
  expect(bootMetrics.phases.shaderCompile).toBeGreaterThanOrEqual(0);
  await expect(page.locator('#title-continue')).toBeHidden();
  const launch = page.getByRole('button', { name: 'New Game', exact: true });
  await launch.focus();
  await launch.press('Enter');
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#title')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.SF3AM.audio.ctx?.state)).toBe('running');
  expect(await page.evaluate(async () => {
    const { ctx, master } = window.SF3AM.audio;
    const analyser = ctx.createAnalyser();
    master.connect(analyser);
    await new Promise(resolve => setTimeout(resolve, 100));
    const samples = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(samples);
    master.disconnect(analyser);
    return samples.some(value => Math.abs(value) > 0.001);
  })).toBe(true);
  expect(errors).toEqual([]);
});

test('saved-game discovery overlaps city loading and configures Continue before revealing the menu', async ({ page }) => {
  await serveGameAssets(page);
  let releaseWorld, releaseSave;
  const worldGate = new Promise(resolve => { releaseWorld = resolve; });
  const saveGate = new Promise(resolve => { releaseSave = resolve; });
  await page.route('**/data/world.json', async route => { await worldGate; await route.fallback(); });
  await page.route('**/api/probe.php', route => route.fulfill({ json: { ok: true, php: true } }));
  await page.route('**/api/auth.php', route => route.fulfill({ json: { ok: true, username: 'LoadingTest' } }));
  let saveRequested = false;
  await page.route('**/api/save.php', async route => {
    saveRequested = true;
    await saveGate;
    await route.fulfill({ json: { ok: true, state: { savedAt: 123, player: { name: 'LoadingTest' } } } });
  });
  await page.goto(gameOrigin);
  try {
    await expect.poll(() => saveRequested, { timeout: 3000 }).toBe(true);
    await expect(page.locator('#title-load')).toBeVisible();
    await expect(page.locator('#title-menu')).toBeHidden();
  } finally {
    releaseSave();
    releaseWorld();
  }
  await expect(page.locator('#title-menu')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#title-continue')).toBeVisible();
  await expect(page.locator('#title-name')).toHaveValue('LoadingTest');
  expect(await page.evaluate(() => window.SF3AM.booted)).toBe(true);
});

for (const width of [960, 360]) {
  test(`splash information links work during loading without changing game state (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await serveGameAssets(page);
    let release;
    const loading = new Promise(resolve => { release = resolve; });
    await page.route('**/data/world.json', async route => { await loading; await route.fallback(); });
    await page.goto(gameOrigin);
    await page.waitForFunction(() => !!window.SF3AM);
    const before = await page.evaluate(() => JSON.stringify(window.SF3AM.state));
    const github = page.getByRole('link', { name: 'SF3AM on GitHub' });
    await expect(github).toHaveAttribute('href', 'https://github.com/pacificpelican/sf3am');
    await expect(github).toHaveAttribute('target', '_blank');
    await expect(github.locator('img')).toHaveJSProperty('naturalWidth', 64);
    const panel = await page.locator('.title-panel').boundingBox();
    const icon = await github.boundingBox();
    const nav = await page.getByRole('navigation', { name: 'Game information' }).boundingBox();
    expect(icon.x).toBeLessThan(nav.x);
    expect(nav.x + nav.width).toBeLessThanOrEqual(panel.x + panel.width);
    expect(icon.y + icon.height).toBeLessThanOrEqual(panel.y + panel.height);
    try {
      for (const [name, ...texts] of [
        ['Terms', '1. The game', 'SF3AM is for people aged 18 or older only. If you are under 18, do not play or create an account.', 'These Terms do not replace any legally required notice or consent.', "Obtaining the code from GitHub does not make the game's author the operator of someone else's deployment."],
        ['Privacy Policy', 'What we store', 'SF3AM is for people aged 18 or older only. This requirement is based on data privacy considerations', 'This describes possible deployment choices, not a claim that analytics or every listed tool is currently active.'],
        ['Credits', 'SF3AM name created by Jessica McKeown.'],
      ]) {
        const link = page.getByRole('link', { name: name === 'Terms' ? '18+ · Terms' : name, exact: true });
        await link.click();
        await expect(page.locator('#modal-title')).toHaveText(name);
        for (const text of texts) await expect(page.locator('#modal-body')).toContainText(text);
        await expect(page.locator('#modal-x')).toBeFocused();
        await expect(page.locator('#phone-root')).toBeHidden();
        await expect(page.locator('#hud')).toBeHidden();
        expect(await page.evaluate(() => ({
          state: JSON.stringify(window.SF3AM.state), started: window.SF3AM.started,
          booted: !!window.SF3AM.booted, hash: location.hash,
        }))).toEqual({ state: before, started: false, booted: false, hash: '' });
        await page.locator('#modal-foot').getByRole('button', { name: 'Close', exact: true }).click();
        await expect(page.locator('#modal-root')).toBeHidden();
        await expect(link).toBeFocused();
      }
    } finally {
      release();
    }
    await page.getByRole('button', { name: 'Settings & Account', exact: true }).click({ timeout: 60_000 });
    await expect(page.locator('#phone-screen')).toContainText('Playing as Player 1 (guest)');
    await page.getByRole('button', { name: 'Close phone', exact: true }).click();
    await page.getByRole('button', { name: 'New Game', exact: true }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.locator('#title')).toBeHidden();
    expect(errors).toEqual([]);
  });
}
