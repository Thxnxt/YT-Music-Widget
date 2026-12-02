const fs = require('node:fs');
const path = require('node:path');

// v0.1 portable builds stored settings in "YT Music Widget"; the installer app is named "ytm-widget".
// Keep using whichever folder already holds settings.json so the pairing token survives the switch.
function resolveSettingsDir({ appData, names = ['ytm-widget', 'YT Music Widget'] }) {
  for (const name of names) {
    const dir = path.join(appData, name);
    if (fs.existsSync(path.join(dir, 'settings.json'))) return dir;
  }
  return path.join(appData, names[0]);
}

module.exports = { resolveSettingsDir };
