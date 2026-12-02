const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadSettings, saveSettings } = require('../src/main/settings');

function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-settings-'));
  return path.join(dir, 'settings.json');
}

test('missing file returns defaults with a 32-hex token', () => {
  const s = loadSettings(tmpFile());
  assert.equal(s.corner, 'bottom-right');
  assert.equal(s.visible, true);
  assert.match(s.token, /^[0-9a-f]{32}$/);
});

test('save then load round-trips and keeps the same token', () => {
  const f = tmpFile();
  const s = loadSettings(f);
  s.corner = 'top-left';
  s.visible = false;
  saveSettings(f, s);
  assert.deepEqual(loadSettings(f), s);
});

test('corrupt JSON falls back to defaults with a fresh token', () => {
  const f = tmpFile();
  fs.writeFileSync(f, '{ not json');
  const s = loadSettings(f);
  assert.equal(s.corner, 'bottom-right');
  assert.equal(s.visible, true);
  assert.match(s.token, /^[0-9a-f]{32}$/);
});

test('invalid corner falls back to default but a valid saved token is kept', () => {
  const f = tmpFile();
  const token = 'a'.repeat(32);
  fs.writeFileSync(f, JSON.stringify({ corner: 'middle', visible: false, token }));
  const s = loadSettings(f);
  assert.equal(s.corner, 'bottom-right');
  assert.equal(s.visible, false);
  assert.equal(s.token, token);
});

test('non-boolean visible falls back to true', () => {
  const f = tmpFile();
  fs.writeFileSync(f, JSON.stringify({ corner: 'top-right', visible: 'no', token: 'b'.repeat(32) }));
  assert.equal(loadSettings(f).visible, true);
});

test('saveSettings leaves no .tmp file behind', () => {
  const f = tmpFile();
  saveSettings(f, loadSettings(f));
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['settings.json']);
});
