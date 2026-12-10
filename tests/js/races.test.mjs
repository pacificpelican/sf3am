import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const { G } = await import('../../js/core.js');
const { buildRoute, sampleRoute, speedProfile, wrapIdx } = await import('../../js/races/route.js');
const { acceptRaceChallenge, reconcileRaceUnlocks, raceReward } = await import('../../js/races/progress.js');
const { HIGH_SPEED, canSteer, slopeAccel, stepBalance } = await import('../../js/skateboard/physics.js');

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
  assert.deepEqual(sampleRoute(route, -route.step, {}), sampleRoute(route, route.len - route.step, {}));
});

test('buildRoute rejects a route too short to race', () => {
  assert.equal(buildRoute({ route: { mode: 'waypoints', waypoints: [[0, 0], [10, 0]] } }), null);
});

test('speedProfile stays within configured limits', () => {
  const route = buildRoute({
    closed: true,
    route: { mode: 'ellipse', cx: 0, cz: 0, rx: 40, rz: 20 },
  });
  const speeds = speedProfile(route, { vmax: 18, vmin: 7 });

  assert.ok(speeds.every(value => Number.isFinite(value) && value >= 7 && value <= 18));
});

test('speedProfile starts braking before a sharp bend just past the lap line', () => {
  const curvature = Array(30).fill(0);
  curvature[0] = 1;
  const speeds = speedProfile({ closed: true, n: curvature.length, step: 4, K: curvature },
    { vmax: 18, vmin: 5, aLat: 9, decel: 3 });

  assert.equal(speeds[10], 18, 'the long straight is still at full speed');
  assert.ok(speeds[28] > speeds[29] && speeds[29] > speeds[0]);
  assert.ok(speeds[29] ** 2 - speeds[0] ** 2 <= 24.001, 'braking distance spans the lap line');
});

test('race records restore the corresponding rental unlocks', () => {
  const flags = { races: { done: { marina_sprint: 1 }, won: {} } };
  reconcileRaceUnlocks(flags);
  assert.equal(flags.races_firstRaceDone, true);
  assert.equal(flags.races_dexAccepted, true);
  assert.equal(flags.races_hotRodUnlocked, true);
  assert.notEqual(flags.races_firstHorseRaceDone, true);

  flags.races.done.polo_derby = 1;
  reconcileRaceUnlocks(flags);
  assert.equal(flags.races_firstHorseRaceDone, true);
});

test('only accepting Dex unlocks the Hot Rod in v6, without awarding a race result', () => {
  const flags = { story: { goalsVersion: 6 }, races: { done: { polo_derby: 1 } } };
  acceptRaceChallenge(flags, 'polo_derby');
  reconcileRaceUnlocks(flags);
  assert.ok(!flags.races_hotRodUnlocked && !flags.races_dexAccepted);
  acceptRaceChallenge(flags, 'marina_sprint');
  assert.equal(flags.races_hotRodUnlocked, true);
  assert.equal(flags.races_dexAccepted, true);
  assert.deepEqual(flags.races, { done: { polo_derby: 1 } });
  const firstTimer = {};
  acceptRaceChallenge(firstTimer, 'marina_sprint');
  assert.ok(!firstTimer.races_firstRaceDone);
});

test('first race win pays full reward and repeat wins pay forty percent', () => {
  const def = { reward: { money: 400, points: 70 } };
  assert.deepEqual(raceReward(def), { money: 400, points: 70 });
  assert.deepEqual(raceReward(def, 1), { money: 160, points: 28 });
});

test('older save files with only win records still unlock the polo horse', () => {
  const flags = { races: { won: { polo_derby: 1 } } };
  reconcileRaceUnlocks(flags);
  assert.equal(flags.races_firstRaceDone, true);
  assert.equal(flags.races_firstHorseRaceDone, true);
  assert.equal(flags.races_hotRodUnlocked, true);
  assert.ok(!flags.races_dexAccepted);
});

test('skateboard downhill slope accelerates and uphill slope resists', () => {
  assert.ok(slopeAccel(0, 2) > 0);
  assert.ok(slopeAccel(2, 0) < 0);
  assert.equal(slopeAccel(1, 1), 0);
});

test('skateboard steering locks at excessive speed and resumes after braking', () => {
  assert.equal(canSteer(HIGH_SPEED - 0.1), true);
  assert.equal(canSteer(HIGH_SPEED), false);
  assert.equal(canSteer(HIGH_SPEED + 3), false);
});

test('skateboard balance follows corrective steering and remains bounded', () => {
  assert.ok(stepBalance(0, 0.5, 0, 0.2) > 0);
  assert.ok(stepBalance(0.1, -0.5, 0, 0.2) < 0.1);
  assert.equal(stepBalance(1.3, 1, 1, 1), 1.35);
});
