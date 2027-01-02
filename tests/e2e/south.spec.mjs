import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('southern edge seals every step, preserves the city and provides a walkable warehouse club', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const edge = await page.evaluate(async () => {
    const G = window.SF3AM;
    const { buildLayout } = await import('/js/world/layout.js');
    const { createTerrain } = await import('/js/world/terrain.js');
    const cfg = await (await fetch('/data/world.json')).json(), oldCfg = structuredClone(cfg);
    const L = buildLayout(cfg, createTerrain(cfg));
    const firstNewRoad = oldCfg.specialRoads.findIndex(r => r.name === 'Funston Dead End');
    oldCfg.specialRoads.splice(firstNewRoad); delete oldCfg.southEdge; delete oldCfg.derelictMarket; delete oldCfg.conferenceCenter;
    const old = buildLayout(oldCfg, createTerrain(oldCfg));
    const changed = old.buildings.filter(b => {
      const next = L.buildings.find(n => n.id === b.id);
      return !next || next.x !== b.x || next.z !== b.z || next.name !== b.name;
    }).map(b => b.id);
    const leaks = [];
    for (const s of L.southEdge.segments) {
      const dx = s.x1 - s.x0, dz = s.z1 - s.z0, len = Math.hypot(dx, dz);
      for (let t = 0.05; t < 1; t += 0.05) {
        const x = s.x0 + dx * t, z = s.z0 + dz * t;
        const approach = s.kind === 'rock' ? 12 : 2;
        const p = { x: x + dz / len * approach, z: z - dx / len * approach };
        if (p.x < cfg.bounds.minX || p.x > cfg.eastEdge.limitX || L.colliders.pointIn(p.x, p.z, false) >= 0) continue;
        for (let i = 0; i < (approach + 1) / 0.2; i++) {
          p.x -= dz / len * 0.2; p.z += dx / len * 0.2; L.colliders.resolve(p, 0.45);
        }
        if ((p.x - x) * (-dz / len) + (p.z - z) * dx / len > 0.1) leaks.push({ kind: s.kind, x, z, end: p });
      }
    }
    const b = G.world.byKey.pinner_club;
    let p = { x: G.world.roads.ax[17], z: 1180 };
    const targets = [{ x: p.x, z: 1290 }, { x: b.door.x, z: 1290 }, b.door];
    const blocked = [];
    for (const target of targets) {
      const steps = Math.ceil(Math.hypot(target.x - p.x, target.z - p.z) / 0.3);
      const dx = (target.x - p.x) / steps, dz = (target.z - p.z) / steps;
      for (let i = 0; i < steps; i++) p = { ...G.world.collide(p.x + dx, p.z + dz) };
      if (Math.hypot(p.x - target.x, p.z - target.z) > 0.5) blocked.push(target);
    }
    const hills = cfg.southEdge.sections.filter(s => s.kind === 'hill').map(s => {
      const x = (s.from + s.to) / 2;
      return G.world.heightAt(x, s.z + 32) - G.world.heightAt(x, s.z);
    });
    const pawn = G.world.buildings.find(b => b.name === 'Painted Pawn');
    const pawnEast = G.world.buildings.filter(b => b.row === 'N' && b.x > pawn.x && Math.abs(b.z - pawn.z) < 15).sort((a, b) => a.x - b.x)[0];
    const gapX = (pawn.x + pawn.w / 2 + pawnEast.x - pawnEast.w / 2) / 2;
    let q = { x: gapX, z: 1180 };
    for (let i = 0; i < 200; i++) q = { ...G.world.collide(q.x, q.z + 0.3) };
    const pawnGapStop = q.z - (pawn.z - pawn.d / 2);
    return { changed, leaks, blocked, hills, bounds: G.world.bounds, pawn: pawn.id, pawnGapStop,
      woods: L.trees.filter(t => t.z > 1300).length, club: { x: b.x, z: b.z, kind: G.world.pois.find(p => p.key === b.key).kind } };
  });
  expect(edge.changed).toEqual([]);
  expect(edge.leaks).toEqual([]);
  expect(edge.blocked).toEqual([]);
  expect(edge.hills.every(h => h > 40)).toBe(true);
  expect(edge.woods).toBeGreaterThan(100);
  expect(edge.pawn).toBe('b6612');
  expect(edge.pawnGapStop).toBeLessThan(6);
  expect(edge.bounds.maxZ).toBe(1440);
  expect(edge.club).toEqual({ x: 905, z: 1332, kind: 'club' });

  await page.evaluate(async () => {
    const G = window.SF3AM;
    G.clock.hour = 23; await G.mods.interiors.enter(G.world.byKey.pinner_club);
  });
  await expect.poll(() => page.evaluate(() => window.SF3AM.interior?.music?.engine?.running)).toBe(true);
  const room = await page.evaluate(() => {
    const G = window.SF3AM, r = G.interior;
    G.player.teleport(r.group.position.x, r.group.position.z, Math.PI);
    const danced = G.mods.club.api.tryDance();
    return { name: r.name, kind: r.music.kind, engine: r.music.engine.constructor.name,
      styles: r.music.track.spec.style, dancers: r.persons.filter(p => p.pose === 'dance').length,
      danced, dancing: G.player.dancing, hold: G.musicHold,
      dark: r.mood.hemiI, lasers: r.group.children.filter(o => o.name.startsWith('pinner_laser')).length };
  });
  expect(room).toMatchObject({ name: '111 Pinner', kind: 'detroit', engine: 'DetroitEngine', dancers: 7, danced: true, dancing: true, hold: true, lasers: 3 });
  expect(['techhouse', 'electro', 'deephouse']).toContain(room.styles);
  expect(room.dark).toBeLessThan(0.9);
  await expect.poll(() => page.evaluate(() => window.SF3AM.interior.music.engine.level().all)).toBeGreaterThan(0.01);
  await expect.poll(() => page.evaluate(() => window.SF3AM.interior.group.getObjectByName('pinner_laser_0').material.opacity)).toBeGreaterThan(0.01);
  await page.evaluate(() => window.SF3AM.interact.list.find(i => i.id === 'pinner_crates').act());
  await page.getByRole('button', { name: 'Dusty sampler cuts (Newark Path)', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.SF3AM.interior.music.engine.constructor.name)).toBe('NewarkEngine');
  await expect.poll(() => page.evaluate(() => window.SF3AM.interior.music.engine.level().all)).toBeGreaterThan(0.01);
  const leaving = await page.evaluate(async () => {
    const G = window.SF3AM, engine = G.interior.music.engine;
    await G.mods.interiors.exit();
    return { stopped: !engine.running, hold: G.musicHold, dancing: G.player.dancing, mode: G.mode };
  });
  expect(leaving).toEqual({ stopped: true, hold: false, dancing: false, mode: 'outside' });
  await page.evaluate(async () => {
    const G = window.SF3AM;
    await G.mods.interiors.enter(G.world.byKey.pinner_club);
  });
  await expect.poll(() => page.evaluate(() => window.SF3AM.interior?.music?.engine?.running)).toBe(true);
  await page.evaluate(() => { window.SF3AM.clock.hour = 4; });
  await expect.poll(() => page.evaluate(() => window.SF3AM.mode)).toBe('outside');
  await page.evaluate(async () => {
    const G = window.SF3AM;
    G.clock.hour = 23; G.state.flags.club_friend = true;
    await G.mods.interiors.enter(G.world.byKey.foundation_club);
  });
  await expect.poll(() => page.evaluate(() => window.SF3AM.mods.club.api.engine?.constructor.name)).toBe('DJEngine');
  expect(await page.evaluate(() => window.SF3AM.interior.name)).toBe('Foundation Nightclub');
  await page.evaluate(() => window.SF3AM.mods.interiors.exit());

  const lakeCheck = await page.evaluate(() => {
    const G = window.SF3AM, W = G.world;
    const lk = W.lakeAt(880, 1255);
    const bed = W.heightAt(880, 1255);
    G.player.teleport(880, 1278, Math.PI);
    for (let i = 0; i < 6; i++) G.mods.animals.update(0.25);
    const geese = G.mods.animals.list.filter(a => a.kind === 'goose');
    const swimming = geese.filter(g => g.state === 'swim' && Math.abs(g.pos.y - (lk.level - 0.08)) < 0.35).length;
    G.mods.animals.reactTo(880, 1255, 40, 'honk');
    for (let i = 0; i < 10; i++) G.mods.animals.update(0.1);
    const flapping = geese.filter(g => g.flying && g.state === 'flap_loop' && g.pos.y > lk.level + 0.5).length;
    return {
      name: lk?.name, wadeable: !W.isWater(880, 1255), depth: +(lk.level - bed).toFixed(2),
      geese: geese.length, swimming, flapping,
    };
  });
  expect(lakeCheck.name).toBe('Pinner Lake');
  expect(lakeCheck.wadeable).toBe(true);
  expect(lakeCheck.depth).toBeGreaterThan(1.0);
  expect(lakeCheck.geese).toBe(6);
  expect(lakeCheck.swimming).toBeGreaterThanOrEqual(4);
  expect(lakeCheck.flapping).toBeGreaterThanOrEqual(4);

  const ufoCheck = await page.evaluate(() => {
    const W = window.SF3AM.world;
    const lm = W.landmarks.sf3am_place;
    const poi = W.pois.find(p => p.name === '3 SF3AM Place');
    let p = { x: lm.doorX + 6, z: lm.z };
    for (let i = 0; i < 200; i++) p = { ...W.collide(p.x - 0.3, p.z, 0.45) };
    let n = { x: lm.x, z: lm.z - lm.rz - 4 };
    for (let i = 0; i < 60; i++) n = { ...W.collide(n.x, n.z + 0.3, 0.45) };
    return {
      hasLm: !!lm,
      poiName: poi?.name,
      reachedCenter: p.x < lm.x + 5,
      northWallBlocked: n.z < lm.z - lm.rz + 3,
    };
  });
  expect(ufoCheck).toEqual({ hasLm: true, poiName: '3 SF3AM Place', reachedCenter: true, northWallBlocked: true });
  expect(errors).toEqual([]);
});

test('derelict Market strip dresses the Baker Hillside dead end without blocking the street', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const strip = await page.evaluate(() => {
    const W = window.SF3AM.world, D = W.derelict;
    const walk = (from, to) => {
      let p = { ...from };
      const steps = Math.ceil(Math.hypot(to.x - p.x, to.z - p.z) / 0.3), dx = (to.x - p.x) / steps, dz = (to.z - p.z) / steps;
      for (let i = 0; i < steps; i++) p = { ...W.collide(p.x + dx, p.z + dz, 0.45) };
      return p;
    };
    const down = walk({ x: -260.2, z: 1190 }, { x: -260.2, z: 1345 });
    const throughFence = walk({ x: -220, z: 1290 }, { x: -170, z: 1290 });
    const intoStall = walk({ x: -262, z: 1250 }, { x: -280, z: 1250 });
    return {
      keys: D.buildings.map(b => b.key), derelict: D.buildings.every(b => b.derelict && !b.enterable),
      byKey: !!W.byKey.als_auto_repair, cars: D.cars.length,
      down: Math.abs(down.z - 1345) < 0.5, fenceStop: throughFence.x, stallStop: intoStall.x,
    };
  });
  expect(strip).toMatchObject({ keys: ['als_auto_repair', 'honest_eds', 'video_kingdom', 'checks_cashed', 'pager_city'], derelict: true, byKey: true, cars: 9, down: true });
  expect(strip.fenceStop).toBeLessThan(-188);
  expect(strip.stallStop).toBeGreaterThan(-272);
  expect(errors).toEqual([]);
});
