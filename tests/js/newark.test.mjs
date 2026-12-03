import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const { NEWARK_BARS, makeBeat, arrangeBar } = await import('../../js/music/newark.js');

test('Newark applies valid AI choices independently and keeps seeded fallbacks', () => {
  const id = 'newark:test';
  const local = makeBeat(id);
  const mixed = makeBeat(id, { pocket: 'platform', chops: '__proto__', bass: 'walkup', source: 'brass', breakAt: '24' });
  assert.deepEqual(mixed, { ...local, pocket: 'platform', label: 'Platform break', bass: 'walkup', source: 'brass' });
  assert.deepEqual(makeBeat(id, null), local);
});

test('Newark moves the drum-only break and brings the full beat back', () => {
  const id = 'newark:test';
  const beat = makeBeat(id, { breakAt: 8 });
  const voices = bar => new Set(arrangeBar(id, beat, bar).map(hit => hit.voice));
  assert.deepEqual(voices(0), new Set(['chop', 'scratch']));
  assert.ok(voices(7).has('bass'));
  for (let bar = 8; bar < 12; bar++) assert.deepEqual(voices(bar), new Set(['kick', 'snare', 'hat', 'scratch']));
  assert.ok(voices(12).has('bass') && voices(12).has('chop'));
  assert.deepEqual(voices(NEWARK_BARS - 1), new Set(['chop', 'scratch']));
});

test('pocket, chop and bass choices change the notes played, not just metadata', () => {
  const id = 'newark:test';
  const a = makeBeat(id, { pocket: 'brick', chops: 'sparse', bass: 'anchor' });
  const b = makeBeat(id, { pocket: 'platform', chops: 'stutter', bass: 'answer' });
  const steps = (beat, voice) => arrangeBar(id, beat, 2).filter(h => h.voice === voice).map(h => h.step);
  for (const voice of ['kick', 'chop', 'bass']) assert.notDeepEqual(steps(a, voice), steps(b, voice));
  assert.deepEqual(steps(a, 'snare'), [4, 12]);
  assert.deepEqual(steps(b, 'snare'), [4, 12]);
});
