const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { createServer } = require('../src/main/server');

const TOKEN = 'tok';
const ORIGIN = 'chrome-extension://abc';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const trackMsg = (over = {}) =>
  JSON.stringify({
    type: 'track',
    token: TOKEN,
    title: 'Love Me',
    artist: 'JMSN',
    cover: '',
    position: 12,
    duration: 273,
    playing: true,
    ...over,
  });

async function start(t, extra = {}) {
  const messages = [];
  const state = { disconnects: 0 };
  const server = await createServer({
    port: 0,
    token: TOKEN,
    onMessage: (m) => messages.push(m),
    onDisconnect: () => {
      state.disconnects++;
    },
    ...extra,
  });
  t.after(() => server.close());
  return { server, messages, state };
}

function connect(server, origin = ORIGIN) {
  const headers = origin === null ? {} : { Origin: origin };
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}`, { headers });
  return new Promise((resolve, reject) => {
    ws.on('open', () => resolve(ws));
    ws.on('unexpected-response', (req, res) => reject(Object.assign(new Error('rejected'), { status: res.statusCode })));
    ws.on('error', reject);
  });
}

const closeCode = (ws) => new Promise((resolve) => ws.on('close', (code) => resolve(code)));

test('valid origin and valid track reach onMessage', async (t) => {
  const { server, messages } = await start(t);
  const ws = await connect(server);
  ws.send(trackMsg());
  await wait(100);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].title, 'Love Me');
  ws.close();
});

test('foreign or missing origin is refused with 403 and nothing is delivered', async (t) => {
  const { server, messages } = await start(t);
  for (const origin of ['https://evil.example', null]) {
    await assert.rejects(connect(server, origin), (e) => e.status === 403);
  }
  assert.equal(messages.length, 0);
});

test('wrong token closes the connection with 1008', async (t) => {
  const { server, messages } = await start(t);
  const ws = await connect(server);
  const closed = closeCode(ws);
  ws.send(trackMsg({ token: 'nope' }));
  assert.equal(await closed, 1008);
  assert.equal(messages.length, 0);
});

test('malformed JSON and a 5000-byte message close with 1008, then a good client still works', async (t) => {
  const { server, messages } = await start(t);
  for (const bad of ['{ not json', trackMsg({ title: 'a'.repeat(5000) })]) {
    const ws = await connect(server);
    const closed = closeCode(ws);
    ws.send(bad);
    assert.equal(await closed, 1008);
  }
  const good = await connect(server);
  good.send(trackMsg());
  await wait(100);
  assert.equal(messages.length, 1);
  good.close();
});

test('closing the last authenticated client fires onDisconnect once, and a new client works', async (t) => {
  const { server, messages, state } = await start(t);
  const a = await connect(server);
  a.send(trackMsg());
  await wait(50);
  a.close();
  await wait(150);
  assert.equal(state.disconnects, 1);
  const b = await connect(server);
  b.send(trackMsg({ title: 'Again' }));
  await wait(100);
  assert.equal(messages.at(-1).title, 'Again');
  b.close();
});

test('a silent authenticated client goes stale and fires onDisconnect once', async (t) => {
  const { server, state } = await start(t, { staleAfterMs: 100 });
  const ws = await connect(server);
  ws.send(trackMsg());
  await wait(350);
  assert.equal(state.disconnects, 1);
  ws.close();
});

test('server reports it listens on 127.0.0.1', async (t) => {
  const { server } = await start(t);
  assert.equal(server.host, '127.0.0.1');
});

test('hello with the bundled extension version is sent once, after the first valid message', async (t) => {
  const { server } = await start(t, { extensionVersion: '9.9.9' });
  const ws = await connect(server);
  const got = [];
  ws.on('message', (d) => got.push(JSON.parse(d.toString())));
  await wait(60);
  assert.deepEqual(got, [], 'nothing before the client proves it has the token');
  ws.send(trackMsg());
  ws.send(trackMsg({ position: 13 }));
  await wait(100);
  assert.deepEqual(got, [{ type: 'hello', extensionVersion: '9.9.9' }]);
  ws.close();
});

test('no hello is sent when no extension version is configured', async (t) => {
  const { server } = await start(t);
  const ws = await connect(server);
  const got = [];
  ws.on('message', (d) => got.push(d.toString()));
  ws.send(trackMsg());
  await wait(100);
  assert.deepEqual(got, []);
  ws.close();
});
