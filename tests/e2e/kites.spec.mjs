import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('moving player kite keeps its full string visible and can be tracked with the camera', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const result = await page.evaluate(async () => {
    const G = window.SF3AM, K = G.mods.kites;
    const camera = await import('/js/apps/camera.js');
    const { input } = await import('/js/input.js');
    G.player.teleport(-1030, -1140, 0);
    G.mods.items.add('dragon_kite');
    const item = G.mods.items.list().find(it => it.id === 'dragon_kite');
    G.mods.items.hold(item.uid, true);
    G.mods.items.useHeld();
    K.update(1 / 60);
    const line = G.worldGroup.children.find(o => o.isLine && o.userData.kiteOwned);
    line.geometry.computeBoundingSphere();
    const oldCenter = line.geometry.boundingSphere.center.clone();
    K.toggle(item);
    camera.openPointAndShoot();
    const shownWithoutKite = !!document.querySelector('#camera-view button[aria-pressed]');
    camera.closePointAndShoot();
    K.toggle(item);
    K.update(1 / 60);
    const kiteLine = G.worldGroup.children.find(o => o.isLine && o.userData.kiteOwned);
    camera.openPointAndShoot();
    const follow = document.querySelector('#camera-view button[aria-pressed]');
    follow.click();
    const samples = [];
    for (const [x, z] of [[-1030, -1140], [-990, -1120], [-1080, -1130]]) {
      G.player.teleport(x, z, 0);
      for (let i = 0; i < 180; i++) {
        K.update(1 / 60);
        camera.updatePointAndShoot();
      }
      const attr = kiteLine.geometry.attributes.position, sphere = kiteLine.geometry.boundingSphere;
      let outside = 0;
      const v = K.flightPosition();
      for (let i = 0; i < attr.count; i++) {
        v.fromBufferAttribute(attr, i);
        if (v.distanceTo(sphere.center) > sphere.radius + 1e-5) outside++;
      }
      const endpoint = v.fromBufferAttribute(attr, attr.count - 1);
      const endpointError = endpoint.distanceTo(K.flightPosition());
      G.camera.updateMatrixWorld();
      const projected = K.flightPosition().project(G.camera);
      samples.push({ outside, endpointError, pointCount: attr.count, screen: [projected.x, projected.y], tracking: follow.getAttribute('aria-pressed') });
    }
    const movedBounds = oldCenter.distanceTo(kiteLine.geometry.boundingSphere.center);
    input.keys.add('q');
    const { pollInput } = await import('/js/input.js');
    G.time += 1; pollInput(1 / 60);
    input.keys.delete('q');
    camera.updatePointAndShoot();
    const manual = follow.getAttribute('aria-pressed');
    K.toggle(item);
    camera.updatePointAndShoot();
    const hidden = !follow.isConnected;
    camera.closePointAndShoot();
    return { samples, movedBounds, manual, hidden, shownWithoutKite };
  });
  expect(result.movedBounds).toBeGreaterThan(20);
  for (const sample of result.samples) {
    expect(sample.outside).toBe(0);
    expect(sample.pointCount).toBe(13);
    expect(sample.endpointError).toBeLessThan(0.001);
    expect(sample.screen[0]).toBeCloseTo(0, 5);
    expect(sample.screen[1]).toBeCloseTo(0, 5);
    expect(sample.tracking).toBe('true');
  }
  expect(result.manual).toBe('false');
  expect(result.hidden).toBe(true);
  expect(result.shownWithoutKite).toBe(false);
});

test('Haight ice cream and kites work, and the festival completes Life Coach goal 20', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();

  const result = await page.evaluate(async () => {
    const G = window.SF3AM, K = G.mods.kites, I = G.mods.icecream;
    const iceShop = G.world.byKey.psychedelic_icecream;
    const kiteShop = G.world.byKey.haight_kites;
    const [{ buildLayout }, { createTerrain }] = await Promise.all([
      import('/js/world/layout.js'), import('/js/world/terrain.js'),
    ]);
    const layout = buildLayout(G.data.world, createTerrain(G.data.world));
    const field = G.world.landmarks.crissy_field;
    const fieldTrees = layout.trees.filter(t =>
      ((t.x - field.x) / field.rx) ** 2 + ((t.z - field.z) / field.rz) ** 2 < 1).length;
    G.clock.hour = 12;
    const enteredIceCream = await G.mods.interiors.enter(iceShop);
    const interiorName = G.interior?.name;
    await G.mods.interiors.exit(true);
    const enteredKiteShop = await G.mods.interiors.enter(kiteShop);
    await G.mods.interiors.exit(true);
    const weekly = I.menu();
    const purchased = I.buy(weekly.classics.find(f => f.name === 'Baker Beach Brittle'));
    const cone = G.mods.items.list().find(it => it.id.startsWith('pic_brittle'));
    const toyStock = G.mods.items.stockFor('toy', kiteShop).map(it => it.id);

    let prompt;
    K.clerkMenu(kiteShop)[0].fn({ set: (...args) => { prompt = args; } });
    const invite = prompt[1].find(c => c.label.includes('I’m in'));
    let reply;
    invite.fn({ set: (...args) => { reply = args; } });

    const kite = G.mods.items.add('dragon_kite');
    const held = G.mods.items.list().find(it => it.id === 'dragon_kite');
    G.player.teleport(-1030, -1140, 0);
    G.mods.items.hold(held.uid, true);
    G.mods.items.useHeld();
    G.clock.hour = G.state.flags.kiteFest.start - G.clock.day * 24 + 0.1;

    const steps = G.mods.story.tips();
    G.state.flags.story.step = steps.length - 1;
    G.state.flags.story.goalsVersion = 8;
    const before = G.mods.story.tips().find(s => s.state === 'now')?.id;
    K.update(0.5);
    G.mods.story.update(1);
    return {
      shops: [iceShop?.name, kiteShop?.name],
      fieldTrees,
      fieldPoi: G.world.pois.some(p => p.name === 'Crissy Field' && Math.hypot(p.x - field.x, p.z - field.z) < 1),
      enteredIceCream, interiorName,
      enteredKiteShop,
      flavors: weekly.classics.map(f => f.name),
      special: weekly.specials.length,
      purchased, cone: !!cone && cone.shape === 'cone',
      stocked: ['dragon_kite', 'octopus_kite'].every(id => toyStock.includes(id)),
      invited: !!G.state.flags.kiteFest?.accepted && !!reply?.[0],
      kiteAdded: !!kite, flying: K.status().flying,
      guests: K.status().guests, flew: K.status().flew,
      before, after: G.mods.story.tips().find(s => s.state === 'now')?.id || null,
    };
  });

  expect(result.shops).toEqual(['Psychedelic Ice Cream', 'Sky Haight Kites']);
  expect(result.fieldTrees).toBe(0);
  expect(result.fieldPoi).toBe(true);
  expect(result.enteredIceCream).toBe(true);
  expect(result.interiorName).toBe('Psychedelic Ice Cream');
  expect(result.enteredKiteShop).toBe(true);
  expect(result.flavors).toContain('Baker Beach Brittle');
  expect(result.flavors).toContain('Coit Tower Crunch');
  expect(result.special).toBeGreaterThan(0);
  expect(result.purchased).toContain('Baker Beach Brittle');
  expect(result.cone).toBe(true);
  expect(result.stocked).toBe(true);
  expect(result.invited).toBe(true);
  expect(result.kiteAdded).toBe(true);
  expect(result.flying).toBe(true);
  expect(result.guests).toBeGreaterThanOrEqual(12);
  expect(result.flew).toBe(true);
  expect(result.before).toBe('kites');
  expect(result.after).toBe(null);
  expect(errors).toEqual([]);
});
