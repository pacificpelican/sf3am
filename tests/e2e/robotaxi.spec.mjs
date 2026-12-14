import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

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
    const traffic = await page.evaluate(() => {
      const { player, mods } = window.SF3AM;
      const taxi = player.vehicle || mods.traffic.vehicles.find(v => v.robotaxi);
      if (!taxi) return null;
      const pose = v => ({
        kind: v.kind, x: v.obj.position.x, z: v.obj.position.z, heading: v.heading, speed: v.speed,
        seg: v.seg, s: v.s, s1: v.s1, state: v.state, blocked: v.bodyBlocked, edge: v.e?.id, tu: v.tu,
      });
      return mods.traffic.vehicles.filter(v => v.obj.position.distanceTo(taxi.obj.position) < 14).map(pose);
    });
    throw new Error(`${description} did not happen within ${seconds} game seconds: ${JSON.stringify(traffic)}`);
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

  await serveGameAssets(page);
  await page.addInitScript(() => {
    let seed = 42;
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    window.taxiNotices = [];
  });
  await page.clock.install();
  await page.goto(gameOrigin);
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

test('AI cars yield at body contact and continue when the lane clears', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 30_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const trials = await page.evaluate(() => {
    const G = window.SF3AM, traffic = G.mods.traffic;
    G.paused = true;
    G.trafficScale = 0.0001;
    const { x, z } = G.player.pos;
    const trials = [];
    for (const [kind, turning, offset] of [
      ['robotaxi', true, 0],
      ['sedan', true, 0],
      ['robotaxi', false, 1.7],
      ['robotaxi', false, 2.2],
    ]) {
      G.player.vehicle = null;
      G.player.state = 'passenger';
      for (const v of [...traffic.vehicles]) traffic.remove(v);
      const car = traffic.spawnVehicle(kind, x, z, 0, { driver: 'npc', keep: true });
      Object.assign(car, {
        ai: true, parked: false, patience: 100, temper: 1, stuckT: 0, vlim: 8.5, vclear: 13,
        seg: turning ? 1 : 0, tu: 0, tlen: 300,
        b0x: x, b0z: z, b1x: x, b1z: z + 150, b2x: x, b2z: z + 300,
        ax: x, az: z, ux: 0, uz: 1, rx: -1, rz: 0,
        s: 0, s1: 300, sStop: -1, lat: 0, laneOff: 0,
      });
      if (kind === 'robotaxi') {
        Object.assign(car, { robotaxi: true, state: 'trip', hasPlayer: true });
        G.player.vehicle = car;
      }
      const other = traffic.spawnVehicle('sedan', x + offset, z + 6, 0, { keep: true });
      const clearance = (car.obj.userData.dims.l + other.obj.userData.dims.l) / 2;
      let overlap = false;
      for (let i = 0; i < 250; i++) {
        traffic.update(0.05);
        const a = car.obj.position, b = other.obj.position;
        if (offset < (car.obj.userData.dims.w + other.obj.userData.dims.w) / 2 &&
            Math.abs(a.z - b.z) < clearance - 0.001) overlap = true;
      }
      const travelled = car.obj.position.z - z;
      traffic.remove(other);
      for (let i = 0; i < 60; i++) traffic.update(0.05);
      trials.push({ kind, turning, offset, overlap, travelled, resumed: car.obj.position.z - z - travelled });
    }
    return trials;
  });
  for (const trial of trials) {
    const label = `${trial.kind}, turning=${trial.turning}, offset=${trial.offset}`;
    expect(trial.overlap, label).toBe(false);
    if (trial.offset < 2) {
      expect(trial.travelled, label).toBeLessThan(2);
      expect(trial.resumed, label).toBeGreaterThan(5);
    } else {
      expect(trial.travelled, label).toBeGreaterThan(20);
    }
  }
});

test('a player-driven car meets a robotaxi at the bumpers, not the centres', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 30_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const result = await page.evaluate(() => {
    const G = window.SF3AM, traffic = G.mods.traffic;
    G.paused = true;
    G.trafficScale = 0.0001;
    for (const v of [...traffic.vehicles]) traffic.remove(v);
    const { x, z } = G.player.pos;
    const taxi = traffic.spawnVehicle('robotaxi', x, z + 100);
    const car = traffic.spawnVehicle('sedan', x, z + 96, 0, { driver: 'player' });
    car.speed = 6;
    traffic.update(0.05);
    return {
      clearance: (car.obj.userData.dims.l + taxi.obj.userData.dims.l) / 2,
      distance: taxi.obj.position.z - car.obj.position.z,
      taxiMove: taxi.obj.position.z - z - 100,
      speed: car.speed,
    };
  });
  expect(result.distance).toBeCloseTo(result.clearance, 3);
  expect(result.taxiMove).toBeCloseTo(0, 3);
  expect(result.speed).toBeLessThan(6);
});
