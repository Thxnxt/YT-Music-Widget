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

  function buildSnapshot(mediaSession, video) {
    const meta = mediaSession && mediaSession.metadata;
    const title = meta && typeof meta.title === 'string' ? cap(meta.title.trim()) : '';
    if (!title) return null;
    return {
      title,
      artist: typeof meta.artist === 'string' ? cap(meta.artist) : '',
      cover: bestCover(meta.artwork),
      position: video ? finiteOrZero(video.currentTime) : 0,
      duration: video ? finiteOrZero(video.duration) : 0,
      playing: video ? !video.paused : mediaSession.playbackState === 'playing',
    };
  }

  function needsSend(prev, next, lastSentAt, now) {
    if (!prev && !next) return false;
    if (!prev || !next) return true;
    if (
      prev.title !== next.title ||
      prev.artist !== next.artist ||
      prev.cover !== next.cover ||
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
    return next.position <= SETTLE_POSITION_S || waitedMs >= SETTLE_MAX_WAIT_MS;
  }

  const api = { buildSnapshot, needsSend, titleChangeSettled };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.YtmLib = Object.assign(globalThis.YtmLib || {}, api);
})();
