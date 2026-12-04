const test = require('node:test');
const assert = require('node:assert/strict');
const { compareVersions, shouldReload } = require('../lib/reload');

test('compareVersions compares dotted numbers numerically', () => {
  assert.equal(compareVersions('0.2.10', '0.2.9'), 1);
  assert.equal(compareVersions('0.2.3', '0.2.3'), 0);
  assert.equal(compareVersions('0.2', '0.2.1'), -1);
  assert.equal(compareVersions('1.0.0', '0.9.9'), 1);
});

test('compareVersions treats unparsable input as unordered (null)', () => {
  for (const [a, b] of [['x', '1.0.0'], ['1.0.0', ''], [undefined, '1.0.0'], ['1.0.0', null]]) assert.equal(compareVersions(a, b), null);
});

test('shouldReload only for a newer offered version that has not been tried yet', () => {
  assert.equal(shouldReload('0.2.3', '0.2.4', undefined), true);
  assert.equal(shouldReload('0.2.3', '0.2.3', undefined), false);
  assert.equal(shouldReload('0.2.4', '0.2.3', undefined), false);
  assert.equal(shouldReload('0.2.3', '0.2.4', '0.2.4'), false, 'already tried: never loop');
  assert.equal(shouldReload('0.2.3', 'junk', undefined), false);
});
