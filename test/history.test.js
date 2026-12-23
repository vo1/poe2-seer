'use strict';
const test = require('node:test');
const assert = require('node:assert');
const h = require('../src/history');

const rates = { exalted: 1, divine: 290, chaos: 15 };
const L = (amount, currency) => ({ price: { amount, currency } });

test('summarize converts currencies and picks min/median', () => {
  const s = h.summarize([L(1, 'chaos'), L(5, 'exalted'), L(1, 'divine'), L(20, 'exalted'), { price: null }], rates);
  assert.deepEqual(s.min, { amount: 5, currency: 'exalted' });
  assert.equal(s.minEx, 5);
  assert.equal(s.medianEx, 20); // sorted: 5, 15, 20, 290
});

test('summarize without rates falls back to listing order', () => {
  const s = h.summarize([L(3, 'regal'), L(4, 'regal')], rates);
  assert.equal(s.minEx, null);
  assert.deepEqual(s.min, { amount: 3, currency: 'regal' });
});

test('upsert replaces the same item and sorted ranks by value', () => {
  let list = [];
  list = h.upsert(list, { key: 'a', medianEx: 10, at: 1 });
  list = h.upsert(list, { key: 'b', medianEx: 300, at: 2 });
  list = h.upsert(list, { key: 'c', medianEx: null, minEx: null, at: 3 });
  list = h.upsert(list, { key: 'a', medianEx: 50, at: 4 });
  assert.equal(list.length, 3);
  assert.deepEqual(h.sorted(list).map(e => e.key), ['b', 'a', 'c']);
});
