import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { querySelector: () => ({ addEventListener() {} }) };
const { G } = await import('../../js/core.js');
const { INITIAL_WORKS, collection, rotateCollection, buy, SPACE_NEEDLE } = await import('../../js/gallery.js');

const fresh = () => ({ lastDay: 20, rotations: 0, works: INITIAL_WORKS.map(w => ({ ...w })) });
const capture = (day, serial) => ({ id: `photo_${serial}`, image: `capture_${day}`, hungDay: day });

test('one frame changes exactly every three game days, without resetting on re-entry or save/load', () => {
  G.clock = { day: 20 };
  G.state = { flags: {} };
  const state = collection(), opening = state.works.slice();
  assert.equal(rotateCollection(state, 22, capture), false);
  assert.deepEqual(state.works, opening);
  assert.equal(rotateCollection(state, 23, capture), true);
  assert.equal(state.works.filter((w, i) => w !== opening[i]).length, 1);
  assert.equal(state.works[0].hungDay, 23);
  assert.equal(state.works.length, 6);
  G.clock.day = 24;
  assert.equal(collection(), state);
  G.state = JSON.parse(JSON.stringify(G.state));
  assert.equal(collection().lastDay, 23);
  assert.equal(rotateCollection(collection(), 25, capture), false);
  rotateCollection(collection(), 26, capture);
  assert.equal(collection().works[1].hungDay, 26);
  assert.deepEqual(INITIAL_WORKS, opening);
});

test('time jumps replace only the due slots and keep work bounded to six surviving hangings', () => {
  const state = fresh(), opening = state.works.slice();
  rotateCollection(state, 26, capture);
  assert.deepEqual(state.works.slice(2), opening.slice(2));
  assert.equal(state.rotations, 2);
  let captures = 0;
  rotateCollection(state, 322, (day, serial) => { captures++; return capture(day, serial); });
  assert.equal(captures, 6);
  assert.equal(state.works.length, 6);
  assert.equal(state.lastDay, 320);
  assert.equal(state.rotations, 100);
  assert.deepEqual(state.works.map(w => w.id), ['photo_96', 'photo_97', 'photo_98', 'photo_99', 'photo_94', 'photo_95']);
});

test('a failed capture does not partially rotate or advance the saved schedule', () => {
  const state = fresh(), before = structuredClone(state);
  assert.throws(() => rotateCollection(state, 26, (day, serial) => {
    if (serial === 1) throw new Error('Canvas unavailable');
    return capture(day, serial);
  }), /Canvas unavailable/);
  assert.deepEqual(state, before);
  assert.equal(rotateCollection(state, 19, capture), false);
});

test('print purchases retain the specific artwork and charge only after inventory accepts it', () => {
  G.state = { player: { money: 50 }, stats: { itemsBought: 0 } };
  const bag = [];
  G.addMoney = delta => { G.state.player.money += delta; };
  G.mods = { items: { add: item => { bag.push(structuredClone(item)); return true; } } };
  assert.equal(buy(SPACE_NEEDLE), true);
  assert.equal(G.state.player.money, 26);
  assert.equal(bag[0].image, SPACE_NEEDLE.image);
  assert.equal(bag[0].fn, 'gallery_print');
  assert.equal(G.state.stats.itemsBought, 1);
  G.mods.items.add = () => false;
  assert.equal(buy(SPACE_NEEDLE), false);
  assert.equal(G.state.player.money, 26);
  assert.equal(G.state.stats.itemsBought, 1);
});
