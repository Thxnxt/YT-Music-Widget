(function () {
  const SEEK_TOLERANCE_S = 1.5;
  const RESYNC_MS = 10000;
  // Keep every frame well under the widget's 4096-byte limit even for emoji/CJK/control characters.
  const MAX_TEXT_CODEPOINTS = 200;
  const MAX_COVER_CHARS = 1024;

  function cap(s) {
    return Array.from(s).slice(0, MAX_TEXT_CODEPOINTS).join('');
  }

  function finiteOrZero(n) {
    return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
  }

  function bestCover(artwork) {
    let best = '';
    let bestWidth = -1;
    for (const art of Array.isArray(artwork) ? artwork : []) {
      if (!art || typeof art.src !== 'string') continue;
      const m = /^(\d+)x/.exec(art.sizes || '');
      const width = m ? Number(m[1]) : 0;
      if (width >= bestWidth) {
        best = art.src;
        bestWidth = width;
      }
    }
    return best.length > MAX_COVER_CHARS ? '' : best;
  }

  // YouTube Music chains consecutive songs on ONE <video> whose clock keeps running (position 9:37 of a
  // growing 11:12 while the song is really at 0:45 of 4:40), so the song's own timeline is read from
  // the player bar instead.
  function parseClock(str) {
    const parts = str.split(':').map(Number);
    if (parts.some((n) => !Number.isInteger(n) || n < 0)) return null;
    if (parts.length > 1 && parts.slice(1).some((n) => n > 59)) return null;
    return parts.reduce((total, n) => total * 60 + n, 0);
  }

  function parseTimeInfo(text) {
    const m = /^\s*(\d+(?::\d{1,2}){1,2})\s*\/\s*(\d+(?::\d{1,2}){1,2})\s*$/.exec(typeof text === 'string' ? text : '');
    if (!m) return null;
    const position = parseClock(m[1]);
    const duration = parseClock(m[2]);
    return position === null || !duration ? null : { position, duration };
  }

  function timelineFromDom({ timeInfoText, sliderValue, sliderMax }) {
    const fromText = parseTimeInfo(timeInfoText);
    if (fromText) return fromText;
    if (Number.isFinite(sliderValue) && sliderValue >= 0 && Number.isFinite(sliderMax) && sliderMax > 0) {
      return { position: sliderValue, duration: sliderMax };
    }
    return null;
  }

  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

  function buildSnapshot(mediaSession, video, timeline, videoId) {
    const meta = mediaSession && mediaSession.metadata;
    const title = meta && typeof meta.title === 'string' ? cap(meta.title.trim()) : '';
    if (!title) return null;
    const snapshot = {
      title,
      artist: typeof meta.artist === 'string' ? cap(meta.artist) : '',
      cover: bestCover(meta.artwork),
      position: timeline ? finiteOrZero(timeline.position) : video ? finiteOrZero(video.currentTime) : 0,
      duration: timeline ? finiteOrZero(timeline.duration) : video ? finiteOrZero(video.duration) : 0,
      playing: video ? !video.paused : mediaSession.playbackState === 'playing',
    };
    if (typeof videoId === 'string' && VIDEO_ID_RE.test(videoId)) snapshot.videoId = videoId;
    return snapshot;
  }

  function needsSend(prev, next, lastSentAt, now) {
    if (!prev && !next) return false;
    if (!prev || !next) return true;
    if (
      prev.title !== next.title ||
      prev.artist !== next.artist ||
      prev.cover !== next.cover ||
      prev.videoId !== next.videoId ||
      prev.playing !== next.playing ||
      prev.duration !== next.duration
    ) {
      return true;
    }
    const expected = prev.position + (prev.playing ? (now - lastSentAt) / 1000 : 0);
    if (Math.abs(expected - next.position) > SEEK_TOLERANCE_S) return true;
    return now - lastSentAt >= RESYNC_MS;
  }

  // YouTube Music can briefly report the new title while currentTime is still the old song's tail.
  // Hold such a sample until the position has restarted (or we have waited long enough).
  const SETTLE_POSITION_S = 5;
  const SETTLE_MAX_WAIT_MS = 2000;
  function titleChangeSettled(prevSent, next, waitedMs) {
    if (!prevSent || prevSent.title === next.title) return true;
    if (waitedMs >= SETTLE_MAX_WAIT_MS) return true;
    // the player bar can still show the previous song's length for a moment after the title changed
    const num = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
    const staleDuration = num(next.duration) && num(prevSent.duration) && next.duration === prevSent.duration;
    return next.position <= SETTLE_POSITION_S && !staleDuration;
  }

  // The page can hold more than one <video> (preloaded next song, a leftover from the previous one),
  // and document.querySelector('video') may return a stale one that keeps the old song's time.
  // Prefer the element that most recently fired play/timeupdate; otherwise a playing one.
  function pickVideo(videos, lastActive) {
    const list = Array.from(videos || []);
    if (!list.length) return null;
    if (lastActive && list.includes(lastActive)) return lastActive;
    return (
      list.find((v) => !v.paused && !v.ended && v.readyState > 0) ||
      list.find((v) => v.readyState > 0 && v.duration > 0) ||
      list[0]
    );
  }

  const api = { buildSnapshot, needsSend, titleChangeSettled, pickVideo, parseTimeInfo, timelineFromDom };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.YtmLib = Object.assign(globalThis.YtmLib || {}, api);
})();
