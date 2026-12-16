import { test, expect } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

async function showPhone(page) {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.evaluate(() => {
    document.querySelector('#phone-root').classList.remove('hidden');
    document.querySelector('#phone').style.animation = 'none';
    const content = document.createElement('div');
    content.style.height = '1500px';
    document.querySelector('#phone-screen').replaceChildren(content);
  });
}

test('mobile phone sits higher and keeps its navigation visible as the viewport changes', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 874 });
  await showPhone(page);
  for (const height of [874, 700, 500]) {
    await page.setViewportSize({ width: 402, height });
    const phone = await page.locator('#phone').boundingBox();
    expect(phone.height).toBeCloseTo(Math.min(height * 0.86 + 16, 736), 0);
    expect(phone.y).toBeCloseTo(height - phone.height, 0);
    const bar = await page.locator('#phone-bar').boundingBox();
    expect(bar.y + bar.height).toBeLessThanOrEqual(height);
    await expect(page.locator('#phone-close')).toBeInViewport({ ratio: 1 });
    const screen = page.locator('#phone-screen');
    await screen.evaluate(el => { el.scrollTop = el.scrollHeight; });
    expect(await screen.evaluate(el => Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop))).toBeLessThanOrEqual(1);
  }
});

test('desktop and mobile overlay phone sizing stay unchanged', async ({ page }) => {
  await showPhone(page);
  const phone = page.locator('#phone');
  expect((await phone.boundingBox()).height).toBeCloseTo(640 * 0.86, 0);
  await page.setViewportSize({ width: 402, height: 874 });
  await page.locator('#phone-root').evaluate(el => el.classList.add('phone-overlay'));
  expect((await phone.boundingBox()).height).toBeCloseTo(290, 0);
});
