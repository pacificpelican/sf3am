import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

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
