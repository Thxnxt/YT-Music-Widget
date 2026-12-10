const test = require('node:test');
const assert = require('node:assert/strict');
const { buildUiState, validateUiSet, isUiAction } = require('../src/main/ui-state');
const { statusCode } = require('../src/main/extension-status');

const settings = { controls: false, visible: true, corner: 'top-left', size: 130, hoverOpacity: 0.5, autoStart: true, discord: true, discordClientId: '123', autoUpdate: true, theme: 'dark', language: '' };
const base = { settings, version: '0.5.0', packaged: true, ext: { connected: true, extVersion: '0.5.0', bundledVersion: '0.5.0', now: 1 }, discord: { code: 'showing' }, discordLine: 'x', update: { status: 'idle' }, locale: 'th-TH' };

test('state exposes plain values, language resolved from locale, never a token', () => {
  const s = buildUiState(base);
  assert.equal(s.settings.language, 'th');
  assert.equal(s.settings.hasDiscordId, true);
  assert.equal(s.status.extension, 'ok');
  assert.equal(s.status.discord, 'showing');
  assert.equal(s.status.installed, true);
  assert.ok(!JSON.stringify(s).includes('123'));
});

test('discord chip: off when disabled, problem on error', () => {
  assert.equal(buildUiState({ ...base, settings: { ...settings, discord: false } }).status.discord, 'off');
  assert.equal(buildUiState({ ...base, discord: { code: 'error' } }).status.discord, 'problem');
});

test('statusCode', () => {
  assert.equal(statusCode({ connected: true, extVersion: '0.4.0', bundledVersion: '0.5.0', now: 1 }), 'old');
  assert.equal(statusCode({ connected: false, rejectedAt: 1000, now: 2000 }), 'rejected');
  assert.equal(statusCode({ connected: false, rejectedAt: 0, now: 2000 }), 'no');
});

test('validateUiSet whitelists keys and values', () => {
  assert.deepEqual(validateUiSet('corner', 'custom'), { ok: true, value: 'custom' });
  assert.deepEqual(validateUiSet('hoverOpacity', 0.1), { ok: true, value: 0.1 });
  assert.equal(validateUiSet('corner', 'middle').ok, false);
  assert.equal(validateUiSet('visible', 'yes').ok, false);
  assert.equal(validateUiSet('discordClientId', '1').ok, false);
  assert.equal(validateUiSet('__proto__', true).ok, false);
  assert.equal(validateUiSet('theme', 'light').ok, true);
  assert.equal(isUiAction('checkUpdates'), true);
  assert.equal(isUiAction('goBack'), false, 'going back to an older version was removed');
  assert.equal(isUiAction('rm'), false);
});

test('the playback buttons toggle is a boolean setting, off by default', () => {
  assert.equal(validateUiSet('controls', true).ok, true);
  assert.equal(validateUiSet('controls', 'on').ok, false);
  assert.equal(buildUiState(base).settings.controls, false);
});

test('size and hover opacity are sliders: numbers are snapped into range, anything else is refused', () => {
  assert.deepEqual(validateUiSet('size', 103), { ok: true, value: 105 });
  assert.deepEqual(validateUiSet('size', 10), { ok: true, value: 70 });
  assert.deepEqual(validateUiSet('size', 900), { ok: true, value: 150 });
  assert.deepEqual(validateUiSet('hoverOpacity', 0.37), { ok: true, value: 0.35 });
  assert.deepEqual(validateUiSet('hoverOpacity', 5), { ok: true, value: 1 });
  assert.deepEqual(validateUiSet('hoverOpacity', 0), { ok: true, value: 0.1 });
  for (const bad of ['large', '100', NaN, Infinity, null, undefined, {}]) {
    assert.equal(validateUiSet('size', bad).ok, false, String(bad));
    assert.equal(validateUiSet('hoverOpacity', bad).ok, false, String(bad));
  }
});
