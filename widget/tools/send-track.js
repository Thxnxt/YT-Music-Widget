// Dev tool: pretends to be the Opera extension. Usage: node tools/send-track.js <port> <token> [title]
const WebSocket = require('ws');

const [port, token, title = 'Dev Track'] = process.argv.slice(2);
if (!port || !token) {
  console.error('usage: node tools/send-track.js <port> <token> [title]');
  process.exit(1);
}

const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { Origin: 'chrome-extension://dev' } });
ws.on('open', () => {
  ws.send(JSON.stringify({ type: 'track', token, title, artist: 'Dev Artist', cover: '', position: 30, duration: 200, playing: true }));
  console.log('sent track:', title);
  setInterval(() => ws.send(JSON.stringify({ type: 'ping', token })), 20000);
});
ws.on('close', (code) => {
  console.log('closed', code);
  process.exit(0);
});
ws.on('error', (err) => {
  console.error('error:', err.message);
  process.exit(1);
});
