import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BONUS_CASH, BASE_POINTS, PHOTO_TAGGERS_POINTS, CRACKER_POINTS,
  isCarVehicle, planArrivalHour, pickHideoutTower, buildEscapeRoute, scoreRewards,
} from '../../js/taggers/plan.js';

test('isCarVehicle accepts cars/SUVs and rejects bikes, horses, skateboards, and on-foot', () => {
  assert.equal(isCarVehicle({ kind: 'sedan' }), true);
  assert.equal(isCarVehicle({ kind: 'suv' }), true);
  assert.equal(isCarVehicle({ kind: 'hotrod' }), true);
  assert.equal(isCarVehicle({ kind: 'bike' }), false);
  assert.equal(isCarVehicle({ kind: 'skateboard' }), false);
  assert.equal(isCarVehicle({ kind: 'horse' }), false);
  assert.equal(isCarVehicle(null), false);
});

test('planArrivalHour schedules taggers between 7:30 PM and 10:00 PM and nudges soon if parked late', () => {
  for (let day = 1; day <= 30; day++) {
    const h = planArrivalHour(day, 19.0);
    assert.ok(h >= 19.5 && h <= 22.0, `day ${day} hour ${h} out of [19.5, 22.0]`);
  }
  const late = planArrivalHour(1, 21.5);
  assert.ok(late > 21.5 && late <= 22.0, `late arrival ${late} should be just after 21.5 and <= 22.0`);
});

test('pickHideoutTower selects the tallest west-facing eastEdge tower and offsets the curb park spot from the door', () => {
  const buildings = [
    { id: 'short', eastEdge: 'wall', x: 1640, z: 500, w: 30, d: 50, floors: 18 },
    { id: 'tallest', eastEdge: 'cover', x: 1640, z: 620, w: 34, d: 54, floors: 44 },
    { id: 'far_north', eastEdge: 'wall', x: 1640, z: -900, w: 30, d: 45, floors: 12 },
  ];
  const h = pickHideoutTower(buildings, { front: 1613.5 });
  assert.equal(h.tower.id, 'tallest');
  assert.equal(h.frontX, 1613.5);
  assert.ok(Math.abs(h.parkZ - h.doorZ) >= 12, 'SUV should park a short walk away from the new door');
});

test('buildEscapeRoute connects Bloopy Labs to Polk St in front of the east-edge hideout tower', () => {
  const grid = {
    avenues: [
      { name: 'Franklin St', x: 1367, w: 16 },
      { name: 'Van Ness Ave', x: 1500, w: 21 },
      { name: 'Polk St', x: 1600, w: 16 },
    ],
    streets: [
      { name: 'Fell St', z: 720, w: 16 },
      { name: 'Market St', z: 1180, w: 26 },
    ],
  };
  const hideout = { frontX: 1613.5, doorZ: 626, parkZ: 641 };
  const pts = buildEscapeRoute({ x: 1485, z: 1245 }, grid, hideout);
  assert.ok(pts.length >= 5, 'route should have multiple street-grid turns');
  assert.deepEqual(pts[0], { x: 1485, z: 1245 });
  const end = pts[pts.length - 1];
  assert.ok(end.x > 1600 && end.x < 1610, `expected final curb x on Polk St, got ${end.x}`);
  assert.equal(end.z, hideout.parkZ);
});

test('scoreRewards awards $1000 bonus plus extra points for tagger photo and Cracker ID', () => {
  const base = scoreRewards({});
  assert.equal(base.cash, BONUS_CASH);
  assert.equal(base.totalPoints, BASE_POINTS);

  const full = scoreRewards({ photoTaggers: true, crackedName: 'Vex Morales' });
  assert.equal(full.cash, BONUS_CASH);
  assert.equal(full.totalPoints, BASE_POINTS + PHOTO_TAGGERS_POINTS + CRACKER_POINTS);
});
