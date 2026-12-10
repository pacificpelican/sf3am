import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { querySelector: () => ({ addEventListener() {} }), hidden: false };
const { G } = await import('../../js/core.js');
const { makeSong, kindAt, composeSongs, makeBreak, cityItem, sectionAt, DivisionStreet, KINDS, FORMS } = await import('../../js/music/division.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
const lyrics = {
  verse1: ['Rain on the Blue Line', 'Static in my head', 'Borrowed amp and a borrowed van', 'Sleeping on a borrowed bed'],
  verse2: ['Seattle by the morning', 'Coffee black as tar', 'Every club a basement', 'Every friend a guitar'],
  chorus: ['Turn it up', 'Turn it loud', 'Division Street', 'Ringing through the crowd'],
  bridge: ['Hold on tight', 'Here comes the night'],
};

test('song blueprints are deterministic, keep valid AI choices and give each kind its own shape', () => {
  assert.deepEqual(makeSong('division:x'), makeSong('division:x'));
  const vocal = makeSong('division:v', { kind: 'vocal', form: 'extended', verse: 'dark', chorus: 'anthem', bridge: 'jangle', lead: 'keys', tone: 'fuzz', key: 'F#', bpm: 999, hook: [0, 1, 2, 3, 4, 5, 6, 12], lyrics });
  assert.deepEqual([vocal.form, vocal.verse, vocal.chorus, vocal.bridge, vocal.lead, vocal.tone, vocal.key, vocal.bpm], ['extended', 'dark', 'anthem', 'jangle', 'keys', 'fuzz', 6, 168]);
  assert.deepEqual(vocal.hook, [0, 1, 2, 3, 4, 5, 6, 9]);
  assert.equal(vocal.bars, 80);
  assert.equal(vocal.cues.filter(c => c.part === 'chorus').length, 16, 'every chorus, including the doubled last one, is sung');
  assert.deepEqual(vocal.cues.slice(0, 4).map(c => [c.bar, c.text]), [[4, 'Rain on the Blue Line'], [6, 'Static in my head'], [8, 'Borrowed amp and a borrowed van'], [10, 'Sleeping on a borrowed bed']]);
  assert.equal(vocal.cues.find(c => c.part === 'verse' && c.bar > 20).text, 'Seattle by the morning');
  assert.equal(sectionAt(vocal, 12).name, 'pre');

  const solo = makeSong('division:s', { kind: 'solo', form: 'classic', lead: 'keys', verse: 'nope', chorus: 'garage', bridge: 'garage', lyrics });
  assert.ok(['showcase', 'duel'].includes(solo.form));
  assert.equal(solo.lead, 'guitar');
  assert.ok(solo.sections.some(s => s.name === 'drums') && solo.sections.some(s => s.name === 'solo' && s.bars === 16));
  assert.equal(solo.lyrics, undefined);
  assert.notEqual(solo.bridge, solo.chorus);
  assert.deepEqual(solo.cues, []);

  const fallback = makeSong('division:f', { kind: 'vocal', title: 'Lake Effect', lyrics: { ...lyrics, chorus: ['too', 'few'] } });
  assert.ok(fallback.lyrics.chorus.some(t => t.includes('Lake Effect')), 'invalid AI lyrics fall back to the original bank');
  for (const kind of KINDS) for (let i = 0; i < 20; i++) {
    const s = makeSong(`division:${kind}:${i}`, { kind });
    assert.equal(s.bars, FORMS[s.form].reduce((n, [, b]) => n + b, 0));
    assert.ok(s.bpm >= 132 && s.bpm <= 168 && s.sections.some(x => x.name === 'solo'));
    assert.ok(s.kind !== 'vocal' || s.sections.some(x => x.name === 'bridge'));
  }
});

test('the rotation plays exactly one vocal, one solo-heavy and one lead-line song in every three', () => {
  for (let block = 0; block < 50; block++) {
    assert.deepEqual([0, 1, 2].map(i => kindAt(block * 3 + i)).sort(), [...KINDS].sort());
  }
});

test('AI composes validated songs in the framework and DJ breaks stay AI-only', async () => {
  let prompt;
  const client = {
    available: true, tone: '', parseJSON: JSON.parse,
    chat: async o => { prompt = o; return { text: JSON.stringify({ songs: [
      { title: 'Ashland Avenue', artist: 'The Volts', kind: 'vocal', form: 'classic', key: 'A', bpm: 150, lyrics },
      { title: 'Ride Cymbal Riot', artist: 'Joey Novak Band', kind: 'solo', form: 'duel', tone: 'fuzz' },
      { title: 'Nope', artist: 'Nobody', kind: 'polka' },
      { title: 'Lake Shore Lights', artist: 'Lake Effect', kind: 'instrumental', lead: 'keys' },
    ] }) }; },
  };
  const songs = await composeSongs(client);
  assert.match(prompt.messages[0].content, /exactly one song of each kind/);
  assert.match(prompt.system, /never name real artists/);
  assert.deepEqual(songs.map(s => [s.title, s.kind, s.ai]), [['Ashland Avenue', 'vocal', true], ['Ride Cymbal Riot', 'solo', true], ['Lake Shore Lights', 'instrumental', true]]);
  assert.equal(songs[0].lyrics.chorus[2], 'Division Street');
  assert.equal(songs[2].lead, 'keys');
  assert.deepEqual(await composeSongs({ available: false, chat: () => assert.fail('offline') }), []);

  const item = cityItem({ headlines: [{ title: 'Cable car bell contest moves to Friday' }], alerts: [], posts: [] });
  client.chat = async o => { prompt = o; return { text: JSON.stringify({ lines: [
    { host: 'Duke', text: 'That was Ashland Avenue, and the bridge hit like a Marshall stack falling down stairs.' },
    { host: 'Raven', text: 'You say that about every bridge, Duke. Still, those Rickenbacker chimes were sweet.' },
    { host: 'Duke', text: 'Heard the cable car bell contest got moved because the bells unionized.' },
    { host: 'Raven', text: 'It moved to Friday. Nobody unionized. Here comes Ride Cymbal Riot.' },
  ] }) }; };
  const lines = await makeBreak({ prev: songs[0], next: songs[1], item }, client);
  assert.deepEqual(lines.map(l => l.host), [0, 1, 0, 1]);
  assert.match(prompt.messages[0].content, /Ashland Avenue.*\n.*Ride Cymbal Riot.*\n.*Cable car bell contest/s);
  assert.match(prompt.system, /Seattle/);
  client.chat = async () => ({ text: JSON.stringify({ lines: [{ host: 'Duke', text: 'Too short a break.' }] }) });
  assert.deepEqual(await makeBreak({ prev: songs[0], next: songs[1] }, client), []);
  assert.deepEqual(await makeBreak({ prev: songs[0], next: songs[1] }, { available: false, chat: () => assert.fail('offline') }), []);
});

function station(client, talkEvery = () => 1) {
  G.started = true; G.paused = false; G.state = { flags: {} }; G.mods = {}; G.musicHold = false;
  G.audio = { ready: true, muted: false, ctx: { state: 'running' } };
  const engines = [];
  const makeEngine = () => {
    const e = {
      ctx: G.audio.ctx, song: null, pos: { bar: -1, done: false }, mix: null,
      start() {}, stop() { this.stopped = true; }, setOutsideMix(f, l) { this.mix = l; },
      play(s) { this.song = s; this.pos = { bar: -1, done: false }; }, rest() { this.song = null; },
      position() { return { ...this.pos, section: this.song && this.pos.bar >= 0 ? sectionAt(this.song, this.pos.bar) : null }; },
      level: () => ({ all: 0.3, bass: 0.2 }),
    };
    engines.push(e);
    return e;
  };
  const spoken = [];
  const voices = [{ name: 'A', lang: 'en-US', localService: true }, { name: 'B', lang: 'en-GB', localService: true }];
  const speech = { getVoices: () => voices, speak: u => spoken.push(u), cancel() {} };
  const sources = () => ({ headlines: [{ title: 'Fog delays the ferry' }], alerts: [], posts: [] });
  const p = new DivisionStreet({ speech, Utterance: class { constructor(text) { this.text = text; } }, sources, client, makeEngine, talkEvery });
  return { p, engines, spoken };
}

test('offline Division Street just plays songs, speaking vocal lyrics on their bars', async t => {
  const { p, engines, spoken } = station({ available: false });
  t.after(() => p.stop());
  p.start(); p.update();
  const engine = engines[0];
  assert.equal(engine.mix, 0.2 + 0.28 * 0.8);
  const kinds = [];
  for (let i = 0; i < 6; i++) {
    const song = p.song;
    kinds.push(song.kind);
    p.update();
    assert.equal(engine.song, song);
    if (song.kind === 'vocal') {
      const [first, second] = song.cues;
      engine.pos.bar = first.bar; p.update();
      assert.equal(spoken.at(-1).text, first.text);
      assert.equal(p.snapshot().line.text, first.text);
      G.audio.muted = true;
      const count = spoken.length;
      engine.pos.bar = second.bar; p.update();
      assert.equal(spoken.length, count, 'muted vocals are skipped, not queued');
      G.audio.muted = false;
    }
    engine.pos.done = true; p.update();
    assert.equal(p.phase, 'song', 'no DJ break without AI');
    assert.notEqual(p.song, song);
  }
  assert.deepEqual(kinds.slice(0, 3).sort(), [...KINDS].sort());
  G.mods.club = { api: { engine: {} } }; p.update();
  assert.equal(engine.mix, 0);
  const before = p.song;
  p.skip();
  assert.notEqual(p.song, before);
});

test('with AI, Duke and Raven talk between songs, then the next song starts', async t => {
  const client = {
    available: true, tone: '', parseJSON: JSON.parse,
    chat: async o => o.system.includes('DJ break')
      ? { text: JSON.stringify({ lines: [
        { host: 'Duke', text: 'That song rattled my fillings, and I mean that in a loving way.' },
        { host: 'Raven', text: 'Your fillings rattle when the fridge hums, Duke. Next one is fast.' },
        { host: 'Duke', text: 'Heard the ferry got stuck because the fog filed a complaint.' },
        { host: 'Raven', text: 'Fog delayed the ferry. That is all. Play the record, Duke.' },
      ] }) }
      : null,
  };
  const { p, engines, spoken } = station(client);
  t.after(() => p.stop());
  p.start(); await flush(); p.update();
  const first = p.song, next = p.upcoming;
  assert.ok(p.pendingTalk);
  engines[0].pos.done = true; p.update();
  assert.equal(p.phase, 'talk');
  assert.equal(engines[0].song, null, 'the band rests during the break');
  p.nextAt = 0; p.update();
  assert.match(spoken.at(-1).text, /rattled my fillings/);
  const duke = spoken.at(-1);
  duke.onend(); p.nextAt = 0; p.update();
  assert.notEqual(spoken.at(-1).pitch, duke.pitch);
  assert.equal(p.snapshot().host, 'Raven Ortiz');
  while (p.phase === 'talk') { p.utterance?.onend(); p.nextAt = 0; p.update(); }
  assert.equal(p.song, next);
  assert.notEqual(p.song, first);
  await flush();
  assert.ok(p.pendingTalk, 'the next break is prepared during the next song');
  p.skip();
  assert.equal(p.phase, 'song');
  assert.equal(p.pendingTalk, null, 'skipping discards the stale break');
});
