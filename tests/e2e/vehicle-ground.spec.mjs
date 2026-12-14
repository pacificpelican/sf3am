import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Presidio hills have gentle roads and a clear separate jump and landing', async ({ page }) => {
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
    const { createTerrain } = await import('/js/world/terrain.js');
    const { buildLayout } = await import('/js/world/layout.js');
    const [hill, p] = G.data.world.terrain.sandPiles, x = (p.x0 + p.x1) / 2;
    const cfg = G.data.world, terrain = createTerrain(cfg);
    const natural = createTerrain({ ...cfg, terrain: { ...cfg.terrain, sandPiles: [] } });
    const layout = buildLayout(cfg, terrain);
    let maxHillGrade = 0, maxRoadGrade = 0, jumpRoadSamples = 0;
    for (let x = hill.x0; x < hill.x1; x += 1) for (let hz = hill.z0; hz < hill.z1; hz += 1) {
      maxHillGrade = Math.max(maxHillGrade, Math.hypot(
        terrain.sandHeightAt(x + 1, hz) - terrain.sandHeightAt(x, hz),
        terrain.sandHeightAt(x, hz + 1) - terrain.sandHeightAt(x, hz)));
    }
    for (const e of layout.roads.edges) {
      const a = layout.roads.nodes[e.a];
      for (let d = 0; d < e.len; d += 1) {
        const x = a.x + e.dx * d, rz = a.z + e.dz * d;
        if (x < -1050 || x > -750 || rz < -480 || rz > -300) continue;
        const grade = Math.abs(terrain.heightAt(x + e.dx, rz + e.dz) - terrain.heightAt(x, rz));
        maxRoadGrade = Math.max(maxRoadGrade, grade);
        if (terrain.sandPileAt(x, rz) === p) jumpRoadSamples++;
      }
    }
    const rise = z => terrain.heightAt(x, z) - natural.heightAt(x, z);
    const geometry = {
      height: rise(p.crestZ),
      ascent: (rise(p.crestZ - 10) - rise(p.crestZ - 20)) / 10,
      cliff: (rise(p.crestZ) - rise(p.crestZ + 6.25)) / 6.25,
      edges: [rise(p.z0), rise(p.z1), terrain.sandHeightAt(p.x0, p.crestZ), terrain.sandHeightAt(p.x1, p.crestZ)],
      outside: [[-1050, -520], [-775, -400], [-900, -330]].map(([x, z]) => terrain.heightAt(x, z) - natural.heightAt(x, z)),
    };
    const road = layout.roads.edges.find(e => {
      const a = layout.roads.nodes[e.a], b = layout.roads.nodes[e.b];
      return e.name === 'Parade Loop' && a.x === -1050 && b.x === -905 && a.z === -385;
    });
    if (!road) throw new Error('No road crossing the softened hill found');
    const busRuns = [];
    for (const reverse of [false, true]) {
      const a = layout.roads.nodes[reverse ? road.b : road.a], sign = reverse ? -1 : 1;
      const dx = road.dx * sign, dz = road.dz * sign;
      const coach = spawnVehicle('bus', a.x + dx * 5, a.z + dz * 5, Math.atan2(dx, dz), { driver: 'player', keep: true });
      let jumped = false, progress = 0;
      try {
        for (let i = 0; i < 900 && progress < road.len - 10; i++) {
          coach.speed = 12;
          updatePlayer(1 / 60);
          jumped ||= !!coach.sandAirborne;
          progress = (coach.obj.position.x - a.x) * dx + (coach.obj.position.z - a.z) * dz;
        }
        busRuns.push({ jumped, progress, required: road.len - 10 });
      } finally {
        G.player.dismount(true);
        remove(coach);
      }
    }
    const v = spawnVehicle('sedan', x, p.z0 + 5, 0, { driver: 'player', keep: true });
    let airborne = false, maxClearance = 0, landed = false, blocked = false;
    try {
      v.speed = 24;
      for (let i = 0; i < 900; i++) {
        // Maintain speed without relying on a real-time keyboard press during this deterministic simulation.
        v.speed = 24;
        updatePlayer(1 / 60);
        const o = v.obj;
        if (Math.abs(o.position.x - x) > 0.1) blocked = true;
        if (v.sandAirborne) {
          airborne = true;
          maxClearance = Math.max(maxClearance, o.position.y - G.world.groundAt(o.position.x, o.position.z));
        } else if (airborne) { landed = true; break; }
      }
      const clear = (x, z) => terrain.sandClearAt(x, z);
      return {
        geometry, airborne, maxClearance, landed, blocked, z: v.obj.position.z, cliffZ: p.z1,
        landingEnd: p.landing.z1, maxHillGrade, maxRoadGrade, jumpRoadSamples, busRuns,
        trees: layout.trees.filter(t => clear(t.x, t.z)).length,
        buildings: layout.buildings.filter(b => clear(b.x, b.z)).length,
      };
    } finally {
      G.player.dismount(true);
      remove(v);
    }
  });
  expect(result.geometry.height).toBeCloseTo(6, 8);
  expect(result.geometry.ascent).toBeGreaterThan(0);
  expect(result.geometry.ascent).toBeLessThan(0.4);
  expect(result.geometry.cliff).toBeGreaterThan(0.9);
  expect(result.geometry.cliff).toBeGreaterThan(result.geometry.ascent * 5);
  expect(result.geometry.edges).toEqual([0, 0, 0, 0]);
  expect(result.geometry.outside).toEqual([0, 0, 0]);
  expect(result.blocked).toBe(false);
  expect(result.maxHillGrade).toBeLessThan(0.3);
  expect(result.maxRoadGrade).toBeLessThan(0.3);
  expect(result.jumpRoadSamples).toBe(0);
  expect(result.trees).toBe(0);
  expect(result.buildings).toBe(0);
  for (const run of result.busRuns) {
    expect(run.jumped).toBe(false);
    expect(run.progress).toBeGreaterThanOrEqual(run.required);
  }
  expect(result.airborne).toBe(true);
  expect(result.maxClearance).toBeGreaterThan(3);
  expect(result.landed).toBe(true);
  expect(result.z).toBeGreaterThan(result.cliffZ + 10);
  expect(result.z).toBeLessThan(result.landingEnd);
  expect(errors).toEqual([]);
});

test('Broderick hill jump launches cars down the Market St slope and lands them short of the south edge', async ({ page }) => {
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
    const { createTerrain } = await import('/js/world/terrain.js');
    const { buildLayout } = await import('/js/world/layout.js');
    const { input } = await import('/js/input.js');
    const cfg = await (await fetch('/data/world.json')).json(), old = structuredClone(cfg);
    const p = cfg.terrain.sandPiles.find(s => s.name === 'Broderick Hill Jump');
    old.terrain.sandPiles = old.terrain.sandPiles.filter(s => s !== p && s.name !== p.name);
    const terrain = createTerrain(cfg), natural = createTerrain(old);
    const A = buildLayout(structuredClone(cfg), terrain), B = buildLayout(old, natural);
    const same = (a, b) => a.length === b.length && a.every((o, i) => o.x === b[i].x && o.z === b[i].z);
    const rise = (x, z) => terrain.heightAt(x, z) - natural.heightAt(x, z);
    const southWall = cfg.southEdge.sections.find(s => s.from <= -123.8 && s.to >= -123.8).z;
    // Straight south down Broderick St, across Market and through the gap behind its buildings.
    // Held runs pin a cruising speed; boosted runs floor it with the run key like a player would.
    const runs = [];
    for (const [kind, speed, boost] of [['sedan', 24], ['scooter', 16], ['hotrod', 42, true], ['racer', 50, true]]) {
      const v = spawnVehicle(kind, -123.8, 1085, 0, { driver: 'player', keep: true });
      let airborne = false, launchZ = null, landZ = null, blocked = false, maxClearance = 0, launchSpeed = 0, airSpeed = 0;
      if (boost) { v.speed = speed; input.axis.x = 0; input.axis.y = 1; input.run = true; }
      try {
        for (let i = 0; i < 1200 && landZ == null && !blocked; i++) {
          if (!boost) v.speed = speed;
          updatePlayer(1 / 60);
          if (!airborne && v.speed < (boost ? 20 : speed * 0.9)) blocked = true;
          const o = v.obj;
          if (v.sandAirborne) {
            if (!airborne) { launchZ = o.position.z; launchSpeed = v.speed; }
            airborne = true;
            airSpeed = Math.max(airSpeed, v.speed);
            maxClearance = Math.max(maxClearance, o.position.y - G.world.groundAt(o.position.x, o.position.z));
          } else if (airborne) landZ = o.position.z;
        }
        runs.push({ kind, boost: !!boost, airborne, launchZ, landZ, blocked, maxClearance, launchSpeed, airSpeed });
      } finally {
        input.axis.y = 0; input.run = false;
        G.player.dismount(true);
        remove(v);
      }
    }
    return {
      crest: rise(-137.5, p.crestZ), edges: [rise(-137.5, p.z0), rise(-137.5, p.z1), rise(p.x0, p.crestZ), rise(p.x1, p.crestZ)],
      buildings: same(A.buildings, B.buildings), trees: same(A.trees, B.trees), crestZ: p.crestZ, cap: p.launchSpeed, southWall, runs,
    };
  });
  expect(result.crest).toBeCloseTo(16, 8);
  expect(result.edges).toEqual([0, 0, 0, 0]);
  expect(result.buildings).toBe(true);
  expect(result.trees).toBe(true);
  for (const run of result.runs) {
    expect(run, run.kind).toMatchObject({ airborne: true, blocked: false });
    expect(run.launchZ).toBeGreaterThan(result.crestZ - 5);
    expect(run.maxClearance).toBeGreaterThan(10);
    expect(run.landZ - run.launchZ).toBeGreaterThan(35);
    expect(run.landZ).toBeLessThan(result.southWall - 20);
    if (run.boost) {
      expect(run.launchSpeed, run.kind).toBeLessThanOrEqual(result.cap + 0.01);
      expect(run.airSpeed, run.kind).toBeLessThan(result.cap + 0.5);
    }
  }
  expect(result.runs[0].landZ - result.runs[0].launchZ).toBeGreaterThan(60);
  expect(errors).toEqual([]);
});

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
