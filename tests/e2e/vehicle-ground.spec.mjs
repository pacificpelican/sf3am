import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('player cars follow Wharf cross-slopes and retain their uphill pitch', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const result = await page.evaluate(async () => {
    const G = window.SF3AM;
    const { spawnVehicle, remove } = await import('/js/traffic.js');
    const { updatePlayer } = await import('/js/player.js');
    const P = G.player, w = G.world;
    let best = null;
    for (const e of w.roads.edges) {
      const a = w.roads.nodes[e.a], b = w.roads.nodes[e.b];
      const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
      if (x < 500 || x > 1250 || z < -1110 || z > -800) continue;
      const h = Math.atan2(b.x - a.x, b.z - a.z), sh = Math.sin(h), ch = Math.cos(h);
      const side = (w.groundAt(x + ch * 0.8, z - sh * 0.8) - w.groundAt(x - ch * 0.8, z + sh * 0.8)) / 1.6;
      if (!best || Math.abs(side) > Math.abs(best.side)) best = { x, z, h, side };
    }
    if (!best) throw new Error('No Wharf hillside road found');
    const v = spawnVehicle('sedan', best.x, best.z, best.h, { driver: 'player', keep: true });
    const readings = [];
    try {
      for (const h of [best.h, best.h + Math.PI]) {
        v.heading = h;
        const half = v.def.len / 2, sh = Math.sin(h), ch = Math.cos(h);
        const pitch = -Math.atan2(
          w.groundAt(best.x + sh * half, best.z + ch * half) - w.groundAt(best.x - sh * half, best.z - ch * half), 2 * half);
        const track = v.obj.userData.dims.w * 0.43;
        const right = w.groundAt(best.x + ch * track, best.z - sh * track);
        const left = w.groundAt(best.x - ch * track, best.z + sh * track);
        const roll = Math.max(-0.45, Math.min(0.45, Math.atan2((right - left) * Math.cos(pitch), 2 * track)));
        for (let i = 0; i < 180; i++) updatePlayer(1 / 60);
        readings.push({ pitch, roll, actualPitch: v.obj.rotation.x, actualRoll: v.obj.rotation.z, y: v.obj.position.y });
      }
    } finally {
      P.dismount(true);
      remove(v);
    }
    return { side: best.side, readings };
  });
  expect(Math.abs(result.side)).toBeGreaterThan(0.04);
  for (const reading of result.readings) {
    expect(reading.actualRoll).toBeCloseTo(reading.roll, 4);
    expect(reading.actualPitch).toBeCloseTo(reading.pitch, 4);
    expect(Number.isFinite(reading.y)).toBe(true);
  }
  expect(result.readings[0].actualRoll * result.readings[1].actualRoll).toBeLessThan(0);
  expect(errors).toEqual([]);
});

test('nearby traffic samples cross-slopes but distant traffic does not', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const result = await page.evaluate(async () => {
    const G = window.SF3AM;
    const traffic = await import('/js/traffic.js');
    const w = G.world, P = G.player, originalGround = w.groundAt;
    const originalPos = P.pos.clone();
    const e = w.roads.edges.find(e => e.len > 120);
    const a = w.roads.nodes[e.a], b = w.roads.nodes[e.b];
    const v = traffic.spawnVehicle('sedan', (a.x + b.x) / 2, (a.z + b.z) / 2,
      Math.atan2(b.x - a.x, b.z - a.z), { driver: 'npc', ai: true, keep: true });
    if (!v.ai) throw new Error('Test car failed to attach to a road');
    v.hold = 100;
    let samples = 0;
    const track = v.obj.userData.dims.w * 0.43;
    w.groundAt = (x, z) => {
      const dx = x - v.obj.position.x, dz = z - v.obj.position.z;
      const side = dx * Math.cos(v.heading) - dz * Math.sin(v.heading);
      const forward = dx * Math.sin(v.heading) + dz * Math.cos(v.heading);
      if (Math.abs(Math.abs(side) - track) < 1e-6 && Math.abs(forward) < 1e-6) samples++;
      return 0.15 * x + 0.12 * z;
    };
    const run = distance => {
      samples = 0;
      for (let i = 0; i < 120; i++) {
        P.pos.set(v.obj.position.x + distance, 0, v.obj.position.z);
        traffic.update(1 / 60);
      }
      return { samples, roll: v.obj.rotation.z };
    };
    try {
      return { near: run(10), far: run(180) };
    } finally {
      w.groundAt = originalGround;
      P.pos.copy(originalPos);
      traffic.remove(v);
    }
  });
  expect(result.near.samples).toBe(240);
  expect(Math.abs(result.near.roll)).toBeGreaterThan(0.05);
  expect(result.far.samples).toBe(0);
  expect(Math.abs(result.far.roll)).toBeLessThan(0.002);
});
