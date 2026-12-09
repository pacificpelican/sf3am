import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Settings show updated credits and policies shared with the splash screen', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  await page.evaluate(async () => (await import('/js/settings.js')).openSettings('Credits'));
  const created = page.locator('#phone p').filter({ hasText: 'Created in 2026 in Washington state.' });
  await expect(created.locator('xpath=following-sibling::p[1]')).toHaveText('SF3AM name created by Jessica McKeown.');
  const literature = page.locator('#phone p').filter({ hasText: 'Classic Literature on Scaffold' });
  await expect(literature.getByRole('link', { name: 'Project Gutenberg' })).toHaveAttribute('href', 'https://www.gutenberg.org');
  const library = page.locator('#phone p').filter({ hasText: 'Library books link to free editions' });
  await expect(library.getByRole('link', { name: 'Standard Ebooks' })).toHaveAttribute('href', 'https://standardebooks.org');
  for (const [tab, text] of [
    ['Terms', 'These Terms do not replace any legally required notice or consent.'],
    ['Privacy Policy', 'This describes possible deployment choices, not a claim that analytics or every listed tool is currently active.'],
  ]) {
    await page.locator('#phone-screen').getByRole('button', { name: tab, exact: true }).click();
    await expect(page.locator('#phone-screen')).toContainText('SF3AM is for people aged 18 or older only.');
    await expect(page.locator('#phone-screen')).toContainText(text);
  }
});
