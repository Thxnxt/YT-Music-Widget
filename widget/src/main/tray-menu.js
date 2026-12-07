const MAX_ERROR = 60;

function shorten(text, max = MAX_ERROR) {
  const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function updateItems(update, handlers) {
  if (!update) return [];
  const items = [];
  const busy = { checking: 'Checking for updates…', downloading: 'Downloading update…', unsupported: 'Updates unavailable (dev build)' };
  if (busy[update.status]) items.push({ label: busy[update.status], enabled: false });
  else items.push({ label: 'Check for updates', click: () => handlers.checkUpdates() });
  if (update.status === 'ready') {
    items.push({ label: `Restart to update (v${update.version})`, click: () => handlers.restartToUpdate() });
  }
  if (update.status === 'error') items.push({ label: `Update failed: ${shorten(update.error)}`, enabled: false });
  return items;
}

// The tray is the quick menu; every setting lives in the settings window.
function buildTrayTemplate({ settings, version, handlers, update, status, discordStatus }) {
  return [
    { label: 'Open settings', click: () => handlers.openSettings() },
    { type: 'separator' },
    { label: 'Show widget', type: 'checkbox', checked: settings.visible, click: (item) => handlers.setVisible(item.checked) },
    { label: 'Discord status (show what I am playing)', type: 'checkbox', checked: Boolean(settings.discord), click: (item) => handlers.setDiscord(item.checked) },
    ...(discordStatus ? [{ label: discordStatus, enabled: false }] : []),
    { type: 'separator' },
    { label: `Version ${version}`, enabled: false },
    ...(status ? [{ label: status, enabled: false }] : []),
    ...updateItems(update, handlers),
    { type: 'separator' },
    { label: 'Quit', click: () => handlers.quit() },
  ];
}

module.exports = { buildTrayTemplate, shorten };
