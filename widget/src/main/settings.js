const crypto = require('node:crypto');
const fs = require('node:fs');

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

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
  return {
    corner: CORNERS.includes(saved.corner) ? saved.corner : 'bottom-right',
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
