const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTrayTemplate, shorten } = require('../src/main/tray-menu');

const DEFAULTS = { visible: true, discord: false };

function build(over = {}) {
  const calls = [];
  const rec = (name) => (...a) => calls.push([name, ...a]);
  const handlers = {
    openSettings: rec('openSettings'), setVisible: rec('setVisible'), setDiscord: rec('setDiscord'),
    checkUpdates: rec('checkUpdates'), restartToUpdate: rec('restartToUpdate'), quit: rec('quit'),
  };
  const t = buildTrayTemplate({ settings: { ...DEFAULTS, ...(over.settings || {}) }, version: '0.5.0', handlers, update: over.update, status: over.status, discordStatus: over.discordStatus });
  return { t, calls, labels: t.map((i) => (i.type === 'separator' ? '---' : i.label)) };
}
const find = (t, label) => t.find((i) => i.label === label);

test('slim tray: settings first, then the quick toggles, version and quit', () => {
  const { labels } = build({ status: 'Extension: connected', discordStatus: 'Discord: showing your song' });
  assert.deepEqual(labels, [
    'Open settings', '---', 'Show widget', 'Discord status (show what I am playing)', 'Discord: showing your song',
    '---', 'Version 0.5.0', 'Extension: connected', '---', 'Quit',
  ]);
});

test('Open settings, Show widget, Discord and Quit call their handlers', () => {
  const { t, calls } = build({ settings: { visible: false, discord: true } });
  assert.equal(find(t, 'Show widget').checked, false);
  assert.equal(find(t, 'Discord status (show what I am playing)').checked, true);
  find(t, 'Open settings').click();
  find(t, 'Show widget').click({ checked: true });
  find(t, 'Discord status (show what I am playing)').click({ checked: false });
  find(t, 'Quit').click();
  assert.deepEqual(calls, [['openSettings'], ['setVisible', true], ['setDiscord', false], ['quit']]);
});

test('status lines are disabled and absent when not given', () => {
  const { t } = build({ status: 'Extension: not connected', discordStatus: 'Discord: ready' });
  assert.equal(find(t, 'Extension: not connected').enabled, false);
  assert.equal(find(t, 'Discord: ready').enabled, false);
  const labels = build().labels.map(String);
  assert.ok(!labels.some((l) => l.startsWith('Extension:') || l.startsWith('Discord:')));
});

test('old settings items moved into the window are gone from the tray', () => {
  const labels = build().labels;
  for (const gone of ['Corner', 'Size', 'Opacity when hovered', 'Start with Windows', 'Copy pairing token', 'Save debug log', 'Open extension folder']) {
    assert.ok(!labels.includes(gone), gone);
  }
});

test('update items per status', () => {
  const idle = build({ update: { status: 'idle' } });
  find(idle.t, 'Check for updates').click();
  assert.deepEqual(idle.calls, [['checkUpdates']]);
  for (const [status, label] of [['checking', 'Checking for updates…'], ['downloading', 'Downloading update…'], ['unsupported', 'Updates unavailable (dev build)']]) {
    const it = find(build({ update: { status } }).t, label);
    assert.ok(it, label);
    assert.equal(it.enabled, false);
  }
  const ready = build({ update: { status: 'ready', version: '0.6.0' } });
  find(ready.t, 'Restart to update (v0.6.0)').click();
  assert.deepEqual(ready.calls, [['restartToUpdate']]);
  const err = build({ update: { status: 'error', error: 'offline' } });
  assert.equal(find(err.t, 'Update failed: offline').enabled, false);
});

test('a very long update error is shortened', () => {
  const label = build({ update: { status: 'error', error: 'x'.repeat(500) } }).labels.find((l) => String(l).startsWith('Update failed: '));
  assert.ok(label.length <= 'Update failed: '.length + 60);
  assert.ok(label.endsWith('…'));
  assert.equal(shorten('a\n\n b   c'), 'a b c');
  assert.equal(shorten(undefined), '');
});
