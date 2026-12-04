const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTrayTemplate } = require('../src/main/tray-menu');

const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const cornerLabels = { 'top-left': 'Top left', 'top-right': 'Top right', 'bottom-left': 'Bottom left', 'bottom-right': 'Bottom right' };

function setup(settings = { corner: 'top-right', visible: true }, version = '0.2.0') {
  const calls = [];
  const handlers = {
    setVisible: (v) => calls.push(['setVisible', v]),
    setCorner: (c) => calls.push(['setCorner', c]),
    copyToken: () => calls.push(['copyToken']),
    saveDebugLog: () => calls.push(['saveDebugLog']),
    openExtensionFolder: () => calls.push(['openExtensionFolder']),
    quit: () => calls.push(['quit']),
  };
  return { t: buildTrayTemplate({ settings, corners, cornerLabels, version, handlers }), calls };
}

test('labels and order', () => {
  const { t } = setup();
  assert.deepEqual(t.map((i) => i.type === 'separator' ? '---' : i.label), [
    'Show widget', 'Corner', 'Copy pairing token', '---', 'Version 0.2.0', 'Save debug log', 'Open extension folder', '---', 'Quit',
  ]);
  assert.deepEqual(t[1].submenu.map((i) => i.label), ['Top left', 'Top right', 'Bottom left', 'Bottom right']);
});

test('show checkbox and corner radio reflect settings', () => {
  const { t } = setup({ corner: 'bottom-left', visible: false });
  assert.equal(t[0].type, 'checkbox');
  assert.equal(t[0].checked, false);
  const radios = t[1].submenu;
  assert.ok(radios.every((r) => r.type === 'radio'));
  assert.deepEqual(radios.filter((r) => r.checked).map((r) => r.label), ['Bottom left']);
});

test('version item is disabled', () => {
  const { t } = setup(undefined, '1.2.3');
  assert.equal(t[4].label, 'Version 1.2.3');
  assert.equal(t[4].enabled, false);
});

test('clicks call the matching handler once', () => {
  const { t, calls } = setup();
  t[0].click({ checked: false });
  t[1].submenu[2].click();
  t[2].click();
  t[5].click();
  t[6].click();
  t[8].click();
  assert.deepEqual(calls, [['setVisible', false], ['setCorner', 'bottom-left'], ['copyToken'], ['saveDebugLog'], ['openExtensionFolder'], ['quit']]);
});

function withUpdate(update) {
  const calls = [];
  const handlers = {
    setVisible() {}, setCorner() {}, copyToken() {}, saveDebugLog() {}, quit() {},
    checkUpdates: () => calls.push('check'),
    restartToUpdate: () => calls.push('restart'),
  };
  const t = buildTrayTemplate({ settings: { corner: 'top-left', visible: true }, corners, cornerLabels, version: '0.2.0', handlers, update });
  return { t, calls, labels: t.map((i) => (i.type === 'separator' ? '---' : i.label)) };
}

test('update items per status', () => {
  const idle = withUpdate({ status: 'idle' });
  assert.deepEqual(idle.labels.slice(4, 7), ['Version 0.2.0', 'Check for updates', 'Save debug log']);
  assert.notEqual(idle.t[5].enabled, false);
  idle.t[5].click();
  assert.deepEqual(idle.calls, ['check']);

  const checking = withUpdate({ status: 'checking' });
  assert.equal(checking.t[5].label, 'Checking for updates…');
  assert.equal(checking.t[5].enabled, false);
  const dl = withUpdate({ status: 'downloading', version: '0.3.0' });
  assert.equal(dl.t[5].label, 'Downloading update…');
  assert.equal(dl.t[5].enabled, false);
  const un = withUpdate({ status: 'unsupported' });
  assert.equal(un.t[5].label, 'Updates unavailable (dev build)');
  assert.equal(un.t[5].enabled, false);

  const ready = withUpdate({ status: 'ready', version: '0.3.0' });
  const r = ready.t.find((i) => i.label === 'Restart to update (v0.3.0)');
  assert.ok(r);
  r.click();
  assert.deepEqual(ready.calls, ['restart']);

  const err = withUpdate({ status: 'error', error: 'offline' });
  assert.equal(err.t[5].label, 'Check for updates');
  assert.notEqual(err.t[5].enabled, false);
  const f = err.t.find((i) => i.label === 'Update failed: offline');
  assert.ok(f);
  assert.equal(f.enabled, false);
});
