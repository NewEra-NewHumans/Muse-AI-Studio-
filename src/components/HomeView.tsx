import {
  Activity,
  ArrowRight,
  Cpu,
  Factory,
  Film,
  FolderKanban,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Play,
  Sparkles,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useMuseStore } from '../store/useMuseStore';
import type { AssetItem, BatchJob, MuseAccount } from '../types';

export function HomeView() {
  const { setActiveTab, openCanvas, setActiveFactoryProjectId } = useMuseStore();
  const [summary, setSummary] = useState<{
    recentCanvases: Array<{ id: string; name: string; description: string; updated_at: string }>;
    recentVideoProjects: Array<{ id: string; name: string; description: string; category: string; updated_at: string }>;
    recentImages: AssetItem[];
    recentVideos: AssetItem[];
    runningTasks: Array<Record<string, unknown>>;
    recentBatches: BatchJob[];
    accounts: MuseAccount[];
    assetStats: Array<{ kind: string; count: number; bytes: number }>;
  } | null>(null);

  useEffect(() => {
    api.dashboardSummary().then(setSummary).catch(() => {});
  }, []);

  const totalAssets = summary?.assetStats.reduce((a, b) => a + b.count, 0) ?? 0;

  return (
    <div className="h-full overflow-y-auto bg-zinc-950 p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" /> 双核心 AI 内容生产平台 · 统一底座
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-100 sm:text-3xl">Muse AI Studio</h1>
            <p className="mt-1 text-sm text-zinc-400">
              通过 <span className="text-zinc-200">Muse Infinite Canvas</span> 完成创意探索，再通过{' '}
              <span className="text-zinc-200">AI Video Factory</span> 完成规模化批量视频生产。
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5">
              统一资产库：<strong className="text-zinc-100">{totalAssets}</strong> 项
            </span>
            <span className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5">
              Muse 账号：<strong className="text-zinc-100">{summary?.accounts.length ?? 0}/5</strong>
            </span>
          </div>
        </div>

        {/* Dual Core Hero Entry Cards */}
        <div className="grid gap-5 md:grid-cols-2">
          <div className="group relative overflow-hidden rounded-2xl border border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-900 to-violet-950/30 p-6 transition hover:border-violet-500/50">
            <div className="flex items-start justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/15 text-violet-300">
                <LayoutGrid className="h-6 w-6" />
              </div>
              <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-2.5 py-0.5 text-[11px] text-violet-300">
                核心模块一 · 创意工作流
              </span>
            </div>
            <h2 className="mt-5 text-xl font-bold text-zinc-100">Muse Infinite Canvas</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              自由创作、AI 生图、生视频、Agent 智能工作流、节点连接。支持 10 路并行裂变、尾帧续接与右键直发视频工厂。
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('canvas')}
                className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/20 transition hover:bg-violet-500"
              >
                进入无限画布 <ArrowRight className="h-4 w-4" />
              </button>
              <span className="text-xs text-zinc-500">{summary?.recentCanvases.length ?? 0} 个画布项目</span>
            </div>
          </div>

          <div className="group relative overflow-hidden rounded-2xl border border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-900 to-emerald-950/30 p-6 transition hover:border-emerald-500/50">
            <div className="flex items-start justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                <Factory className="h-6 w-6" />
              </div>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-300">
                核心模块二 · 规模化生产
              </span>
            </div>
            <h2 className="mt-5 text-xl font-bold text-zinc-100">AI Video Factory</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              批量文案、智能素材匹配、AI 配音、字幕特效、自动合成、批量导出。支持 Excel 导入、7 层匹配审核与 FFmpeg 并发压制。
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('factory')}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-500"
              >
                进入视频工厂 <ArrowRight className="h-4 w-4" />
              </button>
              <span className="text-xs text-zinc-500">{summary?.recentVideoProjects.length ?? 0} 个生产项目</span>
            </div>
          </div>
        </div>

        {/* Lower Dashboard Grid */}
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Recent Projects */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <FolderKanban className="h-4 w-4 text-violet-400" /> 最近项目
              </h3>
            </div>
            <div className="space-y-2">
              {summary?.recentCanvases.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openCanvas(c.id)}
                  className="flex w-full items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-left text-xs transition hover:border-violet-500/40"
                >
                  <div>
                    <div className="font-medium text-zinc-200">{c.name}</div>
                    <div className="text-[11px] text-zinc-500">无限画布 · {new Date(c.updated_at).toLocaleDateString('zh-CN')}</div>
                  </div>
                  <Play className="h-3.5 w-3.5 text-zinc-500" />
                </button>
              ))}
              {summary?.recentVideoProjects.map((vp) => (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => {
                    setActiveFactoryProjectId(vp.id);
                    setActiveTab('factory');
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-left text-xs transition hover:border-emerald-500/40"
                >
                  <div>
                    <div className="font-medium text-zinc-200">{vp.name}</div>
                    <div className="text-[11px] text-zinc-500">视频工厂 · {vp.category}</div>
                  </div>
                  <Factory className="h-3.5 w-3.5 text-emerald-400" />
                </button>
              ))}
            </div>
          </div>

          {/* Running & Recent Batch Tasks */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Activity className="h-4 w-4 text-emerald-400" /> 批量制作与运行任务
              </h3>
              <button type="button" onClick={() => setActiveTab('tasks')} className="text-[11px] text-zinc-400 hover:text-zinc-200">
                查看全部
              </button>
            </div>
            <div className="space-y-2">
              {(summary?.recentBatches.length ?? 0) === 0 && (summary?.runningTasks.length ?? 0) === 0 && (
                <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                  暂无运行中任务，可在无限画布或视频工厂启动任务
                </div>
              )}
              {summary?.recentBatches.map((b) => (
                <div key={b.id} className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-zinc-200">{b.name}</span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">{b.status}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-zinc-500">
                    进度：{b.completed_items}/{b.total_items} 完成 · {b.failed_items} 失败
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Muse Accounts & Asset Stats */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Users className="h-4 w-4 text-sky-400" /> Muse 账号池 & 资产统计
              </h3>
              <button type="button" onClick={() => setActiveTab('accounts')} className="text-[11px] text-zinc-400 hover:text-zinc-200">
                管理账号
              </button>
            </div>
            <div className="space-y-2">
              {(summary?.accounts.length ?? 0) === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-500">
                  尚未添加 Muse 账号（最多支持 5 个）
                </div>
              ) : (
                summary?.accounts.map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-xs">
                    <span className="text-zinc-200">{a.name}</span>
                    <span className="text-[11px] text-zinc-400">
                      {a.status} · 额度：{a.quota_remaining ?? '未知'}
                    </span>
                  </div>
                ))
              )}
              <div className="mt-3 grid grid-cols-3 gap-2 pt-2">
                {['image', 'video', 'audio'].map((k) => {
                  const found = summary?.assetStats.find((s) => s.kind === k);
                  return (
                    <div key={k} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5 text-center">
                      <div className="text-sm font-bold text-zinc-100">{found?.count ?? 0}</div>
                      <div className="text-[10px] text-zinc-500">{k === 'image' ? '图片' : k === 'video' ? '视频' : '音频'}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Generated Images & Videos */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <ImageIcon className="h-4 w-4 text-amber-400" /> 最近图片资产
            </h3>
            {(summary?.recentImages.length ?? 0) === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">暂无图片资产</div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {summary?.recentImages.map((img) => (
                  <div key={img.id} className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
                    <img src={img.url} alt={img.name} className="h-20 w-full object-cover" />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Film className="h-4 w-4 text-emerald-400" /> 最近视频成片与素材
            </h3>
            {(summary?.recentVideos.length ?? 0) === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">暂无视频资产</div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {summary?.recentVideos.map((vid) => (
                  <div key={vid.id} className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
                    {vid.thumbnail_url ? (
                      <img src={vid.thumbnail_url} alt={vid.name} className="h-20 w-full object-cover" />
                    ) : (
                      <div className="flex h-20 items-center justify-center text-[10px] text-zinc-500">
                        <Layers className="h-4 w-4" />
                      </div>
                    )}
                    <div className="truncate px-1.5 py-1 text-[10px] text-zinc-400">{vid.name}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
