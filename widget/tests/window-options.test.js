const test = require('node:test');
const assert = require('node:assert/strict');
const { windowOptions } = require('../src/main/window-options');

test('window options pin the spec anti-goals (no focus, no taskbar/Alt-Tab, click-through friendly, overlay look)', () => {
  const o = windowOptions('/p/preload.js');
  assert.equal(o.width, 540);
  assert.equal(o.height, 80);
  assert.equal(o.frame, false);
  assert.equal(o.transparent, true);
  assert.equal(o.focusable, false);
  assert.equal(o.skipTaskbar, true);
  assert.equal(o.alwaysOnTop, true);
  assert.equal(o.resizable, false);
  assert.equal(o.hasShadow, false);
  assert.equal(o.show, false);
  assert.equal(o.type, 'toolbar'); // WS_EX_TOOLWINDOW on Windows: keeps the window out of Alt-Tab
});

test('renderer is sandboxed and isolated', () => {
  const w = windowOptions('/p/preload.js').webPreferences;
  assert.equal(w.preload, '/p/preload.js');
  assert.equal(w.contextIsolation, true);
  assert.equal(w.nodeIntegration, false);
  assert.equal(w.sandbox, true);
});
