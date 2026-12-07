const path = require('node:path');
const { isTrustedInstallerUrl, installerName } = require('./releases');

const MIN_INSTALLER_BYTES = 1_000_000;

// Downloads an older installer and runs it over the current install. Every side effect is injected.
// The version being left is blocked first, so auto-update does not put it straight back.
function createRollback({ fetch, writeFile, tmpDir, spawn, markBlocked, quit }) {
  async function run(target, leavingVersion) {
    try {
      if (!target || !isTrustedInstallerUrl(target.url, target.version)) return { ok: false, error: 'untrusted' };
      const res = await fetch(target.url);
      if (!res.ok) return { ok: false, error: `download ${res.status}` };
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength < MIN_INSTALLER_BYTES) return { ok: false, error: 'download incomplete' };
      const file = path.join(tmpDir(), installerName(target.version));
      await writeFile(file, buf);
      markBlocked(leavingVersion);
      spawn(file, ['/S', '--force-run']);
      quit();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : String(e) };
    }
  }
  return { run };
}

module.exports = { createRollback };
