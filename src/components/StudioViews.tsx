import {
  Activity,
  CheckCircle2,
  Database,
  Factory,
  Film,
  FolderOpen,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { LANG_OPTIONS, useT, type AppLang } from '../i18n';
import { useMuseStore } from '../store/useMuseStore';
import type { AgentConfig, AssetItem, BatchJob, ModelProvider, MuseAccount, PromptTemplate } from '../types';

export function MediaStudioView({ mode }: { mode: 'image' | 'video' }) {
  const { showToast, setSendToFactoryPayload } = useMuseStore();
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState('9:16');
  const [resolution, setResolution] = useState('720p');
  const [duration, setDuration] = useState(5);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRun = async () => {
    if (!prompt.trim()) return;
    setRunning(true);
    setError(null);
    try {
      const task = await api.generateTask({
        sourceModule: 'studio',
        kind: mode,
        prompt,
        aspectRatio,
        resolution,
        duration,
      });
      if (task.status === 'done') {
        setResult(task);
        showToast(`${mode === 'image' ? '生图' : '生视频'}完成`);
      } else {
        setError(String(task.error_message || '生成失败'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '请求失败');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-zinc-950 p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <h2 className="flex items-center gap-2 text-lg font-bold text-zinc-100">
          {mode === 'image' ? <ImageIcon className="h-5 w-5 text-amber-400" /> : <Film className="h-5 w-5 text-violet-400" />}
          {mode === 'image' ? 'Muse 生图工作台' : 'Muse 生视频工作台'}
        </h2>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4 text-xs">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            placeholder={mode === 'image' ? '输入画面描述提示词...' : '输入视频动作与镜头提示词...'}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-zinc-100"
          />
          <div className="flex flex-wrap items-center gap-3">
            <select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2">
              <option value="9:16">9:16 竖屏</option>
              <option value="16:9">16:9 横屏</option>
              <option value="1:1">1:1 方形</option>
              <option value="3:4">3:4</option>
              <option value="4:3">4:3</option>
            </select>
            {mode === 'video' && (
              <>
                <select value={resolution} onChange={(e) => setResolution(e.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2">
                  <option value="480p">480P</option>
                  <option value="720p">720P</option>
                  <option value="1080p">1080P</option>
                </select>
                <input
                  type="number"
                  min={4}
                  max={15}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="w-24 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2"
                />
              </>
            )}
            <button
              type="button"
              disabled={running || !prompt.trim()}
              onClick={handleRun}
              className="ml-auto inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2 font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
            >
              {running && <Loader2 className="h-4 w-4 animate-spin" />}
              {running ? '生成中...' : `开始${mode === 'image' ? '生图' : '生视频'}`}
            </button>
          </div>
          {error && <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-rose-300">{error}</div>}
          {result && Boolean(result.result_url) && (
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
              {mode === 'image' ? (
                <img src={String(result.result_url)} alt="result" className="max-h-96 rounded-lg object-contain" />
              ) : (
                <video src={String(result.result_url)} controls className="max-h-96 rounded-lg" />
              )}
              <button
                type="button"
                onClick={() =>
                  setSendToFactoryPayload({
                    title: prompt.slice(0, 20),
                    mediaUrl: String(result.result_url),
                    kind: mode,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/20 px-3 py-1.5 text-emerald-300 hover:bg-emerald-600/30"
              >
                <Factory className="h-3.5 w-3.5" /> 发送到视频工厂
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AssetsLibraryView() {
  const { showToast, setSendToFactoryPayload, openCanvas } = useMuseStore();
  const [items, setItems] = useState<AssetItem[]>([]);
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    setItems(await api.listAssets({ kind, q }));
  };

  useEffect(() => {
    load().catch(() => {});
  }, [kind]);

  return (
    <div className="h-full overflow-y-auto bg-zinc-950 p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <FolderOpen className="h-5 w-5 text-sky-400" /> 统一素材资源库
            </h2>
            <p className="text-xs text-zinc-400">视频工厂与创作工作台共享同一份资产存储与 SHA-256 去重索引</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索文件名或标签..."
              className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs"
            />
            <button type="button" onClick={load} className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs hover:bg-zinc-800">
              <Search className="h-3.5 w-3.5" />
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              className="hidden"
              onChange={async (e) => {
                if (!e.target.files?.length) return;
                const res = await api.uploadAssets(e.target.files);
                showToast(`已入库 ${res.items.length} 个素材`);
                load();
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
            >
              <Upload className="h-3.5 w-3.5" /> 批量上传素材
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            ['all', '全部'],
            ['image', '图片'],
            ['video', '视频'],
            ['audio', '音频'],
            ['font', '字体'],
            ['border', '动态边框'],
            ['particle', '粒子特效'],
            ['animation', '动画'],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`rounded-lg px-3 py-1 text-xs ${kind === k ? 'bg-sky-600 text-white' : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {items.map((it) => (
            <div key={it.id} className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60 text-xs">
              <div className="relative h-36 bg-zinc-950 flex items-center justify-center">
                {it.kind === 'image' ? (
                  <img src={it.url} alt={it.name} className="h-full w-full object-cover" />
                ) : it.kind === 'video' && it.thumbnail_url ? (
                  <img src={it.thumbnail_url} alt={it.name} className="h-full w-full object-cover" />
                ) : (
                  <span className="text-[11px] uppercase text-zinc-500">{it.kind}</span>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await api.updateAsset(it.id, { favorite: !it.favorite });
                    load();
                  }}
                  className="absolute right-2 top-2 rounded-full bg-black/60 p-1"
                >
                  <Star className={`h-3.5 w-3.5 ${it.favorite ? 'fill-amber-400 text-amber-400' : 'text-zinc-400'}`} />
                </button>
              </div>
              <div className="p-3 space-y-2">
                <div className="truncate font-medium text-zinc-100">{it.name}</div>
                <div className="text-[10px] text-zinc-500">
                  来源：{it.source_module} · {(it.size_bytes / 1024).toFixed(0)} KB
                </div>
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setSendToFactoryPayload({ title: it.name, mediaUrl: it.url, kind: it.kind })}
                    className="text-emerald-400 hover:underline"
                  >
                    发往视频工厂
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteAsset(it.id);
                      load();
                    }}
                    className="text-zinc-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PromptsLibraryView() {
  const { showToast } = useMuseStore();
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('通用');
  const [content, setContent] = useState('');

  const load = () => api.listPrompts().then(setPrompts);
  useEffect(() => {
    load().catch(() => {});
  }, []);

  return (
    <div className="h-full overflow-y-auto bg-zinc-950 p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Wand2 className="h-5 w-5 text-violet-400" /> 提示词库
        </h2>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs space-y-2.5">
          <div className="flex gap-2">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="提示词标题" className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5" />
            <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="分类" className="w-36 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5" />
          </div>
          <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={2} placeholder="提示词内容..." className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-2.5" />
          <button
            type="button"
            onClick={async () => {
              if (!title.trim() || !content.trim()) return;
              await api.createPrompt({ title, category, content });
              setTitle('');
              setContent('');
              load();
              showToast('已保存提示词');
            }}
            className="rounded-xl bg-violet-600 px-4 py-1.5 font-semibold text-white"
          >
            添加提示词
          </button>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {prompts.map((p) => (
            <div key={p.id} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-100">{p.title}</span>
                <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">{p.category}</span>
              </div>
              <p className="text-zinc-400">{p.content}</p>
              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(p.content);
                    showToast('已复制到剪贴板');
                  }}
                  className="text-violet-400 hover:underline"
                >
                  复制
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deletePrompt(p.id);
                    load();
                  }}
                  className="text-zinc-500 hover:text-rose-400"
                >
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

declare global {
  interface Window {
    museDesktop?: {
      isElectron?: boolean;
      openAccountLogin?: (payload: { accountId: string; name?: string; loginUrl?: string; prompt?: string }) => Promise<{
        ok: boolean;
        cookieCount?: number;
        partition?: string;
        detectedName?: string;
        detectedAccount?: string;
        detectedQuota?: number | null;
        detectedQuotaText?: string;
        currentUrl?: string;
        capturedMediaUrl?: string;
        error?: string;
      }>;
      checkForUpdates?: () => Promise<{ ok: boolean; version?: string; message?: string }>;
      downloadUpdate?: () => Promise<{ ok: boolean; message?: string }>;
      installUpdate?: () => Promise<void>;
      openExternal?: (url: string) => Promise<{ ok: boolean; message?: string }>;
      onUpdateStatus?: (cb: (data: { status: string; version?: string; percent?: number; message?: string }) => void) => () => void;
    };
  }
}

export function MuseAccountsView() {
  const { showToast } = useMuseStore();
  const [accounts, setAccounts] = useState<MuseAccount[]>([]);
  const [addMode, setAddMode] = useState<'browser' | 'huohu' | 'apikey'>('browser');
  const [name, setName] = useState('');
  const [loginUrl, setLoginUrl] = useState('https://muse.ai');
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [secret, setSecret] = useState('');
  const [huohuInfo, setHuohuInfo] = useState<{ connected: boolean; url: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const load = () => api.listMuseAccounts().then(setAccounts);
  useEffect(() => {
    load().catch(() => {});
  }, []);

  const handleBrowserLogin = async (existingAccount?: MuseAccount) => {
    if (!window.museDesktop?.openAccountLogin) {
      showToast('内置官方登录窗口仅在桌面端应用中可用，请使用桌面版软件或切换到火狐多账户/API Key');
      return;
    }
    setBusy(true);
    try {
      let acc = existingAccount;
      if (!acc) {
        acc = await api.addMuseAccount({
          name: name || `Muse 账号 ${accounts.length + 1}`,
          authMode: 'browser-session',
          baseUrl: loginUrl,
        });
      }
      const res = await window.museDesktop.openAccountLogin({
        accountId: acc.id,
        name: acc.name,
        loginUrl: acc.base_url || loginUrl,
      });
      if (res.ok) {
        const noteParts: string[] = [];
        if (res.detectedAccount) noteParts.push(`账号：${res.detectedAccount}`);
        if (res.detectedQuotaText) noteParts.push(`额度：${res.detectedQuotaText}`);
        noteParts.push(`官方窗口已登录 (${res.cookieCount ?? 0} cookies)`);

        const patch: Record<string, unknown> = {
          status: 'active',
          health: 'healthy',
          authMode: 'browser-session',
          note: noteParts.join(' · '),
        };
        const isDefaultOrUuid = !existingAccount || existingAccount.name.startsWith('Muse 账号 ') || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(existingAccount.name);
        if (res.detectedName && isDefaultOrUuid) {
          patch.name = res.detectedName;
        }
        if (typeof res.detectedQuota === 'number') {
          patch.quotaRemaining = res.detectedQuota;
        }
        await api.updateMuseAccount(acc.id, patch);
        setName('');
        const extra = [
          res.detectedName && `昵称 ${res.detectedName}`,
          res.detectedAccount && `账号 ${res.detectedAccount}`,
          res.detectedQuotaText || (typeof res.detectedQuota === 'number' ? `额度 ${res.detectedQuota}` : ''),
        ]
          .filter(Boolean)
          .join(' / ');
        showToast(extra ? `登录成功！已识别：${extra}` : `登录成功！已保存独立会话 (${res.cookieCount ?? 0} 条凭证)`);
      } else {
        showToast(res.error || '未检测到登录会话 Cookie，请完成登录后再关闭窗口');
      }
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '登录失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-zinc-950 p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Users className="h-5 w-5 text-sky-400" /> Muse 账号池（已接入 {accounts.length} 个 · 不限数量）
          </h2>
          <p className="text-xs text-zinc-400">
            支持「内置官方浏览器窗口隔离登录」、「对接火狐多账户管理」及「API Key / Token」，不保存明文密码；无法查询的额度显示为「未知」。
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs space-y-3.5">
          <div className="flex flex-wrap gap-1.5 border-b border-zinc-800 pb-3">
            {[
              { id: 'browser', label: '方案 B · 内置官方窗口登录（推荐）' },
              { id: 'huohu', label: '方案 C · 对接火狐多账户管理 (19774)' },
              { id: 'apikey', label: 'API Key / Token 手动添加' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setAddMode(m.id as typeof addMode)}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  addMode === m.id ? 'bg-sky-600 text-white' : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {addMode === 'browser' && (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="账号备注名（如 Muse-01）" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2" />
                <input value={loginUrl} onChange={(e) => setLoginUrl(e.target.value)} placeholder="官方登录页地址（如 https://muse.ai）" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2" />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleBrowserLogin()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" /> {busy ? '等待登录窗口关闭...' : `打开独立登录窗口 (当前 ${accounts.length} 个)`}
                </button>
                <span className="text-[11px] text-zinc-400">每个账号拥有独立隔离 Cookie 会话，在弹出窗口完成官方登录后关闭窗口即可自动激活。</span>
              </div>
            </div>
          )}

          {addMode === 'huohu' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const st = await api.huohuStatus();
                    setHuohuInfo(st);
                    showToast(st.message);
                  }}
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 hover:bg-zinc-800"
                >
                  检测火狐多账户管理状态
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await api.huohuSync();
                      await load();
                      showToast(`已从火狐多账户管理同步 ${res.added} 个账号`);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : '同步失败');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                >
                  一键同步火狐账号 (当前 {accounts.length} 个)
                </button>
              </div>
              {huohuInfo && (
                <div className={`rounded-xl border p-2.5 text-[11px] ${huohuInfo.connected ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-300'}`}>
                  {huohuInfo.message} ({huohuInfo.url})
                </div>
              )}
            </div>
          )}

          {addMode === 'apikey' && (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-3">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="账号名称（如 Muse-01）" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2" />
                <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="接口地址 Base URL" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2" />
                <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Session Token / API Key" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2" />
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.addMuseAccount({ name: name || `Muse 账号 ${accounts.length + 1}`, baseUrl, secret });
                    setName('');
                    setSecret('');
                    load();
                    showToast('已添加账号');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : '添加失败');
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 font-semibold text-white disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" /> 添加账号 (当前 {accounts.length} 个)
              </button>
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          {accounts.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs">
              <div>
                <div className="flex items-center gap-2">
                  {editingId === a.id ? (
                    <form
                      className="flex items-center gap-1.5"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const nextName = editingName.trim();
                        if (nextName) {
                          await api.updateMuseAccount(a.id, { name: nextName });
                          await load();
                        }
                        setEditingId(null);
                      }}
                    >
                      <input
                        autoFocus
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        className="rounded-lg border border-sky-500/60 bg-zinc-950 px-2 py-0.5 text-xs text-zinc-100 outline-none"
                        placeholder="输入名称（如 Mica）"
                      />
                      <button type="submit" className="rounded bg-sky-600 px-2 py-0.5 text-[10px] text-white">
                        保存
                      </button>
                      <button type="button" onClick={() => setEditingId(null)} className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
                        取消
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className="font-semibold text-zinc-100">{a.name}</span>
                      <button
                        type="button"
                        title="修改账号名称（如 Mica）"
                        onClick={() => {
                          setEditingId(a.id);
                          setEditingName(a.name);
                        }}
                        className="text-zinc-500 hover:text-sky-400"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    </>
                  )}
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">{a.auth_mode}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-500">
                  凭证：{a.secret_masked || a.note || '未登录'} · 健康度：{a.health} · 额度：{a.quota_remaining !== null ? a.quota_remaining.toLocaleString() : '未知'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {a.auth_mode === 'browser-session' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleBrowserLogin(a)}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] text-sky-300 hover:bg-sky-500/20"
                  >
                    登录/重登
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await api.updateMuseAccount(a.id, { status: a.status === 'active' ? 'disabled' : 'active' });
                    load();
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] ${a.status === 'active' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-800 text-zinc-400'}`}
                >
                  {a.status === 'active' ? '已启用' : '已停用'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteMuseAccount(a.id);
                    load();
                  }}
                  className="text-zinc-500 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TaskCenterView() {
  const [data, setData] = useState<{ renderTasks: Array<Record<string, unknown>>; batchJobs: BatchJob[] }>({ renderTasks: [], batchJobs: [] });

  const load = () => api.listTasks().then(setData);
  useEffect(() => {
    load().catch(() => {});
  }, []);

  return (
    <div className="h-full overflow-y-auto bg-zinc-950 p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Activity className="h-5 w-5 text-emerald-400" /> 统一任务中心
          </h2>
          <button type="button" onClick={load} className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 px-3 py-1.5 text-xs hover:bg-zinc-800">
            <RefreshCw className="h-3.5 w-3.5" /> 刷新
          </button>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
          <h3 className="mb-3 text-sm font-semibold">视频工厂批量任务</h3>
          <div className="space-y-2 text-xs">
            {data.batchJobs.map((j) => (
              <div key={j.id} className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2.5">
                <div>
                  <span className="font-medium text-zinc-100">{j.name}</span>
                  <span className="ml-2 text-zinc-500">({j.project_name})</span>
                </div>
                <div className="text-zinc-400">
                  {j.completed_items}/{j.total_items} 完成 · {j.failed_items} 失败 · <span className="text-emerald-400">{j.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
          <h3 className="mb-3 text-sm font-semibold">画布与工作台生成任务</h3>
          <div className="space-y-2 text-xs">
            {data.renderTasks.map((t) => (
              <div key={String(t.id)} className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2.5">
                <div className="max-w-lg truncate">
                  <span className="mr-2 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px]">{String(t.source_module)}</span>
                  <span className="text-zinc-200">{String(t.prompt || t.kind)}</span>
                </div>
                <div className="text-zinc-400">
                  {String(t.status)} {t.error_message ? `· ${String(t.error_message)}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsView() {
  const { showToast, lang, setLang } = useMuseStore();
  const { t } = useT();
  const [providers, setProviders] = useState<ModelProvider[]>([]);
  const [agentCfg, setAgentCfg] = useState<AgentConfig | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [exportDirSetting, setExportDirSetting] = useState<string>(() => {
    try {
      return localStorage.getItem('muse_export_dir') || '';
    } catch {
      return '';
    }
  });
  const [autoDownloadSetting, setAutoDownloadSetting] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('muse_auto_download');
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    api.listProviders().then(setProviders).catch(() => {});
    api.getAgentConfig().then(setAgentCfg).catch(() => {});
  }, []);

  return (
    <div className="h-full overflow-y-auto bg-zinc-950 p-6">
      <div className="mx-auto max-w-5xl space-y-6 text-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-zinc-100">{t('settings_title')}</h2>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-zinc-200">
              <span>{t('ui_lang')}：</span>
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as AppLang)}
                className="bg-transparent text-zinc-100 outline-none cursor-pointer"
              >
                {LANG_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-zinc-900 text-zinc-100">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={async () => {
                const res = await api.backupDb();
                showToast(`SQLite 数据库已备份至 ${res.backupFile}`);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-1.5 hover:bg-zinc-700"
            >
              <Database className="h-3.5 w-3.5" /> {t('backup_db')}
            </button>
          </div>
        </div>

        {/* Video Export & Auto-Download Location */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-100">视频导出与自动下载位置</h3>
            <label className="inline-flex cursor-pointer items-center gap-2 text-zinc-200">
              <input
                type="checkbox"
                checked={autoDownloadSetting}
                onChange={(e) => {
                  const next = e.target.checked;
                  setAutoDownloadSetting(next);
                  try {
                    localStorage.setItem('muse_auto_download', String(next));
                  } catch {}
                  showToast(next ? '已开启导出后自动下载/保存' : '已关闭自动下载（仅保存在内部媒体库）');
                }}
                className="h-3.5 w-3.5 accent-amber-500"
              />
              <span>导出完成后自动下载 / 保存到目标位置</span>
            </label>
          </div>
          <div className="text-[11px] text-zinc-400">
            留空时，单版导出会自动通过浏览器下载到系统默认「下载（Downloads）」文件夹；填写磁盘目录（如 <code className="text-amber-300">D:\MuseExports</code>）后，将按中文文案标题自动保存到该目录。
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={exportDirSetting}
              onChange={(e) => setExportDirSetting(e.target.value)}
              placeholder="自定义保存位置（如 D:\MuseExports，留空则使用浏览器默认下载）"
              className="flex-1 min-w-[260px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await api.pickFolder();
                  if (res.folderPath) {
                    setExportDirSetting(res.folderPath);
                    try {
                      localStorage.setItem('muse_export_dir', res.folderPath);
                      localStorage.setItem('muse_auto_download', String(autoDownloadSetting));
                    } catch {}
                    showToast(`已选择并保存导出位置：${res.folderPath}`);
                  }
                } catch (err) {
                  showToast(err instanceof Error ? err.message : '打开文件夹选择框失败');
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/50 bg-sky-600/20 px-3.5 py-2 font-semibold text-sky-200 hover:bg-sky-600/30"
            >
              <FolderOpen className="h-3.5 w-3.5" /> 选择文件夹
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.setItem('muse_export_dir', exportDirSetting.trim());
                  localStorage.setItem('muse_auto_download', String(autoDownloadSetting));
                } catch {}
                showToast(
                  exportDirSetting.trim()
                    ? `已保存导出位置：${exportDirSetting.trim()}`
                    : '已设为浏览器默认下载位置'
                );
              }}
              className="rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white hover:bg-amber-500"
            >
              保存导出位置
            </button>
            <button
              type="button"
              onClick={() => {
                setExportDirSetting('');
                try {
                  localStorage.setItem('muse_export_dir', '');
                } catch {}
                showToast('已恢复为浏览器默认下载位置');
              }}
              className="rounded-xl border border-zinc-700 px-3 py-2 text-zinc-300 hover:bg-zinc-800"
            >
              恢复默认下载
            </button>
          </div>
        </div>

        {/* AI Agent Config */}
        {agentCfg && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-100">AI Agent 大模型配置（Claude / Codex / OpenAI 兼容 / 本地编排）</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={agentCfg.activeProvider}
                onChange={(e) => setAgentCfg({ ...agentCfg, activeProvider: e.target.value as AgentConfig['activeProvider'] })}
                className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2"
              >
                <option value="local-planner">本地智能编排引擎（免 Key）</option>
                <option value="openai">OpenAI 兼容接口</option>
                <option value="anthropic">Claude (Anthropic)</option>
                <option value="codex">Codex 兼容接口</option>
              </select>
              <input
                value={agentCfg.model}
                onChange={(e) => setAgentCfg({ ...agentCfg, model: e.target.value })}
                placeholder="模型名称"
                className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
              <input
                value={agentCfg.baseUrl}
                onChange={(e) => setAgentCfg({ ...agentCfg, baseUrl: e.target.value })}
                placeholder="Base URL"
                className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
              <input
                type="password"
                value={agentCfg.apiKey}
                onChange={(e) => setAgentCfg({ ...agentCfg, apiKey: e.target.value })}
                placeholder="API Key"
                className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={async () => {
                  await api.saveAgentConfig(agentCfg);
                  showToast('已保存 Agent 配置');
                }}
                className="rounded-xl bg-violet-600 px-4 py-2 font-semibold text-white"
              >
                保存配置
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await api.testAgent(agentCfg);
                  setTestResult(res.message);
                }}
                className="rounded-xl border border-zinc-700 px-4 py-2 hover:bg-zinc-800"
              >
                测试连接
              </button>
              {testResult && <span className="text-emerald-400">{testResult}</span>}
            </div>
          </div>
        )}

        {/* Model Providers */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-100">各能力独立接口配置</h3>
          <div className="space-y-2.5">
            {providers.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                <div>
                  <div className="font-medium text-zinc-100">{p.name}</div>
                  <div className="text-[11px] text-zinc-500">
                    能力：{p.capability} · 模型：{p.model_name} · 状态：{p.status === 'ready' ? '已就绪' : '待配置'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    defaultValue={p.base_url}
                    onBlur={(e) => api.updateProvider(p.id, { base_url: e.target.value })}
                    placeholder="Base URL"
                    className="w-48 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px]"
                  />
                  <input
                    type="password"
                    defaultValue={p.api_key_masked}
                    onBlur={(e) => {
                      if (e.target.value && !e.target.value.includes('****')) {
                        api.updateProvider(p.id, { apiKey: e.target.value }).then(() => showToast(`已更新 ${p.name} 密钥`));
                      }
                    }}
                    placeholder="API Key"
                    className="w-36 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px]"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
