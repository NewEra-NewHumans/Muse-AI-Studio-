import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react';
import {
  Bot,
  Box,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Download,
  Factory,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  MessageSquarePlus,
  Mic,
  Play,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ChangeEvent } from 'react';
import { api } from '../api';
import { useMuseStore } from '../store/useMuseStore';
import type { MuseNodeData, NodeKind } from '../types';

const NODE_META: Record<NodeKind, { title: string; badgeClass: string; borderClass: string }> = {
  script: { title: '文本/剧本', badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/30', borderClass: 'border-amber-500/40' },
  storyboard: { title: '分镜', badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-500/30', borderClass: 'border-orange-500/40' },
  prompt: { title: '提示词', badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/30', borderClass: 'border-sky-500/40' },
  image: { title: '图片', badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30', borderClass: 'border-emerald-500/40' },
  video: { title: '视频', badgeClass: 'bg-violet-500/20 text-violet-300 border-violet-500/30', borderClass: 'border-violet-500/40' },
  audio: { title: '音频/配音', badgeClass: 'bg-pink-500/20 text-pink-300 border-pink-500/30', borderClass: 'border-pink-500/40' },
  config: { title: '生成配置', badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30', borderClass: 'border-cyan-500/40' },
  group: { title: '组节点', badgeClass: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30', borderClass: 'border-zinc-500/50 border-dashed' },
  merge: { title: '视频合成', badgeClass: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/30', borderClass: 'border-fuchsia-500/50' },
  agent: { title: 'AI Agent', badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30', borderClass: 'border-indigo-500/50' },
};

function NodeIcon({ kind }: { kind: NodeKind }) {
  switch (kind) {
    case 'script': return <FileText className="h-3.5 w-3.5" />;
    case 'storyboard': return <Clapperboard className="h-3.5 w-3.5" />;
    case 'prompt': return <Sparkles className="h-3.5 w-3.5" />;
    case 'image': return <ImageIcon className="h-3.5 w-3.5" />;
    case 'video': return <Film className="h-3.5 w-3.5" />;
    case 'audio': return <Mic className="h-3.5 w-3.5" />;
    case 'config': return <Sliders className="h-3.5 w-3.5" />;
    case 'group': return <Box className="h-3.5 w-3.5" />;
    case 'merge': return <Layers className="h-3.5 w-3.5" />;
    case 'agent': return <Bot className="h-3.5 w-3.5" />;
  }
}

export function CanvasNode({ id, data, selected }: NodeProps) {
  const nodeData = data as MuseNodeData;
  const meta = NODE_META[nodeData.nodeType] ?? NODE_META.prompt;
  const {
    updateNodeData,
    deleteNode,
    runNodeGeneration,
    runMergeNode,
    continueTailFrame,
    attachNodeToAgent,
    setSendToFactoryPayload,
    showToast,
  } = useMuseStore();

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await api.uploadAssets([file], 'canvas-uploads', 'canvas');
      const asset = res.items[0]?.asset;
      if (asset) {
        updateNodeData(id, { mediaUrl: asset.url, thumbnailUrl: asset.thumbnail_url ?? undefined, status: 'done' });
        showToast(`已入库并绑定 ${file.name}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '上传失败');
    }
  };

  const sendToFactory = () => {
    setSendToFactoryPayload({
      title: nodeData.label,
      mediaUrl: nodeData.mediaUrl,
      textContent: nodeData.content || nodeData.prompt,
      kind: nodeData.nodeType,
    });
  };

  const openInMuseWindow = async () => {
    const promptText = String(nodeData.prompt || nodeData.content || '').trim();
    if (promptText) {
      navigator.clipboard?.writeText(promptText).catch(() => {});
    }
    if (!window.museDesktop?.openAccountLogin) {
      showToast('已复制提示词，请在桌面端「Muse 账号池」或浏览器中打开 https://muse.ai/ 生成');
      return;
    }
    try {
      const accounts = await api.listMuseAccounts();
      const chosen = accounts.find((a) => a.status === 'active' && a.auth_mode === 'browser-session') || accounts[0];
      if (!chosen) {
        showToast('请先在「Muse 账号池」登录一个 Muse 账号');
        return;
      }
      showToast(`已复制并自动填入提示词，正在打开账号「${chosen.name}」的 Muse 窗口...`);
      const res = await window.museDesktop.openAccountLogin({
        accountId: chosen.id,
        name: chosen.name,
        loginUrl: chosen.base_url || 'https://muse.ai/',
        prompt: promptText,
      });
      if (res?.capturedMediaUrl) {
        updateNodeData(id, { mediaUrl: res.capturedMediaUrl, status: 'done', error: undefined });
        showToast('已自动接收 Muse 窗口下载的生成结果并绑定到当前节点！');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '打开 Muse 窗口失败');
    }
  };

  return (
    <div
      className={`h-full w-full min-w-[260px] rounded-2xl border bg-zinc-900/95 shadow-2xl backdrop-blur transition-colors ${meta.borderClass}`}
      onContextMenu={(e) => {
        e.preventDefault();
        sendToFactory();
      }}
    >
      <NodeResizer
        isVisible={Boolean(selected)}
        minWidth={260}
        minHeight={120}
        lineClassName="!border-violet-400/70"
        handleClassName="!h-2.5 !w-2.5 !rounded-sm !border !border-zinc-950 !bg-violet-400"
      />
      <Handle type="target" position={Position.Left} className="!h-3 !w-3 !border-2 !border-zinc-900 !bg-zinc-300" />
      <Handle type="source" position={Position.Right} className="!h-3 !w-3 !border-2 !border-zinc-900 !bg-violet-400" />

      {/* Header */}
      <div className="flex items-center justify-between gap-1.5 border-b border-zinc-800/80 px-3 py-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => updateNodeData(id, { collapsed: !nodeData.collapsed })}
            className="text-zinc-400 hover:text-zinc-200"
          >
            {nodeData.collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}>
            <NodeIcon kind={nodeData.nodeType} />
            {meta.title}
          </span>
          <input
            value={nodeData.label}
            onChange={(e) => updateNodeData(id, { label: e.target.value })}
            className="min-w-0 flex-1 bg-transparent text-xs font-medium text-zinc-100 outline-none"
          />
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button type="button" title="发送到视频工厂" onClick={sendToFactory} className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-emerald-400">
            <Factory className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="引用到 Agent" onClick={() => attachNodeToAgent(id)} className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-violet-300">
            <MessageSquarePlus className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="删除节点" onClick={() => deleteNode(id)} className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      {!nodeData.collapsed && (
        <div className="space-y-2.5 p-3 text-xs">
          {(nodeData.nodeType === 'script' || nodeData.nodeType === 'storyboard' || nodeData.nodeType === 'prompt' || nodeData.nodeType === 'agent') && (
            <textarea
              value={nodeData.nodeType === 'prompt' ? (nodeData.prompt ?? '') : (nodeData.content ?? '')}
              onChange={(e) =>
                updateNodeData(id, nodeData.nodeType === 'prompt' ? { prompt: e.target.value } : { content: e.target.value })
              }
              rows={3}
              placeholder={nodeData.nodeType === 'agent' ? '输入 Agent 节点指令...' : '输入剧本/分镜/提示词...'}
              className="nodrag w-full rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-200 outline-none focus:border-violet-500/50"
            />
          )}

          {(nodeData.nodeType === 'image' || nodeData.nodeType === 'video') && (
            <>
              <textarea
                value={nodeData.prompt ?? ''}
                onChange={(e) => updateNodeData(id, { prompt: e.target.value })}
                rows={2}
                placeholder="输入生成提示词（留空则自动读取上游节点）..."
                className="nodrag w-full rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-200 outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                <select
                  value={nodeData.aspectRatio ?? '9:16'}
                  onChange={(e) => updateNodeData(id, { aspectRatio: e.target.value })}
                  className="nodrag rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px]"
                >
                  <option value="9:16">9:16</option>
                  <option value="16:9">16:9</option>
                  <option value="1:1">1:1</option>
                  <option value="3:4">3:4</option>
                  <option value="4:3">4:3</option>
                </select>
                {nodeData.nodeType === 'video' && (
                  <>
                    <select
                      value={nodeData.resolution ?? '720p'}
                      onChange={(e) => updateNodeData(id, { resolution: e.target.value as '480p' | '720p' | '1080p' })}
                      className="nodrag rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px]"
                    >
                      <option value="480p">480P</option>
                      <option value="720p">720P</option>
                      <option value="1080p">1080P</option>
                    </select>
                    <input
                      type="number"
                      min={4}
                      max={15}
                      value={nodeData.duration ?? 5}
                      onChange={(e) => updateNodeData(id, { duration: Number(e.target.value) })}
                      className="nodrag w-12 rounded-lg border border-zinc-800 bg-zinc-950 px-1.5 py-1 text-[11px]"
                    />
                  </>
                )}
              </div>

              {nodeData.mediaUrl && (
                <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                  {nodeData.nodeType === 'image' ? (
                    <img src={nodeData.mediaUrl} alt={nodeData.label} className="max-h-56 w-full object-contain" />
                  ) : (
                    <video src={nodeData.mediaUrl} controls className="max-h-56 w-full object-contain" />
                  )}
                </div>
              )}

              {nodeData.error && (
                <div className="space-y-1.5 rounded-lg bg-rose-500/10 p-2 text-[11px] text-rose-300">
                  <div>{nodeData.error}</div>
                  {nodeData.error.includes('browser-session') && (
                    <button
                      type="button"
                      onClick={openInMuseWindow}
                      className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-sky-500"
                    >
                      打开已登录的 Muse 窗口并复制提示词
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-1.5 pt-1">
                <label className="cursor-pointer rounded-lg border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800">
                  <Upload className="inline h-3 w-3 mr-1" /> 上传
                  <input type="file" accept={nodeData.nodeType === 'image' ? 'image/*' : 'video/*'} onChange={handleUpload} className="hidden" />
                </label>
                {nodeData.nodeType === 'video' && nodeData.mediaUrl && (
                  <button
                    type="button"
                    onClick={() => continueTailFrame(id)}
                    className="rounded-lg border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                  >
                    <Scissors className="inline h-3 w-3 mr-1" /> 尾帧续接
                  </button>
                )}
                <button
                  type="button"
                  onClick={openInMuseWindow}
                  title="复制提示词并在已登录的 Muse 官方窗口中直接生成"
                  className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[11px] text-sky-300 hover:bg-sky-500/20"
                >
                  Muse 窗口
                </button>
                <button
                  type="button"
                  disabled={nodeData.status === 'running'}
                  onClick={() => runNodeGeneration(id)}
                  className="ml-auto inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-violet-500 disabled:opacity-50"
                >
                  {nodeData.status === 'running' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                  生成
                </button>
              </div>
            </>
          )}

          {nodeData.nodeType === 'audio' && (
            <div className="space-y-2">
              <textarea
                value={nodeData.content ?? ''}
                onChange={(e) => updateNodeData(id, { content: e.target.value })}
                rows={2}
                placeholder="输入 AI 配音文本，或下方上传本地音频..."
                className="nodrag w-full rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-xs"
              />
              {nodeData.mediaUrl && <audio controls src={nodeData.mediaUrl} className="h-8 w-full" />}
              <div className="flex items-center justify-between gap-2">
                <label className="cursor-pointer rounded-lg border border-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-800">
                  上传音频
                  <input type="file" accept="audio/*" onChange={handleUpload} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    if (!nodeData.content?.trim()) return showToast('请先输入配音文本');
                    const res = await api.synthesizeVoice({ text: nodeData.content });
                    updateNodeData(id, { mediaUrl: res.url, status: 'done' });
                    showToast('AI 配音生成完成');
                  }}
                  className="rounded-lg bg-pink-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-pink-500"
                >
                  AI 配音
                </button>
              </div>
            </div>
          )}

          {nodeData.nodeType === 'merge' && (
            <div className="space-y-2">
              {nodeData.mediaUrl && <video src={nodeData.mediaUrl} controls className="max-h-40 w-full rounded-xl" />}
              <div className="flex items-center justify-between">
                <select
                  value={nodeData.aspectRatio ?? '9:16'}
                  onChange={(e) => updateNodeData(id, { aspectRatio: e.target.value })}
                  className="nodrag rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px]"
                >
                  <option value="9:16">9:16</option>
                  <option value="16:9">16:9</option>
                  <option value="1:1">1:1</option>
                </select>
                <div className="flex gap-1.5">
                  {nodeData.mediaUrl && (
                    <a href={nodeData.mediaUrl} download className="rounded-lg border border-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-800">
                      <Download className="inline h-3 w-3 mr-1" /> 导出
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={nodeData.status === 'running'}
                    onClick={() => runMergeNode(id)}
                    className="rounded-lg bg-fuchsia-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-fuchsia-500"
                  >
                    {nodeData.status === 'running' ? '合成中...' : 'FFmpeg 合成'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
