const crypto = require('node:crypto');

const MAX_RAW_BYTES = 4096;
const MAX_TEXT = 300;
const MAX_COVER = 2048;

function tokenMatches(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string' || expected === '') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function cleanNumber(n) {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : 0;
}

function cleanCover(c) {
  if (typeof c !== 'string' || c.length > MAX_COVER || !c.startsWith('https://')) return '';
  return c;
}

// A YouTube video id is exactly 11 URL-safe characters; anything else is dropped rather than trusted.
function cleanVideoId(v) {
  return typeof v === 'string' && /^[A-Za-z0-9_-]{11}$/.test(v) ? v : undefined;
}

function cleanText(s) {
  return typeof s === 'string' ? s.trim().slice(0, MAX_TEXT) : '';
}

// Extensions from 0.3.0 report their own version so the tray can tell when the loaded copy is outdated.
function cleanExt(v) {
  return typeof v === 'string' && v.length <= 20 && /^\d+(\.\d+)*$/.test(v) ? v : undefined;
}

function withExt(result, msg) {
  const ext = cleanExt(msg.ext);
  return ext ? { ...result, ext } : result;
}

function validateMessage(raw, token) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > MAX_RAW_BYTES) return null;
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return null;
  }
  if (msg === null || typeof msg !== 'object' || Array.isArray(msg)) return null;
  if (!tokenMatches(msg.token, token)) return null;

  if (msg.type === 'clear') return withExt({ type: 'clear' }, msg);
  if (msg.type === 'ping') return withExt({ type: 'ping' }, msg);
  if (msg.type !== 'track') return null;

  const title = cleanText(msg.title);
  if (title === '') return null;
  if (typeof msg.playing !== 'boolean') return null;
  const duration = cleanNumber(msg.duration);
  const position = cleanNumber(msg.position);
  const videoId = cleanVideoId(msg.videoId);
  return withExt({
    type: 'track',
    title,
    artist: cleanText(msg.artist),
    cover: cleanCover(msg.cover),
    position: duration > 0 ? Math.min(position, duration) : position,
    duration,
    playing: msg.playing,
    ...(videoId ? { videoId } : {}),
  }, msg);
}

// An extension that has no token yet asks to be paired. The request carries nothing worth validating.
function isPairRequest(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 256) return false;
  try {
    const msg = JSON.parse(raw);
    return msg !== null && typeof msg === 'object' && !Array.isArray(msg) && msg.type === 'pair';
  } catch {
    return false;
  }
}

module.exports = { validateMessage, isPairRequest };
