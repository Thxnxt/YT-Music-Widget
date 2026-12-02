const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('widget', {
  // cb receives a track ({title, artist, cover, position, duration, playing, receivedAt}) or null to clear.
  onTrack: (cb) => ipcRenderer.on('track-update', (_event, track) => cb(track)),
  // cb receives true while the pointer is over the card.
  onHover: (cb) => ipcRenderer.on('hover-update', (_event, hovered) => cb(Boolean(hovered))),
  // what the card currently shows, for the tray's debug log
  reportDisplay: (d) => ipcRenderer.send('debug-display', { title: String(d.title), elapsed: String(d.elapsed), duration: String(d.duration) }),
});
