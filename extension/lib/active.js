(function () {
  // entries: Array<{tabId, snapshot, updatedAt}>. Prefer a playing tab, then the most recently updated.
  function pickActiveEntry(entries) {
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
    return best;
  }

  function pickActive(entries) {
    const best = pickActiveEntry(entries);
    return best ? best.snapshot : null;
  }

  // the tab whose player the widget's buttons should drive
  function pickActiveTabId(entries) {
    const best = pickActiveEntry(entries);
    return best ? best.tabId : null;
  }

  const api = { pickActive, pickActiveTabId };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.YtmLib = Object.assign(globalThis.YtmLib || {}, api);
})();
