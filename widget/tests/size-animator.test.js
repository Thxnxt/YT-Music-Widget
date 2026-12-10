const test = require('node:test');
const assert = require('node:assert/strict');
const { createSizeAnimator } = require('../src/main/size-animator');

function rig() {
  let t = 0;
  let tick = null;
  const frames = [];
  const a = createSizeAnimator({
    apply: (s) => frames.push(s),
    now: () => t,
    setIntervalFn: (f) => ((tick = f), 1),
    clearIntervalFn: () => { tick = null; },
  });
  return { a, frames, advance: (ms) => { t += ms; if (tick) tick(); }, running: () => tick !== null };
}

test('snapTo applies the scale at once and animateTo with nothing before it does the same', () => {
  const r = rig();
  r.a.animateTo(1);
  assert.deepEqual(r.frames, [1]);
  assert.equal(r.running(), false);
});

test('animateTo passes through in-between sizes, never overshoots, and ends exactly on the target', () => {
  const r = rig();
  r.a.snapTo(1);
  r.a.animateTo(1.5);
  for (let i = 0; i < 12; i++) r.advance(16);
  const moves = r.frames.slice(1);
  assert.ok(moves.length >= 3, 'several frames, not one jump');
  assert.ok(moves.every((s) => s > 1 && s <= 1.5));
  assert.deepEqual(moves, [...moves].sort((x, y) => x - y), 'grows steadily');
  assert.equal(r.frames.at(-1), 1.5);
  assert.equal(r.running(), false, 'timer stops when it arrives');
});

test('a new target mid-flight continues from the current size, not from the old start', () => {
  const r = rig();
  r.a.snapTo(1);
  r.a.animateTo(1.5);
  r.advance(70);
  const mid = r.a.current();
  assert.ok(mid > 1 && mid < 1.5);
  r.a.animateTo(0.7);
  r.advance(16);
  assert.ok(r.a.current() < mid && r.a.current() > 0.7);
  for (let i = 0; i < 12; i++) r.advance(16);
  assert.equal(r.a.current(), 0.7);
});
