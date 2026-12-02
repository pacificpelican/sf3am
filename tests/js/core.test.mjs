import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const core = await import('../../js/core.js');

test('math helpers clamp, interpolate, and wrap angles', () => {
  assert.equal(core.clamp(8, 2, 6), 6);
  assert.equal(core.lerp(10, 20, 0.25), 12.5);
  assert.equal(core.smoothstep(0, 10, 5), 0.5);
  assert.ok(Math.abs(core.angDiff(Math.PI - 0.1, -Math.PI + 0.1) - 0.2) < 1e-12);
});

test('RNG is reproducible and keeps values in bounds', () => {
  const a = new core.RNG('test-seed');
  const b = new core.RNG('test-seed');
  const values = Array.from({ length: 20 }, () => [a.next(), a.int(2, 5)]);

  for (const [value, whole] of values) {
    assert.ok(value >= 0 && value < 1);
    assert.ok(whole >= 2 && whole <= 5);
  }
  assert.deepEqual(values, Array.from({ length: 20 }, () => [b.next(), b.int(2, 5)]));
});

test('display helpers format text and times', () => {
  assert.equal(core.clockStr(0), '12:00 AM');
  assert.equal(core.clockStr(12.5), '12:30 PM');
  assert.equal(core.clockStr(23.999), '11:59 PM');
  assert.equal(core.esc('<b title="x">Tom & Sue</b>'), '&lt;b title=&quot;x&quot;&gt;Tom &amp; Sue&lt;/b&gt;');
  assert.equal(core.fileStamp(new Date(2026, 0, 2, 3, 4, 5)), '2026-01-02_03-04-05');
});

test('event bus delivers events and isolates listener failures', () => {
  const event = `test:${Date.now()}`;
  const seen = [];
  const originalError = console.error;
  console.error = () => {};
  try {
    core.bus.on(event, () => { throw new Error('listener failure'); });
    core.bus.on(event, value => seen.push(value));
    core.bus.emit(event, 42);
  } finally {
    console.error = originalError;
  }
  assert.deepEqual(seen, [42]);
});
