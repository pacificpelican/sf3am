import { test, expect } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test.use({ actionTimeout: 10_000 });

test('download Four Piece Chess, play both opponents, pick pieces and resume a saved board', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game', exact: true }).click({ timeout: 30_000 });
  await page.evaluate(() => { window.SF3AM.renderer.render = () => {}; });
  await page.getByRole('button', { name: 'Phone', exact: true }).click();
  await expect(page.getByRole('button', { name: /Four Piece Chess$/ })).toHaveCount(0);
  await page.getByRole('button', { name: /SF3AM Store/ }).click();
  const card = page.locator('#phone-screen b').filter({ hasText: /^Four Piece Chess$/ }).locator('../..');
  await card.getByRole('button', { name: 'Download', exact: true }).click();
  await card.getByRole('button', { name: 'Open', exact: true }).click();
  await page.getByLabel('Opponent', { exact: true }).selectOption('local');
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await expect(page.locator('.fc-square')).toHaveCount(16);
  await expect(page.locator('.fc-piece')).toHaveCount(8);
  await page.getByRole('button', { name: 'a1 Cream Rook', exact: true }).click();
  await page.getByRole('button', { name: 'a2 empty, legal move', exact: true }).click();
  await expect(page.locator('.fc-status')).toHaveText('Terracotta to move.');
  await page.getByRole('button', { name: 'a4 Terracotta Rook', exact: true }).click();
  await page.getByRole('button', { name: 'a3 empty, legal move', exact: true }).click();
  await expect(page.locator('.fc-status')).toHaveText('Cream to move.');

  const board = await page.evaluate(() => JSON.stringify(window.SF3AM.state.flags.fourchess.game));
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await page.getByLabel('Opponent', { exact: true }).selectOption('computer');
  await page.getByLabel('Game mode', { exact: true }).selectOption('vegas');
  await page.getByRole('button', { name: 'Resume game', exact: true }).click();
  await expect(page.locator('.fc-app')).toContainText('Standard / Local two-player');
  await page.locator('#phone-home').click();
  await page.evaluate(async () => {
    const flags = window.SF3AM.state.flags;
    const { saveGame, loadGame } = await import('/js/storage.js');
    await saveGame(window.SF3AM.state);
    delete flags.fourchess;
    flags.fourchess = (await loadGame()).flags.fourchess;
  });
  await page.getByRole('button', { name: /Four Piece Chess$/ }).click();
  expect(await page.evaluate(() => JSON.stringify(window.SF3AM.state.flags.fourchess.game))).toBe(board);

  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await page.getByLabel('Game mode', { exact: true }).selectOption('pick');
  await page.getByLabel('Cream piece 1', { exact: true }).selectOption('N');
  await page.getByLabel('Cream piece 2', { exact: true }).selectOption('N');
  await expect(page.getByLabel('Cream piece 3', { exact: true }).locator('option[value=N]')).toBeDisabled();
  await page.getByLabel('Terracotta piece 1', { exact: true }).selectOption('P');
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await expect(page.getByRole('button', { name: 'a1 Cream Knight', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'a4 Terracotta Pawn', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await page.getByLabel('Game mode', { exact: true }).selectOption('standard');
  await page.getByLabel('Opponent', { exact: true }).selectOption('computer');
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await page.getByRole('button', { name: 'a1 Cream Rook', exact: true }).click();
  await page.getByRole('button', { name: 'a2 empty, legal move', exact: true }).click();
  await expect(page.locator('.fc-status')).toContainText('Cream to move');
  expect(await page.evaluate(() => window.SF3AM.state.flags.fourchess.game.positions.length)).toBe(3);

  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await page.getByLabel('Game mode', { exact: true }).selectOption('vegas');
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await expect(page.locator('.fc-piece')).toHaveCount(8);
  await expect(page.locator('.fc-app')).toContainText('Las Vegas');
  await page.setViewportSize({ width: 852, height: 498 });
  expect(await page.locator('.fc-board').evaluate(e => {
    const board = e.getBoundingClientRect(), screen = document.querySelector('#phone-screen').getBoundingClientRect();
    return board.top >= screen.top && board.bottom <= screen.bottom;
  })).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator('.fc-board').evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('promotion chooser works and closing the phone pauses a pending computer turn', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game', exact: true }).click({ timeout: 30_000 });
  await page.evaluate(async () => {
    const G = window.SF3AM;
    G.renderer.render = () => {};
    const board = Array(16).fill(null);
    board[3] = { side: 'b', type: 'K' };
    board[4] = { side: 'w', type: 'P' };
    board[14] = { side: 'w', type: 'K' };
    G.state.flags.fourchess = {
      mode: 'pick', opponent: 'local',
      game: { board, turn: 'w', halfmoves: 0, positions: [], last: null },
    };
    (await import('/js/apps/appstore.js')).install('fourchess');
    (await import('/js/phoneshell.js')).openPhone('fourchess');
  });
  await page.getByRole('button', { name: 'a3 Cream Pawn', exact: true }).click();
  await page.getByRole('button', { name: 'a4 empty, legal move', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Promote pawn' }).getByRole('button')).toHaveCount(4);
  await page.getByRole('button', { name: 'Knight', exact: true }).click();
  await expect(page.getByRole('button', { name: 'a4 Cream Knight', exact: true })).toBeVisible();
  await expect(page.locator('.fc-status')).toContainText('Terracotta to move');

  await page.evaluate(async () => {
    const { newGame, playMove } = await import('/js/apps/fourchess-rules.js');
    const { openApp, closePhone } = await import('/js/phoneshell.js');
    const saved = window.SF3AM.state.flags.fourchess;
    saved.opponent = 'computer';
    saved.game = playMove(newGame(), { from: 12, to: 8 });
    openApp('fourchess');
    closePhone();
  });
  // Wait beyond the computer delay; the hidden app must not make a move.
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.SF3AM.state.flags.fourchess.game.positions.length)).toBe(2);
  await page.evaluate(async () => { (await import('/js/phoneshell.js')).openPhone('fourchess'); });
  await expect(page.locator('.fc-status')).toContainText('Cream to move');
  expect(await page.evaluate(() => window.SF3AM.state.flags.fourchess.game.positions.length)).toBe(3);
});

test('computer asks available AI for a legal move and falls back when it suggests an illegal one', async ({ page }) => {
  const warnings = [];
  page.on('console', message => { if (message.type() === 'warning') warnings.push(message.text()); });
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game', exact: true }).click({ timeout: 30_000 });
  await page.evaluate(async () => {
    const G = window.SF3AM;
    G.renderer.render = () => {};
    (await import('/js/apps/appstore.js')).install('fourchess');
    const { ai } = await import('/js/ai.js');
    Object.defineProperty(ai, 'available', { configurable: true, get: () => true });
    window.__chessReply = { from: 'a4', to: 'a3' };
    ai.chat = async ({ messages }) => {
      window.__chessRequests = (window.__chessRequests || 0) + 1;
      window.__chessLegalChoices = JSON.parse(messages[0].content).legalMoves;
      return { text: JSON.stringify(window.__chessReply) };
    };
    (await import('/js/phoneshell.js')).openPhone('fourchess');
  });
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await page.getByRole('button', { name: 'a1 Cream Rook', exact: true }).click();
  await page.getByRole('button', { name: 'a2 empty, legal move', exact: true }).click();
  await expect(page.getByRole('button', { name: 'a3 Terracotta Rook', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__chessLegalChoices)).toContainEqual({ from: 'a4', to: 'a3' });
  await expect(page.locator('.fc-status')).toContainText('Cream to move');
  await expect(page.locator('.fc-sub', { hasText: 'Computer:' })).toContainText('Computer: Terracotta · 🤖 AI');

  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await page.evaluate(() => { window.__chessReply = { from: 'a1', to: 'a2' }; });
  await page.getByRole('button', { name: 'a1 Cream Rook', exact: true }).click();
  await page.getByRole('button', { name: 'a2 empty, legal move', exact: true }).click();
  const before = await page.evaluate(async () => {
    const { computerMove } = await import('/js/apps/fourchess-rules.js');
    const game = window.SF3AM.state.flags.fourchess.game;
    const move = computerMove(game);
    return { from: move.from, to: move.to };
  });
  await expect.poll(() => page.evaluate(() => {
    const { from, to } = window.SF3AM.state.flags.fourchess.game.last;
    return { from, to };
  })).toEqual(before);
  await expect(page.locator('.fc-status')).toContainText('Cream to move');
  expect(warnings).toContain('[Four Piece Chess] AI move was invalid; local engine moved.');
  await expect(page.locator('.fc-status')).toContainText('AI move was invalid; local engine moved.');

  await page.getByRole('button', { name: 'New game', exact: true }).click();
  const requestsBeforeOffline = await page.evaluate(async () => {
    const { ai } = await import('/js/ai.js');
    Object.defineProperty(ai, 'available', { configurable: true, get: () => false });
    return window.__chessRequests;
  });
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await page.getByRole('button', { name: 'a1 Cream Rook', exact: true }).click();
  await page.getByRole('button', { name: 'a2 empty, legal move', exact: true }).click();
  await expect(page.locator('.fc-status')).toContainText('AI unavailable; local engine moved.');
  await expect(page.locator('.fc-sub', { hasText: 'Computer:' })).toContainText('Computer: Terracotta · Local engine');
  expect(await page.evaluate(() => window.__chessRequests)).toBe(requestsBeforeOffline);
});
