const { app, BrowserWindow, Tray, Menu, globalShortcut, screen, clipboard, nativeImage, dialog, shell, ipcMain, net } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { loadSettings, saveSettings, CORNERS } = require('./settings');
const { computeBounds, clampPosition } = require('./position');
const { createHoverWatcher } = require('./hover');
const { createDebugLog } = require('./debug-log');
const { buildTrayTemplate } = require('./tray-menu');
const { createUpdater, isUpdaterEnabled } = require('./updater');
const { resolveSettingsDir } = require('./settings-path');
const { syncExtension } = require('./extension-sync');
const { SIZES, HOVER_OPACITIES, scaleFor, scaledSize } = require('./sizes');
const { createDragger } = require('./drag');
const { createCoverColorLoader } = require('./cover-color');
const { statusLabel } = require('./extension-status');
const { createDiscordPresence, pipePaths, connectFirst, statusLabel: discordStatusLabel, CLIENT_ID_RE } = require('./discord');
const nodeNet = require('node:net');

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
  custom: 'Custom',
};
// Dragging shorter than this does not count as moving the card (so a plain click does not lock it).
const MIN_DRAG_PX = 3;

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
let moveMode = false;
let connected = false;
let rejectedAt = null;
let extVersion = null;
let accentFor = null;
let lastAccent = null;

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

const currentSize = () => scaledSize(SIZE, settings.size);

function workAreaFor() {
  if (settings.corner === 'custom' && settings.customPosition) return screen.getDisplayNearestPoint(settings.customPosition).workArea;
  return screen.getPrimaryDisplay().workArea;
}

function reposition() {
  if (!win || win.isDestroyed()) return;
  win.setBounds(computeBounds(settings.corner, workAreaFor(), currentSize(), undefined, settings.customPosition));
}

function sendToWindow(channel, value) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, value);
}

// Size is the page zoom (the layout is fixed at 540 x 80 CSS px) plus a window of the same scaled size.
function applySize() {
  if (!win || win.isDestroyed()) return;
  win.webContents.setZoomFactor(scaleFor(settings.size));
  reposition();
}

const hoverWatcher = createHoverWatcher({
  // the poll can fire once more while the app quits and the window is already gone
  getBounds: () => (win && !win.isDestroyed() ? win.getBounds() : { x: 0, y: 0, width: 0, height: 0 }),
  getCursor: () => screen.getCursorScreenPoint(),
  onChange: (hovered) => {
    if (win && !win.isDestroyed()) win.webContents.send('hover-update', hovered);
  },
});

function applyVisibility() {
  if (!win || win.isDestroyed()) return;
  const shouldShow = settings.visible && (hasTrack || moveMode);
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
  discord.update(null);
  hasTrack = false;
  lastTitle = null;
  accentFor = null;
  setAccent(null);
  sendToRenderer(null);
  applyVisibility();
}

function setAccent(rgb) {
  lastAccent = rgb;
  sendToWindow('accent-update', rgb);
}

function decodeCover(buffer) {
  const img = nativeImage.createFromBuffer(buffer);
  if (img.isEmpty()) return null;
  const small = img.resize({ width: 16, height: 16, quality: 'good' });
  const { width, height } = small.getSize();
  return { bitmap: small.toBitmap(), width, height };
}
const coverColor = createCoverColorLoader({ fetchFn: (url, opts) => net.fetch(url, opts), decode: decodeCover });

// The previous colour stays until the new cover's colour is ready; a failed lookup goes back to the default look.
function updateAccent(url) {
  if (url === accentFor) return;
  accentFor = url;
  if (!url) return setAccent(null);
  coverColor(url)
    .then((rgb) => {
      if (accentFor === url) setAccent(rgb);
    })
    .catch(() => {
      if (accentFor === url) setAccent(null);
    });
}

function handleMessage(msg) {
  const reported = msg.ext || null;
  if (reported !== extVersion) {
    extVersion = reported;
    buildMenu();
  }
  if (msg.type === 'track') {
    const { type, ...track } = msg;
    debugLog.add('msg', { title: track.title, position: track.position, duration: track.duration, playing: track.playing, receivedAt: Date.now() });
    sendToRenderer({ ...track, receivedAt: Date.now() });
    discord.update(track);
    updateAccent(track.cover || null);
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
  if (corner === 'custom' && !settings.customPosition && win && !win.isDestroyed()) {
    // start from where the card is now
    const b = win.getBounds();
    settings.customPosition = { x: b.x, y: b.y };
  }
  persist();
  reposition();
  // choosing Custom lets the card be dragged right away; any corner locks it again
  setMoveMode(corner === 'custom');
}

function setMoveMode(on) {
  moveMode = on;
  if (!on) dragger.stop();
  if (on && !settings.visible) {
    // a hidden card cannot be placed
    settings.visible = true;
    persist();
  }
  if (win && !win.isDestroyed()) {
    win.setIgnoreMouseEvents(!on);
    win.webContents.send('move-mode', on);
  }
  applyVisibility();
  buildMenu();
}

const dragger = createDragger({
  getCursor: () => screen.getCursorScreenPoint(),
  getBounds: () => win.getBounds(),
  setBounds: (b) => {
    if (win && !win.isDestroyed()) win.setBounds(b);
  },
});
let dragStartPos = null;
let dragFailsafe = null;
const MAX_DRAG_MS = 60000;

function startDrag() {
  if (!moveMode || !win || win.isDestroyed()) return;
  const b = win.getBounds();
  dragStartPos = { x: b.x, y: b.y };
  dragger.start();
  // if the mouse-up never reaches the window, the card must not keep following the cursor forever
  clearTimeout(dragFailsafe);
  dragFailsafe = setTimeout(endDrag, MAX_DRAG_MS);
}

function endDrag() {
  clearTimeout(dragFailsafe);
  if (!dragger.isDragging() || !win || win.isDestroyed()) return;
  dragger.stop();
  const b = win.getBounds();
  const center = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
  settings.customPosition = clampPosition({ x: b.x, y: b.y }, screen.getDisplayNearestPoint(center).workArea, currentSize());
  persist();
  reposition();
  debugLog.add('moved', settings.customPosition);
  // after a real drag the card locks itself again so it never keeps blocking clicks by accident
  const moved = dragStartPos && Math.hypot(b.x - dragStartPos.x, b.y - dragStartPos.y) >= MIN_DRAG_PX;
  if (moved) setMoveMode(false);
}

function setSize(name) {
  if (!SIZES.includes(name)) return;
  settings.size = name;
  persist();
  applySize();
  buildMenu();
}

function setHoverOpacity(value) {
  if (!HOVER_OPACITIES.includes(value)) return;
  settings.hoverOpacity = value;
  persist();
  sendToWindow('hover-opacity', value);
  buildMenu();
}

// Only an installed build can register itself to start with Windows (a portable exe lives in a temp folder).
const installedBuild = isUpdaterEnabled({ isPackaged: app.isPackaged, mock: Boolean(mockArg), env: process.env });

function applyAutoStart() {
  if (!installedBuild) return;
  try {
    app.setLoginItemSettings({ openAtLogin: settings.autoStart });
  } catch (e) {
    debugLog.add('autostart', { error: e.message });
  }
}

function setAutoStart(on) {
  settings.autoStart = Boolean(on);
  persist();
  applyAutoStart();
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

const discord = createDiscordPresence({
  connect: () => connectFirst(pipePaths(process.platform, process.env), (p) => nodeNet.createConnection(p)),
  log: (event, detail) => debugLog.add('discord', { event, detail }),
  onStatus: () => buildMenu(),
});

function setDiscord(on) {
  if (on && !settings.discordClientId) {
    dialog.showMessageBox({
      type: 'info',
      title: 'YT Music Widget',
      message: 'Set the Discord Application ID first',
      detail:
        'Create a free application at discord.com/developers/applications, copy its Application ID, then choose "Set Discord Application ID" in this menu.',
    });
    buildMenu();
    return;
  }
  settings.discord = Boolean(on);
  persist();
  discord.setEnabled(settings.discord);
  buildMenu();
}

// readText can hand back a promise in newer Electron versions, so wait for it either way
async function pasteDiscordId() {
  let text = '';
  try {
    text = String(await clipboard.readText()).trim();
  } catch (e) {
    debugLog.add('discord', { event: 'clipboard-error', detail: e.message });
  }
  if (!CLIENT_ID_RE.test(text)) {
    dialog.showErrorBox('YT Music Widget', 'The clipboard does not hold a Discord Application ID (a number of 17-20 digits). Copy it from the Developer Portal and try again.');
    return;
  }
  settings.discordClientId = text;
  persist();
  discord.setClientId(text);
  dialog.showMessageBox({ type: 'info', title: 'YT Music Widget', message: 'Discord Application ID saved', detail: 'Now tick "Discord status" in the menu.' });
  buildMenu();
}

function saveDebugLog() {
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  const file = path.join(app.getPath('userData'), `debug-${stamp}.log`);
  try {
    fs.writeFileSync(file, debugLog.toText());
    shell.showItemInFolder(file);
  } catch (e) {
    dialog.showErrorBox('YT Music Widget', `Could not save the debug log: ${e.message}`);
  }
}

function currentStatus() {
  return statusLabel({ connected, rejectedAt, now: Date.now(), extVersion, bundledVersion: extensionVersion });
}

function buildMenu() {
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate(
      buildTrayTemplate({
        settings,
        corners: CORNERS,
        cornerLabels: CORNER_LABELS,
        sizes: SIZES,
        hoverOpacities: HOVER_OPACITIES,
        version: app.getVersion(),
        update: updateState,
        status: currentStatus(),
        moving: moveMode,
        discordStatus: discordStatusLabel(discord.getState()),
        handlers: {
          setVisible,
          setCorner,
          setMoving: setMoveMode,
          setSize,
          setHoverOpacity,
          setAutoStart,
          setDiscord,
          pasteDiscordId,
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

ipcMain.on('drag-start', startDrag);
ipcMain.on('drag-end', endDrag);

ipcMain.on('debug-display', (_event, d) => {
  if (d && typeof d === 'object') debugLog.add('display', { title: d.title, elapsed: d.elapsed, duration: d.duration });
});

function createWindow() {
  win = new BrowserWindow(windowOptions(path.join(__dirname, '../renderer/preload.js')));
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  win.webContents.on('did-finish-load', () => {
    if (lastPayload) win.webContents.send('track-update', lastPayload);
    win.webContents.setZoomFactor(scaleFor(settings.size));
    win.webContents.send('hover-opacity', settings.hoverOpacity);
    win.webContents.send('accent-update', lastAccent);
    win.webContents.send('move-mode', moveMode);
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
      onConnect: () => {
        connected = true;
        buildMenu();
      },
      onReject: () => {
        rejectedAt = Date.now();
        buildMenu();
      },
      onDisconnect: () => {
        connected = false;
        extVersion = null;
        clearTrack();
        buildMenu();
      },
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
const updaterEnabled = isUpdaterEnabled({ isPackaged: app.isPackaged, mock: Boolean(mockArg), env: process.env });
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
    applySize();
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
    applyAutoStart();
    discord.setClientId(settings.discordClientId);
    discord.setEnabled(settings.discord);
    await startServer();
    updater.start();
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    hoverWatcher.stop();
    dragger.stop();
    updater.stop();
    discord.stop();
    if (server) server.close();
  });
}
