(function () {
  const { buildSnapshot, needsSend, titleChangeSettled, pickVideo, timelineFromDom } = globalThis.YtmLib;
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

  function readTimeline() {
    const bar = document.querySelector('ytmusic-player-bar');
    if (!bar) return null;
    const info = bar.querySelector('.time-info');
    const slider = bar.querySelector('#progress-bar');
    const attr = (name) => (slider ? Number(slider.getAttribute(name)) : NaN);
    return timelineFromDom({
      timeInfoText: info ? info.textContent : '',
      sliderValue: slider ? (slider.hasAttribute('aria-valuenow') ? attr('aria-valuenow') : Number(slider.value)) : NaN,
      sliderMax: slider ? (slider.hasAttribute('aria-valuemax') ? attr('aria-valuemax') : Number(slider.max)) : NaN,
    });
  }

  function sample() {
    const video = pickVideo(document.querySelectorAll('video'), activeVideo);
    const snapshot = buildSnapshot(navigator.mediaSession, video, readTimeline(), new URLSearchParams(location.search).get('v'));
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

  // The widget's playback buttons press the same buttons as the player bar.
  const BUTTONS = { prev: '.previous-button', toggle: '.play-pause-button', next: '.next-button' };
  function runCommand(action) {
    if (!Object.prototype.hasOwnProperty.call(BUTTONS, action)) return;
    const button = document.querySelector(`ytmusic-player-bar ${BUTTONS[action]}`);
    if (button) {
      button.click();
      return;
    }
    const video = pickVideo(document.querySelectorAll('video'), activeVideo);
    if (video && action === 'toggle') (video.paused ? video.play() : video.pause());
  }
  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.kind === 'command') runCommand(msg.action);
    });
  } catch {
    // extension was reloaded: this content script is orphaned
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
