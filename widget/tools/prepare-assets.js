// Copies the bundled Inter fonts out of node_modules and decodes the tray icon, so no binary files
// have to live in git. Runs before start, dist and release (see package.json scripts).
const fs = require('node:fs');
const path = require('node:path');

const WEIGHTS = [500, 600, 700];
const LICENSE_NAME = 'LICENSE-Inter-OFL.txt';

function prepareAssets({ fontsSrcDir, fontsDestDir, iconB64Path, iconDestPath }) {
  fs.mkdirSync(fontsDestDir, { recursive: true });
  const fonts = [];
  for (const weight of WEIGHTS) {
    const name = `inter-latin-${weight}-normal.woff2`;
    const from = path.join(fontsSrcDir, name);
    if (!fs.existsSync(from)) throw new Error(`missing font file: ${name} (looked in ${fontsSrcDir})`);
    fs.copyFileSync(from, path.join(fontsDestDir, name));
    fonts.push(name);
  }
  const license = path.join(fontsSrcDir, '..', 'LICENSE');
  if (!fs.existsSync(license)) throw new Error(`missing license file: ${license}`);
  fs.copyFileSync(license, path.join(fontsDestDir, LICENSE_NAME));
  fonts.push(LICENSE_NAME);

  fs.mkdirSync(path.dirname(iconDestPath), { recursive: true });
  fs.writeFileSync(iconDestPath, Buffer.from(fs.readFileSync(iconB64Path, 'utf8').trim(), 'base64'));
  return { fonts, icon: iconDestPath };
}

if (require.main === module) {
  const root = path.join(__dirname, '..');
  prepareAssets({
    fontsSrcDir: path.join(root, 'node_modules', '@fontsource', 'inter', 'files'),
    fontsDestDir: path.join(root, 'src', 'renderer', 'fonts'),
    iconB64Path: path.join(root, 'assets', 'tray.png.b64'),
    iconDestPath: path.join(root, 'assets', 'tray.png'),
  });
  // the app icon (window, installer, exe) is the same picture at 512 px
  fs.writeFileSync(path.join(root, 'assets', 'icon.png'), Buffer.from(fs.readFileSync(path.join(root, 'assets', 'icon.png.b64'), 'utf8').trim(), 'base64'));
  console.log('assets prepared');
}

module.exports = { prepareAssets };
