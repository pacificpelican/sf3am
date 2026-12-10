import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { querySelector: () => ({ addEventListener() {} }) };
const { G } = await import('../../js/core.js');
const { ai } = await import('../../js/ai.js');
const { INITIAL_WORKS, collection, rotateCollection, buy, SPACE_NEEDLE, isGenerative, parseSvgArt, requestSvgArt, fallbackArt, PAINTER_STYLES } = await import('../../js/gallery.js');

const fresh = () => ({ lastDay: 20, rotations: 0, works: INITIAL_WORKS.map(w => ({ ...w })) });
const capture = (day, serial) => ({ id: `photo_${serial}`, image: `capture_${day}`, hungDay: day });

test('one frame changes exactly every 84 game hours, without resetting on re-entry or save/load', () => {
  G.clock = { day: 20, hour: 9 };
  G.state = { flags: {} };
  const state = collection(), opening = state.works.slice();
  assert.equal(rotateCollection(state, 22, capture), false);
  assert.deepEqual(state.works, opening);
  assert.equal(rotateCollection(state, 23.375, capture), false);
  assert.equal(rotateCollection(state, 23.875 - 1 / 1440, capture), false);
  assert.equal(rotateCollection(state, 23.875, capture), true);
  assert.equal(state.works.filter((w, i) => w !== opening[i]).length, 1);
  assert.equal(state.works[0].hungDay, 23.875);
  assert.equal(state.works.length, 6);
  G.clock.day = 24;
  assert.equal(collection(), state);
  G.state = JSON.parse(JSON.stringify(G.state));
  assert.equal(collection().lastDay, 23.875);
  assert.equal(rotateCollection(collection(), 27.375 - 1 / 1440, capture), false);
  rotateCollection(collection(), 27.375, capture);
  assert.equal(collection().works[1].hungDay, 27.375);
  assert.deepEqual(INITIAL_WORKS, opening);
});

test('time jumps replace only the due slots and keep work bounded to six surviving hangings', () => {
  const state = fresh(), opening = state.works.slice();
  rotateCollection(state, 27, capture);
  assert.deepEqual(state.works.slice(2), opening.slice(2));
  assert.equal(state.rotations, 2);
  let captures = 0;
  rotateCollection(state, 372, (day, serial) => { captures++; return capture(day, serial); });
  assert.equal(captures, 6);
  assert.equal(state.works.length, 6);
  assert.equal(state.lastDay, 370);
  assert.equal(state.rotations, 100);
  assert.deepEqual(state.works.map(w => w.id), ['photo_96', 'photo_97', 'photo_98', 'photo_99', 'photo_94', 'photo_95']);
});

test('a failed capture does not partially rotate or advance the saved schedule', () => {
  const state = fresh(), before = structuredClone(state);
  assert.throws(() => rotateCollection(state, 27, (day, serial) => {
    if (serial === 1) throw new Error('Canvas unavailable');
    return capture(day, serial);
  }), /Canvas unavailable/);
  assert.deepEqual(state, before);
  assert.equal(rotateCollection(state, 19, capture), false);
});

test('legacy midnight schedules alternate day and night while retaining the two-photo-to-one-art mix', () => {
  const state = fresh(), times = [], kinds = [];
  for (let i = 1; i <= 6; i++) {
    rotateCollection(state, 20 + i * 3.5, (day, serial) => {
      times.push((day % 1) * 24);
      kinds.push(isGenerative(serial));
      return capture(day, serial);
    });
  }
  assert.deepEqual(times, [12, 0, 12, 0, 12, 0]);
  assert.deepEqual(kinds, [false, false, true, false, false, true]);
  assert.equal(state.rotations, 6);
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

const SVG = '<svg viewBox="0 0 400 200"><title>Fog &amp; Steel</title><desc>The bridge, mostly.</desc><defs><linearGradient id="g"><stop offset="0" stop-color="#fa0"/></linearGradient></defs><rect width="400" height="200" fill="url(#g)"/><path d="M0 150 L400 150"/><circle cx="50" cy="50" r="20"/></svg>';

test('every third new hanging is generative art; the rest stay in-game photographs', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map(isGenerative), [false, false, true, false, false, true, false, false, true]);
});

test('model SVG is extracted from chatter, sized for rasterizing, and rejected if trivial or external', () => {
  const art = parseSvgArt('Sure! Here it is:\n```svg\n' + SVG + '\n```');
  assert.equal(art.title, 'Fog & Steel');
  assert.equal(art.statement, 'The bridge, mostly.');
  assert.deepEqual([art.w, art.h], [512, 256]);
  assert.match(art.svg, /^<svg width="512" height="256" xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 400 200">/);
  assert.equal(parseSvgArt('no drawing today'), null);
  assert.equal(parseSvgArt('<svg><rect/><circle/></svg>'), null);
  for (const bad of ['<script>alert(1)</script>', '<image href="http://x/y.png"/>', '<rect onload="x()"/>', '<rect fill="url(http://x)"/>'])
    assert.equal(parseSvgArt(SVG.replace('</svg>', bad + '</svg>')), null, bad);
});

test('AI drawings use a long timeout and fall back to null when the model gives nothing usable', async () => {
  const orig = ai.chat;
  try {
    let asked;
    ai.chat = async opts => { asked = opts; return { text: SVG, tier: 'ollama', model: 'tiny-llm' }; };
    const art = await requestSvgArt(2);
    assert.equal(asked.timeout, 90000);
    assert.match(asked.messages[0].content, /^Paint /);
    assert.ok(asked.messages[0].content.includes(art.subject));
    assert.equal(art.model, 'tiny-llm');
    ai.chat = async () => ({ text: 'I cannot draw.', tier: 'ollama' });
    assert.equal(await requestSvgArt(2), null);
    ai.chat = async () => null;
    assert.equal(await requestSvgArt(2), null);
  } finally { ai.chat = orig; }
});

test('the no-AI painter is deterministic per hanging and varies between hangings', () => {
  assert.deepEqual(fallbackArt(5), fallbackArt(5));
  assert.ok(PAINTER_STYLES.includes(fallbackArt(5).style));
  assert.equal(fallbackArt(5).palette.length, 5);
  assert.ok(new Set([2, 5, 8, 11, 14, 17].map(s => JSON.stringify(fallbackArt(s)))).size > 1);
});
