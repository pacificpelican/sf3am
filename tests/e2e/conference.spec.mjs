import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

async function start(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  return errors;
}

test('Southspan Conference Center spans Franklin St: the street stays open below and the stairs lead up to the door', async ({ page }) => {
  const errors = await start(page);
  const site = await page.evaluate(() => {
    const W = window.SF3AM.world, b = W.byKey.southspan_center, d = b.door;
    const walk = (from, to, r = 0.45) => {
      let p = { ...from };
      const n = Math.ceil(Math.hypot(to.x - p.x, to.z - p.z) / 0.3), dx = (to.x - p.x) / n, dz = (to.z - p.z) / n;
      let jump = 0, y = W.groundAt(p.x, p.z);
      for (let i = 0; i < n; i++) { p = { ...W.collide(p.x + dx, p.z + dz, r) }; const g = W.groundAt(p.x, p.z); jump = Math.max(jump, Math.abs(g - y)); y = g; }
      return { x: p.x, z: p.z, y, jump, off: Math.hypot(p.x - to.x, p.z - to.z) };
    };
    const ground = W.groundAt(1356, 1241);
    return {
      spans: [b.x - b.w / 2 < 1245 && b.x + b.w / 2 > 1485, W.district(b.x, b.z)],
      underStreet: walk({ x: 1366.7, z: 1195 }, { x: 1366.7, z: 1384 }, 1.4).off,
      underHall: walk({ x: 1250, z: 1271 }, { x: 1480, z: 1271 }).off,
      climb: walk({ x: 1356, z: 1239.6 }, { x: d.x, z: d.z - 0.4 }), rise: d.y - ground,
      carOnStairs: walk({ x: 1358, z: 1241 }, { x: 1340, z: 1241 }, 1.4).x,
      offTerrace: walk({ x: d.x, z: d.z - 1 }, { x: d.x, z: 1230 }).z,
      poi: W.pois.find(p => p.key === b.key)?.kind, streetIsBuilding: !!W.buildingAt(1366.7, 1280),
    };
  });
  expect(site.spans).toEqual([true, 'South of Market']);
  expect(site.underStreet).toBeLessThan(0.5);
  expect(site.underHall).toBeLessThan(0.5);
  expect(site.climb.off).toBeLessThan(0.5);
  expect(site.climb.jump).toBeLessThan(0.5);
  expect(site.rise).toBeGreaterThan(6);
  expect(site.carOnStairs).toBeGreaterThan(1353);
  expect(site.offTerrace).toBeGreaterThan(1238);
  expect(site).toMatchObject({ poi: 'conference', streetIsBuilding: false });

  const trip = await page.evaluate(async () => {
    const G = window.SF3AM, b = G.world.byKey.southspan_center;
    G.clock.hour = 3;
    const closed = await G.mods.interiors.enter(b);
    G.clock.hour = 12;
    G.player.teleport(b.door.x, b.door.z - 0.5, 0);
    await new Promise(r => setTimeout(r, 400));
    const label = G.player.candidate?.label;
    G.player.candidate?.act();
    for (let i = 0; i < 100 && G.mode !== 'inside'; i++) await new Promise(r => setTimeout(r, 50));
    const name = G.interior?.name;
    while (!await G.mods.interiors.exit()) await new Promise(r => setTimeout(r, 50)); // refused until the entry fade ends
    return { closed, label, name, backOnTerrace: Math.abs(G.player.pos.y - b.door.y) };
  });
  expect(trip).toMatchObject({ closed: false, label: 'Southspan Conference Center', name: 'Southspan Conference Center' });
  expect(trip.backOnTerrace).toBeLessThan(0.1);
  expect(errors).toEqual([]);
});

test('the expo hall has black-and-white robots, the Alta Redwood channel, Jess and her two pictures, a badge and coffee', async ({ page }) => {
  const errors = await start(page);
  await page.evaluate(async () => { const G = window.SF3AM; G.clock.hour = 12; await G.mods.interiors.enter(G.world.byKey.southspan_center); });
  await expect.poll(() => page.evaluate(() => ['expo_space_needle', 'expo_seattle_sasquatch'].every(n => window.SF3AM.interior.group.getObjectByName(n)?.visible))).toBe(true);
  const hall = await page.evaluate(() => {
    const G = window.SF3AM, r = G.interior, grey = c => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < 0.02;
    const colourful = [];
    for (const R of r.conference.robots) R.g.traverse(o => { if (o.isMesh && !grey(o.material.color)) colourful.push(R.spec.name); });
    // every interactable must be reachable on foot from the door
    const key = (i, j) => i + ',' + j, seen = new Set([key(0, 26)]), queue = [[0, 26]], at = (i, j) => r.toWorld(i * 0.5, j * 0.5);
    while (queue.length) {
      const [i, j] = queue.shift();
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = key(i + a, j + b); if (seen.has(k)) continue;
        const p = at(i + a, j + b), c = r.collide(p.x, p.z, 0.45);
        if (Math.hypot(c.x - p.x, c.z - p.z) > 0.01) continue;
        seen.add(k); queue.push([i + a, j + b]);
      }
    }
    const spots = [...seen].map(k => at(...k.split(',').map(Number)));
    const unreachable = r.interactables.filter(t => !spots.some(p => Math.hypot(p.x - t.pos.x, p.z - t.pos.z) < t.r - 0.1)).map(t => t.id);
    return { robots: r.conference.robots.map(R => R.spec.name), colourful, unreachable, labels: r.interactables.map(i => i.label).join('|') };
  });
  expect(hall.robots).toEqual(['Norbert', 'Tilda-2']);
  expect(hall.colourful).toEqual([]);
  expect(hall.unreachable).toEqual([]);
  for (const who of ['Bloopy Labs', 'Glimmr', 'Beforehand AI', 'SF3AM Wireless', 'Alta Redwood', 'Jess · Curator, Seattle Gallery', 'Overpass Coffee', 'Stored office furniture', 'A ladder']) expect(hall.labels).toContain(who);

  const act = (id, how = 'act') => page.evaluate(([i, h]) => window.SF3AM.interact.list.find(t => t.id === i)[h](), [id, how]);
  await act('expo_altaredwood');
  const link = page.getByRole('link', { name: /Alta Redwood Pictures on YouTube/ });
  await expect(link).toHaveAttribute('href', 'https://youtube.com/@pacificpelican');
  await expect(link).toHaveAttribute('target', '_blank');
  await page.locator('#modal-foot').getByRole('button', { name: 'Close' }).click();

  await act('expo_robot_0', 'talk');
  await expect(page.locator('#dialogue')).toContainText('I am Norbert, the first model');
  await page.getByRole('button', { name: 'Bye' }).click();

  const before = await page.evaluate(() => window.SF3AM.state.player.money);
  await act('overpass_counter');
  await page.getByRole('button', { name: /Order/ }).click();
  await page.getByRole('button', { name: /Elevated espresso/ }).click();
  await page.getByRole('button', { name: 'Bye' }).click();
  await act('npc_Winnie_Sato');
  await act('npc_Winnie_Sato');
  const bag = await page.evaluate(() => ({ money: window.SF3AM.state.player.money, ids: window.SF3AM.state.inventory.map(i => i.id).filter(id => /^(expo_badge|overpass)/.test(id)) }));
  expect(bag).toEqual({ money: before - 5, ids: ['overpass_espresso', 'expo_badge'] });
  expect(errors).toEqual([]);
});
