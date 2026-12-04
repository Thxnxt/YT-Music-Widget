const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('widget', {
  // cb receives a track ({title, artist, cover, position, duration, playing, receivedAt}) or null to clear.
  onTrack: (cb) => ipcRenderer.on('track-update', (_event, track) => cb(track)),
  // cb receives true while the pointer is over the card.
  onHover: (cb) => ipcRenderer.on('hover-update', (_event, hovered) => cb(Boolean(hovered))),
  // cb receives {r,g,b} (colour of the current cover) or null for the default colours.
  onAccent: (cb) => ipcRenderer.on('accent-update', (_event, rgb) => cb(rgb)),
  // cb receives the card opacity (0.1 to 1) used while the pointer is over it.
  onHoverOpacity: (cb) => ipcRenderer.on('hover-opacity', (_event, v) => cb(Number(v))),
  // cb receives true while the card is in move mode (it takes the mouse so it can be dragged).
  onMoveMode: (cb) => ipcRenderer.on('move-mode', (_event, on) => cb(Boolean(on))),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.send('drag-end'),
  // what the card currently shows, for the tray's debug log
  reportDisplay: (d) => ipcRenderer.send('debug-display', { title: String(d.title), elapsed: String(d.elapsed), duration: String(d.duration) }),
});
