const test = require('node:test');
const assert = require('node:assert/strict');
const { createDebugLog } = require('../src/main/debug-log');

test('capacity keeps only the last entries in order', () => {
  const log = createDebugLog(3);
  for (let i = 1; i <= 5; i++) log.add('msg', { i });
  assert.deepEqual(log.entries().map((e) => e.data.i), [3, 4, 5]);
});

test('toText has one line per entry: ISO time, kind, JSON data', () => {
  const log = createDebugLog();
  log.add('msg', { a: 1 });
  log.add('clear', {});
  const lines = log.toText().trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^\d{4}-\d\d-\d\dT[\d:.]+Z msg {"a":1}$/);
  assert.match(lines[1], / clear {}$/);
});

test('entries are copies', () => {
  const log = createDebugLog();
  log.add('msg', { a: 1 });
  const e = log.entries();
  e[0].data.a = 99;
  e.push({});
  assert.equal(log.entries().length, 1);
  assert.equal(log.entries()[0].data.a, 1);
});
