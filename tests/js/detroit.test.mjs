import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const { DETROIT_STYLES, DETROIT_CHOICES, makeTrackSpec, sectionAt } = await import('../../js/music/detroit.js');
const { CHANNELS } = await import('../../js/music/scaffold.js');

test('Scaffold channels appear in the requested order with updated names', () => {
  assert.deepEqual(
    CHANNELS.map(c => c.name),
    [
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
    ],
  );
  assert.equal(CHANNELS.find(c => c.id === 'detroit').engine, 'detroit');
});

test('Detroit makeTrackSpec merges valid AI choices and ignores invalid ones', () => {
  const id = 'detroit:test';
  const local = makeTrackSpec(id);
  const mixed = makeTrackSpec(id, { style: 'electro', bass: '__proto__', lead: 'fm', bars: 112 });
  assert.equal(mixed.style, 'electro');
  assert.equal(mixed.label, DETROIT_STYLES.electro.label);
  assert.equal(mixed.lead, 'fm');
  assert.equal(mixed.bars, 112);
  assert.ok(DETROIT_CHOICES.bass.includes(mixed.bass));
  assert.deepEqual(makeTrackSpec(id, null), local);
});

test('Detroit tracks produce diverse styles and multi-section long-form arrangements', () => {
  const seen = new Set();
  for (let i = 0; i < 80; i++) {
    const spec = makeTrackSpec(`detroit:seed-${i}`);
    seen.add(spec.style);
    assert.ok(spec.bars >= 80 && spec.bars <= 112);
    const total = spec.sections.reduce((acc, s) => acc + s.bars, 0);
    assert.equal(total, spec.bars);
  }
  for (const style of ['techhouse', 'electro', 'deephouse', 'trance']) {
    assert.ok(seen.has(style), `expected style ${style} across generated seeds`);
  }
});

test('Detroit sectionAt tracks intro, breaks, builds, drops and outro across 96 bars', () => {
  const spec = makeTrackSpec('detroit:form', { style: 'techhouse', bars: 96 });
  assert.equal(sectionAt(spec, 0).name, 'intro');
  assert.equal(sectionAt(spec, 8).name, 'grooveA');
  const brk = sectionAt(spec, 24);
  assert.equal(brk.name, 'break1');
  assert.equal(brk.isBreak, true);
  assert.equal(brk.isBuild, false);
  const build = sectionAt(spec, 30);
  assert.equal(build.name, 'break1');
  assert.equal(build.isBuild, true);
  assert.ok(build.buildProgress > 0 && build.buildProgress < 1);
  const drop = sectionAt(spec, 32);
  assert.equal(drop.name, 'drop1');
  assert.equal(drop.isDrop, true);
  assert.equal(sectionAt(spec, 48).name, 'grooveB');
  assert.equal(sectionAt(spec, 95).name, 'outro');
});
