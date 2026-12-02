const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { prepareAssets } = require('../tools/prepare-assets');

const FONTS = ['inter-latin-500-normal.woff2', 'inter-latin-600-normal.woff2', 'inter-latin-700-normal.woff2'];
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function fixture(missing) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-assets-'));
  const filesDir = path.join(root, 'pkg', 'files');
  fs.mkdirSync(filesDir, { recursive: true });
  for (const f of FONTS) if (f !== missing) fs.writeFileSync(path.join(filesDir, f), `font:${f}`);
  fs.writeFileSync(path.join(filesDir, 'inter-latin-400-normal.woff2'), 'unwanted');
  fs.writeFileSync(path.join(root, 'pkg', 'LICENSE'), 'OFL text');
  const iconB64 = path.join(root, 'tray.png.b64');
  fs.writeFileSync(iconB64, Buffer.concat([PNG_SIGNATURE, Buffer.from([1, 2, 3])]).toString('base64'));
  return {
    root,
    opts: {
      fontsSrcDir: filesDir,
      fontsDestDir: path.join(root, 'out', 'fonts'),
      iconB64Path: iconB64,
      iconDestPath: path.join(root, 'out', 'tray.png'),
    },
  };
}

test('copies exactly the three Inter weights and the license, and decodes the icon', () => {
  const { opts } = fixture();
  const result = prepareAssets(opts);
  assert.deepEqual(result.fonts.slice().sort(), [...FONTS, 'LICENSE-Inter-OFL.txt'].sort());
  assert.deepEqual(fs.readdirSync(opts.fontsDestDir).sort(), [...FONTS, 'LICENSE-Inter-OFL.txt'].sort());
  assert.equal(fs.readFileSync(path.join(opts.fontsDestDir, 'LICENSE-Inter-OFL.txt'), 'utf8'), 'OFL text');
  const icon = fs.readFileSync(opts.iconDestPath);
  assert.deepEqual(icon.subarray(0, 8), PNG_SIGNATURE);
  assert.equal(result.icon, opts.iconDestPath);
});

test('a missing font fails with a message naming the file', () => {
  const { opts } = fixture('inter-latin-600-normal.woff2');
  assert.throws(() => prepareAssets(opts), /inter-latin-600-normal\.woff2/);
});

test('running twice is harmless', () => {
  const { opts } = fixture();
  prepareAssets(opts);
  assert.doesNotThrow(() => prepareAssets(opts));
});
