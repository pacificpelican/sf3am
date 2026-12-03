import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test.use({ actionTimeout: 10_000 });

test('Scaffold plays Newark Path locally and can switch to an AI-arranged track', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (/^\[sf3am\]/.test(message.text())) errors.push(message.text());
  });
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 30_000 });
  // Keep the game and audio clocks live without competing with headless software rendering.
  await page.evaluate(() => { window.SF3AM.renderer.render = () => {}; });
  await page.getByRole('button', { name: 'Phone', exact: true }).click();
  await page.getByRole('button', { name: /Scaffold/ }).click();

  await page.evaluate(async () => {
    const { ai } = await import('/js/ai.js');
    const { storage } = await import('/js/storage.js');
    storage.aiTier = 'Test AI';
    const original = ai.chat;
    ai.chat = opts => {
      if (!opts.system.includes('Newark Path')) return original(opts);
      return Promise.resolve({ text: JSON.stringify({ tracks: [{
        title: 'Broad Street Transfer', artist: 'Fader Loom', key: 'G', bpm: 93, mood: 'warm',
        beat: { pocket: 'platform', chops: 'stutter', bass: 'answer', source: 'brass', breakAt: 8 },
      }] }) });
    };
  });
  const station = page.getByRole('button', { name: /Newark Path/ });
  await expect(station).toContainText('Old-school hip hop');
  await station.click();
  await expect(page.locator('.sc-meta')).toContainText('generated live');
  await expect.poll(() => page.evaluate(() => window.SF3AM.audio.ctx.state)).toBe('running');
  await expect.poll(() => page.evaluate(() => window.SF3AM.audio.ctx.currentTime)).toBeGreaterThan(0);
  const audible = () => page.evaluate(async () => {
    const { nowPlaying } = await import('/js/music/scaffold.js');
    return nowPlaying().level?.all ?? 0;
  });
  await expect.poll(audible, { timeout: 8000 }).toBeGreaterThan(0.06);

  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.locator('.sc-title')).toHaveText('Broad Street Transfer');
  await expect(page.locator('.sc-meta')).toContainText('G minor · Platform break · brass · 93 BPM');
  await expect.poll(() => page.evaluate(async () => {
    const { nowPlaying } = await import('/js/music/scaffold.js');
    return nowPlaying().progress;
  }), { timeout: 8000 }).toBeGreaterThan(0);

  await page.getByRole('button', { name: /Music for SFO/ }).click();
  await expect(page.locator('.sc-title')).toHaveText('Music for SFO');
  expect(errors).toEqual([]);
});

test('Scaffold lists channels in order and plays Detroit Fire', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (/^\[sf3am\]/.test(message.text())) errors.push(message.text());
  });
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 30_000 });
  await page.evaluate(() => { window.SF3AM.renderer.render = () => {}; });
  await page.getByRole('button', { name: 'Phone', exact: true }).click();
  await page.getByRole('button', { name: /Scaffold/ }).click();

  const names = await page.locator('.sc-ch b').allTextContents();
  expect(names).toEqual([
    'Music for SFO',
    'Portland Vintage',
    'Newark Path',
    'Rock Salt',
    'LA Pride',
    'Bruxelles Central',
    'New Orleans Depot',
    'Detroit Fire',
  ]);

  await page.evaluate(async () => {
    const { ai } = await import('/js/ai.js');
    const { storage } = await import('/js/storage.js');
    storage.aiTier = 'Test AI';
    const original = ai.chat;
    ai.chat = opts => {
      if (!opts.system.includes('Detroit Fire')) return original(opts);
      return Promise.resolve({ text: JSON.stringify({ tracks: [{
        title: 'Woodward Ignition', artist: '313 Telemetry', key: 'A', bpm: 128, mood: 'bright',
        spec: { style: 'techhouse', bass: 'acid', lead: 'stab', bars: 96 },
      }] }) });
    };
  });

  const detroit = page.getByRole('button', { name: /Detroit Fire/ });
  await detroit.click();
  await expect(page.locator('.sc-meta')).toContainText('generated live');
  const audible = () => page.evaluate(async () => {
    const { nowPlaying } = await import('/js/music/scaffold.js');
    return nowPlaying().level?.all ?? 0;
  });
  await expect.poll(audible, { timeout: 8000 }).toBeGreaterThan(0.05);

  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.locator('.sc-title')).toHaveText('Woodward Ignition');
  await expect(page.locator('.sc-meta')).toContainText('A minor · Tech house · acid bass · 128 BPM');
  expect(errors).toEqual([]);
});
