const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { OP, encodeFrame, createFrameParser, pipePaths, connectFirst, buildActivity, sameActivity, createDiscordPresence, statusLabel } = require('../src/main/discord');

const until = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  assert.fail('condition not met in time');
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Discord listens on a unix socket file on Linux/macOS and on a named pipe on Windows
const ipcPath = (dir) => (process.platform === 'win32' ? `\\\\.\\pipe\\ytm-test-${process.pid}-${Math.random().toString(16).slice(2)}` : path.join(dir, 'discord-ipc-0'));

// The fake Discord server needs a unix socket, so these integration tests run on Linux/macOS only (the pure ones run everywhere)
const ipcTest = process.platform === 'win32' ? test.skip : test;

const CLIENT_ID = '123456789012345678';
const track = (o = {}) => ({ title: 'Love Me', artist: 'JMSN', cover: 'https://x/a', position: 10, duration: 200, playing: true, ...o });

test('frames round-trip and survive being split into small chunks', () => {
  const got = [];
  const parse = createFrameParser((op, p) => got.push([op, p]));
  const bytes = Buffer.concat([encodeFrame(OP.HANDSHAKE, { v: 1 }), encodeFrame(OP.FRAME, { cmd: 'x', n: 'é' })]);
  for (let i = 0; i < bytes.length; i += 3) parse(bytes.subarray(i, i + 3));
  assert.deepEqual(got, [[0, { v: 1 }], [1, { cmd: 'x', n: 'é' }]]);
});

test('frame parser rejects an absurd length and broken JSON without throwing', () => {
  let bad = 0;
  const parse = createFrameParser(() => assert.fail('no frame expected'), () => bad++);
  const head = Buffer.alloc(8);
  head.writeUInt32LE(1, 0);
  head.writeUInt32LE(0x7fffffff, 4);
  parse(head);
  const junk = Buffer.concat([Buffer.from([1, 0, 0, 0, 3, 0, 0, 0]), Buffer.from('{{{')]);
  parse(junk);
  assert.equal(bad, 2);
});

test('pipePaths: Windows named pipes 0-9, unix socket folders without duplicates', () => {
  const win = pipePaths('win32', {});
  assert.equal(win.length, 10);
  assert.equal(win[0], '\\\\?\\pipe\\discord-ipc-0');
  const unix = pipePaths('linux', { XDG_RUNTIME_DIR: '/run/user/1', TMPDIR: '/tmp' });
  assert.equal(unix[0], '/run/user/1/discord-ipc-0');
  assert.equal(new Set(unix).size, unix.length);
});

test('buildActivity: playing track becomes a listening activity with timestamps and cover', () => {
  const a = buildActivity(track(), 1_000_000);
  assert.equal(a.type, 2);
  assert.equal(a.details, 'Love Me');
  assert.equal(a.state, 'JMSN');
  assert.deepEqual(a.timestamps, { start: 990_000, end: 1_190_000 });
  assert.equal(a.assets.large_image, 'https://x/a');
});

test('buildActivity: adds a Listen button that searches YouTube Music for the song, within Discord limits', () => {
  const a = buildActivity(track({ title: 'Get high & more', artist: 'PUN' }), 1000);
  assert.equal(a.buttons.length, 1);
  assert.ok(a.buttons[0].label.length <= 32);
  assert.equal(a.buttons[0].url, 'https://music.youtube.com/search?q=Get%20high%20%26%20more%20PUN');
  const long = buildActivity(track({ title: 'เ'.repeat(300), artist: 'เ'.repeat(300) }), 1000);
  assert.ok(!long.buttons || long.buttons[0].url.length <= 512);
});

test('buildActivity: paused, stopped or untitled gives no activity', () => {
  assert.equal(buildActivity(track({ playing: false })), null);
  assert.equal(buildActivity(null), null);
  assert.equal(buildActivity(track({ title: '   ' })), null);
});

test('buildActivity: pads 1-character text, trims long text, drops bad or long covers, handles unknown duration', () => {
  const a = buildActivity(track({ title: 'A', artist: 'B', cover: 'http://insecure/x' }), 5000);
  assert.equal(a.details.length, 2);
  assert.equal(a.state.length, 2);
  assert.equal(a.assets, undefined);
  assert.equal(buildActivity(track({ cover: 'https://x/' + 'a'.repeat(300) })).assets, undefined);
  assert.equal([...buildActivity(track({ title: '😀'.repeat(300) })).details].length, 128);
  assert.deepEqual(Object.keys(buildActivity(track({ duration: 0 }), 5000).timestamps), ['start']);
  assert.equal(buildActivity(track({ artist: '' })).state, undefined);
});

test('sameActivity ignores small timestamp drift but notices a seek or a new song', () => {
  const a = buildActivity(track(), 1_000_000);
  assert.equal(sameActivity(a, buildActivity(track({ position: 12 }), 1_002_000)), true);
  assert.equal(sameActivity(a, buildActivity(track({ position: 90 }), 1_002_000)), false);
  assert.equal(sameActivity(a, buildActivity(track({ title: 'Other' }), 1_000_000)), false);
  assert.equal(sameActivity(null, null), true);
  assert.equal(sameActivity(a, null), false);
});

async function fakeDiscord(t, { replyError } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-discord-'));
  const sock = ipcPath(dir);
  const seen = { handshakes: [], activities: [], connections: 0 };
  const clients = new Set();
  const server = net.createServer((c) => {
    seen.connections++;
    clients.add(c);
    c.on('error', () => {});
    c.on(
      'data',
      createFrameParser((op, p) => {
        if (op === OP.HANDSHAKE) {
          seen.handshakes.push(p);
          c.write(encodeFrame(OP.FRAME, { cmd: 'DISPATCH', evt: 'READY', data: { user: { username: 'tester' } } }));
        } else if (op === OP.FRAME && p.cmd === 'SET_ACTIVITY') {
          seen.activities.push(p.args.activity || null);
          c.write(encodeFrame(OP.FRAME, replyError ? { cmd: 'SET_ACTIVITY', evt: 'ERROR', data: { code: 4000, message: 'Invalid payload' } } : { cmd: 'SET_ACTIVITY', evt: null, data: {} }));
        }
      }),
    );
    c.on('close', () => clients.delete(c));
  });
  await new Promise((r) => server.listen(sock, r));
  t.after(() => {
    for (const c of clients) c.destroy();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { sock, seen, clients };
}

function presence(t, sock, extra = {}) {
  const p = createDiscordPresence({ connect: () => connectFirst([sock], net.createConnection), minIntervalMs: 120, reconnectMs: 100, ...extra });
  t.after(() => p.stop());
  return p;
}

ipcTest('presence: handshakes with the application id, then sets the activity', async (t) => {
  const { sock, seen } = await fakeDiscord(t);
  const p = presence(t, sock);
  p.setClientId(CLIENT_ID);
  p.setEnabled(true);
  p.update(track());
  await until(() => seen.activities.length === 1);
  assert.deepEqual(seen.handshakes, [{ v: 1, client_id: CLIENT_ID }]);
  assert.equal(seen.activities[0].details, 'Love Me');
});

ipcTest('presence: nothing connects while disabled or without an application id', async (t) => {
  const { sock, seen } = await fakeDiscord(t);
  const p = presence(t, sock);
  p.update(track());
  p.setEnabled(true); // no id yet
  await wait(150);
  p.setClientId('not-a-number');
  await wait(150);
  assert.equal(seen.connections, 0);
  p.setEnabled(false);
  p.setClientId(CLIENT_ID);
  await wait(150);
  assert.equal(seen.connections, 0);
});

ipcTest('presence: pausing clears at once, resuming sets it again, rapid song changes are throttled', async (t) => {
  const { sock, seen } = await fakeDiscord(t);
  const p = presence(t, sock);
  p.setClientId(CLIENT_ID);
  p.setEnabled(true);
  p.update(track());
  await until(() => seen.activities.length === 1);
  p.update(track({ playing: false }));
  await until(() => seen.activities.length === 2);
  assert.equal(seen.activities[1], null, 'pause is not throttled');
  const t0 = Date.now();
  p.update(track({ title: 'Second', playing: true }));
  p.update(track({ title: 'Third', playing: true }));
  await until(() => seen.activities.length === 3);
  assert.ok(Date.now() - t0 >= 80, 'resume was not throttled');
  assert.equal(seen.activities[2].details, 'Third', 'only the latest state is sent');
});

ipcTest('presence: the same track re-sent by the extension does not cause another update', async (t) => {
  const { sock, seen } = await fakeDiscord(t);
  const p = presence(t, sock);
  p.setClientId(CLIENT_ID);
  p.setEnabled(true);
  p.update(track());
  await until(() => seen.activities.length === 1);
  await wait(150);
  p.update(track({ position: 10.4 }));
  await wait(200);
  assert.equal(seen.activities.length, 1);
});

ipcTest('presence: turning it off disconnects, which removes the presence in Discord', async (t) => {
  const { sock, seen, clients } = await fakeDiscord(t);
  const p = presence(t, sock);
  p.setClientId(CLIENT_ID);
  p.setEnabled(true);
  p.update(track());
  await until(() => seen.activities.length === 1);
  p.setEnabled(false);
  await until(() => clients.size === 0);
});

ipcTest('presence: Discord not running is retried later and works once it appears', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-discord-late-'));
  const sock = ipcPath(dir);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = presence(t, sock);
  p.setClientId(CLIENT_ID);
  p.setEnabled(true);
  p.update(track());
  await wait(250); // a few failed attempts
  const activities = [];
  const clients = new Set();
  const server = net.createServer((c) => {
    clients.add(c);
    c.on('error', () => {});
    c.on(
      'data',
      createFrameParser((op, pl) => {
        if (op === OP.HANDSHAKE) c.write(encodeFrame(OP.FRAME, { evt: 'READY' }));
        else if (pl.cmd === 'SET_ACTIVITY') activities.push(pl.args.activity);
      }),
    );
  });
  await new Promise((r) => server.listen(sock, r));
  t.after(() => {
    for (const c of clients) c.destroy();
    server.close();
  });
  await until(() => activities.length === 1);
});

ipcTest('presence: reconnects after Discord restarts and shows the current song again', async (t) => {
  const { sock, seen, clients } = await fakeDiscord(t);
  const p = presence(t, sock);
  p.setClientId(CLIENT_ID);
  p.setEnabled(true);
  p.update(track());
  await until(() => seen.activities.length === 1);
  for (const c of clients) c.destroy(); // Discord closed
  await until(() => seen.activities.length === 2, 5000);
  assert.equal(seen.connections, 2);
});

ipcTest('presence: changing the application id reconnects with the new id', async (t) => {
  const { sock, seen } = await fakeDiscord(t);
  const p = presence(t, sock);
  p.setClientId(CLIENT_ID);
  p.setEnabled(true);
  p.update(track());
  await until(() => seen.activities.length === 1);
  p.setClientId('987654321098765432');
  await until(() => seen.handshakes.length === 2);
  assert.equal(seen.handshakes[1].client_id, '987654321098765432');
});

test('settings: discord is off by default and uses the built-in Application ID unless the user saved a valid one', () => {
  const { loadSettings, DEFAULT_DISCORD_CLIENT_ID } = require('../src/main/settings');
  assert.match(DEFAULT_DISCORD_CLIENT_ID, /^\d{17,20}$/);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-set-')), 's.json');
  assert.equal(loadSettings(f).discord, false);
  assert.equal(loadSettings(f).discordClientId, DEFAULT_DISCORD_CLIENT_ID);
  // older versions saved an empty id, a bad id is dropped: both fall back to the built-in one
  fs.writeFileSync(f, JSON.stringify({ discordClientId: '' }));
  assert.equal(loadSettings(f).discordClientId, DEFAULT_DISCORD_CLIENT_ID);
  fs.writeFileSync(f, JSON.stringify({ discord: true, discordClientId: 'abc' }));
  assert.equal(loadSettings(f).discordClientId, DEFAULT_DISCORD_CLIENT_ID);
  fs.writeFileSync(f, JSON.stringify({ discord: true, discordClientId: '123456789012345678' }));
  const s = loadSettings(f);
  assert.equal(s.discord, true);
  assert.equal(s.discordClientId, '123456789012345678');
});

test('statusLabel: one readable line per state, nothing while off', () => {
  assert.equal(statusLabel({ code: 'off' }), null);
  assert.match(statusLabel({ code: 'needs-id' }), /Application ID/);
  assert.match(statusLabel({ code: 'not-running' }), /open the Discord desktop app/);
  assert.equal(statusLabel({ code: 'ready', user: 'tester' }), 'Discord: connected as tester, nothing playing');
  assert.equal(statusLabel({ code: 'showing', user: 'tester' }), 'Discord: showing your song (tester)');
  assert.ok(statusLabel({ code: 'error', detail: 'x'.repeat(300) }).length <= 'Discord: error - '.length + 60);
});

ipcTest('presence status: needs id, idle, connected as the Discord user, showing, back to connected on pause', async (t) => {
  const { sock } = await fakeDiscord(t);
  const codes = [];
  const p = presence(t, sock, { onStatus: (s) => codes.push(s.code) });
  p.setEnabled(true);
  assert.equal(p.getState().code, 'needs-id');
  p.setClientId(CLIENT_ID);
  assert.equal(p.getState().code, 'idle');
  p.update(track());
  await until(() => p.getState().code === 'showing');
  assert.equal(p.getState().user, 'tester');
  p.update(track({ playing: false }));
  await until(() => p.getState().code === 'ready');
  assert.ok(codes.includes('connecting'));
});

ipcTest('presence status: Discord rejecting the activity is reported with its message', async (t) => {
  const { sock } = await fakeDiscord(t, { replyError: true });
  const p = presence(t, sock);
  p.setClientId(CLIENT_ID);
  p.setEnabled(true);
  p.update(track());
  await until(() => p.getState().code === 'error');
  assert.equal(p.getState().detail, 'Invalid payload');
});

ipcTest('presence status: no Discord running is reported as not-running', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-discord-none-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = presence(t, ipcPath(dir));
  p.setClientId(CLIENT_ID);
  p.setEnabled(true);
  p.update(track());
  await until(() => p.getState().code === 'not-running');
});

test('buildActivity: a video id makes the button play that exact song; a bad id falls back to search', () => {
  const a = buildActivity(track({ videoId: 'dQw4w9WgXcQ' }), 1000);
  assert.equal(a.buttons[0].url, 'https://music.youtube.com/watch?v=dQw4w9WgXcQ');
  const bad = buildActivity(track({ videoId: 'x" onclick', title: 'Love Me', artist: 'JMSN' }), 1000);
  assert.match(bad.buttons[0].url, /\/search\?q=Love%20Me%20JMSN$/);
  assert.equal(sameActivity(a, buildActivity(track({ videoId: 'abcdefghijk' }), 1000)), false);
});
