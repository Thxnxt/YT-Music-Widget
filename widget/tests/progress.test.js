const test = require('node:test');
const assert = require('node:assert/strict');
const { formatTime, interpolate, progressFraction } = require('../src/renderer/progress');

test('formatTime formats minutes and seconds', () => {
  assert.equal(formatTime(12), '00:12');
  assert.equal(formatTime(273), '04:33');
});

test('formatTime shows hours when needed', () => {
  assert.equal(formatTime(3725), '1:02:05');
});

test('formatTime guards NaN, negative and Infinity', () => {
  assert.equal(formatTime(NaN), '00:00');
  assert.equal(formatTime(-3), '00:00');
  assert.equal(formatTime(Infinity), '00:00');
});

test('interpolate advances while playing', () => {
  assert.equal(interpolate({ position: 12, duration: 273, playing: true, receivedAt: 1000 }, 3500), 14.5);
});

test('interpolate holds position while paused', () => {
  assert.equal(interpolate({ position: 12, duration: 273, playing: false, receivedAt: 1000 }, 3500), 12);
});

test('interpolate clamps to duration', () => {
  assert.equal(interpolate({ position: 12, duration: 273, playing: true, receivedAt: 1000 }, 1000000), 273);
});

test('interpolate does not clamp when duration is unknown (0)', () => {
  assert.equal(interpolate({ position: 12, duration: 0, playing: true, receivedAt: 1000 }, 3000), 14);
});

test('progressFraction is a 0..1 ratio', () => {
  assert.equal(progressFraction(136.5, 273), 0.5);
  assert.equal(progressFraction(300, 273), 1);
});

test('progressFraction guards zero, NaN duration and negative elapsed', () => {
  assert.equal(progressFraction(5, 0), 0);
  assert.equal(progressFraction(5, NaN), 0);
  assert.equal(progressFraction(-1, 273), 0);
});
