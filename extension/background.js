importScripts('lib/active.js', 'lib/backoff.js', 'lib/reload.js');

const { pickActive, pickActiveTabId, nextDelay, shouldReload } = globalThis.YtmLib;
// the player buttons the widget may press (the widget only ever sends these three)
const COMMANDS = ['prev', 'toggle', 'next'];
const WIDGET_URL = globalThis.YTM_WIDGET_URL || 'ws://127.0.0.1:47821';
const PING_MS = 20000;
// A tab that stops reporting (crashed, discarded, navigated away without pagehide) is dropped after this long.
// Content scripts resync at least every ~10 s, up to once a minute when Chrome throttles a hidden tab.
const STALE_TAB_MS = globalThis.YTM_STALE_TAB_MS || 90000;
const SWEEP_MS = Math.min(10000, Math.max(50, STALE_TAB_MS / 3));

// reported to the widget so its tray can tell when the loaded extension is older than the one it ships
const EXT_VERSION = chrome.runtime.getManifest().version;

const tabs = new Map(); // tabId -> {snapshot, updatedAt}
let ws = null;
let token = '';
// the socket that has proven it holds the token; nothing is sent on a socket that is still pairing
let live = null;
// set when the widget closes us for a bad token (it may have a new one), so the next connection pairs again
let repair = false;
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
  return snapshot ? { type: 'track', token, ext: EXT_VERSION, ...snapshot } : { type: 'clear', token, ext: EXT_VERSION };
}

function runCommand(action) {
  if (!COMMANDS.includes(action)) return;
  const entries = [...tabs].map(([tabId, e]) => ({ tabId, snapshot: e.snapshot, updatedAt: e.updatedAt }));
  const tabId = pickActiveTabId(entries);
  if (tabId == null) return;
  Promise.resolve(chrome.tabs.sendMessage(tabId, { kind: 'command', action })).catch(() => {});
}

function pushState() {
  if (ws && ws === live && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(currentMessage()));
}

function stopPing() {
  clearInterval(pingTimer);
  pingTimer = null;
}

function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(connect, nextDelay(attempt++));
}

function connect() {
  clearTimeout(reconnectTimer);
  if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) return;
  const socket = new WebSocket(WIDGET_URL);
  ws = socket;
  // Once the token is known the socket starts reporting; until then it only asks the widget to pair.
  function startSession() {
    live = socket;
    attempt = 0;
    pushState();
    stopPing();
    pingTimer = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'ping', token, ext: EXT_VERSION }));
    }, PING_MS);
  }
  socket.onopen = () => {
    if (token && !repair) startSession();
    else socket.send(JSON.stringify({ type: 'pair', ext: EXT_VERSION }));
  };
  socket.onclose = (event) => {
    if (ws !== socket) return;
    stopPing();
    ws = null;
    live = null;
    if (token && event && event.code === 1008) repair = true;
    scheduleReconnect();
  };
  socket.onmessage = async (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg && msg.type === 'command') return runCommand(msg.action);
    if (msg && msg.type === 'paired') {
      if (typeof msg.token !== 'string' || msg.token.length < 1 || msg.token.length > 128) return;
      repair = false;
      if (msg.token === token) return startSession();
      // the change to the stored token makes the listener below reconnect with it
      await chrome.storage.local.set({ token: msg.token });
      return;
    }
    if (!msg || msg.type !== 'hello') return;
    const { reloadTried } = await chrome.storage.local.get('reloadTried');
    if (shouldReload(chrome.runtime.getManifest().version, msg.extensionVersion, reloadTried)) {
      await chrome.storage.local.set({ reloadTried: msg.extensionVersion });
      chrome.runtime.reload();
    }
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

chrome.storage.onChanged.addListener(async (changes) => {
  if (changes && !changes.token) return;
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

// After the extension was installed or reloaded, tabs that were already open still run the old (orphaned)
// content script, so inject the current one without reloading the page (which would interrupt the music).
chrome.runtime.onInstalled.addListener(async () => {
  const open = await chrome.tabs.query({ url: 'https://music.youtube.com/*' });
  for (const tab of open) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['lib/snapshot.js', 'content.js'] });
    } catch {
      // tab is discarded or not injectable; a normal page load picks the script up
    }
  }
});
