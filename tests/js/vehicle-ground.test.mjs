import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const { followCrossSlope } = await import('../../js/entities/vehicle-ground.js');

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
