import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Daphne’s collie can follow, wait by a scooter, ride a taxi and go home for one $200 bonus', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/^\[(sf3am|interiors)\]/.test(m.text())) errors.push(m.text()); });
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await page.evaluate(async () => {
    const G = window.SF3AM;
    G.renderer.render = () => {};
    G.clock.hour = 11;
    G.state.flags.bloopyTaggers = { status: 'done', done: true };
    G.state.flags.story.step = 18;
    await G.mods.interiors.enter(G.world.byKey.bloopy_labs);
    G.interior.interactables.find(i => i.label?.includes('Daphne Rourke')).talk();
  });
  await page.getByRole('button', { name: /Pick up Daphne/ }).click();
  expect(await page.evaluate(() => window.SF3AM.waypoint.name)).toBe('Dog Circus');
  await page.evaluate(async () => {
    const G = window.SF3AM;
    const { closeDialogue } = await import('/js/ui.js');
    closeDialogue();
    await G.mods.interiors.exit(true);
    G.clock.hour = 23;
    await G.mods.interiors.enter(G.world.byKey.dog_circus);
    G.interior.interactables.find(i => i.id === 'circus_desk').talk();
  });

  await page.getByRole('button', { name: /Pip/ }).click();
  await expect.poll(() => page.evaluate(() => window.SF3AM.state.flags.collieJob)).toBe('escort');
  await page.evaluate(async () => {
    const G = window.SF3AM;
    await G.mods.interiors.exit(true);
    G.interact.list.find(i => i.id === 'dogs_walkdog').act();
  });
  await page.getByRole('button', { name: /Follow off leash/ }).click();
  const trip = await page.evaluate(async () => {
    const G = window.SF3AM, dogs = G.mods.dogs, player = G.player;
    const { bus } = await import('/js/core.js');
    bus.emit('state:loaded');
    const w = dogs.debugWalk(), startedWith = G.state.player.money;
    const board = (kind, driver) => {
      const v = G.mods.traffic.spawnVehicle(kind, player.pos.x, player.pos.z);
      player.board(v, { driver, seat: driver ? 0 : 1 });
      return v;
    };
    const scooter = board('scooter', true);
    const waited = w.waiting && w.obj.parent !== scooter.obj;
    player.dismount(true); dogs.update(.1);
    const taxi = board('robotaxi', false);
    const rode = w.obj.parent === taxi.obj && !w.waiting;
    const house = G.world.byKey.daphne_home;
    taxi.obj.position.x = house.door.x;
    taxi.obj.position.z = house.door.z;
    dogs.update(.1);
    const jumpedOut = w.homebound && w.obj.parent === G.worldGroup && player.vehicle === taxi;
    for (let i = 0; i < 80; i++) dogs.update(.1);
    return { breed: w.breed, following: w.following, waited, rode, jumpedOut, job: G.state.flags.collieJob,
      walkEnded: !dogs.isWalking() && !G.state.flags.dogs_walk, paid: G.state.player.money - startedWith };
  });
  expect(trip).toEqual({ breed: 'bordercollie', following: true, waited: true, rode: true, jumpedOut: true,
    job: 'done', walkEnded: true, paid: 200 });
  await expect.poll(() => page.evaluate(() => window.SF3AM.mods.story.tips().find(t => t.id === 'collie_delivery').state)).toBe('done');
  expect(errors).toEqual([]);
});

test('Dog Circus changes shifts and sells one persistent AI edition per five game days', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  const shifts = await page.evaluate(async () => {
    const G = window.SF3AM;
    G.renderer.render = () => {};
    const { ai } = await import('/js/ai.js'), { storage } = await import('/js/storage.js');
    storage.aiTier = 'Test AI'; window.inventions = 0;
    const chat = ai.chat;
    ai.chat = opts => {
      if (!opts.system.includes('dog boutique')) return chat(opts);
      window.inventions++;
      const name = opts.messages[0].content.includes('dog biscuit') ? 'Sunrise Biscuit' : 'Twilight Squeaker';
      return Promise.resolve({ text: JSON.stringify({ name, desc: 'A new workshop edition.' }) });
    };
    G.clock.hour = 12; G.clock.day = 5;
    await G.mods.interiors.enter(G.world.byKey.dog_circus);
    const room = G.interior, desk = room.interactables.find(i => i.id === 'circus_desk');
    const dayStaff = desk.label, guest = room.group.getObjectByName('circus_Taffy'), x = guest.position.x;
    room.update(1);
    const moved = guest.position.x !== x;
    G.clock.hour = 23; G.clock.day = 6;
    room.update(1); const bed = guest.position.clone();
    room.update(1);
    room.interactables.find(i => i.id === 'circus_boutique').act();
    return { dayStaff, nightStaff: desk.label, moved, sleepsInBack: bed.z < -7 && guest.position.equals(bed) };
  });
  expect(shifts.dayStaff).not.toBe(shifts.nightStaff);
  expect(shifts.moved && shifts.sleepsInBack).toBe(true);
  await page.getByRole('button', { name: /Sunrise Biscuit/ }).click();
  const desk = () => page.evaluate(() => window.SF3AM.interior.interactables.find(i => i.id === 'circus_desk').talk());
  await desk();
  await page.getByRole('button', { name: /Leave Sunrise Biscuit/ }).click();
  await desk();
  await page.getByRole('button', { name: /Volunteer to walk/ }).click();
  await page.getByRole('button', { name: 'Walk Taffy' }).click();
  await page.evaluate(async () => {
    const G = window.SF3AM;
    await G.mods.interiors.exit(true);
    await G.mods.interiors.enter(G.world.byKey.dog_circus);
  });
  await desk();
  await page.getByRole('button', { name: 'Return Taffy' }).click();
  expect(await page.evaluate(() => [window.inventions, window.SF3AM.mods.dogs.isWalking(),
    window.SF3AM.state.flags.circusEdition.cycle])).toEqual([2, false, 1]);
});
