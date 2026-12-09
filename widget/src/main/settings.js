const crypto = require('node:crypto');
const fs = require('node:fs');

const THEMES = ['system', 'dark', 'light'];
const LANGUAGES = ['th', 'en'];
const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'custom'];
const { SIZES, HOVER_OPACITIES } = require('./sizes');
const { CLIENT_ID_RE } = require('./discord');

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
    size: SIZES.includes(saved.size) ? saved.size : 'medium',
    hoverOpacity: HOVER_OPACITIES.includes(saved.hoverOpacity) ? saved.hoverOpacity : 0.25,
    autoStart: typeof saved.autoStart === 'boolean' ? saved.autoStart : true,
    discord: typeof saved.discord === 'boolean' ? saved.discord : false,
    discordClientId: typeof saved.discordClientId === 'string' && CLIENT_ID_RE.test(saved.discordClientId) ? saved.discordClientId : '',
    theme: THEMES.includes(saved.theme) ? saved.theme : 'system',
    language: LANGUAGES.includes(saved.language) ? saved.language : '', // '' = follow the Windows language
    autoUpdate: typeof saved.autoUpdate === 'boolean' ? saved.autoUpdate : true,
    // updates up to and including this version are ignored (set when the user goes back from it)
    blockedVersion: typeof saved.blockedVersion === 'string' && /^\d+(\.\d+)*$/.test(saved.blockedVersion) ? saved.blockedVersion : '',
    // set just before the app restarts itself for an update or rollback, so the settings window stays closed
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

module.exports = { loadSettings, saveSettings, CORNERS, THEMES, LANGUAGES };
