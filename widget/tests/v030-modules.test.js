const test = require('node:test');
const assert = require('node:assert/strict');
const { dominantColor, accentVars } = require('../src/renderer/accent');
const { isAllowedCoverUrl, createCoverColorLoader } = require('../src/main/cover-color');
const { dragBounds, createDragger } = require('../src/main/drag');
const { scaledSize, scaleFor } = require('../src/main/sizes');
const { compareVersions, statusLabel } = require('../src/main/extension-status');

// BGRA bitmap from [r,g,b,a] pixels
const bmp = (px) => Uint8Array.from(px.flatMap(([r, g, b, a = 255]) => [b, g, r, a]));

test('dominantColor: a red cover gives a red colour', () => {
  const c = dominantColor(bmp(Array(16).fill([200, 20, 30])), 4, 4);
  assert.deepEqual(c, { r: 200, g: 20, b: 30 });
});

test('dominantColor: colourful pixels beat a grey/black/white majority', () => {
  const px = [...Array(10).fill([10, 10, 10]), ...Array(5).fill([250, 250, 250]), ...Array(4).fill([30, 60, 220])];
  const c = dominantColor(bmp(px), 19, 1);
  assert.ok(c.b > c.r && c.b > c.g, JSON.stringify(c));
});

test('dominantColor: transparent or empty input gives null; grey stays grey', () => {
  assert.equal(dominantColor(bmp([[255, 0, 0, 0]]), 1, 1), null);
  assert.equal(dominantColor(new Uint8Array(0), 0, 0), null);
  const g = dominantColor(bmp(Array(4).fill([120, 120, 120])), 2, 2);
  assert.deepEqual(g, { r: 120, g: 120, b: 120 });
});

test('accentVars: dark backgrounds, light accent, valid rgba strings', () => {
  const v = accentVars({ r: 200, g: 20, b: 30 });
  for (const k of ['--info-bg', '--timing-bg', '--accent-light']) assert.match(v[k], /^rgba\(\d+, \d+, \d+, [\d.]+\)$/);
  const lum = (s) => Number(/rgba\((\d+), (\d+), (\d+)/.exec(s).slice(1).reduce((a, b) => a + Number(b), 0));
  assert.ok(lum(v['--info-bg']) < 300, 'info bg stays dark');
  assert.ok(lum(v['--timing-bg']) < lum(v['--info-bg']), 'clock panel is darker than the text panel');
  assert.ok(lum(v['--accent-light']) > 400, 'accent is light enough to read on dark');
});

test('isAllowedCoverUrl: only https YouTube image hosts', () => {
  assert.equal(isAllowedCoverUrl('https://lh3.googleusercontent.com/abc=w544'), true);
  assert.equal(isAllowedCoverUrl('https://i.ytimg.com/vi/x/sd.jpg'), true);
  for (const bad of ['http://i.ytimg.com/x.jpg', 'https://evil.example/x.jpg', 'https://ytimg.com.evil.example/x', 'https://a:b@i.ytimg.com/x', 'https://i.ytimg.com:8443/x', 'https://127.0.0.1/x', 'nope', '']) {
    assert.equal(isAllowedCoverUrl(bad), false, bad);
  }
});

function loader(over = {}) {
  const calls = [];
  const load = createCoverColorLoader({
    fetchFn: async (url) => {
      calls.push(url);
      return { ok: true, headers: { get: () => null }, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer, ...(over.res || {}) };
    },
    decode: () => ({ bitmap: bmp(Array(4).fill([10, 200, 40])), width: 2, height: 2 }),
    ...over.deps,
  });
  return { load, calls };
}
const URL1 = 'https://i.ytimg.com/vi/x/sd.jpg';

test('cover loader: returns the colour and caches it per URL', async () => {
  const { load, calls } = loader();
  assert.deepEqual(await load(URL1), { r: 10, g: 200, b: 40 });
  assert.deepEqual(await load(URL1), { r: 10, g: 200, b: 40 });
  assert.equal(calls.length, 1);
});

test('cover loader: disallowed host is never fetched', async () => {
  const { load, calls } = loader();
  assert.equal(await load('https://evil.example/x.jpg'), null);
  assert.equal(calls.length, 0);
});

test('cover loader: http error, oversize, undecodable image and network failure all give null', async () => {
  assert.equal(await loader({ res: { ok: false } }).load(URL1), null);
  assert.equal(await loader({ res: { headers: { get: () => '99999999' } } }).load(URL1), null);
  assert.equal(await loader({ deps: { maxBytes: 2 } }).load(URL1), null);
  assert.equal(await loader({ deps: { decode: () => null } }).load(URL1), null);
  assert.equal(await loader({ deps: { fetchFn: async () => { throw new Error('offline'); } } }).load(URL1), null);
});

test('dragBounds follows the cursor offset and keeps the size', () => {
  assert.deepEqual(dragBounds({ x: 100, y: 100 }, { x: 10, y: 20, width: 540, height: 80 }, { x: 130, y: 90 }), { x: 40, y: 10, width: 540, height: 80 });
});

test('dragger moves the window while dragging and stops on stop()', () => {
  let cursor = { x: 5, y: 5 };
  let tick = null;
  let cleared = 0;
  const moved = [];
  const d = createDragger({
    getCursor: () => cursor,
    getBounds: () => ({ x: 0, y: 0, width: 10, height: 10 }),
    setBounds: (b) => moved.push(b),
    setIntervalFn: (f) => ((tick = f), 7),
    clearIntervalFn: (id) => { assert.equal(id, 7); cleared++; },
  });
  d.start();
  d.start(); // second start is ignored
  assert.equal(d.isDragging(), true);
  cursor = { x: 15, y: 25 };
  tick();
  assert.deepEqual(moved, [{ x: 10, y: 20, width: 10, height: 10 }]);
  d.stop();
  d.stop();
  assert.equal(cleared, 1);
  assert.equal(d.isDragging(), false);
});

test('sizes: scaled card size and fallbacks', () => {
  assert.deepEqual(scaledSize({ width: 540, height: 80 }, 'small'), { width: 432, height: 64 });
  assert.deepEqual(scaledSize({ width: 540, height: 80 }, 'medium'), { width: 540, height: 80 });
  assert.deepEqual(scaledSize({ width: 540, height: 80 }, 'large'), { width: 702, height: 104 });
  assert.equal(scaleFor('bogus'), 1);
  assert.deepEqual(scaledSize({ width: 540, height: 80 }, 150), { width: 810, height: 120 });
  assert.deepEqual(scaledSize({ width: 540, height: 80 }, 70), { width: 378, height: 56 });
});

test('compareVersions', () => {
  assert.equal(compareVersions('0.3.0', '0.2.4'), 1);
  assert.equal(compareVersions('0.2.4', '0.2.4'), 0);
  assert.equal(compareVersions('0.2.4', '0.3.0'), -1);
  assert.equal(compareVersions('x', '0.3.0'), null);
});

test('statusLabel covers connected, outdated, wrong token and not connected', () => {
  const base = { connected: false, rejectedAt: null, now: 100000, extVersion: null, bundledVersion: '0.3.0' };
  assert.equal(statusLabel({ ...base, connected: true, extVersion: '0.3.0' }), 'Extension: connected');
  assert.match(statusLabel({ ...base, connected: true, extVersion: null }), /outdated/);
  assert.match(statusLabel({ ...base, connected: true, extVersion: '0.2.4' }), /outdated/);
  assert.equal(statusLabel({ ...base, connected: true, extVersion: '0.4.0' }), 'Extension: connected');
  assert.match(statusLabel({ ...base, rejectedAt: 90000 }), /wrong pairing token/);
  assert.equal(statusLabel({ ...base, rejectedAt: 10000 }), 'Extension: not connected');
  assert.equal(statusLabel(base), 'Extension: not connected');
});
