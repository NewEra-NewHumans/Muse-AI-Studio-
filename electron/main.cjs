const { app, BrowserWindow, clipboard, ipcMain, session, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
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

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildLoadingHtml(title, subtitle) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
    body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 30% 20%,#0b1938,#09090b 65%);color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;}
    .card{width:460px;padding:28px;border-radius:22px;background:linear-gradient(145deg,#0f172a,#11131a,#1e1b2e);border:1px solid rgba(56,189,248,.22);box-shadow:0 24px 64px rgba(0,0,0,.75);}
    .top{display:flex;align-items:center;gap:14px;margin-bottom:14px;}
    .logo{width:54px;height:54px;border-radius:14px;background:linear-gradient(135deg,#06b6d4,#6366f1,#ec4899);display:flex;align-items:center;justify-content:center;box-shadow:0 8px 24px rgba(56,189,248,.35);}
    h1{margin:0;font-size:22px;font-weight:800;background:linear-gradient(90deg,#ffffff,#67e8f9,#c084fc);-webkit-background-clip:text;-webkit-text-fill-color:transparent;}
    .sub{margin:4px 0 0;font-size:12px;color:#94a3b8;}
    .pills{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0 18px;}
    .pill{font-size:11px;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);color:#cbd5e1;}
    .bar-wrap{height:6px;border-radius:999px;background:#1e293b;overflow:hidden;margin-bottom:10px;}
    .bar{height:100%;width:68%;border-radius:999px;background:linear-gradient(90deg,#38bdf8,#a855f7,#f59e0b);animation:pulse 1.6s ease-in-out infinite;}
    @keyframes pulse{0%{width:25%}50%{width:78%}100%{width:25%}}
    p.msg{margin:0;font-size:12px;color:#a1a1aa;line-height:1.5;word-break:break-all;}
  </style></head><body><div class="card"><div class="top"><div class="logo"><svg width="28" height="28" viewBox="0 0 24 24" fill="white"><polygon points="8,5 19,12 8,19"/></svg></div><div><h1>${escapeHtml(title)}</h1><div class="sub">云端字幕库 · 动态特效 · 精美边框 · 粒子动画 · 批量剪辑 · 4K 导出</div></div></div><div class="pills"><span class="pill">⚡ 极速直通渲染</span><span class="pill">🎨 云端字幕 &amp; 粒子</span><span class="pill">🎞️ 批量 Reels 剪辑</span></div><div class="bar-wrap"><div class="bar"></div></div><p class="msg">${escapeHtml(subtitle)}</p></div></body></html>`;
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
    title: 'VideoMaster Pro',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      typeof url === 'string' &&
      (url.startsWith('https://github.com/NewEra-NewHumans/Muse-AI-Studio-') ||
        url.startsWith('https://release-assets.githubusercontent.com/'))
    ) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith('http://127.0.0.1:') && !targetUrl.startsWith('data:text/html')) {
      event.preventDefault();
    }
  });

  mainWindow.loadURL(
    'data:text/html;charset=utf-8,' +
      encodeURIComponent(buildLoadingHtml('VideoMaster Pro', '正在初始化本地 SQLite 数据库与 FFmpeg 引擎，请稍候...'))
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
    if (typeof payload.prompt === 'string' && payload.prompt.trim()) {
      clipboard.writeText(payload.prompt.trim());
    }

    return await new Promise((resolve) => {
      const loginWin = new BrowserWindow({
        width: 1080,
        height: 760,
        parent: mainWindow || undefined,
        title: payload.prompt
          ? `Muse 创作窗口 · ${payload.name || safeAccId}（提示词已复制到剪贴板，Ctrl+V 粘贴即可）`
          : `官方账号登录 · ${payload.name || safeAccId}（关闭窗口即保存会话）`,
        autoHideMenuBar: true,
        webPreferences: {
          partition,
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      });
      loginWin.webContents.setWindowOpenHandler(({ url }) => {
        if (typeof url === 'string' && url.startsWith('https://')) {
          loginWin.loadURL(url);
        }
        return { action: 'deny' };
      });
      loginWin.loadURL(parsed.toString());

      let capturedMediaUrl = '';
      const mediaDir = path.join(app.getPath('userData'), 'data', 'media');
      fs.mkdirSync(mediaDir, { recursive: true });
      const onWillDownload = (_ev, item) => {
        const origName = item.getFilename() || `muse-${Date.now()}.png`;
        const ext = path.extname(origName) || '.png';
        if (!/\.(png|jpe?g|webp|gif|mp4|webm|mov|mp3|wav)$/i.test(ext)) return;
        const safeName = `muse-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${ext.toLowerCase()}`;
        const destPath = path.join(mediaDir, safeName);
        item.setSavePath(destPath);
        item.once('done', (_e, state) => {
          if (state === 'completed') {
            capturedMediaUrl = `/media/${safeName}`;
          }
        });
      };
      ses.on('will-download', onWillDownload);

      let promptFilled = false;
      const tryFillPrompt = () => {
        if (promptFilled || typeof payload.prompt !== 'string' || !payload.prompt.trim() || loginWin.isDestroyed()) return;
        const safePromptJson = JSON.stringify(payload.prompt.trim());
        const fillScript = `(() => {
          const text = ${safePromptJson};
          const ta = document.querySelector('textarea:not([disabled]), [contenteditable="true"]');
          if (!ta) return false;
          ta.focus();
          if (ta.tagName === 'TEXTAREA') {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
            if (setter) setter.call(ta, text);
            else ta.value = text;
            ta.dispatchEvent(new Event('input', { bubbles: true }));
            ta.dispatchEvent(new Event('change', { bubbles: true }));
          } else {
            document.execCommand('selectAll', false);
            document.execCommand('insertText', false, text);
          }
          return true;
        })()`;
        loginWin.webContents.executeJavaScript(fillScript, true).then((ok) => {
          if (ok) promptFilled = true;
        }).catch(() => {});
      };
      loginWin.webContents.on('did-finish-load', () => {
        setTimeout(tryFillPrompt, 900);
      });

      let lastProfile = { detectedName: '', detectedAccount: '', detectedQuota: null, detectedQuotaText: '', currentUrl: '' };

      const installTapScript = `(() => {
        if (window.__museProfileTapInstalled) return;
        window.__museProfileTapInstalled = true;
        window.__museDetectedProfile = window.__museDetectedProfile || { detectedName: '', detectedAccount: '', detectedQuota: null, detectedQuotaText: '' };

        const isBadName = (v) => {
          if (!v || typeof v !== 'string') return true;
          const s = v.trim();
          if (s.length < 1 || s.length > 32) return true;
          if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return true;
          if (/^[0-9a-f]{16,}$/i.test(s)) return true;
          if (/^\\d+$/.test(s)) return true;
          if (/^https?:\\/\\//i.test(s)) return true;
          if (/^(muse|default|workspace|project|untitled|guest|anonymous|admin)$/i.test(s)) return true;
          return false;
        };

        const pickObj = (obj, depth = 0) => {
          if (!obj || typeof obj !== 'object' || depth > 4) return;
          const p = window.__museDetectedProfile;
          const nameKeys = ['nickname', 'displayName', 'display_name', 'fullName', 'full_name', 'given_name', 'userName', 'username', 'name'];
          const accKeys = ['email', 'account', 'mobile', 'phone'];
          const quotaKeys = ['quota_remaining', 'quotaRemaining', 'remainingCredits', 'leftCredits', 'remaining_tokens', 'remainingTokens', 'credits', 'credit', 'quota', 'balance', 'points', 'remaining'];
          for (const k of nameKeys) {
            if (!p.detectedName && typeof obj[k] === 'string' && !isBadName(obj[k])) {
              p.detectedName = obj[k].trim();
            }
          }
          for (const k of accKeys) {
            if (!p.detectedAccount && (typeof obj[k] === 'string' || typeof obj[k] === 'number')) {
              const v = String(obj[k]).trim();
              if (v && v.length <= 64 && (v.includes('@') || /^\\+?\\d{7,15}$/.test(v))) p.detectedAccount = v;
            }
          }
          for (const k of quotaKeys) {
            if ((p.detectedQuota === null || p.detectedQuota === 0) && (typeof obj[k] === 'number' || (typeof obj[k] === 'string' && /^\\d+(\\.\\d+)?$/.test(obj[k].trim())))) {
              const n = Number(obj[k]);
              if (Number.isFinite(n) && n >= 0) p.detectedQuota = Math.floor(n);
            }
          }
          if (!p.detectedQuotaText && typeof obj.plan === 'string' && obj.plan.trim() && obj.plan.trim().length <= 32) {
            p.detectedQuotaText = obj.plan.trim();
          }
          if (Array.isArray(obj)) {
            for (const item of obj.slice(0, 10)) pickObj(item, depth + 1);
          } else {
            for (const k of Object.keys(obj).slice(0, 25)) {
              if (obj[k] && typeof obj[k] === 'object') pickObj(obj[k], depth + 1);
            }
          }
        };

        const origFetch = window.fetch;
        if (typeof origFetch === 'function') {
          window.fetch = async function (...args) {
            const resp = await origFetch.apply(this, args);
            try {
              const ct = (resp.headers && resp.headers.get('content-type')) || '';
              if (ct.includes('application/json')) {
                resp.clone().text().then((txt) => {
                  if (txt && txt.length <= 200000) {
                    try { pickObj(JSON.parse(txt)); } catch {}
                  }
                }).catch(() => {});
              }
            } catch {}
            return resp;
          };
        }

        const origXhrSend = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.send = function (...args) {
          this.addEventListener('load', function () {
            try {
              const ct = (this.getResponseHeader && this.getResponseHeader('content-type')) || '';
              if (ct.includes('application/json') && typeof this.responseText === 'string' && this.responseText.length <= 200000) {
                pickObj(JSON.parse(this.responseText));
              }
            } catch {}
          });
          return origXhrSend.apply(this, args);
        };
      })()`;

      const extractProfileScript = `(async () => {
        try {
          const emailRe = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/;
          const tapped = window.__museDetectedProfile || {};
          let detectedName = tapped.detectedName || '';
          let detectedAccount = tapped.detectedAccount || '';
          let detectedQuota = typeof tapped.detectedQuota === 'number' ? tapped.detectedQuota : null;
          let detectedQuotaText = tapped.detectedQuotaText || '';

          const isBadName = (v) => {
            if (!v || typeof v !== 'string') return true;
            const s = v.trim();
            if (s.length < 1 || s.length > 32) return true;
            if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return true;
            if (/^[0-9a-f]{16,}$/i.test(s)) return true;
            if (/^\\d+$/.test(s)) return true;
            if (/^https?:\\/\\//i.test(s)) return true;
            if (/^(muse|default|workspace|project|untitled|guest|anonymous|admin)$/i.test(s)) return true;
            return false;
          };

          if (isBadName(detectedName)) detectedName = '';

          // Priority 1: Scan visible DOM text first (e.g. "Mica" right above "已连接", and quota text)
          const scanDocText = (doc) => {
            if (!doc || !doc.body) return;
            const rawText = (doc.body.innerText || '').slice(0, 20000);
            const lines = rawText.split(/\\r?\\n/).map((l) => l.trim()).filter(Boolean);
            if (!detectedAccount) {
              const m = rawText.match(emailRe);
              if (m) detectedAccount = m[0];
            }
            if (!detectedName) {
              const connIdx = lines.findIndex((l) => l === '已连接' || l === 'Connected');
              if (connIdx > 0 && !isBadName(lines[connIdx - 1])) {
                detectedName = lines[connIdx - 1];
              }
            }
            if (!detectedQuotaText || detectedQuota === null) {
              const remMatch = rawText.match(/剩余\\s*([0-9.,]+)\\s*(亿|万|k|m)?\\s*(个词元|词元|积分|额度|credits?|tokens?)?/i);
              const usedMatch = rawText.match(/已使用\\s*(\\d+%)/);
              const planMatch = rawText.match(/(免费版|专业版|团队版|企业版|Pro|Plus|Free)/);
              const parts = [];
              if (planMatch) parts.push(planMatch[1]);
              if (usedMatch) parts.push('已使用 ' + usedMatch[1]);
              if (remMatch) {
                parts.push(remMatch[0].trim());
                if (detectedQuota === null) {
                  const base = Number(remMatch[1].replace(/,/g, ''));
                  const unit = (remMatch[2] || '').toLowerCase();
                  const mul = unit === '亿' ? 1e8 : unit === '万' ? 1e4 : unit === 'm' ? 1e6 : unit === 'k' ? 1e3 : 1;
                  if (Number.isFinite(base)) detectedQuota = Math.floor(base * mul);
                }
              }
              if (parts.length > 0 && !detectedQuotaText) detectedQuotaText = parts.join(' · ');
            }
          };
          scanDocText(document);
          for (const fr of Array.from(document.querySelectorAll('iframe'))) {
            try { scanDocText(fr.contentDocument); } catch {}
          }

          const pickFromObj = (obj, depth = 0) => {
            if (!obj || typeof obj !== 'object' || depth > 3) return;
            const nameKeys = ['nickname', 'displayName', 'display_name', 'fullName', 'full_name', 'given_name', 'userName', 'username', 'name'];
            const accKeys = ['email', 'account', 'mobile', 'phone'];
            const quotaKeys = ['quota_remaining', 'quotaRemaining', 'remainingCredits', 'leftCredits', 'remaining_tokens', 'remainingTokens', 'credits', 'credit', 'quota', 'balance', 'points', 'remaining'];
            for (const k of nameKeys) {
              if (!detectedName && typeof obj[k] === 'string' && !isBadName(obj[k])) {
                detectedName = obj[k].trim();
              }
            }
            for (const k of accKeys) {
              if (!detectedAccount && (typeof obj[k] === 'string' || typeof obj[k] === 'number')) {
                const v = String(obj[k]).trim();
                if (v && v.length <= 64 && (v.includes('@') || /^\\+?\\d{7,15}$/.test(v))) detectedAccount = v;
              }
            }
            for (const k of quotaKeys) {
              if (detectedQuota === null && (typeof obj[k] === 'number' || (typeof obj[k] === 'string' && /^\\d+(\\.\\d+)?$/.test(obj[k].trim())))) {
                const n = Number(obj[k]);
                if (Number.isFinite(n) && n >= 0) detectedQuota = Math.floor(n);
              }
            }
            for (const nested of ['user', 'userInfo', 'profile', 'account', 'wallet', 'data']) {
              if (obj[nested] && typeof obj[nested] === 'object') {
                pickFromObj(obj[nested], depth + 1);
              }
            }
          };

          for (const store of [window.localStorage, window.sessionStorage]) {
            if (!store) continue;
            for (let i = 0; i < store.length; i++) {
              const key = store.key(i);
              if (!key) continue;
              const raw = store.getItem(key) || '';
              if (raw.startsWith('{') && raw.endsWith('}')) {
                try {
                  pickFromObj(JSON.parse(raw));
                } catch {}
              } else if (!detectedAccount && emailRe.test(raw)) {
                const m = raw.match(emailRe);
                if (m) detectedAccount = m[0];
              }
            }
          }

          if (!detectedName) {
            const selectors = [
              '[data-testid*="user" i]',
              '[class*="user-name" i]',
              '[class*="username" i]',
              '[class*="nickname" i]',
              '[class*="profile" i] span',
            ];
            for (const sel of selectors) {
              const el = document.querySelector(sel);
              const txt = el && el.textContent ? el.textContent.trim() : '';
              if (!isBadName(txt) && !txt.includes('\\n')) {
                detectedName = txt;
                break;
              }
            }
          }

          return {
            detectedName,
            detectedAccount,
            detectedQuota,
            detectedQuotaText,
            currentUrl: window.location.href || '',
          };
        } catch {
          return { detectedName: '', detectedAccount: '', detectedQuota: null, detectedQuotaText: '', currentUrl: '' };
        }
      })()`;

      const captureProfile = async () => {
        if (loginWin.isDestroyed()) return;
        try {
          const info = await loginWin.webContents.executeJavaScript(extractProfileScript, true);
          if (info && typeof info === 'object') {
            if (info.detectedName) lastProfile.detectedName = String(info.detectedName);
            if (info.detectedAccount) lastProfile.detectedAccount = String(info.detectedAccount);
            if (typeof info.detectedQuota === 'number' && Number.isFinite(info.detectedQuota)) {
              lastProfile.detectedQuota = info.detectedQuota;
            }
            if (info.detectedQuotaText) lastProfile.detectedQuotaText = String(info.detectedQuotaText);
            if (info.currentUrl) lastProfile.currentUrl = String(info.currentUrl);
          }
        } catch {
          // ignore cross-frame or mid-navigation errors
        }
      };

      loginWin.webContents.on('dom-ready', () => {
        if (!loginWin.isDestroyed()) {
          loginWin.webContents.executeJavaScript(installTapScript, true).catch(() => {});
        }
      });
      loginWin.webContents.on('did-finish-load', captureProfile);
      loginWin.webContents.on('did-navigate-in-page', captureProfile);

      // Poll gently while the login window is open so modals/popovers (like usage/quota panels) are captured even if closed before exiting
      const pollTimer = setInterval(() => {
        captureProfile().catch(() => {});
      }, 2000);

      let closingHandled = false;
      loginWin.on('close', async (event) => {
        if (closingHandled) return;
        closingHandled = true;
        clearInterval(pollTimer);
        event.preventDefault();
        await captureProfile();
        if (!loginWin.isDestroyed()) {
          loginWin.destroy();
        }
      });

      loginWin.on('closed', async () => {
        clearInterval(pollTimer);
        ses.removeListener('will-download', onWillDownload);
        try {
          const cookies = await ses.cookies.get({});
          // Also inspect JWT cookie payload in-memory for non-sensitive display claims (name/email)
          for (const c of cookies) {
            if (lastProfile.detectedName && lastProfile.detectedAccount) break;
            const parts = String(c.value || '').split('.');
            if (parts.length === 3 && parts[1].length > 10) {
              try {
                const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
                if (!lastProfile.detectedName) {
                  const n = payload.name || payload.nickname || payload.preferred_username;
                  if (typeof n === 'string' && n.trim()) lastProfile.detectedName = n.trim();
                }
                if (!lastProfile.detectedAccount && typeof payload.email === 'string' && payload.email.trim()) {
                  lastProfile.detectedAccount = payload.email.trim();
                }
              } catch {}
            }
          }
          resolve({
            ok: cookies.length > 0,
            cookieCount: cookies.length,
            partition,
            detectedName: lastProfile.detectedName,
            detectedAccount: lastProfile.detectedAccount,
            detectedQuota: lastProfile.detectedQuota,
            detectedQuotaText: lastProfile.detectedQuotaText,
            currentUrl: lastProfile.currentUrl,
            capturedMediaUrl: capturedMediaUrl || undefined,
          });
        } catch (err) {
          resolve({ ok: false, error: err instanceof Error ? err.message : '读取会话失败' });
        }
      });
    });
  });

  createWindow();

  // Auto-update setup (GitHub Releases via electron-updater, active in packaged builds)
  const sendUpdateStatus = (payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('muse:update-status', payload);
    }
  };
  let updateAvailableResolved = false;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => sendUpdateStatus({ status: 'checking' }));
  autoUpdater.on('update-available', (info) => {
    updateAvailableResolved = true;
    sendUpdateStatus({
      status: 'available',
      version: info?.version,
      notes: typeof info?.releaseNotes === 'string' ? info.releaseNotes : undefined,
      sizeMb: info?.files?.[0]?.size ? (info.files[0].size / (1024 * 1024)).toFixed(1) : undefined,
    });
  });
  autoUpdater.on('update-not-available', () => {
    updateAvailableResolved = false;
    sendUpdateStatus({ status: 'not-available' });
  });
  autoUpdater.on('download-progress', (p) => sendUpdateStatus({ status: 'downloading', percent: Math.round(p?.percent || 0) }));
  autoUpdater.on('update-downloaded', (info) => sendUpdateStatus({ status: 'downloaded', version: info?.version }));
  autoUpdater.on('error', (err) => sendUpdateStatus({ status: 'error', message: err?.message || '检查更新失败' }));

  ipcMain.handle('muse:open-external', async (_event, targetUrl) => {
    if (typeof targetUrl === 'string' && (targetUrl.startsWith('https://') || targetUrl.startsWith('http://'))) {
      await shell.openExternal(targetUrl);
      return { ok: true };
    }
    return { ok: false, message: '无效链接' };
  });
  ipcMain.handle('muse:check-update', async () => {
    if (!app.isPackaged) {
      return { ok: false, message: '当前为开发源码运行模式，打包安装版会自动检测 GitHub Releases 更新' };
    }
    try {
      const res = await autoUpdater.checkForUpdates();
      return { ok: true, version: res?.updateInfo?.version };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : '检查更新失败' };
    }
  });
  ipcMain.handle('muse:download-update', async () => {
    if (!app.isPackaged) {
      return { ok: false, message: '当前为开发源码运行模式' };
    }
    try {
      sendUpdateStatus({ status: 'downloading', percent: 0 });
      if (!updateAvailableResolved) {
        const checkRes = await autoUpdater.checkForUpdates();
        if (!checkRes?.updateInfo?.version) {
          return { ok: false, message: '未检测到可自动安装的安装包更新（便携版请通过浏览器下载新版）' };
        }
      }
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '下载更新失败';
      sendUpdateStatus({ status: 'error', message: msg });
      return { ok: false, message: msg };
    }
  });
  ipcMain.handle('muse:install-update', () => {
    if (app.isPackaged) {
      autoUpdater.quitAndInstall(false, true);
    }
  });

  if (app.isPackaged) {
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, 3500);
  }

  const port = await findFreePort(3100);
  startBackendServer(port);
  const ready = await waitForServer(port);
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (ready) {
      mainWindow.loadURL(`http://127.0.0.1:${port}`);
    } else {
      const msg = serverLogs.trim() || '本地服务未能及时就绪，请检查日志。';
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
