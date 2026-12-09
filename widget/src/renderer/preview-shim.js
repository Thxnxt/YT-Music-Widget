// Only active when the card runs inside the settings window's preview frame (there is no preload there).
// The settings window forwards the same events the main process sends to the real card.
(function () {
  if (window.widget) return;
  const handlers = { track: [], hover: [], accent: [], hoverOpacity: [], moveMode: [], controls: [] };
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || !e.data || typeof e.data !== 'object') return;
    const list = handlers[e.data.channel];
    if (list) list.forEach((cb) => cb(e.data.value));
  });
  const on = (name, map) => (cb) => handlers[name].push((v) => cb(map ? map(v) : v));
  window.widget = {
    onTrack: on('track'),
    onHover: on('hover', Boolean),
    onAccent: on('accent'),
    onHoverOpacity: on('hoverOpacity', Number),
    onMoveMode: on('moveMode', Boolean),
    onControls: on('controls', Boolean),
    control() {},
    dragStart() {},
    dragEnd() {},
    reportDisplay() {},
  };
  // after load, so renderer.js has registered its handlers before anything is sent
  window.addEventListener('load', () => window.parent.postMessage({ channel: 'preview-ready' }, '*'));
})();
