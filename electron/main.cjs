const { app, BrowserWindow, ipcMain, session } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

let mainWindow = null;
let serverProc = null;
let serverLogs = '';

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function getAppRoot() {
  return app.isPackaged ? path.join(process.resourcesPath, 'app') : path.resolve(__dirname, '..');
}

function getToolsDir() {
  return app.isPackaged ? path.join(process.resourcesPath, 'tools') : path.resolve(__dirname, '..', 'tools');
}

function findFreePort(preferred = 3100) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => {
      const fallback = net.createServer();
      fallback.unref();
      fallback.listen(0, '127.0.0.1', () => {
        const { port } = fallback.address();
        fallback.close(() => resolve(port));
      });
    });
    srv.listen(preferred, '127.0.0.1', () => {
      srv.close(() => resolve(preferred));
    });
  });
}

function buildLoadingHtml(title, subtitle) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
    body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#09090b;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;}
    .card{width:420px;padding:28px;border-radius:20px;background:linear-gradient(135deg,#0d1f1d,#11131a,#231f12);border:1px solid #27272a;box-shadow:0 24px 64px rgba(0,0,0,.6);}
    h1{margin:0 0 8px;font-size:22px;background:linear-gradient(90deg,#fff,#6ee7b7);-webkit-background-clip:text;-webkit-text-fill-color:transparent;}
    p{margin:0;font-size:13px;color:#a1a1aa;line-height:1.5;word-break:break-all;}
  </style></head><body><div class="card"><h1>${title}</h1><p>${subtitle}</p></div></body></html>`;
}

function startBackendServer(port) {
  const appRoot = getAppRoot();
  const serverEntry = path.join(appRoot, 'server', 'index.ts');
  const userDataDir = app.getPath('userData');
  const dataDir = path.join(userDataDir, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const logFile = path.join(userDataDir, 'server.log');

  serverProc = spawn(process.execPath, ['--experimental-strip-types', serverEntry], {
    cwd: appRoot,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: String(port),
      MUSE_STUDIO_DATA_DIR: dataDir,
      MUSE_STUDIO_TOOLS_DIR: getToolsDir(),
      MUSEFLOW_DATA_DIR: dataDir,
      MUSEFLOW_TOOLS_DIR: getToolsDir(),
    },
  });

  const appendLog = (chunk) => {
    const text = chunk.toString();
    serverLogs = (serverLogs + text).slice(-4000);
    try {
      fs.appendFileSync(logFile, text);
    } catch {
      // ignore log write failure
    }
  };

  serverProc.stdout?.on('data', appendLog);
  serverProc.stderr?.on('data', appendLog);
}

async function waitForServer(port, retries = 60) {
  for (let i = 0; i < retries; i++) {
    if (!serverProc || serverProc.exitCode !== null) {
      return false;
    }
    try {
      const resp = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (resp.ok) return true;
    } catch {
      // waiting for server startup
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function createWindow() {
  const iconPath = path.join(getAppRoot(), 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    title: 'Muse AI Studio · 双核心 AI 内容生产平台',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith('http://127.0.0.1:') && !targetUrl.startsWith('data:text/html')) {
      event.preventDefault();
    }
  });

  mainWindow.loadURL(
    'data:text/html;charset=utf-8,' +
      encodeURIComponent(buildLoadingHtml('Muse AI Studio 正在启动...', '正在初始化本地 SQLite 数据库与 FFmpeg 引擎，请稍候'))
  );
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  if (!gotLock) return;

  // Plan B: Isolated official browser login window (per-account partition, no plaintext passwords)
  ipcMain.handle('muse:open-account-login', async (_event, payload = {}) => {
    const rawUrl = String(payload.loginUrl || 'https://muse.ai').trim();
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return { ok: false, error: '无效的登录网址' };
    }
    if (parsed.protocol !== 'https:' && !rawUrl.startsWith('http://127.0.0.1')) {
      return { ok: false, error: '仅支持 https:// 官方登录网址' };
    }

    const safeAccId = String(payload.accountId || `acc-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
    const partition = `persist:muse-acc-${safeAccId}`;
    const ses = session.fromPartition(partition);

    return await new Promise((resolve) => {
      const loginWin = new BrowserWindow({
        width: 1080,
        height: 760,
        parent: mainWindow || undefined,
        title: `官方账号登录 · ${payload.name || safeAccId}（关闭窗口即保存会话）`,
        autoHideMenuBar: true,
        webPreferences: {
          partition,
          nodeIntegration: false,
          contextIsolation: true,
        },
      });
      loginWin.loadURL(parsed.toString());
      loginWin.on('closed', async () => {
        try {
          const cookies = await ses.cookies.get({});
          resolve({ ok: cookies.length > 0, cookieCount: cookies.length, partition });
        } catch (err) {
          resolve({ ok: false, error: err instanceof Error ? err.message : '读取会话失败' });
        }
      });
    });
  });

  createWindow();
  const port = await findFreePort(3100);
  startBackendServer(port);
  const ready = await waitForServer(port);
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (ready) {
      mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith('http://127.0.0.1:') && !targetUrl.startsWith('data:text/html')) {
      event.preventDefault();
    }
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}`);
    } else {
      const msg = serverLogs.trim() || '本地服务未能及时就绪，请检查日志。';
      mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith('http://127.0.0.1:') && !targetUrl.startsWith('data:text/html')) {
      event.preventDefault();
    }
  });

  mainWindow.loadURL(
        'data:text/html;charset=utf-8,' +
          encodeURIComponent(buildLoadingHtml('Muse AI Studio 启动失败', msg))
      );
    }
  }
});

app.on('window-all-closed', () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
  }
  app.quit();
});

app.on('before-quit', () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
  }
});
