import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('party dance controls work and only named guests exchange real contacts', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#a-dance')).toBeHidden();
  await page.evaluate(async () => (await import('/js/phoneshell.js')).openPhone());
  await expect(page.locator('#phone-screen').getByRole('button', { name: /Dance/ })).toHaveCount(0);
  await page.locator('#phone-close').click();

  const setup = await page.evaluate(async () => {
    const G = window.SF3AM, P = G.mods.parties, day = G.clock.day;
    P.plansFor(day);
    const flags = G.state.flags.parties, id = `dance-${day}`;
    flags.plans[day] = [{
      id, day, venue: 'penny_arcade', kind: 'arcade', private: false,
      theme: 'pinball_league', themeName: 'Midnight Pinball League', sign: 'TILT',
      size: 'packed', guests: 12, host: 'kiki_tanaka', named: ['moss_hallett'],
      music: 'detroit', art: false, bar: true,
    }];
    flags.announced[id] = true;
    G.clock.hour = 23.5;
    const entered = await G.mods.interiors.enter(G.world.byKey.penny_arcade);
    return { entered, names: G.interior?.persons?.map(p => p.name) || [] };
  });
  expect(setup.entered).toBe(true);
  expect(setup.names).toContain('Moss Hallett');

  await page.keyboard.press(';');
  await expect.poll(() => page.evaluate(() => window.SF3AM.player.dancing)).toBe(true);
  await expect(page.locator('#a-dance')).toBeVisible();
  await expect(page.locator('#a-dance')).toHaveClass(/on/);
  await page.locator('#a-dance').click();
  await expect.poll(() => page.evaluate(() => window.SF3AM.player.dancing)).toBe(false);

  await page.locator('#btn-phone').click();
  await page.locator('#phone-root').getByRole('button', { name: /Dance/ }).click();
  await expect.poll(() => page.evaluate(() => window.SF3AM.player.dancing)).toBe(true);
  await expect(page.locator('#phone-root')).toHaveClass(/hidden/);

  const numbers = await page.evaluate(async () => {
    const G = window.SF3AM, { dialogueCtl } = await import('/js/ui.js');
    const { asksForNumber } = await import('/js/phonenumbers.js');
    const named = G.interior.persons.find(p => p.name === 'Moss Hallett');
    const namedInteract = G.interact.list.find(i => i.label.startsWith('Moss Hallett'));
    namedInteract.talk();
    await dialogueCtl().freeText('Can I get your number?');
    const namedSaved = !!G.state.flags.messages?.contacts?.moss_hallett;

    const stranger = G.interior.persons.find(p => !p.def.npcId && p.def.interact !== false);
    const strangerInteract = G.interact.list.find(i => i.label.startsWith(stranger.name));
    strangerInteract.talk();
    await dialogueCtl().freeText('Can I get your number?');
    return {
      namedHasId: named.def.npcId === 'moss_hallett',
      namedSaved,
      strangerHasId: !!stranger.def.npcId,
      strangerSaved: Object.values(G.state.flags.messages?.contacts || {}).some(c => c.name === stranger.name),
      strangerReply: dialogueCtl().text,
      requestMatched: asksForNumber('Can I get your number?'),
      unrelatedMatched: asksForNumber('What is your number one tip?'),
    };
  });
  expect(numbers).toMatchObject({
    namedHasId: true, namedSaved: true, strangerHasId: false, strangerSaved: false,
  });
  expect(numbers.strangerReply).toMatch(/number out|keep my number|number-swapping|keep running into/i);
  expect(numbers).toMatchObject({ requestMatched: true, unrelatedMatched: false });

  const enteredPinner = await page.evaluate(async () => {
    const G = window.SF3AM, { closeDialogue } = await import('/js/ui.js');
    closeDialogue();
    await G.mods.interiors.exit();
    G.clock.hour = 23.5;
    const entered = await G.mods.interiors.enter(G.world.byKey.pinner_club);
    if (entered) G.player.teleport(G.interior.group.position.x, G.interior.group.position.z);
    return entered;
  });
  expect(enteredPinner).toBe(true);
  await expect(page.locator('#a-dance')).toBeVisible();
  await page.keyboard.press(';');
  await expect.poll(() => page.evaluate(() => window.SF3AM.player.dancing)).toBe(true);
  await page.keyboard.press(';');
  await expect.poll(() => page.evaluate(() => window.SF3AM.player.dancing)).toBe(false);
  expect(errors).toEqual([]);
});
