const REJECTED_WINDOW_MS = 60000;

// 1 / 0 / -1, or null when either side is not a dotted-number version.
function compareVersions(a, b) {
  const parse = (v) => (typeof v === 'string' && /^\d+(\.\d+)*$/.test(v) ? v.split('.').map(Number) : null);
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

// 'ok' | 'old' | 'rejected' | 'no' - the same decision as the tray line, as a code for the settings window.
function statusCode({ connected, rejectedAt, now, extVersion, bundledVersion }) {
  if (connected) {
    const old = !extVersion || (bundledVersion && compareVersions(extVersion, bundledVersion) === -1);
    return old ? 'old' : 'ok';
  }
  return rejectedAt && now - rejectedAt < REJECTED_WINDOW_MS ? 'rejected' : 'no';
}

// One line for the tray. extVersion is what the connected extension reported (null for versions before 0.3.0,
// which did not report one).
function statusLabel({ connected, rejectedAt, now, extVersion, bundledVersion }) {
  if (connected) {
    const old = !extVersion || (bundledVersion && compareVersions(extVersion, bundledVersion) === -1);
    return old ? 'Extension: outdated — remove it and load again from Open extension folder' : 'Extension: connected';
  }
  if (rejectedAt && now - rejectedAt < REJECTED_WINDOW_MS) return 'Extension: wrong pairing token — paste it again';
  return 'Extension: not connected';
}

module.exports = { compareVersions, statusLabel, statusCode, REJECTED_WINDOW_MS };
