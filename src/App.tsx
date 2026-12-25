import {
  Activity,
  Factory,
  Film,
  FolderOpen,
  HardDrive,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  Settings,
  Users,
  Wand2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from './api';
import { HomeView } from './components/HomeView';
import { InfiniteCanvas } from './components/InfiniteCanvas';
import { SendToFactoryModal } from './components/SendToFactoryModal';
import {
  AssetsLibraryView,
  MediaStudioView,
  MuseAccountsView,
  PromptsLibraryView,
  SettingsView,
  TaskCenterView,
} from './components/StudioViews';
import { VideoFactoryView } from './components/VideoFactoryView';
import { useMuseStore, type NavTab } from './store/useMuseStore';
import type { HealthInfo } from './types';

const NAV_ITEMS: Array<{ id: NavTab; label: string; enLabel: string; icon: typeof Home }> = [
  { id: 'home', label: '首页', enLabel: 'Home', icon: Home },
  { id: 'canvas', label: '无限画布', enLabel: 'Canvas', icon: LayoutGrid },
  { id: 'factory', label: '视频工厂', enLabel: 'Factory', icon: Factory },
  { id: 'image-studio', label: 'Muse 生图', enLabel: 'Image', icon: ImageIcon },
  { id: 'video-studio', label: 'Muse 生视频', enLabel: 'Video', icon: Film },
  { id: 'assets', label: '素材资源库', enLabel: 'Assets', icon: FolderOpen },
  { id: 'prompts', label: '提示词库', enLabel: 'Prompts', icon: Wand2 },
  { id: 'accounts', label: 'Muse 账号池', enLabel: 'Accounts', icon: Users },
  { id: 'tasks', label: '任务中心', enLabel: 'Tasks', icon: Activity },
  { id: 'settings', label: '设置', enLabel: 'Settings', icon: Settings },
];

export function App() {
  const { activeTab, setActiveTab, loadCanvases, toast, lang } = useMuseStore();
  const [health, setHealth] = useState<HealthInfo | null>(null);

  useEffect(() => {
    loadCanvases().catch(() => {});
    const refreshHealth = () => api.health().then(setHealth).catch(() => {});
    refreshHealth();
    const timer = setInterval(refreshHealth, 8000);
    return () => clearInterval(timer);
  }, [loadCanvases]);

  const storageMb = health ? (health.storageBytes / (1024 * 1024)).toFixed(1) : '0.0';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Primary Navigation Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950/95 px-4 backdrop-blur">
        <div className="flex items-center gap-4 overflow-x-auto">
          <div className="flex items-center gap-2 shrink-0 pr-2">
            <img
              src="/favicon.png"
              alt="Muse AI Studio"
              className="h-7 w-7 rounded-lg border border-violet-500/30 object-cover"
            />
            <span className="text-sm font-bold tracking-tight text-zinc-100">Muse AI Studio</span>
          </div>

          <nav className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-zinc-800 text-zinc-100 border border-zinc-700'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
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
          <span className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-zinc-300">
            v{health?.version ?? '1.0.0'}
          </span>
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
        {activeTab === 'canvas' && <InfiniteCanvas />}
        {activeTab === 'factory' && <VideoFactoryView />}
        {activeTab === 'image-studio' && <MediaStudioView mode="image" />}
        {activeTab === 'video-studio' && <MediaStudioView mode="video" />}
        {activeTab === 'assets' && <AssetsLibraryView />}
        {activeTab === 'prompts' && <PromptsLibraryView />}
        {activeTab === 'accounts' && <MuseAccountsView />}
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
