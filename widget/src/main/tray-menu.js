function updateItems(update, handlers) {
  if (!update) return [];
  const items = [];
  const busy = { checking: 'Checking for updates…', downloading: 'Downloading update…', unsupported: 'Updates unavailable (dev build)' };
  if (busy[update.status]) items.push({ label: busy[update.status], enabled: false });
  else items.push({ label: 'Check for updates', click: () => handlers.checkUpdates() });
  if (update.status === 'ready') {
    items.push({ label: `Restart to update (v${update.version})`, click: () => handlers.restartToUpdate() });
  }
  if (update.status === 'error') items.push({ label: `Update failed: ${update.error}`, enabled: false });
  return items;
}

function buildTrayTemplate({ settings, corners, cornerLabels, version, handlers, update }) {
  return [
    { label: 'Show widget', type: 'checkbox', checked: settings.visible, click: (item) => handlers.setVisible(item.checked) },
    {
      label: 'Corner',
      submenu: corners.map((c) => ({
        label: cornerLabels[c],
        type: 'radio',
        checked: settings.corner === c,
        click: () => handlers.setCorner(c),
      })),
    },
    { label: 'Copy pairing token', click: () => handlers.copyToken() },
    { type: 'separator' },
    { label: `Version ${version}`, enabled: false },
    ...updateItems(update, handlers),
    { label: 'Save debug log', click: () => handlers.saveDebugLog() },
    { label: 'Open extension folder', click: () => handlers.openExtensionFolder() },
    { type: 'separator' },
    { label: 'Quit', click: () => handlers.quit() },
  ];
}

module.exports = { buildTrayTemplate };
