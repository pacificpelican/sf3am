import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { querySelector: () => ({ addEventListener() {} }) };
const { salaryChecksDue } = await import('../../js/apps/salesdesk.js');

test('Bloopy salary is paid once per completed seven-day interval', () => {
  assert.equal(salaryChecksDue(8, 7), 0);
  assert.equal(salaryChecksDue(8, 8), 1);
  assert.equal(salaryChecksDue(8, 14), 1);
  assert.equal(salaryChecksDue(8, 15), 2);
  assert.equal(salaryChecksDue(8, 22), 3);
});

test('Bloopy salary safely catches up only whole completed intervals', () => {
  assert.equal(salaryChecksDue(20, 41, 7), 4);
  assert.equal(salaryChecksDue(undefined, 41, 7), 0);
  assert.equal(salaryChecksDue(20, 41, 0), 4);
});
