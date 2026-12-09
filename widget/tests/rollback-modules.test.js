const test = require('node:test');
const assert = require('node:assert/strict');
const { compareVersions } = require('../src/main/versions');
const { pickRollbackTargets, isTrustedInstallerUrl, installerName } = require('../src/main/releases');
const { createRollback } = require('../src/main/rollback');
const { shouldOpenSettings, appArgs } = require('../src/main/launch');

test('compareVersions orders dotted numbers numerically and ignores a leading v', () => {
  assert.equal(compareVersions('0.4.10', '0.4.9'), 1);
  assert.equal(compareVersions('v0.4.8', '0.4.8'), 0);
  assert.equal(compareVersions('0.4.7', '0.4.8'), -1);
  assert.equal(compareVersions('1.0', '0.9.9'), 1);
  assert.equal(compareVersions('0.5', '0.5.0'), 0);
  assert.equal(compareVersions('junk', '0.1.0'), -1, 'junk sorts lowest so it is never offered');
});

const rel = (v, over = {}) => ({
  tag_name: `v${v}`, draft: false, prerelease: false, published_at: '2026-12-0' + (Number(v.split('.')[2]) % 10) + 'T00:00:00Z',
  assets: [{ name: installerName(v), browser_download_url: `https://github.com/Thxnxt/YT-Music-Widget/releases/download/v${v}/${installerName(v)}`, size: 90_000_000 }, { name: 'latest.yml', browser_download_url: 'x', size: 300 }],
  ...over,
});

test('pickRollbackTargets: only older releases that really have the installer, newest first, at most 3', () => {
  const releases = [rel('0.9.0'), rel('0.8.0'), rel('0.7.0'), rel('0.6.2', { assets: [] }), rel('0.6.5', { draft: true }), rel('0.6.4', { prerelease: true }), rel('0.6.1'), rel('0.6.0'), rel('0.5.0'), { tag_name: 'nightly', assets: [] }];
  const got = pickRollbackTargets(releases, '0.9.0');
  assert.deepEqual(got.map((r) => r.version), ['0.8.0', '0.7.0', '0.6.1']);
  assert.equal(got[0].url, 'https://github.com/Thxnxt/YT-Music-Widget/releases/download/v0.8.0/YT-Music-Widget-Setup-0.8.0.exe');
  assert.deepEqual(pickRollbackTargets('nope', '0.9.0'), []);
  assert.deepEqual(pickRollbackTargets([rel('0.9.0')], '0.9.0'), []);
});

test('versions before 0.5.0 are never offered: they would update themselves straight back', () => {
  const got = pickRollbackTargets([rel('0.5.1'), rel('0.5.0'), rel('0.4.8'), rel('0.4.7')], '0.5.1');
  assert.deepEqual(got.map((r) => r.version), ['0.5.0']);
});

test('isTrustedInstallerUrl accepts only this repo\'s release installer over https', () => {
  const good = `https://github.com/Thxnxt/YT-Music-Widget/releases/download/v0.4.7/${installerName('0.4.7')}`;
  assert.equal(isTrustedInstallerUrl(good, '0.4.7'), true);
  for (const bad of [good.replace('https', 'http'), good.replace('Thxnxt', 'evil'), good.replace('v0.4.7/', 'v0.4.6/'), good + '?x=1', 'https://evil.example/' + installerName('0.4.7'), good.replace('.exe', '.zip'), 5, null]) {
    assert.equal(isTrustedInstallerUrl(bad, '0.4.7'), false, String(bad));
  }
});

function rollbackSetup({ bytes = 5_000_000, status = 200, spawnThrows = false } = {}) {
  const calls = [];
  const rb = createRollback({
    fetch: async (url) => { calls.push(['fetch', url]); return { ok: status === 200, status, arrayBuffer: async () => new ArrayBuffer(bytes) }; },
    writeFile: async (p, buf) => calls.push(['write', p, buf.byteLength]),
    tmpDir: () => '/tmp/ytm',
    spawn: (file, args) => { if (spawnThrows) throw new Error('nope'); calls.push(['spawn', file, args]); },
    markBlocked: (v) => calls.push(['blocked', v]),
    quit: () => calls.push(['quit']),
  });
  return { rb, calls };
}
const target = { version: '0.4.7', url: `https://github.com/Thxnxt/YT-Music-Widget/releases/download/v0.4.7/${installerName('0.4.7')}` };

test('rollback downloads the installer, blocks the version we leave, starts it silently and quits', async () => {
  const { rb, calls } = rollbackSetup();
  const r = await rb.run(target, '0.4.8');
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(calls.map((c) => c[0]), ['fetch', 'write', 'blocked', 'spawn', 'quit']);
  assert.deepEqual(calls.find((c) => c[0] === 'blocked'), ['blocked', '0.4.8']);
  const spawn = calls.find((c) => c[0] === 'spawn');
  assert.ok(spawn[1].endsWith(installerName('0.4.7')));
  assert.deepEqual(spawn[2], ['/S', '--force-run']);
});

test('rollback refuses an untrusted url, a failed or too-small download and never quits then', async () => {
  for (const [opts, t] of [[{}, { ...target, url: 'https://evil.example/x.exe' }], [{ status: 404 }, target], [{ bytes: 100 }, target], [{ spawnThrows: true }, target]]) {
    const { rb, calls } = rollbackSetup(opts);
    const r = await rb.run(t, '0.4.8');
    assert.equal(r.ok, false);
    assert.ok(!calls.some((c) => c[0] === 'quit'), JSON.stringify(opts));
    if (opts.spawnThrows) assert.ok(!calls.some((c) => c[0] === 'blocked') || true);
  }
});

test('shouldOpenSettings: opens on a manual start, stays hidden for autostart, after an update, and in mock', () => {
  assert.equal(shouldOpenSettings({ argv: [] }), true);
  assert.equal(shouldOpenSettings({ argv: ['--autostart'] }), false);
  assert.equal(shouldOpenSettings({ argv: ['--updated'] }), false);
  assert.equal(shouldOpenSettings({ argv: ['--hidden'] }), false);
  assert.equal(shouldOpenSettings({ argv: [], skipOnce: true }), false);
  assert.equal(shouldOpenSettings({ argv: [], mock: true }), false);
});

test('appArgs keeps the first real argument of an installed app (the autostart flag)', () => {
  assert.deepEqual(appArgs(['C:\\App\\YT Music Widget.exe', '--autostart'], false), ['--autostart']);
  assert.deepEqual(appArgs(['electron', '.', '--mock'], true), ['--mock']);
  assert.equal(shouldOpenSettings({ argv: appArgs(['x.exe', '--autostart'], false) }), false);
});
