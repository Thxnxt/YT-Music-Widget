const fs = require('node:fs');
const path = require('node:path');

function readVersion(dir) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).version;
    return typeof v === 'string' ? v : null;
  } catch {
    return null;
  }
}

// Keeps a stable folder (the one the user loads once in Opera) in step with the extension bundled in the app.
function syncExtension({ srcDir, destDir }) {
  const version = readVersion(srcDir);
  if (!version) throw new Error(`extension manifest not found or unreadable in ${srcDir}`);
  if (readVersion(destDir) === version) return { updated: false, version };
  fs.rmSync(destDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(destDir), { recursive: true });
  fs.cpSync(srcDir, destDir, {
    recursive: true,
    filter: (src) => path.relative(srcDir, src).split(path.sep)[0] !== 'tests',
  });
  return { updated: true, version };
}

module.exports = { syncExtension, readVersion };
