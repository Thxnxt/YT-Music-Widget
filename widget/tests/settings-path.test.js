const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveSettingsDir } = require('../src/main/settings-path');

function appData(withSettings) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-sp-'));
  for (const name of withSettings) {
    fs.mkdirSync(path.join(root, name), { recursive: true });
    fs.writeFileSync(path.join(root, name, 'settings.json'), '{}');
  }
  return root;
}

test('ytm-widget with settings is chosen', () => {
  const a = appData(['ytm-widget']);
  assert.equal(resolveSettingsDir({ appData: a }), path.join(a, 'ytm-widget'));
});

test('old portable folder is chosen when it is the only one with settings', () => {
  const a = appData(['YT Music Widget']);
  assert.equal(resolveSettingsDir({ appData: a }), path.join(a, 'YT Music Widget'));
});

test('ytm-widget wins when both exist', () => {
  const a = appData(['YT Music Widget', 'ytm-widget']);
  assert.equal(resolveSettingsDir({ appData: a }), path.join(a, 'ytm-widget'));
});

test('neither exists: default to ytm-widget', () => {
  const a = appData([]);
  assert.equal(resolveSettingsDir({ appData: a }), path.join(a, 'ytm-widget'));
});
