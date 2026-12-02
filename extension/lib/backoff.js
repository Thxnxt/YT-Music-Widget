(function () {
  const BASE_MS = 1000;
  const MAX_MS = 15000;

  function nextDelay(attempt) {
    return Math.min(MAX_MS, BASE_MS * 2 ** Math.min(attempt, 10));
  }

  const api = { nextDelay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.YtmLib = Object.assign(globalThis.YtmLib || {}, api);
})();
