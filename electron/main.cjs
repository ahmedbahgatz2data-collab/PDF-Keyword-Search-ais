const { app, BrowserWindow, shell, dialog, Menu, ipcMain } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');
const http = require('http');

let mainWindow = null;
let serverProcess = null;
let isQuitting = false;
let autoUpdater = null;
let updateCheckInterval = null;

// Fixed preferred localhost port so localStorage & IndexedDB persist across restarts & auto-updates
const PREFERRED_PORT = 43123;

// Ensure only one instance runs at a time
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function sendUpdateStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:status', payload);
  }
}

function tryListenPort(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      const resolvedPort = typeof address === 'object' && address ? address.port : port;
      server.close(() => resolve(resolvedPort));
    });
  });
}

async function getPreferredOrFreePort() {
  try {
    return await tryListenPort(PREFERRED_PORT);
  } catch {
    return await tryListenPort(0);
  }
}

function waitForServer(url, timeoutMs = 20000) {
  const startTime = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 500) {
          resolve();
        } else if (Date.now() - startTime > timeoutMs) {
          reject(new Error(`Server responded with HTTP ${res.statusCode}`));
        } else {
          setTimeout(check, 200);
        }
      });
      req.on('error', () => {
        if (Date.now() - startTime > timeoutMs) {
          reject(new Error('Local backend server did not start in time.'));
        } else {
          setTimeout(check, 200);
        }
      });
      req.setTimeout(1500, () => {
        req.destroy();
      });
    };
    check();
  });
}

function stopBackendServer() {
  if (updateCheckInterval) {
    clearInterval(updateCheckInterval);
    updateCheckInterval = null;
  }
  if (serverProcess && !serverProcess.killed) {
    try {
      serverProcess.kill();
    } catch (e) {
      // ignore cleanup errors
    }
    serverProcess = null;
  }
}

async function startBackendServer() {
  const port = await getPreferredOrFreePort();
  const appRoot = path.join(__dirname, '..');
  const serverScript = path.join(appRoot, 'dist', 'server.cjs');
  const distPath = path.join(appRoot, 'dist');

  let stderrBuffer = '';

  // Run bundled Node.js Express server using Electron's embedded Node runtime (isolated from UI thread)
  serverProcess = spawn(process.execPath, [serverScript], {
    cwd: appRoot,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      PORT: String(port),
      HOST: '127.0.0.1',
      APP_DIST_PATH: distPath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  serverProcess.stdout.on('data', (chunk) => {
    process.stdout.write(`[backend] ${chunk}`);
  });

  serverProcess.stderr.on('data', (chunk) => {
    const text = chunk.toString();
    stderrBuffer += text;
    process.stderr.write(`[backend err] ${text}`);
  });

  serverProcess.on('exit', (code) => {
    if (!isQuitting && code !== 0 && code !== null) {
      dialog.showErrorBox(
        'PDF Keyword Search - Backend Error',
        `The local server stopped unexpectedly (code ${code}).\n\n${stderrBuffer.slice(-800)}`
      );
      app.quit();
    }
  });

  await waitForServer(`http://127.0.0.1:${port}/api/health`);
  return `http://127.0.0.1:${port}`;
}

function setupAutoUpdater() {
  // Auto-updater only runs in packaged builds (installed NSIS app with app-update.yml)
  if (!app.isPackaged) {
    return;
  }

  try {
    const updaterPkg = require('electron-updater');
    autoUpdater = updaterPkg.autoUpdater;
  } catch (err) {
    console.warn('[updater] Failed to load electron-updater:', err);
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;

  autoUpdater.on('checking-for-update', () => {
    sendUpdateStatus({ state: 'checking' });
  });

  autoUpdater.on('update-available', (info) => {
    sendUpdateStatus({
      state: 'available',
      version: info?.version || '',
      message: `جاري تحميل التحديث الجديد v${info?.version || ''}...`,
    });
  });

  autoUpdater.on('update-not-available', () => {
    sendUpdateStatus({
      state: 'not-available',
      version: app.getVersion(),
      message: 'أنت تستخدم أحدث إصدار بالفعل.',
    });
  });

  autoUpdater.on('download-progress', (progressObj) => {
    sendUpdateStatus({
      state: 'downloading',
      percent: Math.round(progressObj?.percent || 0),
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    sendUpdateStatus({
      state: 'downloaded',
      version: info?.version || '',
      percent: 100,
      message: `تم تحميل الإصدار v${info?.version || ''} وجاهز للتثبيت.`,
    });
  });

  autoUpdater.on('error', (err) => {
    console.warn('[updater] Update error:', err?.message || err);
    sendUpdateStatus({
      state: 'error',
      message: 'تعذّر التحقق من التحديثات حالياً.',
    });
  });

  // Check shortly after launch, then every 4 hours
  setTimeout(() => {
    if (autoUpdater) {
      autoUpdater.checkForUpdates().catch((err) => {
        console.warn('[updater] Initial check failed:', err?.message || err);
      });
    }
  }, 5000);

  updateCheckInterval = setInterval(() => {
    if (autoUpdater) {
      autoUpdater.checkForUpdates().catch(() => {});
    }
  }, 4 * 60 * 60 * 1000);
}

// Register IPC handlers
ipcMain.handle('app:get-version', () => app.getVersion());

ipcMain.handle('updater:check', async () => {
  if (!app.isPackaged || !autoUpdater) {
    return {
      ok: false,
      message: 'التحديث التلقائي متاح في النسخة المثبّتة (.exe) فقط.',
    };
  }
  try {
    await autoUpdater.checkForUpdates();
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err?.message || 'Update check failed' };
  }
});

ipcMain.handle('updater:download', async () => {
  if (!app.isPackaged || !autoUpdater) return { ok: false };
  try {
    await autoUpdater.downloadUpdate();
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err?.message || 'Download failed' };
  }
});

ipcMain.handle('updater:install', () => {
  if (!app.isPackaged || !autoUpdater) return { ok: false };
  isQuitting = true;
  stopBackendServer();
  // Wait one tick so the backend releases its port before the installer runs
  setTimeout(() => {
    autoUpdater.quitAndInstall(false, true);
  }, 200);
  return { ok: true };
});

function createWindow(appUrl) {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'PDF Keyword Search',
    backgroundColor: '#0f172a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Keep UI clean (remove top File/Edit bar)
  Menu.setApplicationMenu(null);

  // Open external links (source PDF URLs, etc.) in user's default system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(appUrl) && /^https?:\/\//i.test(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // Handy DevTools shortcut (Ctrl+Shift+I) and reload (F5 / Ctrl+R)
  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown') {
      if (input.control && input.shift && input.key.toLowerCase() === 'i') {
        mainWindow.webContents.toggleDevTools();
      } else if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
        mainWindow.webContents.reload();
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(appUrl);
}

app.whenReady().then(async () => {
  try {
    const appUrl = await startBackendServer();
    createWindow(appUrl);
    setupAutoUpdater();
  } catch (err) {
    dialog.showErrorBox(
      'PDF Keyword Search - Startup Error',
      `Failed to start the local PDF engine:\n\n${err && err.message ? err.message : String(err)}`
    );
    stopBackendServer();
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  stopBackendServer();
});

app.on('window-all-closed', () => {
  isQuitting = true;
  stopBackendServer();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
