const crypto = require('node:crypto');
const fs = require('node:fs');

const THEMES = ['system', 'dark', 'light'];
const LANGUAGES = ['th', 'en'];
const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'custom'];
const { normalizeSize, normalizeOpacity } = require('./sizes');
const { CLIENT_ID_RE } = require('./discord');

// Used when the user has not entered an Application ID of their own, so Discord works with one switch.
// An Application ID only says which app the status belongs to; it is public and not a secret.
const DEFAULT_DISCORD_CLIENT_ID = '1578910847541969030';

function freshToken() {
  return crypto.randomBytes(16).toString('hex');
}

function loadSettings(filePath) {
  let saved = {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) saved = parsed;
  } catch {
    // missing or corrupt file: use defaults
  }
  const cp = saved.customPosition;
  const customPosition =
    cp && Number.isFinite(cp.x) && Number.isFinite(cp.y) ? { x: Math.round(cp.x), y: Math.round(cp.y) } : null;
  return {
    corner: CORNERS.includes(saved.corner) ? saved.corner : 'bottom-right',
    customPosition,
    size: normalizeSize(saved.size), // percent of the base card (older versions saved small / medium / large)
    hoverOpacity: normalizeOpacity(saved.hoverOpacity),
    autoStart: typeof saved.autoStart === 'boolean' ? saved.autoStart : true,
    discord: typeof saved.discord === 'boolean' ? saved.discord : false,
    discordClientId: typeof saved.discordClientId === 'string' && CLIENT_ID_RE.test(saved.discordClientId) ? saved.discordClientId : DEFAULT_DISCORD_CLIENT_ID,
    theme: THEMES.includes(saved.theme) ? saved.theme : 'system',
    language: LANGUAGES.includes(saved.language) ? saved.language : '', // '' = follow the Windows language
    autoUpdate: typeof saved.autoUpdate === 'boolean' ? saved.autoUpdate : true,
    // set just before the app restarts itself for an update, so the settings window stays closed
    skipWindowOnce: saved.skipWindowOnce === true,
    controls: typeof saved.controls === 'boolean' ? saved.controls : false, // prev / pause / next buttons on the card
    visible: typeof saved.visible === 'boolean' ? saved.visible : true,
    token: typeof saved.token === 'string' && /^[0-9a-f]{32}$/.test(saved.token) ? saved.token : freshToken(),
  };
}

function saveSettings(filePath, settings) {
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2));
  fs.renameSync(tmp, filePath);
}

module.exports = { loadSettings, saveSettings, CORNERS, THEMES, LANGUAGES, DEFAULT_DISCORD_CLIENT_ID };
