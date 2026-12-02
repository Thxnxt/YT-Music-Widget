const test = require('node:test');
const assert = require('node:assert/strict');
const { nextDelay } = require('../lib/backoff');

test('delay doubles from 1 s and is capped at 15 s', () => {
  assert.equal(nextDelay(0), 1000);
  assert.equal(nextDelay(1), 2000);
  assert.equal(nextDelay(2), 4000);
  assert.equal(nextDelay(5), 15000);
  assert.equal(nextDelay(10), 15000);
});

test('very large attempt numbers stay capped', () => {
  assert.equal(nextDelay(1000), 15000);
});
