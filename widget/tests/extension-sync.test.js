const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { syncExtension, readVersion } = require('../src/main/extension-sync');

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-sync-'));
}
function makeExt(dir, version, extra = {}) {
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ version }));
  fs.writeFileSync(path.join(dir, 'lib', 'a.js'), `// ${version}`);
  for (const [name, body] of Object.entries(extra)) fs.writeFileSync(path.join(dir, name), body);
}

test('copies the bundled extension when the destination does not exist', () => {
  const src = tmp(), dest = path.join(tmp(), 'extension');
  makeExt(src, '0.2.4');
  assert.deepEqual(syncExtension({ srcDir: src, destDir: dest }), { updated: true, version: '0.2.4' });
  assert.equal(readVersion(dest), '0.2.4');
  assert.equal(fs.readFileSync(path.join(dest, 'lib', 'a.js'), 'utf8'), '// 0.2.4');
});

test('does nothing when the destination already has the same version', () => {
  const src = tmp(), dest = tmp();
  makeExt(src, '0.2.4');
  makeExt(dest, '0.2.4', { 'marker.txt': 'keep' });
  assert.deepEqual(syncExtension({ srcDir: src, destDir: dest }), { updated: false, version: '0.2.4' });
  assert.ok(fs.existsSync(path.join(dest, 'marker.txt')));
});

test('replaces an older destination completely, dropping files that no longer exist', () => {
  const src = tmp(), dest = tmp();
  makeExt(src, '0.2.5');
  makeExt(dest, '0.2.4', { 'old.js': 'x' });
  assert.deepEqual(syncExtension({ srcDir: src, destDir: dest }), { updated: true, version: '0.2.5' });
  assert.equal(readVersion(dest), '0.2.5');
  assert.equal(fs.existsSync(path.join(dest, 'old.js')), false);
});

test('a missing or broken source throws a clear error and leaves the destination alone', () => {
  const dest = tmp();
  makeExt(dest, '0.2.4');
  assert.throws(() => syncExtension({ srcDir: path.join(tmp(), 'nope'), destDir: dest }), /manifest/i);
  assert.equal(readVersion(dest), '0.2.4');
});

test('readVersion returns null for a folder without a readable manifest', () => {
  assert.equal(readVersion(tmp()), null);
});
