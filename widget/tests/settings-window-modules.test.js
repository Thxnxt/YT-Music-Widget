const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadSettings, saveSettings } = require('../src/main/settings');
const { STRINGS, effectiveLanguage, t } = require('../src/settings/strings');

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-ui-')), 's.json');

test('settings: theme, language, autoUpdate, blockedVersion and skipWindowOnce have safe defaults and drop bad values', () => {
  const f = tmp();
  const d = loadSettings(f);
  assert.deepEqual([d.theme, d.language, d.autoUpdate, d.blockedVersion, d.skipWindowOnce], ['system', '', true, '', false]);
  fs.writeFileSync(f, JSON.stringify({ theme: 'neon', language: 'fr', autoUpdate: 'no', blockedVersion: '0.4.8; rm -rf', skipWindowOnce: 'yes' }));
  const bad = loadSettings(f);
  assert.deepEqual([bad.theme, bad.language, bad.autoUpdate, bad.blockedVersion, bad.skipWindowOnce], ['system', '', true, '', false]);
  saveSettings(f, { ...d, theme: 'light', language: 'en', autoUpdate: false, blockedVersion: '0.4.8', skipWindowOnce: true });
  const ok = loadSettings(f);
  assert.deepEqual([ok.theme, ok.language, ok.autoUpdate, ok.blockedVersion, ok.skipWindowOnce], ['light', 'en', false, '0.4.8', true]);
});

test('strings: Thai and English have exactly the same keys, no empty text, same placeholders', () => {
  const keys = (o) => Object.keys(o).sort();
  assert.deepEqual(keys(STRINGS.th), keys(STRINGS.en));
  const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
  for (const k of Object.keys(STRINGS.en)) {
    assert.ok(STRINGS.th[k].trim() && STRINGS.en[k].trim(), k);
    assert.equal(vars(STRINGS.th[k]), vars(STRINGS.en[k]), `placeholders of ${k}`);
  }
});

test('strings: technical names stay in English in the Thai text', () => {
  for (const name of ['Discord', 'Application ID', 'Windows', 'pairing token', 'debug log', 'Extension']) {
    assert.ok(Object.values(STRINGS.th).some((s) => s.includes(name)), name);
  }
});

test('effectiveLanguage: a saved choice wins, otherwise Thai Windows gets Thai and everything else English', () => {
  assert.equal(effectiveLanguage('en', 'th-TH'), 'en');
  assert.equal(effectiveLanguage('th', 'en-US'), 'th');
  assert.equal(effectiveLanguage('', 'th-TH'), 'th');
  assert.equal(effectiveLanguage('', 'en-US'), 'en');
  assert.equal(effectiveLanguage('', undefined), 'en');
});

test('t fills placeholders and falls back to the key for unknown text', () => {
  assert.equal(t('en', 'current', { v: '0.4.8' }), '0.4.8 (current)');
  assert.equal(t('th', 'current', { v: '0.4.8' }), '0.4.8 (ใช้อยู่)');
  assert.equal(t('en', 'nope'), 'nope');
  assert.equal(t('xx', 'showWidget'), 'Show widget');
});

test('controls defaults to off and ignores a non-boolean value', () => {
  const f = tmp();
  assert.equal(loadSettings(f).controls, false);
  fs.writeFileSync(f, JSON.stringify({ controls: 'yes' }));
  assert.equal(loadSettings(f).controls, false);
  fs.writeFileSync(f, JSON.stringify({ controls: true }));
  assert.equal(loadSettings(f).controls, true);
});
