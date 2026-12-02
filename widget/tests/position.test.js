const test = require('node:test');
const assert = require('node:assert/strict');
const { computeBounds } = require('../src/main/position');

const WA = { x: 0, y: 0, width: 1920, height: 1040 };
const SIZE = { width: 540, height: 80 };

test('four corners with default 24 px margin', () => {
  assert.deepEqual(computeBounds('top-left', WA, SIZE), { x: 24, y: 24, width: 540, height: 80 });
  assert.deepEqual(computeBounds('top-right', WA, SIZE), { x: 1356, y: 24, width: 540, height: 80 });
  assert.deepEqual(computeBounds('bottom-left', WA, SIZE), { x: 24, y: 936, width: 540, height: 80 });
  assert.deepEqual(computeBounds('bottom-right', WA, SIZE), { x: 1356, y: 936, width: 540, height: 80 });
});

test('work area offset (taskbar on the left) shifts bottom-left', () => {
  const wa = { x: 48, y: 0, width: 1872, height: 1040 };
  assert.equal(computeBounds('bottom-left', wa, SIZE).x, 72);
});

test('returned width and height equal the requested size', () => {
  const b = computeBounds('top-left', WA, { width: 300, height: 50 });
  assert.equal(b.width, 300);
  assert.equal(b.height, 50);
});

test('custom margin is honored', () => {
  assert.deepEqual(computeBounds('top-left', WA, SIZE, 10), { x: 10, y: 10, width: 540, height: 80 });
});
