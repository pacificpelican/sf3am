import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const { newestSave, saveGame, loadGame, hasSave, deleteLocalSave, storage, snapshotState } = await import('../../js/storage.js');

test('save snapshots replace emoji halves left by truncated text so PHP accepts the JSON', () => {
  const half = 'Great tacos 🌮'.slice(0, 13);
  const snap = snapshotState({ flags: { note: half, ok: 'whole 🌮', list: [half] } });
  const json = JSON.stringify(snap);
  assert.doesNotMatch(json, /\\ud8/);
  assert.equal(snap.flags.note, 'Great tacos \ufffd');
  assert.equal(snap.flags.ok, 'whole 🌮');
  assert.equal(snap.flags.list[0], 'Great tacos \ufffd');
});

test('newest save wins regardless of source; server wins a tie', () => {
  const older = { savedAt: 100, player: { money: 250 } };
  const newer = { savedAt: 200, player: { money: 650 } };
  assert.equal(newestSave(older, newer), newer);
  assert.equal(newestSave(newer, older), newer);
  assert.equal(newestSave(newer, { ...newer }), newer);
});

test('save selection accepts an offline copy and a legacy server save', () => {
  const local = { savedAt: 100 };
  const legacy = { player: { money: 250 } };
  assert.equal(newestSave(null, local), local);
  assert.equal(newestSave(legacy, null), legacy);
  assert.equal(newestSave(legacy, local), local);
  assert.equal(newestSave(null, null), null);
});

test('browser-only saves snapshot state and keep guest and account slots separate', async () => {
  const entries = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
      removeItem: key => entries.delete(key),
    },
  });
  try {
    assert.equal(await hasSave(), false);
    const state = { player: { money: 250 }, inventory: ['apple'] };
    assert.deepEqual(await saveGame(state), { ok: true, server: false });
    state.player.money = 275;
    state.inventory.push('soda');
    const { savedAt, ...guest } = await loadGame();
    assert.ok(savedAt > 0);
    assert.deepEqual(guest, { player: { money: 250 }, inventory: ['apple'] });

    storage.user = 'Local Player';
    assert.equal(await hasSave(), false);
    await saveGame(state);
    assert.deepEqual((await loadGame()).player, { money: 275 });
    await deleteLocalSave();
    assert.equal(await hasSave(), false);

    storage.user = null;
    assert.deepEqual((await loadGame()).player, guest.player);
  } finally {
    storage.user = null;
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});
