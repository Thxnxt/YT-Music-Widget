const { app, BrowserWindow, Tray, Menu, globalShortcut, screen, clipboard, nativeImage, dialog, shell, ipcMain, net } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { loadSettings, saveSettings } = require('./settings');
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
const { compareVersions } = require('./versions');
const { pickRollbackTargets, REPO } = require('./releases');
const { createRollback } = require('./rollback');
const { shouldOpenSettings, appArgs } = require('./launch');
const { buildUiState, validateUiSet, isUiAction } = require('./ui-state');

const debugLog = createDebugLog();
const { createServer } = require('./server');
const { windowOptions, SIZE } = require('./window-options');

const PORT = 47821;
const HOTKEY = 'Control+Alt+M';
// Dragging shorter than this does not count as moving the card (so a plain click does not lock it).
const MIN_DRAG_PX = 3;

const args = appArgs(process.argv, process.defaultApp);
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
let settingsWin = null;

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
  sendPreview('track', payload);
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

let cardHovered = false;
// The card ignores the mouse (clicks go to the window behind) except while it is being moved, or while the
// pointer is over it and the playback buttons are on.
function applyMouse() {
  if (!win || win.isDestroyed()) return;
  win.setIgnoreMouseEvents(!(moveMode || (settings && settings.controls && cardHovered)));
}

const hoverWatcher = createHoverWatcher({
  // the poll can fire once more while the app quits and the window is already gone
  getBounds: () => (win && !win.isDestroyed() ? win.getBounds() : { x: 0, y: 0, width: 0, height: 0 }),
  getCursor: () => screen.getCursorScreenPoint(),
  onChange: (hovered) => {
    cardHovered = hovered;
    applyMouse();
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
  sendPreview('accent', rgb);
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
    applyMouse();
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

function setControls(on) {
  settings.controls = Boolean(on);
  persist();
  sendToWindow('controls', settings.controls);
  sendPreview('controls', settings.controls);
  applyMouse();
  buildMenu();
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
    app.setLoginItemSettings({ openAtLogin: settings.autoStart, args: ['--autostart'] });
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
    // the Application ID is pasted in the settings window
    openSettingsWindow();
    buildMenu();
    return;
  }
  settings.discord = Boolean(on);
  persist();
  discord.setEnabled(settings.discord);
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

// A manual check is the user asking for the newest version, so it lifts the pause set by going back.
function manualUpdateCheck() {
  if (settings.blockedVersion) {
    settings.blockedVersion = '';
    persist();
    buildMenu();
  }
  updater.checkNow(true);
}

function currentStatus() {
  return statusLabel({ connected, rejectedAt, now: Date.now(), extVersion, bundledVersion: extensionVersion });
}

function buildMenu() {
  pushUiState();
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate(
      buildTrayTemplate({
        settings,
        version: app.getVersion(),
        update: updateState,
        status: currentStatus(),
        discordStatus: discordStatusLabel(discord.getState()),
        handlers: {
          openSettings: openSettingsWindow,
          setVisible,
          setDiscord,
          checkUpdates: manualUpdateCheck,
          restartToUpdate: () => updater.restartToUpdate(),
          quit: () => app.quit(),
        },
      }),
    ),
  );
}

// ---- settings window ----
function currentUiState() {
  return buildUiState({
    settings,
    version: app.getVersion(),
    packaged: installedBuild,
    ext: { connected, rejectedAt, now: Date.now(), extVersion, bundledVersion: extensionVersion },
    discord: discord.getState(),
    discordLine: discordStatusLabel(discord.getState()),
    update: updateState,
    locale: app.getLocale(),
    moving: moveMode,
  });
}

function pushUiState() {
  if (!settings || !settingsWin || settingsWin.isDestroyed()) return;
  settingsWin.webContents.send('ui:state', currentUiState());
}

function sendPreview(channel, value) {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('ui:preview', { channel, value });
}

function openSettingsWindow() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    if (settingsWin.isMinimized()) settingsWin.restore();
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 600,
    height: 780,
    minWidth: 480,
    minHeight: 520,
    title: 'YT Music Widget',
    icon: path.join(__dirname, '../../assets/icon.png'),
    autoHideMenuBar: true,
    show: false,
    backgroundColor: '#14151a',
    webPreferences: {
      preload: path.join(__dirname, '../settings/settings-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  settingsWin.setMenu(null);
  settingsWin.once('ready-to-show', () => settingsWin && !settingsWin.isDestroyed() && settingsWin.show());
  settingsWin.webContents.on('did-finish-load', () => {
    sendPreview('track', lastPayload);
    sendPreview('accent', lastAccent);
  });
  settingsWin.on('closed', () => {
    settingsWin = null;
  });
  // the window only loads our own page; links and new windows are never followed
  settingsWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  settingsWin.webContents.on('will-navigate', (e) => e.preventDefault());
  settingsWin.loadFile(path.join(__dirname, '../settings/index.html'));
}

const UI_SETTERS = {
  visible: setVisible,
  corner: setCorner,
  size: setSize,
  hoverOpacity: setHoverOpacity,
  autoStart: setAutoStart,
  controls: setControls,
  discord: (on) => setDiscord(on),
  autoUpdate: (on) => {
    settings.autoUpdate = on;
    persist();
    if (on) updater.checkNow();
    buildMenu();
  },
  theme: (v) => {
    settings.theme = v;
    persist();
    buildMenu();
  },
  language: (v) => {
    settings.language = v;
    persist();
    buildMenu();
  },
};

ipcMain.handle('ui:state', () => currentUiState());

ipcMain.handle('ui:set', (event, key, value) => {
  if (!settingsWin || event.sender !== settingsWin.webContents) return { ok: false };
  const v = validateUiSet(key, value);
  if (!v.ok) return { ok: false };
  if (key === 'discord' && v.value && !settings.discordClientId) return { ok: false, needsId: true };
  UI_SETTERS[key](v.value);
  return { ok: true };
});

async function listRollbackTargets() {
  const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return pickRollbackTargets(await res.json(), app.getVersion());
}

const rollback = createRollback({
  fetch: (url) => net.fetch(url),
  writeFile: (file, buf) => fs.promises.writeFile(file, buf),
  tmpDir: () => app.getPath('temp'),
  spawn: (file, args) => require('node:child_process').spawn(file, args, { detached: true, stdio: 'ignore' }).unref(),
  markBlocked: (leaving) => {
    settings.blockedVersion = leaving;
    settings.skipWindowOnce = true;
    persist();
  },
  quit: () => setTimeout(() => app.quit(), 300),
});

const UI_ACTIONS = {
  copyToken: () => {
    clipboard.writeText(settings.token);
    return { ok: true };
  },
  openExtensionFolder: () => {
    shell.openPath(extensionDestDir());
    return { ok: true };
  },
  saveDebugLog: () => {
    saveDebugLog();
    return { ok: true };
  },
  pasteDiscordId: async () => {
    let text = '';
    try {
      text = String(await clipboard.readText()).trim();
    } catch (e) {
      debugLog.add('discord', { event: 'clipboard-error', detail: e.message });
    }
    if (!CLIENT_ID_RE.test(text)) return { ok: false };
    settings.discordClientId = text;
    persist();
    discord.setClientId(text);
    buildMenu();
    return { ok: true };
  },
  checkUpdates: () => {
    manualUpdateCheck();
    return { ok: true };
  },
  restartToUpdate: () => {
    updater.restartToUpdate();
    return { ok: true };
  },
  listVersions: async () => {
    try {
      return { ok: true, versions: await listRollbackTargets() };
    } catch (e) {
      debugLog.add('rollback', { error: e.message });
      return { ok: false };
    }
  },
  goBack: async (version) => {
    if (!installedBuild) return { ok: false, error: 'not installed' };
    let target;
    try {
      target = (await listRollbackTargets()).find((t) => t.version === version);
    } catch (e) {
      return { ok: false, error: e.message };
    }
    if (!target) return { ok: false, error: 'version not available' };
    const res = await rollback.run(target, app.getVersion());
    if (!res.ok) debugLog.add('rollback', { error: res.error });
    return res;
  },
};

ipcMain.handle('ui:action', (event, name, arg) => {
  if (!settingsWin || event.sender !== settingsWin.webContents || !isUiAction(name)) return { ok: false };
  return UI_ACTIONS[name](arg);
});

ipcMain.on('control', (event, action) => {
  if (!win || event.sender !== win.webContents || !settings.controls || !server) return;
  server.sendCommand(action);
});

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
    win.webContents.send('controls', settings.controls);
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
  // after going back, versions up to the one we left are skipped
  isAllowed: (v) => !settings.blockedVersion || compareVersions(v, settings.blockedVersion) > 0,
  isAutoEnabled: () => settings.autoUpdate,
  beforeRestart: () => {
    settings.skipWindowOnce = true;
    persist();
  },
  onState: (s) => {
    updateState = s;
    if (s.status === 'error') debugLog.add('update', { error: s.error });
    buildMenu();
  },
});

if (!mockArg && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // starting the app again (desktop icon) brings up the settings window of the one already running
  app.on('second-instance', () => {
    if (settings) openSettingsWindow();
  });
  app.on('window-all-closed', () => {
    // tray app: keep running without windows
  });

  app.whenReady().then(async () => {
    settingsPath = path.join(app.getPath('userData'), 'settings.json');
    settings = loadSettings(settingsPath);
    // set by an update or a version change right before it relaunches us; read once, then cleared
    const skipWindowOnce = settings.skipWindowOnce;
    if (skipWindowOnce) settings.skipWindowOnce = false;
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
    tray.on('click', openSettingsWindow);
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
    if (shouldOpenSettings({ argv: args, skipOnce: skipWindowOnce })) openSettingsWindow();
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
