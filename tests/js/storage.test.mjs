import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const { newestSave, saveGame, loadGame, loadAccountSave, login, logout, hasSave, deleteLocalSave, storage, snapshotState } = await import('../../js/storage.js');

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

test('server save rejection reports JSON and proxy HTTP errors without losing the browser snapshot', async () => {
  const entries = new Map();
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
    },
  });
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  storage.php = true;
  storage.user = 'Save Test';
  try {
    for (const [body, expected] of [
      [JSON.stringify({ ok: false, error: 'Save too large (8 MiB limit)' }), 'Save too large (8 MiB limit)'],
      ['<html>Request Entity Too Large</html>', 'Server returned HTTP 413.'],
    ]) {
      globalThis.fetch = async () => new Response(body, { status: 413 });
      const state = { player: { money: 321 }, flags: { art: 'preserve me' } };
      const result = await saveGame(state);
      assert.equal(result.server, false);
      assert.equal(result.error, expected);
      const snapshot = JSON.parse(entries.get('sf3am:save:Save Test'));
      assert.deepEqual(snapshot.flags, state.flags);
      assert.deepEqual(snapshot.player, state.player);
    }
    assert.equal(warnings.length, 2);
  } finally {
    storage.php = false;
    storage.user = null;
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  }
});

test('account handoff stays blocked through login and a failed server lookup, even with a local save', async () => {
  const entries = new Map([['sf3am:save:Save Test', JSON.stringify({ savedAt: 100, player: { money: 321 } })]]);
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const originalFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
      removeItem: key => entries.delete(key),
    },
  });
  storage.php = true;
  let releaseLogin;
  const requests = [];
  const gate = new Promise(resolve => { releaseLogin = resolve; });
  globalThis.fetch = async (url, opts) => {
    const { action } = JSON.parse(opts.body);
    requests.push(action);
    if (action === 'login') {
      await gate;
      return new Response(JSON.stringify({ ok: true, username: 'Save Test' }));
    }
    return new Response(JSON.stringify({ ok: false, error: 'Unavailable' }));
  };
  try {
    const signingIn = login('Save Test', 'test-password');
    assert.equal((await saveGame({ player: { money: 250 } })).blocked, true);
    assert.equal((await loadAccountSave()).ok, false);
    assert.equal(storage.accountPending, true);
    releaseLogin();
    assert.equal((await signingIn).ok, true);
    assert.deepEqual(await loadAccountSave(), { ok: false, error: 'Unavailable' });
    assert.equal((await saveGame({ player: { money: 250 } })).blocked, true);
    assert.deepEqual(requests, ['login', 'load']);
    assert.equal(JSON.parse(entries.get('sf3am:save:Save Test')).player.money, 321);
    globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, state: { savedAt: 200, player: { money: 4321 } } }));
    assert.equal((await loadAccountSave()).state.player.money, 4321);
    assert.equal(storage.accountPending, true);
    await logout();
    assert.equal(storage.accountPending, false);
  } finally {
    storage.php = false;
    storage.user = null;
    storage.accountPending = false;
    storage.authenticating = false;
    globalThis.fetch = originalFetch;
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  }
});
