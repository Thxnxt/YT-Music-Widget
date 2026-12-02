// Integration test: runs the real background.js in a vm with a stubbed `chrome` against the real widget server.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const vm = require('node:vm');
const WS = require('../../widget/node_modules/ws');
const { createServer } = require('../../widget/src/main/server');

const EXT = path.join(__dirname, '..');
const TOKEN = 'tok';
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.fail('condition not met in time');
};

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

function loadBackground(t, port, extra = {}) {
  const timers = new Set();
  const sockets = new Set();
  const handlers = {};
  let dead = false; // after cleanup, background.js must not be able to schedule new timers (reconnects)
  const sandbox = {
    console,
    YTM_WIDGET_URL: `ws://127.0.0.1:${port}`,
    ...extra,
    setTimeout: (...a) => {
      if (dead) return 0;
      const id = setTimeout(...a);
      timers.add(id);
      return id;
    },
    clearTimeout,
    setInterval: (...a) => {
      if (dead) return 0;
      const id = setInterval(...a);
      timers.add(id);
      return id;
    },
    clearInterval,
    WebSocket: class extends WS {
      constructor(url) {
        super(url, { headers: { Origin: 'chrome-extension://test' } });
        sockets.add(this);
      }
    },
    chrome: {
      storage: {
        local: { get: async () => ({ token: TOKEN }) },
        onChanged: { addListener: (f) => (handlers.storage = f) },
      },
      runtime: { onMessage: { addListener: (f) => (handlers.message = f) } },
      tabs: { onRemoved: { addListener: (f) => (handlers.removed = f) } },
    },
  };
  sandbox.importScripts = (...files) => {
    for (const f of files) vm.runInContext(fs.readFileSync(path.join(EXT, f), 'utf8'), sandbox, { filename: f });
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXT, 'background.js'), 'utf8'), sandbox, { filename: 'background.js' });
  t.after(() => {
    dead = true;
    for (const id of timers) {
      clearTimeout(id);
      clearInterval(id);
    }
    for (const s of sockets) s.terminate();
  });
  const snap = (tabId, title, playing) =>
    handlers.message({ kind: 'snapshot', snapshot: { title, artist: 'a', cover: '', position: 1, duration: 100, playing } }, { tab: { id: tabId } });
  return { handlers, snap };
}

test('extension started before the widget reconnects with backoff and delivers the current track', async (t) => {
  const port = await freePort();
  const { snap } = loadBackground(t, port);
  await new Promise((r) => setTimeout(r, 100));
  snap(1, 'Early Song', true); // widget is not running yet

  const messages = [];
  await new Promise((r) => setTimeout(r, 300));
  const server = await createServer({ port, token: TOKEN, onMessage: (m) => messages.push(m), onDisconnect() {} });
  t.after(() => server.close());

  await until(() => messages.some((m) => m.type === 'track' && m.title === 'Early Song'));
});

test('two tabs: the playing one wins, and closing tabs switches then clears', async (t) => {
  const port = await freePort();
  const messages = [];
  const server = await createServer({ port, token: TOKEN, onMessage: (m) => messages.push(m), onDisconnect() {} });
  t.after(() => server.close());
  const { handlers, snap } = loadBackground(t, port);
  await new Promise((r) => setTimeout(r, 300));

  snap(1, 'Paused Tab', false);
  snap(2, 'Playing Tab', true);
  await until(() => messages.at(-1)?.type === 'track' && messages.at(-1).title === 'Playing Tab');

  handlers.removed(2);
  await until(() => messages.at(-1)?.type === 'track' && messages.at(-1).title === 'Paused Tab');

  handlers.removed(1);
  await until(() => messages.at(-1)?.type === 'clear');
});

test('a null snapshot from a tab removes it', async (t) => {
  const port = await freePort();
  const messages = [];
  const server = await createServer({ port, token: TOKEN, onMessage: (m) => messages.push(m), onDisconnect() {} });
  t.after(() => server.close());
  const { handlers, snap } = loadBackground(t, port);
  await new Promise((r) => setTimeout(r, 300));
  snap(7, 'Solo', true);
  await until(() => messages.at(-1)?.title === 'Solo');
  handlers.message({ kind: 'snapshot', snapshot: null }, { tab: { id: 7 } });
  await until(() => messages.at(-1)?.type === 'clear');
});

test('a tab that goes silent (crashed or discarded) is expired, a tab that keeps sending is not', async (t) => {
  const port = await freePort();
  const messages = [];
  const server = await createServer({ port, token: TOKEN, onMessage: (m) => messages.push(m), onDisconnect() {} });
  t.after(() => server.close());
  const { snap } = loadBackground(t, port, { YTM_STALE_TAB_MS: 300 });
  await new Promise((r) => setTimeout(r, 300));

  snap(1, 'Ghost', true);
  await until(() => messages.at(-1)?.title === 'Ghost');
  const seen = messages.length;
  // keep the tab alive for 800 ms (longer than the stale limit): no clear may arrive
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 100));
    snap(1, 'Ghost', true);
  }
  assert.ok(!messages.slice(seen).some((m) => m.type === 'clear'), 'live tab was expired');
  // now go silent: the entry must expire
  await until(() => messages.at(-1)?.type === 'clear', 3000);
});
