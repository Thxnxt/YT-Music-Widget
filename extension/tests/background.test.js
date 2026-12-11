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
  const calls = { reload: 0, injected: [], sent: [] };
  const stored = { token: TOKEN, ...(extra.STORED || {}) };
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
        local: {
          get: async () => ({ ...stored }),
          set: async (o) => {
            Object.assign(stored, o);
            // like the real storage: tell the listener which keys changed
            if (handlers.storage) await handlers.storage(Object.fromEntries(Object.keys(o).map((k) => [k, { newValue: o[k] }])));
          },
        },
        onChanged: { addListener: (f) => (handlers.storage = f) },
      },
      runtime: {
        onMessage: { addListener: (f) => (handlers.message = f) },
        onInstalled: { addListener: (f) => (handlers.installed = f) },
        getManifest: () => ({ version: extra.RUNNING_VERSION || '0.2.3' }),
        reload: () => {
          calls.reload++;
        },
      },
      tabs: {
        onRemoved: { addListener: (f) => (handlers.removed = f) },
        query: async () => (extra.OPEN_TABS || []).map((id) => ({ id })),
        sendMessage: async (id, m) => {
          calls.sent.push([id, m.kind, m.action]);
        },
      },
      scripting: {
        executeScript: async (o) => {
          calls.injected.push(o);
        },
      },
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
  return { handlers, snap, calls, stored };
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

async function helloScenario(t, { serverVersion, running, stored }) {
  const port = await freePort();
  const server = await createServer({ port, token: TOKEN, extensionVersion: serverVersion, onMessage() {}, onDisconnect() {} });
  t.after(() => server.close());
  const bg = loadBackground(t, port, { RUNNING_VERSION: running, STORED: stored });
  bg.snap(1, 'Love Me', true);
  await new Promise((r) => setTimeout(r, 400));
  return bg;
}

test('hello with a newer extension version reloads the extension once and remembers the attempt', async (t) => {
  const { calls, stored } = await helloScenario(t, { serverVersion: '0.9.0', running: '0.2.3' });
  assert.equal(calls.reload, 1);
  assert.equal(stored.reloadTried, '0.9.0');
});

test('hello with the same or an older version does not reload', async (t) => {
  assert.equal((await helloScenario(t, { serverVersion: '0.2.3', running: '0.2.3' })).calls.reload, 0);
  assert.equal((await helloScenario(t, { serverVersion: '0.2.0', running: '0.2.3' })).calls.reload, 0);
});

test('a version that was already tried is not retried (no reload loop when the loaded folder is not the synced one)', async (t) => {
  const { calls } = await helloScenario(t, { serverVersion: '0.9.0', running: '0.2.3', stored: { reloadTried: '0.9.0' } });
  assert.equal(calls.reload, 0);
});

test('after install or update the content script is injected into open YouTube Music tabs', async (t) => {
  const port = await freePort();
  const { handlers, calls } = loadBackground(t, port, { OPEN_TABS: [5, 7] });
  await handlers.installed({ reason: 'update' });
  // compare through JSON: the arrays were created inside the vm realm
  assert.equal(
    JSON.stringify(calls.injected.map((o) => [o.target.tabId, o.files])),
    JSON.stringify([[5, ['lib/snapshot.js', 'content.js']], [7, ['lib/snapshot.js', 'content.js']]]),
  );
});

test('every message the extension sends reports its own version', async (t) => {
  const port = await freePort();
  const messages = [];
  const server = await createServer({ port, token: TOKEN, onMessage: (m) => messages.push(m), onDisconnect() {} });
  t.after(() => server.close());
  const { handlers, snap } = loadBackground(t, port, { RUNNING_VERSION: '0.3.0' });
  await new Promise((r) => setTimeout(r, 300));
  snap(1, 'Versioned', true);
  await until(() => messages.at(-1)?.title === 'Versioned');
  assert.equal(messages.at(-1).ext, '0.3.0');
  handlers.removed(1);
  await until(() => messages.at(-1)?.type === 'clear');
  assert.equal(messages.at(-1).ext, '0.3.0');
});

test('a command from the widget is sent to the player tab that is playing; unknown commands are ignored', async (t) => {
  const port = await freePort();
  const server = await createServer({ port, token: TOKEN, onMessage() {}, onDisconnect() {} });
  t.after(() => server.close());
  const { snap, calls } = loadBackground(t, port);
  await new Promise((r) => setTimeout(r, 300));
  snap(4, 'Paused one', false);
  snap(9, 'Playing one', true);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(server.sendCommand('toggle'), 1);
  await until(() => calls.sent.length === 1);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.sent[0])), [9, 'command', 'toggle']);
  assert.equal(server.sendCommand('format-disk'), 0);
});

const PAIR_ORIGIN = 'chrome-extension://test';

test('with no token the extension pairs by itself and then delivers tracks', async (t) => {
  const port = await freePort();
  const messages = [];
  const server = await createServer({ port, token: TOKEN, pairOrigins: [PAIR_ORIGIN], onMessage: (m) => messages.push(m), onDisconnect() {} });
  t.after(() => server.close());
  const { snap, stored } = loadBackground(t, port, { STORED: { token: '' } });
  await until(() => stored.token === TOKEN);
  snap(1, 'Auto Paired', true);
  await until(() => messages.some((m) => m.type === 'track' && m.title === 'Auto Paired'));
});

test('an extension the widget does not know gets no token and sends nothing', async (t) => {
  const port = await freePort();
  const messages = [];
  const rejects = [];
  const server = await createServer({ port, token: TOKEN, pairOrigins: [], onMessage: (m) => messages.push(m), onReject: () => rejects.push(1), onDisconnect() {} });
  t.after(() => server.close());
  const { snap, stored } = loadBackground(t, port, { STORED: { token: '' } });
  snap(1, 'Secret', true);
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(stored.token, '');
  assert.equal(messages.length, 0);
  assert.equal(rejects.length, 0, 'asking to pair is not reported as a wrong token');
});

test('a stale token (the widget made a new one) is replaced by pairing again', async (t) => {
  const port = await freePort();
  const messages = [];
  const server = await createServer({ port, token: TOKEN, pairOrigins: [PAIR_ORIGIN], onMessage: (m) => messages.push(m), onDisconnect() {} });
  t.after(() => server.close());
  const { snap, stored } = loadBackground(t, port, { STORED: { token: 'old-token' } });
  snap(1, 'After Reset', true);
  await until(() => stored.token === TOKEN, 8000);
  await until(() => messages.some((m) => m.type === 'track' && m.title === 'After Reset'), 8000);
});
