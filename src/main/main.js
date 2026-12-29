// Entry point of the main process: creates the window and handles start and quit.
const { app, BrowserWindow, dialog, powerSaveBlocker } = require('electron');
const path = require('node:path');
const { killAll } = require('./cli/runner');
const transfers = require('./cli/transfers');
const { registerIpc } = require('./ipc');

let window = null;

function createWindow() {
  window = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 800,
    minHeight: 560,
    title: 'DDS Desktop',
    webPreferences: {
      preload: path.join(__dirname, '../preload.js'),
      // Electron's defaults, listed since they matter: the page can not use Node.js,
      // only the functions in preload.js.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // E.g. a file dropped outside the drop area would otherwise replace the app
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.on('close', confirmClose);
  window.on('closed', () => (window = null));
  window.loadFile(path.join(__dirname, '../renderer/index.html'));
}

function confirmClose(event) {
  if (!transfers.anyActive()) return;
  const choice = dialog.showMessageBoxSync(window, {
    type: 'warning',
    message: 'A transfer is still running',
    detail: 'If you quit now, files that have not finished will not be transferred.',
    buttons: ['Keep running', 'Stop and quit'],
    defaultId: 0,
    cancelId: 0,
  });
  if (choice === 0) event.preventDefault();
}

// One instance only: two could overwrite each other's settings and session
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(() => {
    registerIpc(() => window);
    createWindow();
    keepAwakeDuringTransfers();
  });
  // Also on macOS, where apps usually stay open: there is nothing to do without the window
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', killAll);
}

function keepAwakeDuringTransfers() {
  let blocker = null;
  setInterval(() => {
    const active = transfers.anyActive();
    if (active && blocker === null) blocker = powerSaveBlocker.start('prevent-app-suspension');
    if (!active && blocker !== null) {
      powerSaveBlocker.stop(blocker);
      blocker = null;
    }
  }, 5000);
}
