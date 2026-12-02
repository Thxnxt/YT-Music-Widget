const test = require('node:test');
const assert = require('node:assert/strict');
const { nextHoverState, createHoverWatcher } = require('../src/main/hover');

const B = { x: 100, y: 100, width: 540, height: 80 };

test('entering uses exact bounds, top/left inclusive, right/bottom exclusive', () => {
  assert.equal(nextHoverState(false, { x: 100, y: 100 }, B), true);
  assert.equal(nextHoverState(false, { x: 640, y: 100 }, B), false);
  assert.equal(nextHoverState(false, { x: 100, y: 180 }, B), false);
});

test('once hovered, bounds grow by the margin before leaving', () => {
  assert.equal(nextHoverState(true, { x: 643, y: 140 }, B), true);
  assert.equal(nextHoverState(true, { x: 645, y: 140 }, B), false);
});

test('far away is not hovered either way', () => {
  assert.equal(nextHoverState(false, { x: 2000, y: 2000 }, B), false);
  assert.equal(nextHoverState(true, { x: 2000, y: 2000 }, B), false);
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('watcher emits only changes: in then out', async () => {
  let cursor = { x: 0, y: 0 };
  const events = [];
  const w = createHoverWatcher({ getBounds: () => B, getCursor: () => cursor, onChange: (h) => events.push(h), intervalMs: 10 });
  w.start();
  await wait(40);
  assert.deepEqual(events, []);
  cursor = { x: 200, y: 120 };
  await wait(40);
  await wait(30);
  cursor = { x: 0, y: 0 };
  await wait(40);
  w.stop();
  assert.deepEqual(events, [true, false]);
});

test('stop while hovered emits false once, then nothing', async () => {
  const events = [];
  const w = createHoverWatcher({ getBounds: () => B, getCursor: () => ({ x: 200, y: 120 }), onChange: (h) => events.push(h), intervalMs: 10 });
  w.start();
  await wait(40);
  w.stop();
  assert.deepEqual(events, [true, false]);
  await wait(40);
  assert.deepEqual(events, [true, false]);
});
