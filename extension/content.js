(function () {
  const { buildSnapshot, needsSend, titleChangeSettled, pickVideo } = globalThis.YtmLib;
  let activeVideo = null;
  let lastSent = null;
  let lastSentAt = 0;
  let changePendingSince = 0;

  function send(snapshot) {
    try {
      chrome.runtime.sendMessage({ kind: 'snapshot', snapshot }).catch(() => {});
    } catch {
      // extension was reloaded or updated: this content script is orphaned, nothing to do
    }
  }

  function sample() {
    const snapshot = buildSnapshot(navigator.mediaSession, pickVideo(document.querySelectorAll('video'), activeVideo));
    const now = Date.now();
    if (snapshot && lastSent && snapshot.title !== lastSent.title) {
      if (!changePendingSince) changePendingSince = now;
      if (!titleChangeSettled(lastSent, snapshot, now - changePendingSince)) return;
    } else {
      changePendingSince = 0;
    }
    if (needsSend(lastSent, snapshot, lastSentAt, now)) {
      lastSent = snapshot;
      lastSentAt = now;
      changePendingSince = 0;
      send(snapshot);
    }
  }

  setInterval(sample, 1000);
  // media events do not bubble, so listen in the capture phase on the document
  for (const evt of ['play', 'pause', 'seeked', 'loadedmetadata']) document.addEventListener(evt, sample, true);
  // the element that is really playing fires these; a stale or preloading one does not
  for (const evt of ['play', 'playing', 'timeupdate']) {
    document.addEventListener(evt, (e) => { if (e.target && e.target.tagName === 'VIDEO') activeVideo = e.target; }, true);
  }
  window.addEventListener('pagehide', () => send(null));
  sample();
})();
