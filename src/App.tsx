import {
  Activity,
  Factory,
  FolderOpen,
  HardDrive,
  Home,
  Settings,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from './api';
import { HomeView } from './components/HomeView';
import { SendToFactoryModal } from './components/SendToFactoryModal';
import {
  AssetsLibraryView,
  SettingsView,
  TaskCenterView,
} from './components/StudioViews';
import { VideoFactoryView } from './components/VideoFactoryView';
import { useMuseStore, type NavTab } from './store/useMuseStore';
import type { HealthInfo } from './types';

const NAV_ITEMS: Array<{ id: NavTab; label: string; enLabel: string; icon: typeof Home }> = [
  { id: 'home', label: '首页', enLabel: 'Home', icon: Home },
  { id: 'factory', label: '视频工厂', enLabel: 'Factory', icon: Factory },
  { id: 'assets', label: '素材资源库', enLabel: 'Assets', icon: FolderOpen },
  { id: 'tasks', label: '任务中心', enLabel: 'Tasks', icon: Activity },
  { id: 'settings', label: '设置', enLabel: 'Settings', icon: Settings },
];

export function App() {
  const { activeTab, setActiveTab, toast, showToast, lang } = useMuseStore();
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [updateInfo, setUpdateInfo] = useState<{ status: string; version?: string; percent?: number; message?: string } | null>(null);

  useEffect(() => {
    const refreshHealth = () => api.health().then(setHealth).catch(() => {});
    refreshHealth();
    const timer = setInterval(refreshHealth, 8000);
    const unsub = window.museDesktop?.onUpdateStatus?.((data) => {
      setUpdateInfo(data);
      if (data.status === 'available' && data.version) {
        showToast(`发现新版本 v${data.version}，正在后台自动下载...`);
      } else if (data.status === 'downloaded' && data.version) {
        showToast(`新版本 v${data.version} 已下载完成，可点击右上角重启更新`);
      }
    });
    return () => {
      clearInterval(timer);
      unsub?.();
    };
  }, [showToast]);

  const storageMb = health ? (health.storageBytes / (1024 * 1024)).toFixed(1) : '0.0';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Primary Navigation Bar (Compact) */}
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/95 px-3 backdrop-blur">
        <div className="flex items-center gap-3 overflow-x-auto">
          <div className="flex items-center gap-1.5 shrink-0 pr-1">
            <img
              src="/favicon.png"
              alt="Muse AI Studio"
              className="h-5 w-5 rounded border border-violet-500/30 object-cover"
            />
            <span className="text-xs font-bold tracking-tight text-zinc-100">Muse AI Studio</span>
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
                  <span>{lang === 'zh' ? item.label : item.enLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Top-Right System Status */}
        <div className="hidden xl:flex shrink-0 items-center gap-2.5 text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1">
            <span className={`h-2 w-2 rounded-full ${health?.ok ? 'bg-emerald-400' : 'bg-rose-400'}`} />
            {health?.ffmpeg.available ? 'FFmpeg 就绪' : 'FFmpeg 异常'}
          </span>
          <span className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1">
            接口 {health?.providers.ready ?? 0}/{health?.providers.total ?? 0}
          </span>
          <span className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1">
            运行任务 {health?.runningTasks ?? 0}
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
              if (!window.museDesktop?.checkForUpdates) return;
              const res = await window.museDesktop.checkForUpdates();
              if (!res.ok) showToast(res.message || '当前已是最新版本');
              else showToast(res.version ? `正在检查更新 (远端最新 v${res.version})` : '当前已是最新版本');
            }}
            title="点击检查更新"
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-zinc-300 hover:border-zinc-700"
          >
            v{health?.version ?? '1.1.0'}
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
        {activeTab === 'home' && <HomeView />}
        {activeTab === 'factory' && <VideoFactoryView />}
        {activeTab === 'assets' && <AssetsLibraryView />}
        {activeTab === 'tasks' && <TaskCenterView />}
        {activeTab === 'settings' && <SettingsView />}

        <SendToFactoryModal />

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
