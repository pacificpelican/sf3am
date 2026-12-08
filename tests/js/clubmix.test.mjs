import test from 'node:test';
import assert from 'node:assert/strict';
import { CLUBMIX_ARC_NAMES, makeClubMix, timbreAt, stepClubMix, clubMixPrompt } from '../../js/music/clubmix.js';

const LAPRIDE = { id: 'lapride', name: 'LA Pride', genre: 'House', engine: 'house', bpm: [120, 126], len: 48, blurb: 'Sunny house' };
const BRUXELLES = { id: 'bruxelles', name: 'Bruxelles Central', genre: 'Trance', engine: 'trance', bpm: [134, 140], len: 56, blurb: 'Night-train trance' };

test('makeClubMix locally generates diverse arcs, key modulations, tempo shifts, and crossovers', () => {
  const arcs = new Set(), actions = new Set();
  let crossovers = 0;
  for (let i = 0; i < 40; i++) {
    const ch = i % 2 === 0 ? LAPRIDE : BRUXELLES;
    const mix = makeClubMix(`${ch.id}:seed-${i}`, ch, { key: 9, bpm: ch.bpm[0] + 2, timbre: 0.5 });
    arcs.add(mix.arc);
    assert.equal(mix.len, ch.len);
    for (const c of mix.cues) {
      actions.add(c.action);
      assert.ok(c.bar >= 1 && c.bar < ch.len - 1, `cue bar ${c.bar} out of range`);
      if (c.action === 'style' && c.value !== ch.engine) crossovers++;
    }
  }
  for (const a of CLUBMIX_ARC_NAMES) assert.ok(arcs.has(a), `missing arc ${a}`);
  for (const act of ['drop', 'earlyDrop', 'key', 'timbre', 'bpm', 'style']) assert.ok(actions.has(act), `missing action ${act}`);
  assert.ok(crossovers > 0, 'expected occasional house<->trance crossover sections');
});

test('makeClubMix parses AI cue choreography and sanitizes invalid entries', () => {
  const aiMix = {
    arc: 'peakHour',
    cues: [
      { bar: 8, action: 'timbre', value: 0.15 },
      { bar: 14, action: 'drop' },
      { bar: 16, action: 'earlyDrop' },
      { bar: 20, action: 'key', value: '+5' },
      { bar: 24, action: 'style', value: 'trance' },
      { bar: 28, action: 'bpm', value: 190 }, // clamped to channel hi + 6 = 132
      { bar: 32, action: 'key', value: 'D' },
      { bar: 36, action: 'style', value: 'house' },
      { bar: 0, action: 'drop' },             // ignored: bar < 1
      { bar: 10, action: 'bogus', value: 1 }, // ignored: unknown action
      { bar: 12, action: 'style', value: 'polka' }, // ignored: invalid style
    ],
  };
  const mix = makeClubMix('lapride:ai:1', LAPRIDE, { key: 9, bpm: 124, timbre: 0.5 }, aiMix);
  assert.equal(mix.ai, true);
  assert.equal(mix.arc, 'peakHour');
  assert.equal(mix.label, 'peak hour · crossover');
  assert.equal(mix.cues.length, 8);
  assert.deepEqual(mix.cues.find(c => c.bar === 20), { bar: 20, action: 'key', value: 2 }); // A(9) + 5 = D(2)
  assert.deepEqual(mix.cues.find(c => c.bar === 28), { bar: 28, action: 'bpm', value: 132 });
  assert.deepEqual(mix.cues.find(c => c.bar === 32), { bar: 32, action: 'key', value: 2 });
});

test('stepClubMix drives DJEngine public methods bar-by-bar without double-firing cues', () => {
  const calls = [];
  const engine = {
    phase: 'groove',
    phaseBar: 0,
    setKey(k, now) { calls.push(['key', k, now]); },
    setBpm(b) { calls.push(['bpm', b]); },
    setTimbre(t) { calls.push(['timbre', t]); },
    setStyle(s, now) { calls.push(['style', s, now]); },
    triggerDrop() {
      calls.push(['drop', this.phase]);
      this.phase = this.phase === 'groove' ? 'build' : 'drop';
    },
  };
  const mix = makeClubMix('bruxelles:ai:1', BRUXELLES, { key: 9, bpm: 137, timbre: 0.5 }, {
    arc: 'filterSweep',
    cues: [
      { bar: 4, action: 'key', value: '+7' },
      { bar: 8, action: 'drop' },
      { bar: 10, action: 'earlyDrop' },
      { bar: 14, action: 'style', value: 'house' },
      { bar: 18, action: 'bpm', value: 142 },
    ],
  });
  const state = { fired: new Set(), overrideTimbre: null };
  for (let rb = 0; rb <= 20; rb++) stepClubMix(engine, mix, rb, state);
  // Repeating bar 20 must not double-fire any cue
  stepClubMix(engine, mix, 20, state);

  assert.deepEqual(calls.filter(c => c[0] === 'key'), [['key', 4, false]]);
  assert.deepEqual(calls.filter(c => c[0] === 'drop'), [['drop', 'groove'], ['drop', 'build']]);
  assert.deepEqual(calls.filter(c => c[0] === 'style'), [['style', 'house', false]]);
  assert.deepEqual(calls.filter(c => c[0] === 'bpm'), [['bpm', 142]]);

  const timbres = calls.filter(c => c[0] === 'timbre').map(c => c[1]);
  assert.ok(new Set(timbres).size > 5, 'expected continuous timbre variation across bars');
  assert.ok(timbreAt(mix, 8, 'drop', 0) > timbreAt(mix, 8, 'groove', 0));
});

test('clubMixPrompt describes the live DJ deck actions for LA Pride and Bruxelles Central', () => {
  const p = clubMixPrompt(LAPRIDE);
  assert.match(p, /LA Pride/);
  assert.match(p, /earlyDrop/);
  assert.match(p, /trance/);
});
