// Discord Rich Presence over Discord's local IPC (a named pipe on Windows, a unix socket elsewhere).
// No server and no dependency: the Discord desktop app on this computer is the only thing we talk to.
const path = require('node:path');

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };
const MIN_INTERVAL_MS = 15000; // Discord ignores presence updates that come faster than this
const RECONNECT_MS = 15000;
const MAX_FRAME = 1 << 20;
const CLIENT_ID_RE = /^\d{17,20}$/;

function encodeFrame(op, payload) {
  const json = Buffer.from(JSON.stringify(payload));
  const head = Buffer.alloc(8);
  head.writeUInt32LE(op, 0);
  head.writeUInt32LE(json.length, 4);
  return Buffer.concat([head, json]);
}

// Returns a function that takes socket chunks and calls onFrame(op, payload) per complete frame.
// A frame that claims to be absurdly large or is not JSON calls onBad() and drops the buffer.
function createFrameParser(onFrame, onBad = () => {}) {
  let buf = Buffer.alloc(0);
  return (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 8) {
      const op = buf.readUInt32LE(0);
      const len = buf.readUInt32LE(4);
      if (len > MAX_FRAME) {
        buf = Buffer.alloc(0);
        return onBad();
      }
      if (buf.length < 8 + len) return;
      const body = buf.subarray(8, 8 + len).toString('utf8');
      buf = buf.subarray(8 + len);
      let payload;
      try {
        payload = len ? JSON.parse(body) : {};
      } catch {
        return onBad();
      }
      onFrame(op, payload);
    }
  };
}

function pipePaths(platform, env) {
  const names = Array.from({ length: 10 }, (_, i) => `discord-ipc-${i}`);
  if (platform === 'win32') return names.map((n) => `\\\\?\\pipe\\${n}`);
  const dirs = [env.XDG_RUNTIME_DIR, env.TMPDIR, env.TMP, env.TEMP, '/tmp'].filter(Boolean);
  return [...new Set(dirs)].flatMap((d) => names.map((n) => path.posix.join(d, n)));
}

// Tries each path in turn; resolves the first socket that connects, or null.
function connectFirst(paths, netConnect) {
  return new Promise((resolve) => {
    let i = 0;
    const next = () => {
      if (i >= paths.length) return resolve(null);
      const socket = netConnect(paths[i++]);
      socket.once('connect', () => {
        socket.removeListener('error', onError);
        resolve(socket);
      });
      const onError = () => {
        socket.destroy();
        next();
      };
      socket.once('error', onError);
    };
    next();
  });
}

const clip = (s, max = 128) => [...String(s == null ? '' : s).trim()].slice(0, max).join('');
// Discord rejects strings shorter than 2 characters
const pad = (s) => (s.length === 1 ? `${s}​` : s);

// Only a playing track gets an activity; paused or stopped means no presence at all.
function buildActivity(track, now = Date.now()) {
  if (!track || !track.playing) return null;
  const details = clip(track.title);
  if (!details) return null;
  const activity = { type: 2, details: pad(details) }; // type 2 = "Listening to"
  const artist = clip(track.artist);
  if (artist) activity.state = pad(artist);
  const duration = Number(track.duration) > 0 ? Number(track.duration) : 0;
  const start = Math.floor(now - (Number(track.position) || 0) * 1000);
  activity.timestamps = duration ? { start, end: start + Math.round(duration * 1000) } : { start };
  const cover = typeof track.cover === 'string' && track.cover.startsWith('https://') && track.cover.length <= 256 ? track.cover : '';
  if (cover) activity.assets = { large_image: cover, large_text: clip(track.title, 128) };
  return activity;
}

// The extension re-sends the track every few seconds; only a real change is worth an update.
function sameActivity(a, b) {
  if (!a || !b) return a === b;
  const t = (x) => (x.timestamps && x.timestamps.start) || 0;
  return (
    a.details === b.details &&
    a.state === b.state &&
    (a.assets && a.assets.large_image) === (b.assets && b.assets.large_image) &&
    Boolean(a.timestamps && a.timestamps.end) === Boolean(b.timestamps && b.timestamps.end) &&
    Math.abs(t(a) - t(b)) < 3000 &&
    (!a.timestamps || !a.timestamps.end || Math.abs(a.timestamps.end - b.timestamps.end) < 3000)
  );
}

function createDiscordPresence({
  connect,
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  pid = process.pid,
  minIntervalMs = MIN_INTERVAL_MS,
  reconnectMs = RECONNECT_MS,
  log = () => {},
}) {
  let enabled = false;
  let clientId = '';
  let track = null;
  let socket = null;
  let ready = false;
  let connecting = false;
  let lastSentAt = -Infinity;
  let lastActivity = null; // what Discord currently shows
  let timer = null;
  let nonce = 0;

  const want = () => (enabled && clientId ? buildActivity(track, now()) : null);

  function schedule(ms) {
    if (timer) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      refresh();
    }, ms);
  }

  function drop() {
    ready = false;
    lastActivity = null;
    const s = socket;
    socket = null;
    if (s) {
      s.removeAllListeners();
      s.on('error', () => {});
      s.destroy();
    }
  }

  function onClosed() {
    drop();
    log('closed');
    if (want()) schedule(reconnectMs);
  }

  async function open() {
    if (connecting) return;
    connecting = true;
    const myId = clientId;
    let s = null;
    try {
      s = await connect();
    } catch (e) {
      log('connect-error', e.message);
    }
    connecting = false;
    if (!s) {
      log('no-discord');
      if (want()) schedule(reconnectMs);
      return;
    }
    if (!enabled || clientId !== myId) {
      s.destroy();
      return refresh();
    }
    socket = s;
    s.on('error', () => {});
    s.on('close', () => {
      if (socket === s) onClosed();
    });
    const parse = createFrameParser(
      (op, payload) => {
        if (op === OP.PING) s.write(encodeFrame(OP.PONG, payload));
        else if (op === OP.CLOSE) s.destroy();
        else if (op === OP.FRAME && payload.evt === 'READY') {
          ready = true;
          log('ready');
          refresh();
        }
      },
      () => s.destroy(),
    );
    s.on('data', parse);
    s.write(encodeFrame(OP.HANDSHAKE, { v: 1, client_id: myId }));
  }

  function send(activity) {
    const args = { pid };
    if (activity) args.activity = activity;
    socket.write(encodeFrame(OP.FRAME, { cmd: 'SET_ACTIVITY', args, nonce: String(++nonce) }));
    lastSentAt = now();
    lastActivity = activity;
    log(activity ? 'set' : 'cleared');
  }

  function refresh() {
    const activity = want();
    if (!enabled || !clientId) {
      if (socket) drop();
      return;
    }
    if (!socket) {
      if (activity) open();
      return;
    }
    if (!ready) return;
    if (sameActivity(activity, lastActivity)) return;
    const wait = lastSentAt + minIntervalMs - now();
    if (wait > 0) return schedule(wait);
    send(activity);
  }

  return {
    update(next) {
      track = next || null;
      refresh();
    },
    setEnabled(on) {
      enabled = Boolean(on);
      if (!enabled && timer) {
        clearTimer(timer);
        timer = null;
      }
      refresh();
    },
    setClientId(id) {
      const next = CLIENT_ID_RE.test(String(id)) ? String(id) : '';
      if (next === clientId) return;
      clientId = next;
      drop(); // a different application needs a new handshake
      refresh();
    },
    stop() {
      enabled = false;
      if (timer) clearTimer(timer);
      timer = null;
      drop(); // closing the connection removes the presence from Discord
    },
  };
}

module.exports = {
  OP,
  CLIENT_ID_RE,
  encodeFrame,
  createFrameParser,
  pipePaths,
  connectFirst,
  buildActivity,
  sameActivity,
  createDiscordPresence,
};
