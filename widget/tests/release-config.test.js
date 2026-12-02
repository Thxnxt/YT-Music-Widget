const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('package.json dependencies are pinned exactly (no lockfile is committed)', () => {
  const pkg = require('../package.json');
  for (const group of ['dependencies', 'devDependencies']) {
    for (const [name, range] of Object.entries(pkg[group] || {})) {
      assert.match(range, /^\d+\.\d+\.\d+$/, `${group}.${name} = ${range}`);
    }
  }
});

test('release workflow completes a half-finished release from its assets, not from its existence', () => {
  const wf = fs.readFileSync(path.join(__dirname, '../../.github/workflows/release.yml'), 'utf8');
  assert.match(wf, /--json assets/, 'decides from the release assets');
  assert.match(wf, /concurrency:/, 'serialises runs');
  assert.doesNotMatch(wf, /exists == 'false'/, 'no step gated on bare release existence');
});
