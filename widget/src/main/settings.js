const crypto = require('node:crypto');
const fs = require('node:fs');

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
    visible: typeof saved.visible === 'boolean' ? saved.visible : true,
    token: typeof saved.token === 'string' && /^[0-9a-f]{32}$/.test(saved.token) ? saved.token : freshToken(),
  };
}

function saveSettings(filePath, settings) {
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2));
  fs.renameSync(tmp, filePath);
}

module.exports = { loadSettings, saveSettings, CORNERS };
