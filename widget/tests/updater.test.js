const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createUpdater } = require('../src/main/updater');

function setup({ isPackaged = true, check } = {}) {
  const au = new EventEmitter();
  au.calls = 0;
  au.quits = 0;
  au.checkForUpdates = async () => { au.calls++; if (check) return check(); };
  au.downloads = 0;
  au.downloadUpdate = async () => { au.downloads++; };
  au.quitAndInstall = () => { au.quits++; };
  const states = [];
  const timers = { timeouts: [], intervals: [], cleared: [] };
  const u = createUpdater({
    autoUpdater: au,
    isPackaged,
    autoRestart: false,
    onState: (s) => states.push(s),
    intervalMs: 1000,
    initialDelayMs: 50,
    setTimeoutFn: (fn, ms) => { timers.timeouts.push({ fn, ms }); return 't' + timers.timeouts.length; },
    setIntervalFn: (fn, ms) => { timers.intervals.push({ fn, ms }); return 'i' + timers.intervals.length; },
    clearIntervalFn: (id) => timers.cleared.push(id),
  });
  return { au, u, states, timers };
}

test('dev build is unsupported and never checks', async () => {
  const { au, u, timers } = setup({ isPackaged: false });
  assert.equal(u.getState().status, 'unsupported');
  u.start();
  await u.checkNow();
  assert.equal(au.calls, 0);
  assert.equal(timers.timeouts.length + timers.intervals.length, 0);
});

test('start enables download+install and schedules first check then interval', () => {
  const { au, u, timers } = setup();
  u.start();
  assert.equal(au.autoDownload, false, 'downloads start only after the version is allowed');
  assert.equal(au.autoInstallOnAppQuit, true);
  assert.equal(timers.timeouts[0].ms, 50);
  assert.equal(timers.intervals[0].ms, 1000);
});

test('events map to states', () => {
  const { au, u } = setup();
  u.start();
  au.emit('checking-for-update');
  assert.equal(u.getState().status, 'checking');
  au.emit('update-available', { version: '0.3.0' });
  assert.deepEqual(u.getState(), { status: 'downloading', version: '0.3.0' });
  au.emit('download-progress', { percent: 42.5 });
  assert.equal(u.getState().status, 'downloading');
  assert.equal(u.getState().percent, 42.5);
  au.emit('update-downloaded', { version: '0.3.0' });
  assert.deepEqual(u.getState(), { status: 'ready', version: '0.3.0' });
});

test('ready is sticky: later checks and errors do not lose a downloaded update', async () => {
  const { au, u } = setup();
  u.start();
  au.emit('update-downloaded', { version: '0.3.0' });
  await u.checkNow();
  assert.equal(au.calls, 0, 'no new check while an update is waiting');
  for (const [evt, arg] of [['checking-for-update'], ['update-not-available'], ['update-available', { version: '0.3.0' }], ['download-progress', { percent: 1 }], ['error', new Error('offline')]]) {
    au.emit(evt, arg);
    assert.deepEqual(u.getState(), { status: 'ready', version: '0.3.0' }, evt);
  }
  au.emit('update-downloaded', { version: '0.4.0' });
  assert.deepEqual(u.getState(), { status: 'ready', version: '0.4.0' });
  u.restartToUpdate();
  assert.equal(au.quits, 1);
});

test('error state', () => {
  const { au, u } = setup();
  u.start();
  au.emit('error', new Error('boom'));
  assert.deepEqual(u.getState(), { status: 'error', error: 'boom' });
});

test('checkNow never rejects and records the error', async () => {
  const { u } = setup({ check: async () => { throw new Error('offline'); } });
  u.start();
  await u.checkNow();
  assert.equal(u.getState().status, 'error');
  assert.equal(u.getState().error, 'offline');
});

test('restartToUpdate only installs when ready', () => {
  const { au, u } = setup();
  u.start();
  u.restartToUpdate();
  assert.equal(au.quits, 0);
  au.emit('update-downloaded', { version: '0.3.0' });
  u.restartToUpdate();
  assert.equal(au.quits, 1);
});

test('after an error the next scheduled tick checks again', async () => {
  const { au, u, timers } = setup();
  u.start();
  au.emit('error', new Error('x'));
  await timers.intervals[0].fn();
  assert.equal(au.calls, 1);
});

test('stop clears the timers', () => {
  const { u, timers } = setup();
  u.start();
  u.stop();
  assert.ok(timers.cleared.includes('i1'));
});

test('isUpdaterEnabled: only for an installed (not portable, not mock) packaged app', () => {
  const { isUpdaterEnabled } = require('../src/main/updater');
  assert.equal(isUpdaterEnabled({ isPackaged: true, mock: false, env: {} }), true);
  assert.equal(isUpdaterEnabled({ isPackaged: false, mock: false, env: {} }), false);
  assert.equal(isUpdaterEnabled({ isPackaged: true, mock: true, env: {} }), false);
  assert.equal(isUpdaterEnabled({ isPackaged: true, mock: false, env: { PORTABLE_EXECUTABLE_DIR: 'C:\\x' } }), false);
});

test('autoRestart installs by itself shortly after the download finishes, once only', () => {
  const au = new EventEmitter();
  au.checkForUpdates = async () => {};
  au.quits = 0;
  au.quitAndInstall = () => { au.quits++; };
  const timeouts = [];
  const u = createUpdater({
    autoUpdater: au, isPackaged: true, onState: () => {}, autoRestart: true, restartDelayMs: 3000,
    setTimeoutFn: (fn, ms) => { timeouts.push({ fn, ms }); return 't'; }, setIntervalFn: () => 'i',
  });
  u.start();
  au.emit('update-downloaded', { version: '9.9.9' });
  const restart = timeouts.find((t) => t.ms === 3000);
  assert.ok(restart, 'a restart was scheduled');
  assert.equal(au.quits, 0, 'not instantly');
  restart.fn();
  assert.equal(au.quits, 1);
  au.emit('update-downloaded', { version: '9.9.9' });
  assert.equal(timeouts.filter((t) => t.ms === 3000).length, 1, 'never scheduled twice');
});

test('with autoRestart switched off a downloaded update waits for the user', () => {
  const { au, u, timers } = setup();
  u.start();
  au.emit('update-downloaded', { version: '9.9.9' });
  assert.equal(timers.timeouts.filter((t) => t.ms === 3000).length, 0);
  assert.equal(au.quits, 0);
});

function allowSetup(opts) {
  const au = new EventEmitter();
  au.checkForUpdates = async () => {};
  au.downloads = 0;
  au.quits = 0;
  au.downloadUpdate = async () => { au.downloads++; };
  au.quitAndInstall = () => { au.quits++; };
  const timeouts = [];
  const before = [];
  const u = createUpdater({ autoUpdater: au, isPackaged: true, onState: () => {}, setTimeoutFn: (fn, ms) => { timeouts.push({ fn, ms }); return 't'; }, setIntervalFn: () => 'i', beforeRestart: () => before.push(1), ...opts });
  u.start();
  return { au, u, timeouts, before };
}

test('an allowed version starts downloading when it is found', () => {
  const { au, u } = allowSetup({});
  au.emit('update-available', { version: '0.5.0' });
  assert.equal(au.downloads, 1);
  assert.equal(u.getState().status, 'downloading');
});

test('a blocked version is neither downloaded nor offered', () => {
  const { au, u } = allowSetup({ isAllowed: (v) => v !== '0.4.8' });
  au.emit('update-available', { version: '0.4.8' });
  assert.equal(au.downloads, 0);
  assert.equal(u.getState().status, 'idle');
  au.emit('update-available', { version: '0.4.9' });
  assert.equal(au.downloads, 1);
});

test('a failed download is reported as an error', async () => {
  const { au, u } = allowSetup({});
  au.downloadUpdate = async () => { throw new Error('disk full'); };
  au.emit('update-available', { version: '0.5.0' });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(u.getState(), { status: 'error', error: 'disk full' });
});

test('with automatic updates off: scheduled checks and the automatic restart do nothing, a manual check works', async () => {
  let calls = 0;
  const { au, u, timeouts } = allowSetup({ isAutoEnabled: () => false });
  au.checkForUpdates = async () => { calls++; };
  await u.checkNow();
  assert.equal(calls, 0);
  await u.checkNow(true);
  assert.equal(calls, 1);
  au.emit('update-downloaded', { version: '0.5.0' });
  assert.equal(timeouts.filter((t) => t.ms === 3000).length, 0, 'no automatic restart');
  u.restartToUpdate();
  assert.equal(au.quits, 1, 'the user can still restart');
});

test('beforeRestart runs right before the installer takes over', () => {
  const { au, u, before } = allowSetup({});
  au.emit('update-downloaded', { version: '0.5.0' });
  u.restartToUpdate();
  assert.equal(before.length, 1);
  assert.equal(au.quits, 1);
});
