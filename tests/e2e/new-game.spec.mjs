import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

async function signedInGame(page, saved = true) {
  await serveGameAssets(page);
  const server = {
    user: 'SaveTest',
    state: saved ? {
      player: { name: 'SaveTest', x: 0, z: 0, money: 4321 },
      clock: { hour: 12, day: 9 }, flags: { oldGame: true },
    } : null,
    writes: [], loadError: false, logoutError: false,
  };
  await page.route('**/api/probe.php', route => route.fulfill({ json: { ok: true, php: true } }));
  await page.route('**/api/auth.php', route => {
    const { action } = route.request().postDataJSON();
    if (action === 'logout') {
      if (server.logoutError) return route.fulfill({ status: 503, json: { ok: false, error: 'Logout unavailable' } });
      server.user = null;
    }
    return route.fulfill({ json: { ok: true, username: server.user } });
  });
  await page.route('**/api/save.php', route => {
    const { action, state } = route.request().postDataJSON();
    if (action === 'load') {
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
