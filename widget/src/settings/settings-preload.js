const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('settingsApi', {
  getState: () => ipcRenderer.invoke('ui:state'),
  onState: (cb) => ipcRenderer.on('ui:state', (_e, s) => cb(s)),
  // channel: track | accent | hoverOpacity | hover is local | moveMode; value as the card expects it
  onPreview: (cb) => ipcRenderer.on('ui:preview', (_e, m) => cb(m)),
  set: (key, value) => ipcRenderer.invoke('ui:set', key, value),
  act: (name, arg) => ipcRenderer.invoke('ui:action', name, arg),
});
