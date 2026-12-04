(function () {
  // Returns 1, 0, -1, or null when either side is not a dotted-number version.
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

  // The widget offers the extension version it ships. Reload (re-reading the unpacked folder) only for a
  // newer one, and never twice for the same version: if the loaded folder is not the one the widget
  // keeps up to date, a reload would not change anything and we must not loop.
  function shouldReload(running, offered, alreadyTried) {
    return compareVersions(offered, running) === 1 && alreadyTried !== offered;
  }

  const api = { compareVersions, shouldReload };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.YtmLib = Object.assign(globalThis.YtmLib || {}, api);
})();
