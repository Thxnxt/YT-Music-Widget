// The settings window opens when the user starts the app by hand, never when Windows starts it at login or the
// updater relaunches it (those are the only times the window would just be in the way).
function shouldOpenSettings({ argv = [], skipOnce = false, mock = false }) {
  if (mock || skipOnce) return false;
  return !argv.some((a) => a === '--autostart' || a === '--updated' || a === '--hidden');
}

module.exports = { shouldOpenSettings };
