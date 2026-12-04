const { app, BrowserWindow, Tray, Menu, globalShortcut, screen, clipboard, nativeImage, dialog, shell, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { loadSettings, saveSettings, CORNERS } = require('./settings');
const { computeBounds } = require('./position');
const { createHoverWatcher } = require('./hover');
const { createDebugLog } = require('./debug-log');
const { buildTrayTemplate } = require('./tray-menu');
const { createUpdater } = require('./updater');
const { resolveSettingsDir } = require('./settings-path');
const { syncExtension } = require('./extension-sync');

const debugLog = createDebugLog();
const { createServer } = require('./server');
const { windowOptions, SIZE } = require('./window-options');

const PORT = 47821;
const HOTKEY = 'Control+Alt+M';
const CORNER_LABELS = {
  'top-left': 'Top left',
  'top-right': 'Top right',
  'bottom-left': 'Bottom left',
  'bottom-right': 'Bottom right',
};

const args = process.argv.slice(2);
const mockArg = args.find((a) => a === '--mock' || a.startsWith('--mock='));
const mockKind = mockArg && mockArg.includes('=') ? mockArg.split('=')[1] : 'normal';
const shotIdx = args.indexOf('--screenshot');
const shotPath = shotIdx >= 0 ? args[shotIdx + 1] : null;
const delayIdx = args.indexOf('--screenshot-delay');
const shotDelay = delayIdx >= 0 ? Number(args[delayIdx + 1]) || 1500 : 1500;

let win = null;
let tray = null;
let server = null;
let settings = null;
let settingsPath = null;
let hasTrack = false;
let lastPayload = null;
let lastTitle = null;

const MOCK_COVER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a0508"/>' +
      '<stop offset="1" stop-color="#d4141c"/></linearGradient></defs>' +
      '<rect width="200" height="200" fill="url(#g)"/>' +
      '<rect x="92" y="40" width="16" height="120" rx="6" fill="#050505"/></svg>',
  );

function mockTrack() {
  const long = mockKind === 'long';
  return {
    title: long
      ? 'A very long song title that keeps going and going and going เพลงภาษาไทยที่ยาวมากๆ ยาวเกินความกว้างของแผง 長いタイトルの曲'
      : 'Love Me',
    artist: long ? 'An Artist With An Extremely Long Name ศิลปินชื่อยาวมาก feat. Someone Else' : 'JMSN',
    cover: MOCK_COVER,
    position: 12,
    duration: 273,
    playing: true,
    receivedAt: Date.now(),
  };
}

function sendToRenderer(payload) {
  lastPayload = payload;
  if (win && !win.isDestroyed()) win.webContents.send('track-update', payload);
}

function reposition() {
  if (!win || win.isDestroyed()) return;
  win.setBounds(computeBounds(settings.corner, screen.getPrimaryDisplay().workArea, SIZE));
}

const hoverWatcher = createHoverWatcher({
  getBounds: () => win.getBounds(),
  getCursor: () => screen.getCursorScreenPoint(),
  onChange: (hovered) => {
    if (win && !win.isDestroyed()) win.webContents.send('hover-update', hovered);
  },
});

function applyVisibility() {
  if (!win || win.isDestroyed()) return;
  const shouldShow = settings.visible && hasTrack;
  if (shouldShow && !win.isVisible()) {
    win.showInactive();
    debugLog.add('visibility', { visible: true });
    hoverWatcher.start();
  } else if (!shouldShow && win.isVisible()) {
    hoverWatcher.stop();
    win.hide();
    debugLog.add('visibility', { visible: false });
    console.log('widget hidden');
  }
}

function clearTrack() {
  debugLog.add('clear', {});
  hasTrack = false;
  lastTitle = null;
  sendToRenderer(null);
  applyVisibility();
}

function handleMessage(msg) {
  if (msg.type === 'track') {
    const { type, ...track } = msg;
    debugLog.add('msg', { title: track.title, position: track.position, duration: track.duration, playing: track.playing, receivedAt: Date.now() });
    sendToRenderer({ ...track, receivedAt: Date.now() });
    hasTrack = true;
    if (track.title !== lastTitle) {
      lastTitle = track.title;
      console.log(`track shown: ${track.title}`);
    }
    applyVisibility();
  } else if (msg.type === 'clear') {
    clearTrack();
  }
  // 'ping' only refreshes the server's stale timer
}

function persist() {
  saveSettings(settingsPath, settings);
}

function setVisible(visible) {
  settings.visible = visible;
  persist();
  applyVisibility();
  buildMenu();
}

function setCorner(corner) {
  settings.corner = corner;
  persist();
  reposition();
  buildMenu();
}

// The extension ships inside the app. A stable copy in the user data folder is what the user loads in
// Opera once; every app update refreshes it and the extension reloads itself (see background.js).
const extensionSrcDir = app.isPackaged ? path.join(process.resourcesPath, 'extension') : path.join(__dirname, '..', '..', '..', 'extension');
const extensionDestDir = () => path.join(app.getPath('userData'), 'extension');
let extensionVersion;

function syncBundledExtension() {
  try {
    const result = syncExtension({ srcDir: extensionSrcDir, destDir: extensionDestDir() });
    extensionVersion = result.version;
    debugLog.add('extension-sync', result);
  } catch (e) {
    debugLog.add('extension-sync', { error: e.message });
  }
}

function saveDebugLog() {
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  const file = path.join(app.getPath('userData'), `debug-${stamp}.log`);
  fs.writeFileSync(file, debugLog.toText());
  shell.showItemInFolder(file);
}

function buildMenu() {
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate(
      buildTrayTemplate({
        settings,
        corners: CORNERS,
        cornerLabels: CORNER_LABELS,
        version: app.getVersion(),
        update: updateState,
        handlers: {
          setVisible,
          setCorner,
          copyToken: () => clipboard.writeText(settings.token),
          saveDebugLog,
          openExtensionFolder: () => shell.openPath(extensionDestDir()),
          checkUpdates: () => updater.checkNow(),
          restartToUpdate: () => updater.restartToUpdate(),
          quit: () => app.quit(),
        },
      }),
    ),
  );
}

ipcMain.on('debug-display', (_event, d) => {
  if (d && typeof d === 'object') debugLog.add('display', { title: d.title, elapsed: d.elapsed, duration: d.duration });
});

function createWindow() {
  win = new BrowserWindow(windowOptions(path.join(__dirname, '../renderer/preload.js')));
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  win.webContents.on('did-finish-load', () => {
    if (lastPayload) win.webContents.send('track-update', lastPayload);
  });
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  reposition();
}

async function startServer() {
  try {
    server = await createServer({
      extensionVersion,
      port: PORT,
      token: process.env.YTM_DEV_TOKEN || settings.token,
      onMessage: handleMessage,
      onDisconnect: clearTrack,
    });
    console.log(`listening on ${server.host}:${server.port}`);
  } catch (err) {
    dialog.showErrorBox('YT Music Widget', `Could not listen on port ${PORT}: ${err.message}`);
    app.quit();
  }
}

// Keep the settings (and pairing token) from the v0.1 portable build when it exists.
if (!mockArg) app.setPath('userData', resolveSettingsDir({ appData: app.getPath('appData') }));

let updateState = { status: 'unsupported' };
const updaterEnabled = app.isPackaged && !mockArg;
const updater = createUpdater({
  // electron-updater is only loaded in a packaged run, so mock/dev runs never touch it
  autoUpdater: updaterEnabled ? require('electron-updater').autoUpdater : null,
  isPackaged: updaterEnabled,
  onState: (s) => {
    updateState = s;
    if (s.status === 'error') debugLog.add('update', { error: s.error });
    buildMenu();
  },
});

if (!mockArg && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('window-all-closed', () => {
    // tray app: keep running without windows
  });

  app.whenReady().then(async () => {
    settingsPath = path.join(app.getPath('userData'), 'settings.json');
    settings = loadSettings(settingsPath);
    if (!mockArg) persist();

    createWindow();
    for (const evt of ['display-metrics-changed', 'display-added', 'display-removed']) {
      screen.on(evt, reposition);
    }

    if (mockArg) {
      settings.visible = true;
      hasTrack = true;
      sendToRenderer(mockTrack());
      win.showInactive();
      if (shotPath) {
        setTimeout(async () => {
          const img = await win.webContents.capturePage();
          fs.writeFileSync(shotPath, img.toPNG());
          app.quit();
        }, shotDelay);
      }
      return;
    }

    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '../../assets/tray.png')));
    tray.setToolTip('YT Music Widget');
    buildMenu();
    if (!globalShortcut.register(HOTKEY, () => setVisible(!settings.visible))) {
      console.error(`could not register hotkey ${HOTKEY}`);
    }
    if (!mockArg) syncBundledExtension();
    await startServer();
    updater.start();
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    updater.stop();
    if (server) server.close();
  });
}
