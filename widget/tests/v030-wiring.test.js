const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { loadSettings, saveSettings, CORNERS } = require('../src/main/settings');
const { computeBounds, clampPosition } = require('../src/main/position');
const { validateMessage } = require('../src/main/protocol');
const { createServer } = require('../src/main/server');

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-v030-')), 'settings.json');
const TOKEN = 't'.repeat(32);

test('settings: new fields have defaults and custom is a corner', () => {
  const s = loadSettings(tmp());
  assert.ok(CORNERS.includes('custom'));
  assert.equal(s.size, 'medium');
  assert.equal(s.hoverOpacity, 0.25);
  assert.equal(s.autoStart, true);
  assert.equal(s.customPosition, null);
});

test('settings: valid values round-trip, invalid ones fall back', () => {
  const f = tmp();
  const s = loadSettings(f);
  Object.assign(s, { corner: 'custom', customPosition: { x: 10.4, y: -5 }, size: 'large', hoverOpacity: 0.5, autoStart: false });
  saveSettings(f, s);
  const back = loadSettings(f);
  assert.equal(back.corner, 'custom');
  assert.deepEqual(back.customPosition, { x: 10, y: -5 });
  assert.equal(back.size, 'large');
  assert.equal(back.hoverOpacity, 0.5);
  assert.equal(back.autoStart, false);
  fs.writeFileSync(f, JSON.stringify({ size: 'huge', hoverOpacity: 0.33, autoStart: 'yes', customPosition: { x: 'a', y: 1 } }));
  const bad = loadSettings(f);
  assert.equal(bad.size, 'medium');
  assert.equal(bad.hoverOpacity, 0.25);
  assert.equal(bad.autoStart, true);
  assert.equal(bad.customPosition, null);
});

const WA = { x: 0, y: 0, width: 1920, height: 1040 };
const SIZE = { width: 540, height: 80 };

test('position: custom places the card where it was put, clamped inside the work area', () => {
  assert.deepEqual(computeBounds('custom', WA, SIZE, 24, { x: 300, y: 200 }), { x: 300, y: 200, width: 540, height: 80 });
  assert.deepEqual(computeBounds('custom', WA, SIZE, 24, { x: 5000, y: -50 }), { x: 1380, y: 0, width: 540, height: 80 });
  assert.deepEqual(clampPosition({ x: -10, y: 2000 }, WA, SIZE), { x: 0, y: 960 });
});

test('position: custom without a saved position falls back to bottom-right', () => {
  assert.deepEqual(computeBounds('custom', WA, SIZE), computeBounds('bottom-right', WA, SIZE));
});

test('protocol: a valid ext version is passed through on every message type, junk is dropped', () => {
  const m = (o) => JSON.stringify({ token: TOKEN, ...o });
  assert.equal(validateMessage(m({ type: 'ping', ext: '0.3.0' }), TOKEN).ext, '0.3.0');
  assert.equal(validateMessage(m({ type: 'clear', ext: '1.2' }), TOKEN).ext, '1.2');
  assert.equal(validateMessage(m({ type: 'track', title: 'a', playing: true, ext: '0.3.0' }), TOKEN).ext, '0.3.0');
  assert.deepEqual(validateMessage(m({ type: 'clear', ext: '<script>' }), TOKEN), { type: 'clear' });
  assert.deepEqual(validateMessage(m({ type: 'ping' }), TOKEN), { type: 'ping' });
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function connect(server) {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}`, { headers: { Origin: 'chrome-extension://abc' } });
  return new Promise((res, rej) => { ws.on('open', () => res(ws)); ws.on('error', rej); });
}

test('server: onConnect fires once for the first authenticated client, onReject for a bad token', async (t) => {
  const events = [];
  const server = await createServer({ port: 0, token: TOKEN, onMessage() {}, onDisconnect: () => events.push('disconnect'), onConnect: () => events.push('connect'), onReject: () => events.push('reject') });
  t.after(() => server.close());
  const a = await connect(server);
  a.send(JSON.stringify({ type: 'ping', token: TOKEN }));
  a.send(JSON.stringify({ type: 'ping', token: TOKEN }));
  await wait(80);
  const b = await connect(server);
  b.send(JSON.stringify({ type: 'ping', token: TOKEN }));
  await wait(80);
  assert.deepEqual(events, ['connect']);
  const bad = await connect(server);
  bad.send(JSON.stringify({ type: 'ping', token: 'nope' }));
  await wait(80);
  assert.deepEqual(events, ['connect', 'reject']);
  a.close(); b.close();
});
