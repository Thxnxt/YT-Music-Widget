importScripts('lib/active.js', 'lib/backoff.js');

const { pickActive, nextDelay } = globalThis.YtmLib;
const WIDGET_URL = globalThis.YTM_WIDGET_URL || 'ws://127.0.0.1:47821';
const PING_MS = 20000;
// A tab that stops reporting (crashed, discarded, navigated away without pagehide) is dropped after this long.
// Content scripts resync at least every ~10 s, up to once a minute when Chrome throttles a hidden tab.
const STALE_TAB_MS = globalThis.YTM_STALE_TAB_MS || 90000;
const SWEEP_MS = Math.min(10000, Math.max(50, STALE_TAB_MS / 3));

const tabs = new Map(); // tabId -> {snapshot, updatedAt}
let ws = null;
let token = '';
let attempt = 0;
let reconnectTimer = null;
let pingTimer = null;

async function loadToken() {
  const stored = await chrome.storage.local.get('token');
  token = typeof stored.token === 'string' ? stored.token.trim() : '';
}

function currentMessage() {
  const entries = [...tabs].map(([tabId, e]) => ({ tabId, snapshot: e.snapshot, updatedAt: e.updatedAt }));
  const snapshot = pickActive(entries);
  return snapshot ? { type: 'track', token, ...snapshot } : { type: 'clear', token };
}

function pushState() {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(currentMessage()));
}

function stopPing() {
  clearInterval(pingTimer);
  pingTimer = null;
}

function scheduleReconnect() {
  if (!token) return;
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(connect, nextDelay(attempt++));
}

function connect() {
  clearTimeout(reconnectTimer);
  if (!token) return;
  if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) return;
  const socket = new WebSocket(WIDGET_URL);
  ws = socket;
  socket.onopen = () => {
    attempt = 0;
    pushState();
    stopPing();
    pingTimer = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'ping', token }));
    }, PING_MS);
  };
  socket.onclose = () => {
    if (ws !== socket) return;
    stopPing();
    ws = null;
    scheduleReconnect();
  };
  socket.onerror = () => {
    // a close event follows; reconnect is scheduled there
  };
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.kind !== 'snapshot' || !sender || !sender.tab) return;
  if (msg.snapshot) tabs.set(sender.tab.id, { snapshot: msg.snapshot, updatedAt: Date.now() });
  else tabs.delete(sender.tab.id);
  pushState();
});

setInterval(() => {
  const now = Date.now();
  let removed = false;
  for (const [tabId, e] of tabs) {
    if (now - e.updatedAt > STALE_TAB_MS) {
      tabs.delete(tabId);
      removed = true;
    }
  }
  if (removed) pushState();
}, SWEEP_MS);

chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabs.delete(tabId)) pushState();
});

chrome.storage.onChanged.addListener(async () => {
  await loadToken();
  clearTimeout(reconnectTimer);
  if (ws) {
    const old = ws;
    ws = null;
    old.onclose = null;
    old.close();
  }
  stopPing();
  attempt = 0;
  connect();
});

loadToken().then(connect);
