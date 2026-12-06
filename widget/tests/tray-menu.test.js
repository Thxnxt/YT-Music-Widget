const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTrayTemplate, shorten } = require('../src/main/tray-menu');

const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'custom'];
const cornerLabels = { 'top-left': 'Top left', 'top-right': 'Top right', 'bottom-left': 'Bottom left', 'bottom-right': 'Bottom right', custom: 'Custom' };
const sizes = ['small', 'medium', 'large'];
const hoverOpacities = [0.1, 0.25, 0.5, 1];
const DEFAULTS = { corner: 'top-right', visible: true, size: 'medium', hoverOpacity: 0.25, autoStart: true };

function build(over = {}) {
  const calls = [];
  const rec = (name) => (...a) => calls.push([name, ...a]);
  const handlers = {
    setVisible: rec('setVisible'), setCorner: rec('setCorner'), setMoving: rec('setMoving'), setSize: rec('setSize'),
    setHoverOpacity: rec('setHoverOpacity'), setAutoStart: rec('setAutoStart'), setDiscord: rec('setDiscord'), pasteDiscordId: rec('pasteDiscordId'), copyToken: rec('copyToken'),
    saveDebugLog: rec('saveDebugLog'), openExtensionFolder: rec('openExtensionFolder'), checkUpdates: rec('checkUpdates'),
    restartToUpdate: rec('restartToUpdate'), quit: rec('quit'),
  };
  const t = buildTrayTemplate({ settings: { ...DEFAULTS, ...(over.settings || {}) }, corners, cornerLabels, sizes, hoverOpacities, version: '0.3.0', handlers, update: over.update, status: over.status, moving: over.moving, discordStatus: over.discordStatus });
  return { t, calls, labels: t.map((i) => (i.type === 'separator' ? '---' : i.label)) };
}
const find = (t, label) => t.find((i) => i.label === label);

test('menu order and labels', () => {
  const { labels } = build({ status: 'Extension: connected' });
  assert.deepEqual(labels, [
    'Show widget', 'Corner', 'Move widget (drag the card)', 'Size', 'Opacity when hovered', 'Start with Windows',
    'Discord status (show what I am playing)', 'Set Discord Application ID (copy it first)', 'Copy pairing token',
    '---', 'Version 0.3.0', 'Extension: connected', 'Save debug log', 'Open extension folder', '---', 'Quit',
  ]);
});

test('corner list ends with Custom and radio reflects the setting', () => {
  const { t } = build({ settings: { corner: 'custom' } });
  const sub = find(t, 'Corner').submenu;
  assert.deepEqual(sub.map((i) => i.label), ['Top left', 'Top right', 'Bottom left', 'Bottom right', 'Custom']);
  assert.ok(sub.every((r) => r.type === 'radio'));
  assert.deepEqual(sub.filter((r) => r.checked).map((r) => r.label), ['Custom']);
});

test('Move widget is only enabled for Custom and reflects moving', () => {
  assert.equal(find(build().t, 'Move widget (drag the card)').enabled, false);
  const on = find(build({ settings: { corner: 'custom' }, moving: true }).t, 'Move widget (drag the card)');
  assert.equal(on.enabled, true);
  assert.equal(on.checked, true);
});

test('size and hover opacity radios reflect settings and call the handlers', () => {
  const { t, calls } = build({ settings: { size: 'large', hoverOpacity: 0.5 } });
  const size = find(t, 'Size').submenu;
  assert.deepEqual(size.map((i) => i.label), ['Small', 'Medium', 'Large']);
  assert.deepEqual(size.filter((i) => i.checked).map((i) => i.label), ['Large']);
  size[0].click();
  const op = find(t, 'Opacity when hovered').submenu;
  assert.deepEqual(op.map((i) => i.label), ['10%', '25%', '50%', 'Off (no fade)']);
  assert.deepEqual(op.filter((i) => i.checked).map((i) => i.label), ['50%']);
  op[3].click();
  assert.deepEqual(calls, [['setSize', 'small'], ['setHoverOpacity', 1]]);
});

test('Start with Windows is a checkbox bound to the setting', () => {
  const { t, calls } = build({ settings: { autoStart: false } });
  const item = find(t, 'Start with Windows');
  assert.equal(item.type, 'checkbox');
  assert.equal(item.checked, false);
  item.click({ checked: true });
  assert.deepEqual(calls, [['setAutoStart', true]]);
});

test('show checkbox, corner, token, debug log, extension folder and quit call their handlers', () => {
  const { t, calls } = build({ settings: { visible: false } });
  assert.equal(find(t, 'Show widget').checked, false);
  find(t, 'Show widget').click({ checked: true });
  find(t, 'Corner').submenu[4].click();
  find(t, 'Move widget (drag the card)').click({ checked: true });
  find(t, 'Copy pairing token').click();
  find(t, 'Save debug log').click();
  find(t, 'Open extension folder').click();
  find(t, 'Quit').click();
  assert.deepEqual(calls, [['setVisible', true], ['setCorner', 'custom'], ['setMoving', true], ['copyToken'], ['saveDebugLog'], ['openExtensionFolder'], ['quit']]);
});

test('status line is a disabled item right after the version, absent when not given', () => {
  const { t } = build({ status: 'Extension: not connected' });
  const i = t.findIndex((x) => x.label === 'Extension: not connected');
  assert.equal(t[i - 1].label, 'Version 0.3.0');
  assert.equal(t[i].enabled, false);
  assert.ok(!build().labels.some((l) => String(l).startsWith('Extension:')));
});

test('update items per status', () => {
  const idle = build({ update: { status: 'idle' } });
  assert.ok(idle.labels.includes('Check for updates'));
  find(idle.t, 'Check for updates').click();
  assert.deepEqual(idle.calls, [['checkUpdates']]);
  for (const [status, label] of [['checking', 'Checking for updates…'], ['downloading', 'Downloading update…'], ['unsupported', 'Updates unavailable (dev build)']]) {
    const it = find(build({ update: { status } }).t, label);
    assert.ok(it, label);
    assert.equal(it.enabled, false);
  }
  const ready = build({ update: { status: 'ready', version: '0.4.0' } });
  find(ready.t, 'Restart to update (v0.4.0)').click();
  assert.deepEqual(ready.calls, [['restartToUpdate']]);
  const err = build({ update: { status: 'error', error: 'offline' } });
  assert.notEqual(find(err.t, 'Check for updates').enabled, false);
  assert.equal(find(err.t, 'Update failed: offline').enabled, false);
});

test('a very long update error is shortened so the tray menu stays readable', () => {
  const long = 'x'.repeat(500);
  const label = build({ update: { status: 'error', error: long } }).labels.find((l) => String(l).startsWith('Update failed: '));
  assert.ok(label.length <= 'Update failed: '.length + 60, `length ${label.length}`);
  assert.ok(label.endsWith('…'));
  assert.equal(shorten('a\n\n b   c'), 'a b c');
  assert.equal(shorten(undefined), '');
});

test('Discord status is a checkbox bound to the setting; the id item says whether an id is set', () => {
  const { t, calls } = build({ settings: { discord: true, discordClientId: '123456789012345678' } });
  const box = find(t, 'Discord status (show what I am playing)');
  assert.equal(box.type, 'checkbox');
  assert.equal(box.checked, true);
  box.click({ checked: false });
  const idItem = find(t, 'Discord Application ID: set (paste a new one)');
  idItem.click();
  assert.deepEqual(calls, [['setDiscord', false], ['pasteDiscordId']]);
});

test('the Discord status line sits right after the id item and is disabled; absent when not given', () => {
  const { t } = build({ discordStatus: 'Discord: showing your song' });
  const i = t.findIndex((x) => x.label === 'Discord: showing your song');
  assert.equal(t[i - 1].label, 'Set Discord Application ID (copy it first)');
  assert.equal(t[i].enabled, false);
  assert.ok(!build().labels.some((l) => String(l).startsWith('Discord:')));
});
