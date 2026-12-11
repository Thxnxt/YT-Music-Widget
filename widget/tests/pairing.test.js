const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const WebSocket = require('ws');
const { createServer } = require('../src/main/server');
const { isPairRequest } = require('../src/main/protocol');
const { extensionIdFromKey, pairOriginsFor } = require('../src/main/extension-id');

const TOKEN = 'a'.repeat(32);

test('extensionIdFromKey gives the 32-letter id Chrome derives from a manifest key', () => {
  const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 });
  const der = publicKey.export({ type: 'spki', format: 'der' });
  const id = extensionIdFromKey(der.toString('base64'));
  assert.match(id, /^[a-p]{32}$/);
  const hash = crypto.createHash('sha256').update(der).digest('hex').slice(0, 32);
  assert.equal(id, [...hash].map((c) => String.fromCharCode('a'.charCodeAt(0) + parseInt(c, 16))).join(''));
  assert.equal(extensionIdFromKey('not base64 !!'), null);
  assert.equal(extensionIdFromKey(undefined), null);
});

test('pairOriginsFor lists the unpacked extension and the store extensions, nothing else', () => {
  const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 });
  const key = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const origins = pairOriginsFor({ manifestKey: key, storeIds: ['b'.repeat(32), 'bad id'] });
  assert.equal(origins.length, 2);
  assert.ok(origins.every((o) => /^chrome-extension:\/\/[a-p]{32}$/.test(o)));
  assert.deepEqual(pairOriginsFor({ manifestKey: undefined, storeIds: [] }), []);
});

test('isPairRequest accepts only a small {type:"pair"} message', () => {
  assert.equal(isPairRequest('{"type":"pair"}'), true);
  assert.equal(isPairRequest('{"type":"pair","ext":"0.5.6"}'), true);
  for (const bad of ['{"type":"track"}', 'nope', '[]', 'null', JSON.stringify({ type: 'pair', pad: 'x'.repeat(400) })]) {
    assert.equal(isPairRequest(bad), false, bad);
  }
});

async function start(t, pairOrigins) {
  const messages = [];
  const rejects = [];
  const server = await createServer({ port: 0, token: TOKEN, pairOrigins, onMessage: (m) => messages.push(m), onDisconnect() {}, onReject: () => rejects.push(1) });
  t.after(() => server.close());
  return { server, messages, rejects };
}
function open(server, origin) {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}`, { headers: { Origin: origin } });
  const got = [];
  const closed = new Promise((r) => ws.on('close', (code) => r(code)));
  ws.on('message', (d) => got.push(JSON.parse(d.toString())));
  return new Promise((res, rej) => { ws.on('open', () => res({ ws, got, closed })); ws.on('error', rej); });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const OK = `chrome-extension://${'c'.repeat(32).replace(/c/g, 'a')}`;

test('an allowed extension origin that asks to pair receives the token', async (t) => {
  const { server, rejects } = await start(t, [OK]);
  const c = await open(server, OK);
  c.ws.send(JSON.stringify({ type: 'pair' }));
  await wait(100);
  assert.deepEqual(c.got, [{ type: 'paired', token: TOKEN }]);
  assert.equal(rejects.length, 0);
  c.ws.close();
});

test('any other extension origin that asks to pair is refused and learns nothing', async (t) => {
  const { server } = await start(t, [OK]);
  const c = await open(server, `chrome-extension://${'z'.repeat(32)}`);
  c.ws.send(JSON.stringify({ type: 'pair' }));
  assert.equal(await c.closed, 1008);
  assert.deepEqual(c.got, []);
});

test('with no allowed origins nobody can pair, and the paired socket can then send tracks with the token', async (t) => {
  const none = await start(t, []);
  const c0 = await open(none.server, OK);
  c0.ws.send(JSON.stringify({ type: 'pair' }));
  assert.equal(await c0.closed, 1008);

  const { server, messages } = await start(t, [OK]);
  const c = await open(server, OK);
  c.ws.send(JSON.stringify({ type: 'pair' }));
  await wait(80);
  c.ws.send(JSON.stringify({ type: 'track', token: c.got[0].token, title: 'Song', playing: true }));
  await wait(80);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].title, 'Song');
  c.ws.close();
});
