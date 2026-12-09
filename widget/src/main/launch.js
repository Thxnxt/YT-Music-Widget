// The settings window opens when the user starts the app by hand, never when Windows starts it at login or the
// updater relaunches it (those are the only times the window would just be in the way).
function shouldOpenSettings({ argv = [], skipOnce = false, mock = false }) {
  if (mock || skipOnce) return false;
  return !argv.some((a) => a === '--autostart' || a === '--updated' || a === '--hidden');
}

// process.argv is [exe, ...args] in an installed app but [electron, appPath, ...args] when run with `electron .`.
// Reading from index 2 in the installed app dropped the first real argument (--autostart, --updated).
function appArgs(argv, defaultApp) {
  return argv.slice(defaultApp ? 2 : 1);
}

module.exports = { shouldOpenSettings, appArgs };
