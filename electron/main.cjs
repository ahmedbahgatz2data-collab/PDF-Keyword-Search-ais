const { app, BrowserWindow, shell, dialog, Menu } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');
const http = require('http');

let mainWindow = null;
let serverProcess = null;
let isQuitting = false;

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

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 3000;
      server.close(() => resolve(port));
    });
  });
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
  const port = await getFreePort();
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
