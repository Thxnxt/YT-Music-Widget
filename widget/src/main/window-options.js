const SIZE = { width: 540, height: 80 };

function windowOptions(preloadPath) {
  return {
    width: SIZE.width,
    height: SIZE.height,
    frame: false,
    transparent: true,
    resizable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    // 'toolbar' sets WS_EX_TOOLWINDOW on Windows, which keeps the window out of Alt-Tab
    type: 'toolbar',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  };
}

module.exports = { windowOptions, SIZE };
