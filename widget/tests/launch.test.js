const test = require('node:test');
const assert = require('node:assert/strict');
const { shouldOpenSettings, appArgs } = require('../src/main/launch');

test('shouldOpenSettings: opens on a manual start, stays hidden for autostart, after an update, and in mock', () => {
  assert.equal(shouldOpenSettings({ argv: [] }), true);
  assert.equal(shouldOpenSettings({ argv: ['--autostart'] }), false);
  assert.equal(shouldOpenSettings({ argv: ['--updated'] }), false);
  assert.equal(shouldOpenSettings({ argv: ['--hidden'] }), false);
  assert.equal(shouldOpenSettings({ argv: [], skipOnce: true }), false);
  assert.equal(shouldOpenSettings({ argv: [], mock: true }), false);
});

test('appArgs keeps the first real argument of an installed app (the autostart flag)', () => {
  assert.deepEqual(appArgs(['C:\\App\\YT Music Widget.exe', '--autostart'], false), ['--autostart']);
  assert.deepEqual(appArgs(['electron', '.', '--mock'], true), ['--mock']);
  assert.equal(shouldOpenSettings({ argv: appArgs(['x.exe', '--autostart'], false) }), false);
});
