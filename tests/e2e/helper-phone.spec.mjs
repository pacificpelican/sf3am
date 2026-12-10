import { test, expect } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('Helper agent sees the phone, answers from it, operates apps and asks before texting', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game', exact: true }).click({ timeout: 30_000 });
  const out = await page.evaluate(async () => {
    const G = window.SF3AM;
    G.renderer.render = () => {};
    const { ai } = await import('/js/ai.js');
    Object.defineProperty(ai, 'available', { configurable: true, get: () => true });
    const queue = [], seen = [];
    ai.chat = async ({ system, messages }) => {
      if (!system?.includes('assistant for the whole game')) return null;
      seen.push(messages.map(m => m.content));
      return { text: JSON.stringify(queue.shift() || { say: 'ok', actions: [], done: true }) };
    };
    const { run } = await import('/js/agent/brain.js');
    const { closePhone } = await import('/js/phoneshell.js');
    const log = [];
    const ui = { say: t => log.push('say:' + t), status() {}, note: r => log.push(`${r.do}:${r.ok}:${r.note}`), end: o => log.push('end:' + o) };
    const go = async (prompt, ...plans) => { queue.push(...plans); log.length = 0; const outcome = await run(prompt, ui); return { outcome, log: [...log] }; };
    const res = {};

    const steps = G.mods.story.tips();
    G.state.flags.story.step = steps.findIndex(t => t.id === 'bloopy');
    res.texts = await go('any texts from cass?',
      { say: 'Checking.', actions: [{ do: 'check', what: 'texts from Cass' }], done: true },
      { say: 'Cass says the first coffee is free.', actions: [], done: true });
    res.first = seen[0][0];
    res.firstBytes = new TextEncoder().encode(seen[0][0]).length;
    res.followUp = seen[1].at(-1);

    res.radio = await go('play old jazz quietly', { say: 'Jazz!', actions: [{ do: 'radio', station: 'old-school jazz', volume: 40 }], done: true });
    const np = (await import('/js/music/scaffold.js')).nowPlaying();
    res.station = [np.channel.id, np.volume];

    res.install = await go('get me the chess game', { say: 'On it.', actions: [{ do: 'install_app', app: 'chess' }, { do: 'open_app', app: 'Four Piece Chess' }], done: true });
    res.chessOpen = !!document.querySelector('#phone-screen .fc-app');
    closePhone();

    const items = await import('/js/items.js');
    items.add('souvenir_mug', { silent: true });
    items.hold('souvenir_mug', true);
    res.dropAsk = await go('drop the mug', { say: 'I can do that.', actions: [{ do: 'drop_item', item: 'mug' }], done: true });
    res.dropBeforeYes = items.has('souvenir_mug');
    res.dropYes = await go('yes');
    const pickup = G.interact.list.find(i => i.id === 'items_pickup');
    res.dropped = !items.has('souvenir_mug') && !!pickup;
    pickup?.act();
    res.pickedUp = items.has('souvenir_mug');

    const { resolvePlace } = await import('/js/agent/places.js');
    res.goal = [resolvePlace('take me to my next goal')?.name, G.mods.story.tips().find(t => t.state === 'now')?.target?.name];

    const msgs = await import('/js/apps/messages.js');
    const cass = msgs.contactList().find(c => c.id === 'cass_mulroney');
    const n0 = cass.thread.length;
    res.ask = await go('text cass that I am on my way', { say: 'Sure.', actions: [{ do: 'send_text', to: 'Cass', message: 'On my way!' }], done: true });
    res.sentBeforeYes = cass.thread.length - n0;
    const calls = seen.length;
    res.yes = await go('yes');
    res.thread = cass.thread.slice(n0).map(m => (m.me ? 'me: ' : 'them: ') + m.text);
    res.aiCallsForYes = seen.length - calls;
    res.no = await go('text cass hello', { say: 'Sure.', actions: [{ do: 'send_text', to: 'Cass', message: 'hello' }], done: true });
    res.noReply = await go('no');
    res.afterNo = cass.thread.length - n0;
    return res;
  });

  expect(out.first).toContain('Phone: {');
  expect(out.first).toMatch(/"goal":"Visit Bloopy Labs/);
  expect(out.first).toContain('Cass Mulroney');
  expect(out.first).toMatch(/"weather":"(dry|raining|rain on the way)"/);
  expect(out.firstBytes).toBeLessThan(4000);
  expect(out.texts.outcome).toBe('done');
  expect(out.followUp).toMatch(/^Results: .*Cass Mulroney thread/);
  expect(out.texts.log).toContain('say:Cass says the first coffee is free.');

  expect(out.radio.outcome).toBe('done');
  expect(out.station).toEqual(['neworleans', 0.4]);
  expect(out.install.log).toContain('install_app:true:downloaded Four Piece Chess from the SF3AM Store; it is on the home screen now');
  expect(out.chessOpen).toBe(true);
  expect(out.dropAsk.outcome).toBe('confirm');
  expect(out.dropBeforeYes).toBe(true);
  expect(out.dropYes.outcome).toBe('done');
  expect(out.dropped).toBe(true);
  expect(out.pickedUp).toBe(true);
  expect(out.goal[0]).toBeTruthy();
  expect(out.goal[0]).toBe(out.goal[1]);

  expect(out.ask.outcome).toBe('confirm');
  expect(out.ask.log).toContain('say:Text Cass Mulroney: "On my way!"? (yes / no)');
  expect(out.sentBeforeYes).toBe(0);
  expect(out.yes.outcome).toBe('done');
  expect(out.aiCallsForYes).toBe(0);
  expect(out.thread).toHaveLength(2);
  expect(out.thread[0]).toBe('me: On my way!');
  expect(out.thread[1]).toMatch(/^them: ./);
  expect(out.yes.log.at(-2)).toBe(`say:sent. Cass Mulroney replied: "${out.thread[1].slice(6)}"`);
  expect(out.no.outcome).toBe('confirm');
  expect(out.noReply.log).toContain("say:Okay, I won't.");
  expect(out.afterNo).toBe(2);
  expect(errors).toEqual([]);
});
