import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const stubEl = () => ({
  classList: { add() {}, remove() {}, toggle() {}, contains: () => true },
  children: [],
  addEventListener() {},
  setAttribute() {},
  append() {},
  remove() {},
  style: {},
});
globalThis.document = {
  querySelector: () => stubEl(),
  querySelectorAll: () => [],
  createElement: () => stubEl(),
  createTextNode: s => ({ textContent: s }),
  addEventListener() {},
};
globalThis.window = { addEventListener() {} };
const { G } = await import('../../js/core.js');
const { ai } = await import('../../js/ai.js');
const { getApp } = await import('../../js/phoneshell.js');
const { MAX_AI, GAP_DAYS, ROTATE_DAYS, develop, install } = await import('../../js/apps/appstore.js');

function resetState() {
  G.state = { flags: {} };
  G.clock = { day: 0 };
  G.data = { appstore: { catalog: [], seeds: [] } };
  G.log = () => {};
}

test('SF3AM Store generates every 3 days up to 9, then rotates weekly dropping the oldest app', async () => {
  resetState();
  const origChat = ai.chat;
  let seq = 0;
  ai.chat = async () => {
    seq++;
    return {
      text: JSON.stringify({
        name: `Novelty ${seq}`,
        icon: '✨',
        tagline: `App number ${seq}`,
        premise: 'Test premise',
        persona: 'Test persona',
        lines: ['Hello'],
      }),
    };
  };

  try {
    // Before day 3, nothing generates.
    G.clock.day = GAP_DAYS - 1;
    assert.equal(await develop(), null);

    // Fill all 9 slots on 3-day intervals.
    for (let i = 1; i <= MAX_AI; i++) {
      G.clock.day = i * GAP_DAYS;
      const app = await develop();
      assert.ok(app, `expected app ${i}`);
      assert.equal(app.name, `Novelty ${i}`);
    }
    assert.equal(G.state.flags.store.ai.length, MAX_AI);

    // Mark the oldest app as installed with saved data to verify cleanup on retirement.
    const oldest = G.state.flags.store.ai[0];
    install(oldest.id);
    G.state.flags.store.data = { [oldest.id]: { wins: 2 } };
    assert.ok(getApp(oldest.id));

    // After 6 days (less than weekly), nothing rotates yet.
    const fullDay = MAX_AI * GAP_DAYS;
    G.clock.day = fullDay + ROTATE_DAYS - 1;
    assert.equal(await develop(), null);
    assert.equal(G.state.flags.store.ai.length, MAX_AI);
    assert.equal(G.state.flags.store.ai[0].id, oldest.id);

    // On day + 7, a 10th app arrives and drops the oldest one cleanly.
    G.clock.day = fullDay + ROTATE_DAYS;
    const tenth = await develop();
    assert.ok(tenth);
    assert.equal(tenth.name, 'Novelty 10');
    assert.equal(tenth.category, oldest.category);
    assert.equal(G.state.flags.store.ai.length, MAX_AI);
    assert.equal(G.state.flags.store.ai[0].name, 'Novelty 2');
    assert.equal(G.state.flags.store.ai[MAX_AI - 1].name, 'Novelty 10');
    assert.equal(G.state.flags.store.own[oldest.id], undefined);
    assert.equal(G.state.flags.store.data[oldest.id], undefined);
    assert.equal(getApp(oldest.id), undefined);
    assert.ok(getApp(tenth.id));

    // If generation fails/is unavailable, the oldest app is NOT dropped.
    ai.chat = async () => null;
    G.clock.day = fullDay + ROTATE_DAYS * 2;
    assert.equal(await develop(), null);
    assert.equal(G.state.flags.store.ai.length, MAX_AI);
    assert.equal(G.state.flags.store.ai[0].name, 'Novelty 2');
  } finally {
    ai.chat = origChat;
  }
});
