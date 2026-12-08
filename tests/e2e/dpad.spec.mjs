import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

async function dpadMetrics(page) {
  return page.evaluate(() => {
    const dpad = document.querySelector('#dpad');
    const nub = document.querySelector('#dpad-nub');
    const dr = dpad.getBoundingClientRect();
    const nr = nub.getBoundingClientRect();
    const dcx = dr.x + dr.width / 2, dcy = dr.y + dr.height / 2;
    const btns = Object.fromEntries(Array.from(dpad.querySelectorAll('button')).map(b => {
      const r = b.getBoundingClientRect();
      return [b.dataset.dir, {
        dx: (r.x + r.width / 2) - dcx,
        dy: (r.y + r.height / 2) - dcy,
      }];
    }));
    return {
      dpad: { x: dr.x, y: dr.y, w: dr.width, h: dr.height, cx: dcx, cy: dcy },
      nub: { w: nr.width, h: nr.height, dx: (nr.x + nr.width / 2) - dcx, dy: (nr.y + nr.height / 2) - dcy },
      btns,
    };
  });
}

test('d-pad nub and arrows stay centered on tall and short screens and return to center after drag', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();

  const tall = await dpadMetrics(page);
  expect(tall.dpad.w).toBeCloseTo(150, 1);
  expect(tall.nub.w).toBeCloseTo(40, 1);
  expect(Math.abs(tall.nub.dx)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(tall.nub.dy)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(tall.btns.up.dx)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(tall.btns.down.dx)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(tall.btns.left.dy)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(tall.btns.right.dy)).toBeLessThanOrEqual(0.5);

  await page.setViewportSize({ width: 852, height: 498 });
  const short = await dpadMetrics(page);
  expect(short.dpad.w).toBeCloseTo(120, 1);
  expect(short.nub.w).toBeCloseTo(32, 1);
  expect(Math.abs(short.nub.dx)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(short.nub.dy)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(short.btns.up.dx)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(short.btns.down.dx)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(short.btns.left.dy)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(short.btns.right.dy)).toBeLessThanOrEqual(0.5);

  await page.mouse.move(short.dpad.cx, short.dpad.cy);
  await page.mouse.down();
  await page.mouse.move(short.dpad.cx + 40, short.dpad.cy - 20, { steps: 3 });
  const dragged = await dpadMetrics(page);
  expect(dragged.nub.dx).toBeGreaterThan(20);
  expect(dragged.nub.dy).toBeLessThan(-10);
  await page.mouse.up();
  await page.waitForTimeout(100);

  const settled = await dpadMetrics(page);
  expect(Math.abs(settled.nub.dx)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(settled.nub.dy)).toBeLessThanOrEqual(0.5);
  expect(errors).toEqual([]);
});
