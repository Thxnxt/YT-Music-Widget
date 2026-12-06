const MAX_ERROR = 60;
const HOVER_LABELS = { 0.1: '10%', 0.25: '25%', 0.5: '50%', 1: 'Off (no fade)' };
const SIZE_LABELS = { small: 'Small', medium: 'Medium', large: 'Large' };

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

function buildTrayTemplate({ settings, corners, cornerLabels, sizes, hoverOpacities, version, handlers, update, status, moving, discordStatus }) {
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
    {
      label: 'Move widget (drag the card)',
      type: 'checkbox',
      checked: Boolean(moving),
      enabled: settings.corner === 'custom',
      click: (item) => handlers.setMoving(item.checked),
    },
    {
      label: 'Size',
      submenu: sizes.map((s) => ({ label: SIZE_LABELS[s], type: 'radio', checked: settings.size === s, click: () => handlers.setSize(s) })),
    },
    {
      label: 'Opacity when hovered',
      submenu: hoverOpacities.map((o) => ({ label: HOVER_LABELS[o], type: 'radio', checked: settings.hoverOpacity === o, click: () => handlers.setHoverOpacity(o) })),
    },
    { label: 'Start with Windows', type: 'checkbox', checked: settings.autoStart, click: (item) => handlers.setAutoStart(item.checked) },
    { label: 'Discord status (show what I am playing)', type: 'checkbox', checked: Boolean(settings.discord), click: (item) => handlers.setDiscord(item.checked) },
    { label: settings.discordClientId ? 'Discord Application ID: set (paste a new one)' : 'Set Discord Application ID (copy it first)', click: () => handlers.pasteDiscordId() },
    ...(discordStatus ? [{ label: discordStatus, enabled: false }] : []),
    { label: 'Copy pairing token', click: () => handlers.copyToken() },
    { type: 'separator' },
    { label: `Version ${version}`, enabled: false },
    ...(status ? [{ label: status, enabled: false }] : []),
    ...updateItems(update, handlers),
    { label: 'Save debug log', click: () => handlers.saveDebugLog() },
    { label: 'Open extension folder', click: () => handlers.openExtensionFolder() },
    { type: 'separator' },
    { label: 'Quit', click: () => handlers.quit() },
  ];
}

module.exports = { buildTrayTemplate, shorten };
