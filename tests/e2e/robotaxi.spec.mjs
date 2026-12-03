import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const origin = 'http://sf3am.test';
const wharf = "Fisherman's Wharf";

async function advanceUntil(page, seconds, description, done) {
  // Keep the game loop and timers running, but skip GPU draws while fast-forwarding.
  await page.evaluate(() => {
    const renderer = window.SF3AM.renderer;
    renderer.testRender = renderer.render;
    renderer.render = () => {};
  });
  try {
    for (let elapsed = 0; elapsed < seconds; elapsed += 5) {
      await page.clock.runFor(5000);
      if (await page.evaluate(done)) return;
    }
    throw new Error(`${description} did not happen within ${seconds} game seconds`);
  } finally {
    await page.evaluate(() => {
      const renderer = window.SF3AM.renderer;
      renderer.render = renderer.testRender;
      delete renderer.testRender;
    });
  }
}

test('a new player can take a robotaxi to Fisherman’s Wharf', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (/^\[sf3am\]/.test(message.text())) errors.push(message.text());
  });

  // Serve the checked-in browser assets only: no PHP, cloud services, or existing saves.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    if (!/^\/(?:index\.html|(?:art|css|data|js|lib)\/(?:[\w.-]+\/)*[\w.-]+\.(?:css|js|json|png|svg|jpe?g|webp))$/.test(path)) {
      return route.fulfill({ status: 404, body: 'Not found' });
    }
    return route.fulfill({ path: fileURLToPath(new URL(`../..${path}`, import.meta.url)) });
  });
  await page.addInitScript(() => {
    let seed = 42;
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    window.taxiNotices = [];
  });
  await page.clock.install();
  await page.goto(origin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 30_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const start = await page.evaluate(async () => {
    const G = window.SF3AM;
    const { bus } = await import('/js/core.js');
    bus.on('toast', message => window.taxiNotices.push(message));
    const { x, z } = G.player.pos;
    return { x, z, money: G.state.player.money };
  });

  await page.getByRole('button', { name: 'Phone', exact: true }).click();
  await page.getByRole('button', { name: /Car Rental/ }).click();
  await page.getByRole('button', { name: 'Call here' }).click();
  await advanceUntil(page, 180, 'Taxi pickup', () =>
    window.SF3AM.mods.traffic.vehicles.some(taxi => taxi.robotaxi && taxi.state === 'wait'));

  // Use the game's walking controller to approach the curb, then board with the normal input.
  await page.evaluate(async () => {
    const G = window.SF3AM;
    const taxi = G.mods.traffic.vehicles.find(v => v.robotaxi && v.state === 'wait');
    const { findPath, follower, stopWalking } = await import('/js/agent/walker.js');
    const { x, z } = G.player.pos;
    const target = taxi.obj.position;
    const path = await findPath(x, z, target.x, target.z);
    if (!path) throw new Error('No walking path to the taxi');
    const walk = follower(path, { stop: taxi.interact.r - 0.5 });
    let last = performance.now();
    function step(now) {
      const result = walk(Math.min(0.05, (now - last) / 1000));
      last = now;
      if (result) stopWalking();
      else requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  });
  await advanceUntil(page, 30, 'Boarding prompt', () =>
    document.querySelector('#prompt').textContent.includes('Ride taxi'));
  await page.keyboard.press('.');
  await expect(page.locator('#dialogue')).toBeVisible();
  const boardedAt = await page.evaluate(() => window.SF3AM.state.stats.playedSec);
  await page.getByRole('button', { name: wharf, exact: true }).click();

  await advanceUntil(page, 90, 'Taxi traveling with the player aboard', () => {
    const { state, vehicle } = window.SF3AM.player;
    return state === 'passenger' && vehicle?.state === 'trip' && vehicle.tripDist > 50;
  });
  await advanceUntil(page, 420, 'Wharf drop-off', () =>
    window.taxiNotices.some(message => message.startsWith("Arrived at Fisherman's Wharf. Fare ")) &&
    !window.SF3AM.player.vehicle);

  const end = await page.evaluate(name => {
    const G = window.SF3AM;
    const { x, z } = G.player.pos;
    const stand = G.world.spawn.robotaxiStands.find(s => s.name === name);
    return {
      x, z, district: G.world.district(x, z), distanceToStand: Math.hypot(x - stand.x, z - stand.z),
      state: G.player.state, money: G.state.player.money, played: G.state.stats.playedSec,
      arrival: window.taxiNotices.find(message => message.startsWith(`Arrived at ${name}. Fare `)),
    };
  }, wharf);
  expect(end.state).toBe('walk');
  expect(end.district).toBe(wharf);
  expect(end.distanceToStand).toBeLessThan(30);
  expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeGreaterThan(500);
  expect(end.played - boardedAt).toBeGreaterThan(30);
  const fare = start.money - end.money;
  expect(fare).toBeGreaterThan(5);
  expect(end.arrival).toBe(`Arrived at ${wharf}. Fare $${fare}.`);
  expect(errors).toEqual([]);
});
