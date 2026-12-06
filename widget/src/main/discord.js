// Discord Rich Presence over Discord's local IPC (a named pipe on Windows, a unix socket elsewhere).
// No server and no dependency: the Discord desktop app on this computer is the only thing we talk to.
const path = require('node:path');

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };
const MIN_INTERVAL_MS = 4000; // Discord allows about 5 presence updates per 20 s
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
  // Other people see this button on your profile (Discord hides it from you). It plays the song, or searches for it when the extension sent no video id.
  const id = typeof track.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(track.videoId) ? track.videoId : '';
  const url = id ? `https://music.youtube.com/watch?v=${id}` : `https://music.youtube.com/search?q=${encodeURIComponent(clip(`${details} ${artist}`, 100))}`;
  if (url.length <= 512) activity.buttons = [{ label: 'Listen on YouTube Music', url }];
  return activity;
}

// The extension re-sends the track every few seconds; only a real change is worth an update.
function sameActivity(a, b) {
  if (!a || !b) return a === b;
  const t = (x) => (x.timestamps && x.timestamps.start) || 0;
  return (
    a.details === b.details &&
    a.state === b.state &&
    (a.buttons && a.buttons[0].url) === (b.buttons && b.buttons[0].url) &&
    (a.assets && a.assets.large_image) === (b.assets && b.assets.large_image) &&
    Boolean(a.timestamps && a.timestamps.end) === Boolean(b.timestamps && b.timestamps.end) &&
    Math.abs(t(a) - t(b)) < 3000 &&
    (!a.timestamps || !a.timestamps.end || Math.abs(a.timestamps.end - b.timestamps.end) < 3000)
  );
}

const shortText = (t, max = 60) => {
  const x = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  return x.length > max ? `${x.slice(0, max - 1)}…` : x;
};

// One line for the tray menu; null while the feature is switched off.
function statusLabel({ code, detail, user }) {
  switch (code) {
    case 'needs-id':
      return 'Discord: set the Application ID first';
    case 'idle':
      return 'Discord: waiting for a song';
    case 'connecting':
      return 'Discord: connecting…';
    case 'not-running':
      return 'Discord: app not found (open the Discord desktop app)';
    case 'ready':
      return `Discord: connected${user ? ` as ${shortText(user, 30)}` : ''}, nothing playing`;
    case 'showing':
      return `Discord: showing your song${user ? ` (${shortText(user, 30)})` : ''}`;
    case 'error':
      return `Discord: error - ${shortText(detail)}`;
    default:
      return null;
  }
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
  onStatus = () => {},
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
  let state = { code: 'off', detail: '', user: '' };

  function setStatus(code, detail = '') {
    if (state.code === code && state.detail === detail) return;
    state = { ...state, code, detail };
    onStatus(state);
  }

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
    setStatus('not-running');
    if (want()) schedule(reconnectMs);
  }

  async function open() {
    if (connecting) return;
    connecting = true;
    setStatus('connecting');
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
      setStatus('not-running');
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
          const u = payload.data && payload.data.user;
          state = { ...state, user: (u && (u.global_name || u.username)) || '' };
          log('ready', state.user);
          setStatus('ready');
          refresh();
        } else if (op === OP.FRAME && payload.evt === 'ERROR') {
          const message = (payload.data && payload.data.message) || 'unknown error';
          log('error', message);
          setStatus('error', message);
        } else if (op === OP.FRAME && payload.cmd === 'SET_ACTIVITY') {
          setStatus(lastActivity ? 'showing' : 'ready');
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
      setStatus(enabled ? 'needs-id' : 'off');
      return;
    }
    if (!socket) {
      if (activity) open();
      else setStatus('idle');
      return;
    }
    if (!ready) return;
    if (sameActivity(activity, lastActivity)) return;
    // pausing/stopping must disappear at once; only song changes are rate limited
    const wait = activity ? lastSentAt + minIntervalMs - now() : 0;
    if (wait > 0) return schedule(wait);
    send(activity);
  }

  return {
    getState: () => state,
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
  statusLabel,
  createDiscordPresence,
};
