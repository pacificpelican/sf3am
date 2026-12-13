import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const { followCrossSlope, followSandJump } = await import('../../js/entities/vehicle-ground.js');

function car(heading = 0, pitch = 0) {
  return {
    kind: 'sedan', heading, def: { wheelR: 0.33 },
    obj: { position: { x: 10, z: 20 }, rotation: { x: pitch, z: 0 }, userData: { dims: { w: 1.85 } } },
  };
}

test('cross-slope follows the road in either direction, including combined uphill grades', () => {
  const a = 0.2, b = 0.3;
  const world = { groundAt: (x, z) => a * x + b * z };
  for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const forwardSlope = a * Math.sin(heading) + b * Math.cos(heading);
    const sideSlope = a * Math.cos(heading) - b * Math.sin(heading);
    const v = car(heading, -Math.atan(forwardSlope));
    const height = followCrossSlope(v, world, 8, 10);
    const expected = Math.atan(sideSlope * Math.cos(v.obj.rotation.x));
    assert.ok(Math.abs(v.obj.rotation.z - expected) < 1e-10);
    assert.ok(height > 8, 'rolling should compensate for the lowered wheel centres');
    assert.ok(height < 8.03, 'ordinary cross-slopes should not visibly lift the car');
  }
});

test('roll eases over curbs, is bounded on steep edges, and returns to level', () => {
  const v = car();
  let samples = 0;
  const world = { groundAt: x => { samples++; return x > 10 ? 5 : 0; } };
  followCrossSlope(v, world, 2.5, 1 / 60);
  assert.equal(samples, 2);
  assert.ok(v.obj.rotation.z > 0 && v.obj.rotation.z < 0.1);
  for (let i = 0; i < 120; i++) followCrossSlope(v, world, 2.5, 1 / 60);
  assert.ok(v.obj.rotation.z <= 0.45);
  assert.ok(v.obj.rotation.z > 0.449);
  for (let i = 0; i < 120; i++) followCrossSlope(v, { groundAt: () => 0 }, 0, 1 / 60);
  assert.ok(Math.abs(v.obj.rotation.z) < 1e-8);
});

test('cross-slope height supports curved ground without lowering the existing longitudinal height', () => {
  const v = car();
  const world = { groundAt: x => (x - 10) ** 2 };
  assert.ok(followCrossSlope(v, world, 0, 1) > 0.6);
  assert.equal(v.obj.rotation.z, 0);
  assert.equal(followCrossSlope(v, world, 3, 1), 3);
});

test('horses, two-wheelers, skateboards and streetcars keep their existing alignment', () => {
  for (const kind of ['horse', 'bike', 'scooter', 'skateboard', 'streetcar']) {
    const v = car(); v.kind = kind;
    assert.equal(followCrossSlope(v, { groundAt: () => assert.fail('unexpected terrain sample') }, 4, 1), 4);
    assert.equal(v.obj.rotation.z, 0);
  }
});

test('sand crest launches preserve ascent velocity and land back on the ground', () => {
  const v = car(); v.speed = 24;
  const world = { sandPileAt: x => x <= 0 };
  v.obj.position.x = -1; v.obj.position.y = 60;
  v.sandOnPile = true; v.sandGround = 60; v.sandVy = 8;
  assert.equal(followSandJump(v, world, 58, 1 / 60), true);
  assert.ok(v.obj.position.y > 60, 'the jump must rise, not just ease down the cliff');
  v.obj.position.x = 10;
  for (let i = 0; i < 600 && v.sandAirborne; i++) followSandJump(v, world, 5, 1 / 60);
  assert.equal(v.sandAirborne, false);
  assert.equal(v.obj.position.y, 5);
});

test('ordinary terrain and slow sand descents retain ground-following behavior', () => {
  for (const [onPile, speed] of [[false, 24], [true, 2]]) {
    const v = car(); v.speed = speed; v.obj.position.y = 10;
    v.sandOnPile = onPile; v.sandGround = 10; v.sandVy = 8;
    assert.equal(followSandJump(v, { sandPileAt: () => onPile }, 5, 1 / 60), false);
    assert.ok(v.obj.position.y > 5 && v.obj.position.y < 10);
  }
});

test('smooth sand hills do not launch fast buses on a descent', () => {
  const v = car(); v.kind = 'bus'; v.speed = 24; v.obj.position.y = 10;
  const world = { sandPileAt: () => ({ profile: 'smooth' }) };
  followSandJump(v, world, 11, 1 / 60);
  assert.equal(v.sandOnPile, false);
  assert.equal(followSandJump(v, world, 5, 1 / 60), false);
  assert.ok(v.obj.position.y > 5 && v.obj.position.y < 11);
});

test('a small jump crest launches before eased height tracking loses ascent velocity', () => {
  const v = car(); v.speed = 18; v.obj.position.y = 10.9;
  v.sandOnPile = true; v.sandGround = 11; v.sandVy = 2;
  assert.equal(followSandJump(v, { sandPileAt: () => ({}) }, 10.98, 1 / 60), true);
  assert.ok(v.obj.position.y > 11);
});
