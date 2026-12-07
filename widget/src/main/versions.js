// Dotted version numbers ("0.4.10", with or without a leading v) compared numerically.
function parse(v) {
  const m = /^v?(\d+(?:\.\d+)*)$/.exec(String(v == null ? '' : v).trim());
  return m ? m[1].split('.').map(Number) : null;
}

// -1, 0 or 1. Something that is not a version sorts lowest.
function compareVersions(a, b) {
  const x = parse(a);
  const y = parse(b);
  if (!x && !y) return 0;
  if (!x) return -1;
  if (!y) return 1;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

module.exports = { compareVersions, parseVersion: parse };
