const { compareVersions, parseVersion } = require('./versions');

const REPO = 'Thxnxt/YT-Music-Widget';
const LIMIT = 3;
// Versions before this one update themselves straight back to the newest release (they do not know the
// "pause updates after going back" rule), so going back to them cannot work and they are not offered.
const ROLLBACK_MIN_VERSION = '0.5.0';
const installerName = (version) => `YT-Music-Widget-Setup-${version}.exe`;

// The only installer address we will ever download and run: this repo's own release asset, over https.
function isTrustedInstallerUrl(url, version) {
  return url === `https://github.com/${REPO}/releases/download/v${version}/${installerName(version)}`;
}

// From GitHub's "list releases" answer: older, published releases that really carry the installer (a release
// whose build failed has only source code), newest first.
function pickRollbackTargets(releases, currentVersion, limit = LIMIT) {
  if (!Array.isArray(releases)) return [];
  const out = [];
  for (const r of releases) {
    if (!r || r.draft || r.prerelease || typeof r.tag_name !== 'string') continue;
    const parsed = parseVersion(r.tag_name);
    if (!parsed) continue;
    const version = parsed.join('.');
    if (compareVersions(version, currentVersion) >= 0) continue;
    if (compareVersions(version, ROLLBACK_MIN_VERSION) < 0) continue;
    const asset = (Array.isArray(r.assets) ? r.assets : []).find((a) => a && a.name === installerName(version));
    if (!asset || !isTrustedInstallerUrl(asset.browser_download_url, version)) continue;
    out.push({ version, url: asset.browser_download_url, publishedAt: r.published_at || '' });
  }
  return out.sort((a, b) => compareVersions(b.version, a.version)).slice(0, limit);
}

module.exports = { pickRollbackTargets, isTrustedInstallerUrl, installerName, REPO, ROLLBACK_MIN_VERSION };
