(function () {
  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function formatTime(sec) {
    if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '00:00';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function interpolate(track, now) {
    const elapsed = track.playing ? Math.max(0, (now - track.receivedAt) / 1000) : 0;
    const pos = track.position + elapsed;
    return track.duration > 0 ? Math.min(pos, track.duration) : pos;
  }

  function progressFraction(elapsed, duration) {
    if (!Number.isFinite(duration) || duration <= 0) return 0;
    if (!Number.isFinite(elapsed) || elapsed <= 0) return 0;
    return Math.min(1, elapsed / duration);
  }

  const api = { formatTime, interpolate, progressFraction };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.Progress = api;
})();
