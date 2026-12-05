import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Windmill Road traffic enters the garage, turns inside and exits clear of the windmill', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const result = await page.evaluate(async () => {
    const G = window.SF3AM;
    const cfg = await (await fetch('/data/world.json')).json();
    const traffic = await import('/js/traffic.js');
    const garage = cfg.landmarks.windmill_garage, mill = cfg.landmarks.windmill_n;
    const s = Math.sin(garage.rot), c = Math.cos(garage.rot);
    const point = (u, v) => ({ x: garage.x + c * u + s * v, z: garage.z - s * u + c * v });
    const local = p => {
      const dx = p.x - garage.x, dz = p.z - garage.z;
      return { u: c * dx - s * dz, v: s * dx + c * dz };
    };
    G.trafficScale = 0.0001;
    const pp = point(22, 15);
    G.player.teleport(pp.x, pp.z, garage.rot);
    for (const v of [...traffic.vehicles]) traffic.remove(v);
    const trials = [];
    for (const kind of ['sedan', 'bus']) {
      const start = point(2.4, 35);
      const car = traffic.spawnVehicle(kind, start.x, start.z, garage.rot + Math.PI, { driver: 'npc', ai: true, keep: true });
      let entered = false, exited = false, deepest = 0;
      const collisions = [], turns = [];
      for (let i = 0; i < 900; i++) {
        traffic.update(0.05);
        const p = car.obj.position, q = local(p);
        deepest = Math.max(deepest, -q.v);
        if (q.v < -8) entered = true;
        if (car.seg === 1 && car.ne === car.e) turns.push(q.v);
        const hit = G.world.collide(p.x, p.z, car.def.radius);
        if (Math.hypot(hit.x - p.x, hit.z - p.z) > 0.05) collisions.push({ u: q.u, v: q.v });
        if (entered && q.v > 8 && Math.cos(car.heading - garage.rot) > 0.8) { exited = true; break; }
      }
      trials.push({ kind, entered, exited, deepest, collisions, turns });
      traffic.remove(car);
    }
    const road = G.world.roads;
    const terminal = road.nearestNode(-1484.7, 496.5);
    const { buildLayout } = await import('/js/world/layout.js');
    const { createTerrain } = await import('/js/world/terrain.js');
    const treeObstructions = buildLayout(cfg, createTerrain(cfg)).trees.filter(t => {
      const q = local(t);
      return Math.abs(q.u) < garage.w / 2 && q.v < 0 && q.v > -garage.d;
    }).length;
    return {
      trials, treeObstructions, terminal: local(terminal), degree: road.adj.get(terminal.id).length,
      millDistance: Math.hypot(mill.x - garage.x, mill.z - garage.z),
      poi: G.world.pois.some(p => p.name === garage.name),
    };
  });
  expect(result.degree).toBe(1);
  expect(result.terminal.v).toBeLessThan(-20);
  expect(result.terminal.v).toBeGreaterThan(-30);
  expect(result.millDistance).toBeGreaterThan(30);
  expect(result.treeObstructions).toBe(0);
  expect(result.poi).toBe(true);
  for (const trial of result.trials) {
    expect(trial.entered, trial.kind).toBe(true);
    expect(trial.exited, trial.kind).toBe(true);
    expect(trial.deepest).toBeGreaterThan(15);
    expect(trial.collisions, trial.kind).toEqual([]);
    expect(trial.turns.length).toBeGreaterThan(0);
    expect(Math.max(...trial.turns)).toBeLessThan(-10);
  }
  expect(errors).toEqual([]);
});
