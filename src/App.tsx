import {
  Activity,
  Factory,
  Film,
  FolderOpen,
  Globe,
  HardDrive,
  Settings,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from './api';
import { LANG_OPTIONS, useT, type AppLang, type I18nKey } from './i18n';
import {
  AssetsLibraryView,
  SettingsView,
  TaskCenterView,
} from './components/StudioViews';
import { VideoFactoryView } from './components/VideoFactoryView';
import { useMuseStore, type NavTab } from './store/useMuseStore';
import type { HealthInfo } from './types';

const NAV_ITEMS: Array<{ id: NavTab; key: I18nKey; icon: typeof Factory }> = [
  { id: 'factory', key: 'nav_factory', icon: Factory },
  { id: 'assets', key: 'nav_assets', icon: FolderOpen },
  { id: 'tasks', key: 'nav_tasks', icon: Activity },
  { id: 'settings', key: 'nav_settings', icon: Settings },
];

export function App() {
  const { activeTab, setActiveTab, toast, showToast, lang, setLang } = useMuseStore();
  const { t } = useT();
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [updateInfo, setUpdateInfo] = useState<{
    status: string;
    version?: string;
    percent?: number;
    message?: string;
    notes?: string;
    sizeMb?: string;
    releaseUrl?: string;
    downloadUrl?: string;
  } | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [splashPct, setSplashPct] = useState(14);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    const start = performance.now();
    const totalMs = 1350;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / totalMs);
      const eased = 14 + Math.round(86 * (1 - Math.pow(1 - p, 2)));
      setSplashPct(eased);
      if (p < 1) {
        raf = requestAnimationFrame(step);
      } else {
        setTimeout(() => setSplashDone(true), 180);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  const compareSemver = (a: string, b: string) => {
    const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) > (pb[i] || 0)) return 1;
      if ((pa[i] || 0) < (pb[i] || 0)) return -1;
    }
    return 0;
  };

  const checkGithubReleaseFallback = async (curVer: string, manual = false) => {
    try {
      const resp = await fetch('/api/system/latest-release');
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        ok?: boolean;
        latestVersion?: string;
        notes?: string;
        sizeMb?: string;
        releaseUrl?: string;
        downloadUrl?: string;
      };
      if (data.latestVersion && compareSemver(data.latestVersion, curVer) > 0) {
        setUpdateInfo((prev) => ({
          ...(prev || {}),
          status: prev?.status === 'downloading' || prev?.status === 'downloaded' ? prev.status : 'available',
          version: data.latestVersion,
          notes: data.notes,
          sizeMb: data.sizeMb,
          releaseUrl: data.releaseUrl,
          downloadUrl: data.downloadUrl,
        }));
        setUpdateModalOpen(true);
      } else if (manual) {
        showToast(`当前已是最新版本 v${curVer}`);
      }
    } catch {
      if (manual) showToast('检查更新失败，请确认网络可访问 GitHub');
    }
  };

  useEffect(() => {
    const refreshHealth = () =>
      api
        .health()
        .then((h) => {
          setHealth(h);
        })
        .catch(() => {});
    api
      .health()
      .then((h) => {
        setHealth(h);
        checkGithubReleaseFallback(h.version || '1.1.5', false);
      })
      .catch(() => {});
    const timer = setInterval(refreshHealth, 8000);
    const unsub = window.museDesktop?.onUpdateStatus?.((data: { status: string; version?: string; percent?: number; message?: string; notes?: string; sizeMb?: string }) => {
      setUpdateInfo((prev) => ({ ...(prev || {}), ...data }));
      if (data.status === 'available' || data.status === 'downloaded') {
        setUpdateModalOpen(true);
      }
    });
    return () => {
      clearInterval(timer);
      unsub?.();
    };
  }, []);

  const storageMb = health ? (health.storageBytes / (1024 * 1024)).toFixed(1) : '0.0';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Primary Navigation Bar (Compact) */}
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/95 px-3 backdrop-blur">
        <div className="flex items-center gap-3 overflow-x-auto">
          <div className="flex items-center gap-1.5 shrink-0 pr-1">
            <div className="flex h-5 w-5 items-center justify-center rounded-md bg-gradient-to-br from-cyan-400 via-indigo-500 to-fuchsia-500 shadow-sm">
              <Film className="h-3 w-3 text-white" />
            </div>
            <span className="text-xs font-bold tracking-tight bg-gradient-to-r from-white via-cyan-200 to-amber-300 bg-clip-text text-transparent">
              VideoMaster Pro
            </span>
          </div>

          <nav className="flex items-center gap-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'bg-zinc-800 text-zinc-100 border border-zinc-700'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{t(item.key)}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Language Switcher (always visible) */}
        <div className="flex shrink-0 items-center gap-2 text-[11px] text-zinc-400">
          <label className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:border-zinc-700">
            <Globe className="h-3 w-3 text-amber-400 shrink-0" />
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as AppLang)}
              aria-label={t('lang_label')}
              className="bg-transparent text-[11px] text-zinc-100 outline-none cursor-pointer"
            >
              {LANG_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-zinc-900 text-zinc-100">
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Top-Right System Status */}
        <div className="hidden xl:flex shrink-0 items-center gap-2.5 text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1">
            <span className={`h-2 w-2 rounded-full ${health?.ok ? 'bg-emerald-400' : 'bg-rose-400'}`} />
            {health?.ffmpeg.available ? t('ffmpeg_ready') : t('ffmpeg_err')}
          </span>
          <span className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1">
            {t('running_tasks')} {health?.runningTasks ?? 0}
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1">
            <HardDrive className="h-3 w-3" /> {storageMb} MB
          </span>
          {updateInfo?.status === 'downloading' && (
            <span className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-sky-300">
              更新下载中 {updateInfo.percent ?? 0}%
            </span>
          )}
          {updateInfo?.status === 'downloaded' && (
            <button
              type="button"
              onClick={() => window.museDesktop?.installUpdate?.()}
              className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-500"
            >
              重启安装 v{updateInfo.version}
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              if (updateInfo?.status === 'available' || updateInfo?.status === 'downloaded' || updateInfo?.status === 'downloading') {
                setUpdateModalOpen(true);
                return;
              }
              if (window.museDesktop?.checkForUpdates) {
                const res = await window.museDesktop.checkForUpdates();
                if (!res.ok) {
                  await checkGithubReleaseFallback(health?.version || '1.1.5', true);
                  return;
                }
              }
              await checkGithubReleaseFallback(health?.version || '1.1.5', true);
            }}
            title="点击检查更新"
            className={`rounded-lg border px-2 py-1 font-mono transition ${
              updateInfo?.status === 'available' || updateInfo?.status === 'downloaded'
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
            }`}
          >
            v{health?.version ?? '1.1.5'}
            {(updateInfo?.status === 'available' || updateInfo?.status === 'downloaded') && updateInfo.version ? ` → v${updateInfo.version}` : ''}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
            title="设置"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative flex-1 overflow-hidden">
        {(activeTab === 'factory' || activeTab === 'home') && <VideoFactoryView />}
        {activeTab === 'assets' && <AssetsLibraryView />}
        {activeTab === 'tasks' && <TaskCenterView />}
        {activeTab === 'settings' && <SettingsView />}

        {/* Boot Splash Animation */}
        {!splashDone && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[radial-gradient(circle_at_30%_20%,#0b1938,#09090b_70%)] backdrop-blur-md transition-opacity duration-300">
            <div className="w-full max-w-[480px] mx-4 rounded-3xl border border-cyan-500/25 bg-gradient-to-br from-slate-900/95 via-zinc-950/95 to-indigo-950/90 p-7 shadow-2xl">
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 via-indigo-500 to-fuchsia-500 shadow-lg shadow-cyan-500/25">
                  <Film className="h-7 w-7 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl font-extrabold tracking-tight bg-gradient-to-r from-white via-cyan-200 to-amber-300 bg-clip-text text-transparent">
                      VideoMaster Pro
                    </span>
                    <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                      v{health?.version ?? '1.1.11'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    视频创作 · 更简单 · 更精彩
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-cyan-200">☁️ 云端字幕库</span>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-purple-200">✨ 动态特效</span>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-sky-200">🖼️ 精美边框</span>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-pink-200">🎆 粒子动画</span>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-amber-200">🎞️ 批量剪辑 · 4K 导出</span>
              </div>

              <div className="mt-6 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">
                    {splashPct < 55 ? '正在初始化本地字幕与 FFmpeg 引擎...' : splashPct < 90 ? '正在渲染工作区界面...' : '准备就绪，即将进入视频工厂'}
                  </span>
                  <span className="font-mono font-bold text-amber-300">{splashPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800/90">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-indigo-400 to-amber-400 transition-all duration-100"
                    style={{ width: `${splashPct}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-zinc-500">
                  <span>正在并行预加载组件与工作区</span>
                  <span>Desktop Studio</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {updateModalOpen && updateInfo?.version && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-900 p-5 text-xs text-zinc-100 shadow-2xl space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-white">🎉 发现新版本，是否更新？</span>
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    ✓ 最新版 v{updateInfo.version}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setUpdateModalOpen(false)}
                  className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                >
                  ✕
                </button>
              </div>

              <p className="text-xs leading-relaxed text-zinc-300">
                最新正式版 <strong className="text-white">v{updateInfo.version}</strong> 已发布
                {updateInfo.sizeMb ? ` · ${updateInfo.sizeMb} MB` : ''}，运行稳定可靠，是否立即升级？（不影响当前编辑）
              </p>

              {updateInfo.notes && (
                <div className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-300">
                  {updateInfo.notes}
                </div>
              )}

              {updateInfo.status === 'downloading' && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] text-sky-300">
                    <span>正在后台下载更新包...</span>
                    <span className="font-mono">{updateInfo.percent ?? 0}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-sky-500 transition-all duration-300"
                      style={{ width: `${updateInfo.percent ?? 0}%` }}
                    />
                  </div>
                </div>
              )}

              {updateInfo.status === 'error' && updateInfo.message && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                  {updateInfo.message}
                </div>
              )}

              <div className="text-[11px] text-zinc-400">
                若当前版本运行顺畅，也可稍后点击右上角「v{health?.version ?? '1.1.5'}」随时升级。
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setUpdateModalOpen(false)}
                  className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  暂不更新
                </button>
                {(updateInfo.downloadUrl || updateInfo.releaseUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = updateInfo.downloadUrl || updateInfo.releaseUrl!;
                      if (window.museDesktop?.openExternal) {
                        window.museDesktop.openExternal(target);
                      } else {
                        window.open(target, '_blank');
                      }
                    }}
                    className="rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-sky-300 hover:bg-zinc-700"
                  >
                    浏览器下载
                  </button>
                )}
                {updateInfo.status === 'downloaded' ? (
                  <button
                    type="button"
                    onClick={() => window.museDesktop?.installUpdate?.()}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    立即重启安装
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={updateInfo.status === 'downloading'}
                    onClick={async () => {
                      const fallbackUrl = updateInfo.downloadUrl || updateInfo.releaseUrl;
                      if (window.museDesktop?.downloadUpdate) {
                        setUpdateInfo((prev) => (prev ? { ...prev, status: 'downloading', percent: prev.percent ?? 0, message: undefined } : prev));
                        const r = await window.museDesktop.downloadUpdate();
                        if (!r.ok) {
                          const errMsg = r.message || '自动下载失败，已为您打开浏览器下载';
                          setUpdateInfo((prev) => (prev ? { ...prev, status: 'error', message: errMsg } : prev));
                          showToast(errMsg);
                          if (fallbackUrl) {
                            if (window.museDesktop.openExternal) {
                              await window.museDesktop.openExternal(fallbackUrl);
                            } else {
                              window.open(fallbackUrl, '_blank');
                            }
                          }
                        }
                      } else if (fallbackUrl) {
                        window.open(fallbackUrl, '_blank');
                      } else {
                        showToast('未获取到更新下载地址');
                      }
                    }}
                    className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                  >
                    {updateInfo.status === 'downloading' ? `下载中 ${updateInfo.percent ?? 0}%...` : '立即更新'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {toast && (
          <div className="pointer-events-none fixed bottom-5 right-5 z-50 rounded-xl border border-emerald-500/40 bg-zinc-900/95 px-4 py-2.5 text-xs font-medium text-zinc-100 shadow-2xl backdrop-blur">
            {toast}
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
