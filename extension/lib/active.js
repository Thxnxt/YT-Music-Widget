(function () {
  // entries: Array<{tabId, snapshot, updatedAt}>. Prefer a playing tab, then the most recently updated.
  function pickActive(entries) {
    let best = null;
    for (const e of entries) {
      if (
        !best ||
        (e.snapshot.playing && !best.snapshot.playing) ||
        (e.snapshot.playing === best.snapshot.playing && e.updatedAt > best.updatedAt)
      ) {
        best = e;
      }
    }
    return best ? best.snapshot : null;
  }

  const api = { pickActive };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.YtmLib = Object.assign(globalThis.YtmLib || {}, api);
})();
