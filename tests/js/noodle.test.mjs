import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const noopEl = { addEventListener() {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } };
globalThis.document = { querySelector: () => noopEl, getElementById: () => noopEl };
const { BASE_DISHES, WEEKLY_INTERVAL, MAX_WEEKLY, rotateWeeklyMenu, fallbackDishForWeek } = await import('../../js/noodle.js');

test('King of Snake has 4 permanent house dishes and rotates a new weekly special every 7 days', () => {
  assert.equal(BASE_DISHES.length, 4);
  const st = { lastDay: 1, week: 0, specials: [] };

  // Day 1 initializes Week 1 special
  assert.equal(rotateWeeklyMenu(st, 1, fallbackDishForWeek), true);
  assert.equal(st.week, 1);
  assert.equal(st.specials.length, 1);

  // Days 2..7 do not rotate yet
  assert.equal(rotateWeeklyMenu(st, 7, fallbackDishForWeek), false);
  assert.equal(st.specials.length, 1);

  // Day 8 (after 7 days) adds Week 2 special at the top
  assert.equal(rotateWeeklyMenu(st, 1 + WEEKLY_INTERVAL, fallbackDishForWeek), true);
  assert.equal(st.week, 2);
  assert.equal(st.specials.length, 2);
  assert.equal(st.specials[0].week, 2);
  assert.notEqual(st.specials[0].name, st.specials[1].name);

  // Long time jump keeps work bounded to MAX_WEEKLY surviving specials
  assert.equal(rotateWeeklyMenu(st, 1 + WEEKLY_INTERVAL * 10, fallbackDishForWeek), true);
  assert.equal(st.week, 11);
  assert.equal(st.specials.length, MAX_WEEKLY);
  assert.equal(st.specials[0].week, 11);
});
