const { WebSocketServer } = require('ws');
const { validateMessage } = require('./protocol');

const HOST = '127.0.0.1';
const ALLOWED_ORIGIN_PREFIX = 'chrome-extension://';
// Larger than the 4096-byte message limit so oversize messages reach validateMessage and
// are closed with 1008; anything bigger than this is cut off by ws itself (code 1009).
const MAX_PAYLOAD = 16384;

function createServer({ port, token, staleAfterMs = 45000, onMessage, onDisconnect, onConnect = () => {}, onReject = () => {}, extensionVersion }) {
  return new Promise((resolve, reject) => {
    const authed = new Map(); // ws -> stale timer

    const wss = new WebSocketServer({
      host: HOST,
      port,
      maxPayload: MAX_PAYLOAD,
      // If Opera reports a different origin scheme for extensions, add it here (a token is still required).
      verifyClient: (info, done) => {
        const ok = typeof info.origin === 'string' && info.origin.startsWith(ALLOWED_ORIGIN_PREFIX);
        if (ok) done(true);
        else done(false, 403, 'Forbidden');
      },
    });

    function drop(ws) {
      if (!authed.has(ws)) return;
      clearTimeout(authed.get(ws));
      authed.delete(ws);
      if (authed.size === 0) onDisconnect();
    }

    function armStale(ws) {
      clearTimeout(authed.get(ws));
      authed.set(
        ws,
        setTimeout(() => {
          drop(ws);
          ws.terminate();
        }, staleAfterMs),
      );
    }

    wss.on('connection', (ws) => {
      let greeted = false;
      ws.on('message', (data) => {
        const msg = validateMessage(data.toString(), token);
        if (msg === null) {
          drop(ws);
          try { onReject(); } catch (err) { console.error('onReject failed:', err); }
          ws.close(1008, 'invalid message');
          return;
        }
        const first = authed.size === 0;
        armStale(ws);
        if (first) {
          try { onConnect(); } catch (err) { console.error('onConnect failed:', err); }
        }
        // Only a client that proved it has the token learns which extension version we ship.
        if (extensionVersion && !greeted) {
          greeted = true;
          ws.send(JSON.stringify({ type: 'hello', extensionVersion }));
        }
        try {
          onMessage(msg);
        } catch (err) {
          console.error('onMessage failed:', err);
        }
      });
      ws.on('close', () => drop(ws));
      ws.on('error', () => drop(ws));
    });

    wss.once('error', reject);
    wss.once('listening', () => {
      wss.removeListener('error', reject);
      wss.on('error', (err) => console.error('websocket server error:', err));
      resolve({
        port: wss.address().port,
        host: HOST,
        close: () =>
          new Promise((done) => {
            for (const [ws, timer] of authed) {
              clearTimeout(timer);
              ws.terminate();
            }
            authed.clear();
            for (const ws of wss.clients) ws.terminate();
            wss.close(() => done());
          }),
      });
    });
  });
}

module.exports = { createServer };
