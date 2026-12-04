// Thin state machine around electron-updater (injected so it can be tested without Electron).
function createUpdater({
  autoUpdater,
  isPackaged,
  onState,
  intervalMs = 6 * 60 * 60 * 1000,
  initialDelayMs = 15000,
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval,
  setTimeoutFn = setTimeout,
}) {
  let state = isPackaged ? { status: 'idle' } : { status: 'unsupported' };
  let intervalId = null;
  let started = false;

  function set(next) {
    // A downloaded update stays offered (tray item, restartToUpdate) until the app restarts;
    // only a newer download may replace it.
    if (state.status === 'ready' && next.status !== 'ready') return;
    state = next;
    onState(state);
  }

  const message = (e) => (e && e.message) || String(e);

  async function checkNow() {
    if (!isPackaged || state.status === 'ready') return;
    try {
      await autoUpdater.checkForUpdates();
    } catch (e) {
      set({ status: 'error', error: message(e) });
    }
  }

  function start() {
    if (!isPackaged || started) return;
    started = true;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('checking-for-update', () => set({ status: 'checking' }));
    autoUpdater.on('update-available', (info) => set({ status: 'downloading', version: info && info.version }));
    autoUpdater.on('download-progress', (p) =>
      set({ status: 'downloading', version: state.version, percent: p && p.percent }),
    );
    autoUpdater.on('update-downloaded', (info) => set({ status: 'ready', version: info && info.version }));
    autoUpdater.on('update-not-available', () => set({ status: 'idle' }));
    autoUpdater.on('error', (e) => set({ status: 'error', error: message(e) }));
    setTimeoutFn(checkNow, initialDelayMs);
    intervalId = setIntervalFn(checkNow, intervalMs);
  }

  function stop() {
    if (intervalId !== null) clearIntervalFn(intervalId);
    intervalId = null;
  }

  function restartToUpdate() {
    if (state.status === 'ready') autoUpdater.quitAndInstall();
  }

  return { start, stop, checkNow, restartToUpdate, getState: () => state };
}

// The portable build cannot update itself (electron-builder sets PORTABLE_EXECUTABLE_DIR when it runs).
function isUpdaterEnabled({ isPackaged, mock, env }) {
  return Boolean(isPackaged) && !mock && !(env && env.PORTABLE_EXECUTABLE_DIR);
}

module.exports = { createUpdater, isUpdaterEnabled };
