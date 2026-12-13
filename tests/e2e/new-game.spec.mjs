import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

async function signedInGame(page, saved = true, { signedIn = true } = {}) {
  await serveGameAssets(page);
  const server = {
    user: signedIn ? 'SaveTest' : null,
    state: saved ? {
      player: { name: 'SaveTest', x: 0, z: 0, money: 4321 },
      clock: { hour: 12, day: 9 }, flags: { oldGame: true },
    } : null,
    writes: [], loadError: false, logoutError: false,
  };
  await page.route('**/api/probe.php', route => route.fulfill({ json: { ok: true, php: true } }));
  await page.route('**/api/auth.php', async route => {
    const { action } = route.request().postDataJSON();
    if (action === 'login' || action === 'register') {
      server.user = 'SaveTest';
      if (server.authGate) await server.authGate;
    }
    if (action === 'logout') {
      if (server.logoutError) return route.fulfill({ status: 503, json: { ok: false, error: 'Logout unavailable' } });
      server.user = null;
    }
    return route.fulfill({ json: { ok: true, username: server.user } });
  });
  await page.route('**/api/save.php', async route => {
    const { action, state } = route.request().postDataJSON();
    if (action === 'load') {
      if (server.loadGate) await server.loadGate;
      return route.fulfill(server.loadError
        ? { status: 503, json: { ok: false, error: 'Save check unavailable' } }
        : { json: { ok: true, state: server.state } });
    }
    server.writes.push(state);
    server.state = state;
    return route.fulfill({ json: { ok: true } });
  });

  await page.goto(gameOrigin);
  await expect(page.locator('#title-menu')).toBeVisible({ timeout: 60_000 });
  return server;
}

async function logInFromSettings(page) {
  await page.evaluate(async () => (await import('/js/settings.js')).openSettings('Account'));
  await page.getByLabel('Username', { exact: true }).fill('SaveTest');
  await page.getByLabel('Password (6+ characters)', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
}

test('mid-game login blocks saves during authentication and automatically restores account progress', async ({ page }) => {
  const server = await signedInGame(page, true, { signedIn: false });
  const original = structuredClone(server.state);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await expect(page.locator('#hud')).toBeVisible();
  let releaseAuth, releaseLoad;
  server.authGate = new Promise(resolve => { releaseAuth = resolve; });
  server.loadGate = new Promise(resolve => { releaseLoad = resolve; });
  await logInFromSettings(page);
  await expect.poll(() => server.user).toBe('SaveTest');
  expect(await page.evaluate(async () => (await window.SF3AM.actions.loadAccount()).ok)).toBe(false);
  expect(await page.evaluate(async () => {
    const r = await window.SF3AM.actions.save(true);
    return { blocked: r.blocked, guest: localStorage.getItem('sf3am:save:__guest') };
  })).toEqual({ blocked: true, guest: null });
  releaseAuth();
  await expect.poll(() => page.evaluate(async () => (await import('/js/storage.js')).storage.user)).toBe('SaveTest');
  expect(await page.evaluate(async () => (await window.SF3AM.actions.save(true)).blocked)).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('sf3am:save:SaveTest'))).toBe(null);
  expect(server.writes).toEqual([]);
  expect(server.state).toEqual(original);
  releaseLoad();
  await expect(page.locator('#toasts')).toContainText('Account saved game loaded.');
  expect(await page.evaluate(() => ({
    oldGame: window.SF3AM.state.flags.oldGame,
    money: window.SF3AM.state.player.money,
    day: window.SF3AM.clock.day,
  }))).toEqual({ oldGame: true, money: 4321, day: 9 });
  await page.evaluate(() => window.SF3AM.actions.save(true));
  expect(server.writes).toHaveLength(1);
  expect(server.state.flags.oldGame).toBe(true);
  expect(server.state.player.money).toBe(4321);
});

for (const recovery of ['retry', 'logout']) {
  test(`failed login save lookup protects progress until ${recovery}`, async ({ page }) => {
    const server = await signedInGame(page, true, { signedIn: false });
    const original = structuredClone(server.state);
    await page.getByRole('button', { name: 'New Game', exact: true }).click();
    await expect(page.locator('#hud')).toBeVisible();
    server.loadError = true;
    await logInFromSettings(page);
    const retry = page.getByRole('button', { name: 'Retry loading account save', exact: true });
    await expect(retry).toBeVisible();
    expect(await page.evaluate(async () => (await window.SF3AM.actions.save(true)).blocked)).toBe(true);
    expect(server.writes).toEqual([]);
    expect(server.state).toEqual(original);
    if (recovery === 'retry') {
      server.loadError = false;
      await retry.click();
      await expect(retry).toHaveCount(0);
      expect(await page.evaluate(() => window.SF3AM.state.flags.oldGame)).toBe(true);
    } else {
      await page.getByRole('button', { name: 'Log out', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible();
      await page.evaluate(() => window.SF3AM.actions.save(true));
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sf3am:save:__guest')).player.money)).toBe(250);
      expect(server.state).toEqual(original);
      expect(server.writes).toEqual([]);
    }
  });
}

test('title-screen login discovers Continue and a new account keeps the running game', async ({ page }) => {
  const server = await signedInGame(page, true, { signedIn: false });
  await expect(page.locator('#title-continue')).toBeHidden();
  await logInFromSettings(page);
  await expect(page.locator('#title-continue')).toBeVisible();
  await page.evaluate(async () => (await import('/js/phoneshell.js')).closePhone());
  await page.locator('#title-continue').click();
  await expect(page.locator('#hud')).toBeVisible();
  expect(await page.evaluate(() => window.SF3AM.state.player.money)).toBe(4321);
  await page.evaluate(async () => {
    const { logout } = await import('/js/storage.js');
    await logout();
    window.SF3AM.state.player.money = 987;
  });
  await page.evaluate(async () => (await import('/js/storage.js')).deleteLocalSave());
  server.state = null;
  await logInFromSettings(page);
  await expect(page.locator('#toasts')).toContainText('No account save found.');
  expect(await page.evaluate(() => window.SF3AM.state.player.money)).toBe(987);
  await page.evaluate(() => window.SF3AM.actions.save(true));
  expect(server.state.player.money).toBe(987);
});

for (const choice of ['replace', 'load', 'guest']) {
  test(`New Game protects an account save until the player chooses ${choice}`, async ({ page }) => {
    const server = await signedInGame(page);
    const original = structuredClone(server.state);
    const modal = page.locator('#modal-root');
    await page.getByRole('button', { name: 'New Game', exact: true }).click();
    await expect(page.locator('#modal-title')).toHaveText('Replace your saved game?');
    expect(await page.evaluate(() => window.SF3AM.started)).toBe(false);
    expect(server.writes).toEqual([]);
    expect(server.state).toEqual(original);

    // Dismissal is cancellation, not permission to reset or save.
    await page.locator('#modal-x').click();
    await expect(modal).toBeHidden();
    expect(await page.evaluate(() => window.SF3AM.started)).toBe(false);
    await page.getByRole('button', { name: 'New Game', exact: true }).click();
    if (choice === 'replace') {
      await modal.getByRole('button', { name: 'Yes, replace my save', exact: true }).click();
    } else {
      await modal.getByRole('button', { name: 'No, keep my save', exact: true }).click();
      await expect(page.locator('#modal-title')).toHaveText('Keep your saved game');
      expect(server.writes).toEqual([]);
      expect(server.state).toEqual(original);
      await modal.getByRole('button', {
        name: choice === 'load' ? 'Load saved game' : 'Log out and start new game', exact: true,
      }).click();
    }
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.locator('#title')).toBeHidden();
    await expect(modal).toBeHidden();
    expect(await page.evaluate(() => ({
      oldGame: !!window.SF3AM.state.flags.oldGame,
      money: window.SF3AM.state.player.money,
    }))).toEqual({ oldGame: choice === 'load', money: choice === 'load' ? 4321 : 250 });
    await page.evaluate(() => window.SF3AM.actions.save(true));
    if (choice === 'guest') {
      expect(server.user).toBe(null);
      expect(server.writes).toEqual([]);
      expect(server.state).toEqual(original);
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sf3am:save:__guest')).player.name)).toBe('Player 1');
      expect(await page.evaluate(async () => (await import('/js/storage.js')).storage.user)).toBe(null);
    } else {
      expect(server.user).toBe('SaveTest');
      expect(server.writes.length).toBeGreaterThan(0);
      expect(!!server.state.flags.oldGame).toBe(choice === 'load');
    }
  });
}

test('a signed-in player without a server save starts without confirmation', async ({ page }) => {
  const server = await signedInGame(page, false);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#modal-root')).toBeHidden();
  expect(server.user).toBe('SaveTest');
});

test('failed save checks, logout and loading never start a replacement game', async ({ page }) => {
  const server = await signedInGame(page);
  const original = structuredClone(server.state);
  const newGame = page.getByRole('button', { name: 'New Game', exact: true });
  server.loadError = true;
  await newGame.click();
  await expect(page.locator('#toasts')).toContainText('Save check unavailable');
  await expect(newGame).toBeEnabled();
  expect(await page.evaluate(() => window.SF3AM.started)).toBe(false);
  server.loadError = false;
  await newGame.click();
  await page.getByRole('button', { name: 'No, keep my save', exact: true }).click();
  server.logoutError = true;
  await page.getByRole('button', { name: 'Log out and start new game', exact: true }).click();
  await expect(page.locator('#toasts')).toContainText('Logout unavailable');
  expect(await page.evaluate(() => window.SF3AM.started)).toBe(false);
  expect(await page.evaluate(async () => (await import('/js/storage.js')).storage.user)).toBe('SaveTest');
  await newGame.click();
  await page.getByRole('button', { name: 'No, keep my save', exact: true }).click();
  server.loadError = true;
  await page.getByRole('button', { name: 'Load saved game', exact: true }).click();
  await expect(page.locator('#toasts')).toContainText('No new game was started');
  expect(await page.evaluate(() => window.SF3AM.started)).toBe(false);
  expect(server.writes).toEqual([]);
  expect(server.state).toEqual(original);
});
