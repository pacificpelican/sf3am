import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const { G } = await import('../../js/core.js');
const { buildRoute, sampleRoute, speedProfile, wrapIdx } = await import('../../js/races/route.js');
const { reconcileRaceUnlocks, raceReward } = await import('../../js/races/progress.js');
const { newestSave } = await import('../../js/storage.js');

G.world = {
  groundAt: (x, z) => x / 10 + z / 20,
  collide: (x, z) => ({ x, z }),
  isWater: () => false,
};

test('buildRoute produces a uniformly sampled open route', () => {
  const route = buildRoute({ route: { mode: 'waypoints', waypoints: [[0, 0], [20, 0], [40, 0]] } });

  assert.ok(route);
  assert.equal(route.closed, false);
  assert.ok(route.len > 39.9);
  assert.ok(route.step <= 4);
  assert.equal(route.n, route.X.length);
  assert.ok(Math.abs(route.X[0]) < 0.01);
  assert.ok(Math.abs(route.X.at(-1) - 40) < 0.01);
});

test('sampleRoute interpolates and extrapolates at open ends', () => {
  const route = buildRoute({ route: { mode: 'waypoints', waypoints: [[0, 0], [40, 0]] } });
  const middle = sampleRoute(route, route.step * 2.5, {});
  const before = sampleRoute(route, -3, {});
  const after = sampleRoute(route, route.len + 3, {});

  assert.ok(Math.abs(middle.x - route.step * 2.5) < 0.01);
  assert.ok(Math.abs(middle.tx - 1) < 0.01);
  assert.ok(Math.abs(before.x + 3) < 0.01);
  assert.ok(Math.abs(after.x - 43) < 0.01);
});

test('closed routes wrap indices and positions', () => {
  const route = buildRoute({
    closed: true,
    route: { mode: 'ellipse', cx: 0, cz: 0, rx: 20, rz: 10 },
  });

  assert.ok(route);
  assert.equal(wrapIdx(route, -1), route.n - 1);
  assert.deepEqual(
    sampleRoute(route, 0, {}),
    sampleRoute(route, route.len, {}),
  );
});

test('speedProfile stays within configured limits', () => {
  const route = buildRoute({
    closed: true,
    route: { mode: 'ellipse', cx: 0, cz: 0, rx: 40, rz: 20 },
  });
  const speeds = speedProfile(route, { vmax: 18, vmin: 7 });

  assert.ok(speeds.every(value => Number.isFinite(value) && value >= 7 && value <= 18));
});

test('race records restore the corresponding rental unlocks', () => {
  const flags = { races: { done: { marina_sprint: 1 }, won: {} } };
  reconcileRaceUnlocks(flags);
  assert.equal(flags.races_firstRaceDone, true);
  assert.notEqual(flags.races_firstHorseRaceDone, true);

  flags.races.done.polo_derby = 1;
  reconcileRaceUnlocks(flags);
  assert.equal(flags.races_firstHorseRaceDone, true);
});

test('first race win pays full reward and repeat wins pay forty percent', () => {
  const def = { reward: { money: 400, points: 70 } };
  assert.deepEqual(raceReward(def), { money: 400, points: 70 });
  assert.deepEqual(raceReward(def, 1), { money: 160, points: 28 });
});

test('newer browser saves win over stale server saves', () => {
  const server = { savedAt: 100, player: { money: 250 } };
  const local = { savedAt: 200, player: { money: 650 } };
  assert.equal(newestSave(server, local), local);
  assert.equal(newestSave(local, server), local);
});
