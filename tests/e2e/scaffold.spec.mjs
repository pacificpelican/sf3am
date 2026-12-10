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

  await page.getByRole('button', { name: '⏭ Next', exact: true }).click();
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
    'Detroit Fire',
    'Portland Vintage',
    'LA Pride',
    'The Pipeline',
    'Venice Chamber',
    'Rock Salt',
    'Division Street',
    'Classic Literature',
    'Bruxelles Central',
    'Newark Path',
    'New Orleans Depot',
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

  await page.getByRole('button', { name: '⏭ Next', exact: true }).click();
  await expect(page.locator('.sc-title')).toHaveText('Woodward Ignition');
  await expect(page.locator('.sc-meta')).toContainText('A minor · Tech house · acid bass · 128 BPM');
  await page.getByRole('button', { name: /Venice Chamber/ }).click();
  await expect(page.locator('.sc-meta')).toContainText('minor · Chamber concerto');
  await expect.poll(audible, { timeout: 8000 }).toBeGreaterThan(0.05);
  const trackId = () => page.evaluate(async () => (await import('/js/music/scaffold.js')).nowPlaying().track.id);
  const first = await trackId();
  await page.getByRole('button', { name: '⏭ Next', exact: true }).click();
  expect(await trackId()).not.toBe(first);
  await expect.poll(() => page.evaluate(async () => (await import('/js/music/scaffold.js')).nowPlaying().progress),
    { timeout: 10000 }).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('LA Pride and Bruxelles Central accept AI DJ sequencer cues without altering DJEngine', async ({ page }) => {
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

  await page.evaluate(async () => {
    const { ai } = await import('/js/ai.js');
    const { storage } = await import('/js/storage.js');
    storage.aiTier = 'Test AI';
    const original = ai.chat;
    ai.chat = opts => {
      if (opts.system.includes('LA Pride')) {
        return Promise.resolve({ text: JSON.stringify({ tracks: [{
          title: 'Sunset Crossover', artist: 'Lola Vega', key: 'A', bpm: 125, mood: 'bright',
          mix: {
            arc: 'peakHour',
            cues: [
              { bar: 1, action: 'timbre', value: 0.2 },
              { bar: 12, action: 'style', value: 'trance' },
              { bar: 16, action: 'drop' },
              { bar: 24, action: 'style', value: 'house' },
            ],
          },
        }] }) });
      }
      return original(opts);
    };
  });

  await page.getByRole('button', { name: /LA Pride/ }).click();
  await expect(page.locator('.sc-meta')).toContainText('generated live');
  const audible = () => page.evaluate(async () => {
    const { nowPlaying } = await import('/js/music/scaffold.js');
    return nowPlaying().level?.all ?? 0;
  });
  await expect.poll(audible, { timeout: 8000 }).toBeGreaterThan(0.05);

  await page.getByRole('button', { name: '⏭ Next', exact: true }).click();
  await expect(page.locator('.sc-title')).toHaveText('Sunset Crossover');
  await expect(page.locator('.sc-meta')).toContainText('A minor · peak hour · crossover · 125 BPM · ✨ AI-written');

  await page.getByRole('button', { name: /Bruxelles Central/ }).click();
  await expect(page.locator('.sc-meta')).toContainText('BPM');
  await expect.poll(audible, { timeout: 8000 }).toBeGreaterThan(0.05);
  expect(errors).toEqual([]);
});

test('The Pipeline reads local feeds, plays AI commentary, and stops when switching stations', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.addInitScript(() => {
    window.pipelineSpeech = { spoken: [], cancels: 0 };
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [
        { name: 'Local Maya', lang: 'en-US', localService: true },
        { name: 'Local Jules', lang: 'en-US', localService: true },
      ],
      speak(u) { window.pipelineSpeech.spoken.push({ text: u.text, voice: u.voice?.name, volume: u.volume }); window.pipelineSpeech.current = u; },
      cancel() { window.pipelineSpeech.cancels++; window.pipelineSpeech.current = null; },
    } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(text) { this.text = text; } } });
  });
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 30_000 });
  await page.evaluate(async () => {
    const G = window.SF3AM;
    G.renderer.render = () => {};
    const { storage } = await import('/js/storage.js');
    storage.aiTier = 'Fallback Mode';
    G.state.flags.news = {
      daily: { day: G.clock.day, items: [{ cat: 'transit', title: 'Streetcar service resumes at the waterfront' }] },
      log: [{ day: G.clock.day, title: 'Race results', body: 'A local record was set.', read: false }],
    };
    G.state.flags.gossip = { seq: 1, posts: [{
      id: 1, day: G.clock.day, kind: 'rumor', a: { name: 'A neighbor' },
      text: 'The pelicans are holding a meeting.', read: false,
    }] };
  });
  await page.getByRole('button', { name: 'Phone', exact: true }).click();
  await page.getByRole('button', { name: /Scaffold/ }).click();
  await page.getByRole('button', { name: /The Pipeline/ }).click();
  await expect(page.locator('.sc-meta')).toContainText('Factual bulletin');
  await expect.poll(() => page.evaluate(() => window.pipelineSpeech.spoken.length)).toBe(1);
  const finishLine = () => page.evaluate(() => window.pipelineSpeech.current.onend());
  await finishLine();
  await expect(page.getByRole('status')).toContainText('Streetcar service resumes');
  await finishLine();
  await expect(page.getByRole('status')).toContainText('A local record was set');
  await finishLine();
  await expect(page.getByRole('status')).toContainText('unverified rumor, not a fact');
  await finishLine();
  await expect(page.getByRole('status')).toContainText('Fictional sponsor break');
  const voices = await page.evaluate(() => [...new Set(window.pipelineSpeech.spoken.map(s => s.voice))]);
  expect(voices).toEqual(['Local Maya', 'Local Jules']);
  expect(await page.evaluate(() => window.SF3AM.state.flags.gossip.posts[0].read)).toBe(false);

  await page.evaluate(async () => {
    const { ai } = await import('/js/ai.js');
    const { storage } = await import('/js/storage.js');
    storage.aiTier = 'Test AI';
    ai.chat = async () => ({ text: JSON.stringify({ replies: Array.from({ length: 3 }, () => ['The city desk never sleeps.', 'Neither does the neighborhood group chat.']) }) });
  });
  await page.getByRole('button', { name: '⏭ Next', exact: true }).click();
  await expect(page.locator('.sc-meta')).toContainText('AI commentary');
  await finishLine();
  await expect(page.getByRole('status')).toContainText('Streetcar service resumes');
  await finishLine();
  await expect(page.getByRole('status')).toContainText('The city desk never sleeps');
  await page.evaluate(() => window.SF3AM.audio.setMuted(true));
  await expect.poll(() => page.evaluate(() => window.pipelineSpeech.current)).toBeNull();
  await page.evaluate(() => window.SF3AM.audio.setMuted(false));
  await expect.poll(() => page.evaluate(() => !!window.pipelineSpeech.current)).toBe(true);
  expect(await page.evaluate(() => window.SF3AM.state.flags.scaffold.channel)).toBe('pipeline');
  await page.evaluate(async () => { const { closePhone } = await import('/js/phoneshell.js'); closePhone(); });
  const before = await page.evaluate(() => window.pipelineSpeech.spoken.length);
  await finishLine();
  await expect.poll(() => page.evaluate(() => window.pipelineSpeech.spoken.length)).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Phone', exact: true }).click();
  await page.getByRole('button', { name: /Scaffold/ }).click();

  await page.getByRole('button', { name: /Music for SFO/ }).click();
  const count = await page.evaluate(() => window.pipelineSpeech.spoken.length);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.pipelineSpeech.spoken.length)).toBe(count);
  expect(await page.evaluate(() => window.pipelineSpeech.current)).toBeNull();
  expect(errors).toEqual([]);
});

test('Division Street plays audible driving rock, speaks vocal songs and steps through the rotation', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.addInitScript(() => {
    window.divisionSpeech = { spoken: [], current: null };
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ name: 'Singer', lang: 'en-US', localService: true }],
      speak(u) { window.divisionSpeech.spoken.push(u.text); window.divisionSpeech.current = u; },
      cancel() { window.divisionSpeech.current = null; },
    } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(text) { this.text = text; } } });
  });
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 30_000 });
  await page.evaluate(async () => {
    window.SF3AM.renderer.render = () => {};
    const { storage } = await import('/js/storage.js');
    storage.aiTier = 'Fallback Mode';
  });
  await page.getByRole('button', { name: 'Phone', exact: true }).click();
  await page.getByRole('button', { name: /Scaffold/ }).click();
  await page.getByRole('button', { name: /Division Street/ }).click();
  await expect(page.locator('.sc-meta')).toContainText(/BPM · generated live/);
  await expect.poll(() => page.evaluate(async () => {
    const { nowPlaying } = await import('/js/music/scaffold.js');
    return nowPlaying().level?.all || 0;
  }), { timeout: 8000 }).toBeGreaterThan(0.04);
  const metas = [];
  for (let i = 0; i < 3; i++) {
    metas.push(await page.locator('.sc-meta').textContent());
    if (i < 2) await page.getByRole('button', { name: '⏭ Next', exact: true }).click();
  }
  expect(metas.filter(m => m.includes('Vocals'))).toHaveLength(1);
  expect(metas.filter(m => m.includes('Guitar & drum solos'))).toHaveLength(1);
  expect(metas.filter(m => m.includes('Instrumental,'))).toHaveLength(1);
  while (!(await page.locator('.sc-meta').textContent()).includes('Vocals')) {
    await page.getByRole('button', { name: '⏭ Next', exact: true }).click();
  }
  await expect.poll(() => page.evaluate(() => window.divisionSpeech.spoken.length), { timeout: 20_000 }).toBeGreaterThan(0);
  await expect(page.getByRole('status')).toContainText('🎤');
  await page.evaluate(async () => { const { setChannel } = await import('/js/music/scaffold.js'); setChannel('sfo'); });
  expect(await page.evaluate(() => window.divisionSpeech.current)).toBeNull();
  expect(errors).toEqual([]);
});

test('Classic Literature links original excerpts, discusses them afterward and plays New Orleans jazz interludes', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await serveGameAssets(page);
  await page.addInitScript(() => {
    window.literatureSpeech = { spoken: [], current: null };
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [
        { name: 'Narrator', lang: 'en-US', localService: true },
        { name: 'Actor', lang: 'en-GB', localService: true },
      ],
      speak(u) { window.literatureSpeech.spoken.push(u.text); window.literatureSpeech.current = u; },
      cancel() { window.literatureSpeech.current = null; },
    } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(text) { this.text = text; } } });
  });
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 30_000 });
  await page.evaluate(async () => {
    window.SF3AM.renderer.render = () => {};
    const { ai } = await import('/js/ai.js');
    const { storage } = await import('/js/storage.js');
    storage.aiTier = 'Test AI';
    ai.chat = async () => ({ text: JSON.stringify({ lines: [
      'The passage makes beauty feel like something you could almost reach out and touch. For me that is an invitation to pay attention, rather than a final answer about what any of these people might become later in the book.',
      'I agree, though I might spend the whole visit inspecting the furniture. The room is doing more than providing a comfortable place to talk: it gives us a way of thinking about surfaces and what they might hide from us.',
      'A library reading group would be a lovely place to compare those first impressions. Everybody hears a slightly different detail, and that is part of the pleasure of reading the same original words together rather than replacing them with a summary.',
      'A museum could invite the same sort of conversation about a painting. That is our interpretation, not a claim about an actual exhibition or an upcoming event. Now there is plenty more to discover in the original work after our little selection.',
    ] }) });
  });
  await page.getByRole('button', { name: 'Phone', exact: true }).click();
  await page.getByRole('button', { name: /Scaffold/ }).click();
  await page.getByRole('button', { name: /Classic Literature/ }).click();
  await expect(page.locator('.sc-meta')).toContainText('Episode 1/50 · Dramatic reading');
  const read = page.getByRole('link', { name: 'Read', exact: true });
  await expect(read).toHaveAttribute('href', 'https://www.gutenberg.org/ebooks/174');
  await expect(read).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.getByRole('status')).toContainText('The studio was filled with the rich odour of roses');
  await expect.poll(() => page.evaluate(() => window.literatureSpeech.spoken.length)).toBeGreaterThan(0);
  await page.evaluate(async () => {
    const { nowPlaying, update } = await import('/js/music/scaffold.js');
    while (nowPlaying().line?.reading) {
      window.literatureSpeech.current.onend();
      update();
    }
  });
  await expect(page.locator('.sc-meta')).toContainText('AI literary discussion');
  await expect(page.getByRole('status')).toContainText('The passage makes beauty feel');
  await expect(read).toHaveAttribute('href', 'https://www.gutenberg.org/ebooks/174');
  await page.evaluate(async () => {
    const { nowPlaying, update } = await import('/js/music/scaffold.js');
    while (nowPlaying().phase === 'discussion') {
      window.literatureSpeech.current.onend();
      update();
    }
  });
  await expect(page.locator('.sc-title')).toHaveText('Jazz interlude');
  await expect(page.locator('.sc-artist')).toHaveText('New Orleans Depot');
  await expect(read).toBeHidden();
  await expect.poll(() => page.evaluate(async () => {
    const { nowPlaying } = await import('/js/music/scaffold.js');
    return nowPlaying().level?.all || 0;
  }), { timeout: 8000 }).toBeGreaterThan(0.04);
  await page.getByRole('button', { name: '⏭ Next', exact: true }).click();
  await expect(page.locator('.sc-meta')).toContainText('Episode 2/50');
  await expect(read).toHaveAttribute('href', 'https://www.gutenberg.org/ebooks/1260');
  await page.evaluate(async () => { const { closePhone } = await import('/js/phoneshell.js'); closePhone(); });
  const before = await page.evaluate(() => window.literatureSpeech.spoken.length);
  await page.evaluate(() => window.literatureSpeech.current.onend());
  await expect.poll(() => page.evaluate(() => window.literatureSpeech.spoken.length)).toBeGreaterThan(before);
  await page.evaluate(async () => {
    const { setChannel } = await import('/js/music/scaffold.js');
    setChannel('pipeline');
  });
  await expect.poll(() => page.evaluate(() => window.literatureSpeech.current?.text || '')).toContain('The Pipeline');
  await page.evaluate(async () => { const { setChannel } = await import('/js/music/scaffold.js'); setChannel('sfo'); });
  expect(await page.evaluate(() => window.literatureSpeech.current)).toBeNull();
  expect(errors).toEqual([]);
});
