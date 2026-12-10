const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadSettings, saveSettings } = require('../src/main/settings');
const { STRINGS, effectiveLanguage, t } = require('../src/settings/strings');

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-ui-')), 's.json');

test('settings: theme, language, autoUpdate and skipWindowOnce have safe defaults and drop bad values', () => {
  const f = tmp();
  const d = loadSettings(f);
  assert.deepEqual([d.theme, d.language, d.autoUpdate, d.skipWindowOnce], ['system', '', true, false]);
  fs.writeFileSync(f, JSON.stringify({ theme: 'neon', language: 'fr', autoUpdate: 'no', skipWindowOnce: 'yes' }));
  const bad = loadSettings(f);
  assert.deepEqual([bad.theme, bad.language, bad.autoUpdate, bad.skipWindowOnce], ['system', '', true, false]);
  saveSettings(f, { ...d, theme: 'light', language: 'en', autoUpdate: false, skipWindowOnce: true });
  const ok = loadSettings(f);
  assert.deepEqual([ok.theme, ok.language, ok.autoUpdate, ok.skipWindowOnce], ['light', 'en', false, true]);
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

test('size and hover opacity: defaults, clamping, and old small / medium / large settings carry over', () => {
  const f = tmp();
  assert.deepEqual([loadSettings(f).size, loadSettings(f).hoverOpacity], [100, 0.25]);
  const load = (o) => { fs.writeFileSync(f, JSON.stringify(o)); return loadSettings(f); };
  assert.equal(load({ size: 'small' }).size, 80);
  assert.equal(load({ size: 'medium' }).size, 100);
  assert.equal(load({ size: 'large' }).size, 130);
  assert.equal(load({ size: 'huge' }).size, 100);
  assert.equal(load({ size: 5 }).size, 70);
  assert.equal(load({ size: 999 }).size, 150);
  assert.equal(load({ size: 112 }).size, 110);
  assert.equal(load({ hoverOpacity: 0.5 }).hoverOpacity, 0.5);
  assert.equal(load({ hoverOpacity: 0.37 }).hoverOpacity, 0.35);
  assert.equal(load({ hoverOpacity: 'x' }).hoverOpacity, 0.25);
  assert.equal(load({ hoverOpacity: 7 }).hoverOpacity, 1);
});

test('the settings page has no leftover going-back-to-an-older-version text', () => {
  const dead = ['goBack', 'versionsToggle', 'versionsNone', 'versionsFailed', 'versionsLoading', 'versionsUnsupported', 'updBlocked'];
  for (const k of dead) assert.ok(!(k in STRINGS.en) && !(k in STRINGS.th), k);
});
