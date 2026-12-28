import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type NodeTypes,
} from '@xyflow/react';
import {
  Archive,
  Bot,
  Box,
  Clapperboard,
  Copy,
  Download,
  FileText,
  Film,
  FolderOpen,
  History,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Loader2,
  Mic,
  PanelLeft,
  Plus,
  Redo2,
  Save,
  Search,
  Send,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { type DragEvent, useEffect, useState } from 'react';
import { api } from '../api';
import { useMuseStore } from '../store/useMuseStore';
import type { AssetItem, NodeKind, PromptTemplate } from '../types';
import { CanvasNode } from './CanvasNode';

const nodeTypes: NodeTypes = {
  museNode: CanvasNode,
};

const QUICK_ADD_BUTTONS: Array<{ kind: NodeKind; label: string; icon: typeof FileText }> = [
  { kind: 'script', label: '文本/剧本', icon: FileText },
  { kind: 'storyboard', label: '分镜', icon: Clapperboard },
  { kind: 'prompt', label: '提示词', icon: Sparkles },
  { kind: 'image', label: '图片', icon: ImageIcon },
  { kind: 'video', label: '视频', icon: Film },
  { kind: 'audio', label: '音频', icon: Mic },
  { kind: 'config', label: '生成配置', icon: Sliders },
  { kind: 'group', label: '组节点', icon: Box },
  { kind: 'merge', label: '视频合成', icon: Layers },
  { kind: 'agent', label: 'AI Agent', icon: Bot },
];

const QUICK_WISH_TEMPLATES = [
  '生成10套不同穿搭视频，直接开始',
  '把商品素材生成3个国家多语言版本',
  '按剧本拆解3个分镜并自动连接合成节点',
  '给这段文案配音并合成视频',
];

interface ChatMsg {
  role: 'user' | 'assistant';
  text: string;
}

function CanvasInner() {
  const {
    canvases,
    activeCanvasId,
    openCanvas,
    createAndOpenCanvas,
    renameActiveCanvas,
    duplicateActiveCanvas,
    nodes,
    edges,
    past,
    future,
    attachedNodeIds,
    detachNodeFromAgent,
    onNodesChange,
    onEdgesChange,
    onConnect,
    addNode,
    undo,
    redo,
    copySelectedNodes,
    pasteNodes,
    autoLayoutNodes,
    groupSelectedNodes,
    saveActiveCanvas,
    backupActiveCanvas,
    restoreCanvasVersion,
    agentDrawerOpen,
    setAgentDrawerOpen,
    applyAgentPlan,
    showToast,
  } = useMuseStore();

  const { fitView, setCenter, screenToFlowPosition, zoomIn, zoomOut, zoomTo } = useReactFlow();
  const viewport = useViewport();
  const activeCanvas = canvases.find((c) => c.id === activeCanvasId);
  const selectedNodes = nodes.filter((n) => n.selected);
  const deleteSelectedNodes = () => {
    if (selectedNodes.length === 0) return;
    const count = selectedNodes.length;
    onNodesChange(selectedNodes.map((n) => ({ id: n.id, type: 'remove' as const })));
    showToast(`已删除 ${count} 个选中节点`);
  };

  // Left 4-tab panel: canvas | assets | prompts | nodes
  const [leftOpen, setLeftOpen] = useState(true);
  const [leftTab, setLeftTab] = useState<'canvas' | 'assets' | 'prompts' | 'nodes'>('canvas');
  const [nodeSearch, setNodeSearch] = useState('');
  const [nodeTypeFilter, setNodeTypeFilter] = useState('all');
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);

  // Version history modal
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<Array<{ id: string; label: string; created_at: string }>>([]);
  const [paneMenu, setPaneMenu] = useState<{ x: number; y: number; flowPos: { x: number; y: number } } | null>(null);

  // Agent state
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      text: '你好！我是 Muse AI Studio 画布 Agent。我会先分析你的需求，再直接为你创建节点并连线（如“生成10套不同穿搭视频，直接开始”）。',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (leftTab === 'assets') api.listAssets().then(setAssets).catch(() => {});
    if (leftTab === 'prompts') api.listPrompts().then(setPrompts).catch(() => {});
  }, [leftTab]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveActiveCanvas().then(() => showToast('画布已保存'));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        copySelectedNodes();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        pasteNodes();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNodes.length > 0) {
          e.preventDefault();
          deleteSelectedNodes();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveActiveCanvas, undo, redo, copySelectedNodes, pasteNodes, showToast, selectedNodes]);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const kind = e.dataTransfer.getData('application/muse-node-kind') as NodeKind | '';
    if (kind) {
      addNode(kind, {}, pos);
      return;
    }
    const assetJson = e.dataTransfer.getData('application/muse-asset');
    if (assetJson) {
      try {
        const asset = JSON.parse(assetJson) as AssetItem;
        const nKind: NodeKind = asset.kind === 'audio' ? 'audio' : asset.kind === 'image' ? 'image' : 'video';
        addNode(nKind, { label: asset.name, mediaUrl: asset.url, status: 'done' }, pos);
      } catch {
        // ignore
      }
    }
  };

  const handleSendAgent = async (overrideMsg?: string) => {
    const text = (overrideMsg ?? input).trim();
    if (!text || sending) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', text }]);
    setSending(true);
    try {
      const attachedNodes = attachedNodeIds
        .map((id) => nodes.find((n) => n.id === id))
        .filter(Boolean)
        .map((n) => ({
          id: n!.id,
          label: n!.data.label,
          nodeType: n!.data.nodeType,
          mediaUrl: n!.data.mediaUrl,
          prompt: n!.data.prompt || n!.data.content,
        }));
      const res = await api.chatAgent({
        message: text,
        canvasSummary: { name: activeCanvas?.name || '未命名画布', nodeCount: nodes.length },
        attachedNodes,
      });
      setMessages((m) => [...m, { role: 'assistant', text: res.reply }]);
      if (Array.isArray(res.nodes) && res.nodes.length > 0) {
        await applyAgentPlan(res.nodes as never[], (res.edges || []) as never[], Boolean(res.autoRunVideoNodes));
        setTimeout(() => fitView({ padding: 0.2 }), 150);
      }
    } catch (err) {
      setMessages((m) => [...m, { role: 'assistant', text: `执行失败：${err instanceof Error ? err.message : '未知错误'}` }]);
    } finally {
      setSending(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify({ name: activeCanvas?.name, nodes, edges }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeCanvas?.name || 'canvas'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredNodes = nodes.filter((n) => {
    if (nodeTypeFilter !== 'all' && n.data.nodeType !== nodeTypeFilter) return false;
    if (nodeSearch.trim() && !n.data.label.toLowerCase().includes(nodeSearch.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="flex h-full w-full flex-col bg-zinc-950">
      {/* Top Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/80 px-4 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setLeftOpen((v) => !v)} className="rounded-lg border border-zinc-700 p-1.5 hover:bg-zinc-800">
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
          <select
            value={activeCanvasId || ''}
            onChange={(e) => openCanvas(e.target.value)}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-medium"
          >
            {canvases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              const name = window.prompt('新建画布名称', `画布 ${canvases.length + 1}`);
              if (name) createAndOpenCanvas(name);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1 hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" /> 新建
          </button>
          <button
            type="button"
            onClick={() => {
              const name = window.prompt('重命名画布', activeCanvas?.name || '');
              if (name) renameActiveCanvas(name);
            }}
            className="rounded-lg border border-zinc-700 px-2 py-1 hover:bg-zinc-800"
          >
            重命名
          </button>
          <button type="button" onClick={() => duplicateActiveCanvas()} className="rounded-lg border border-zinc-700 px-2 py-1 hover:bg-zinc-800">
            复制项目
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={past.length === 0} onClick={undo} title="撤销 Ctrl+Z" className="rounded-lg border border-zinc-700 p-1.5 hover:bg-zinc-800 disabled:opacity-40">
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" disabled={future.length === 0} onClick={redo} title="重做 Ctrl+Y" className="rounded-lg border border-zinc-700 p-1.5 hover:bg-zinc-800 disabled:opacity-40">
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={copySelectedNodes} title="复制选中 Ctrl+C" className="rounded-lg border border-zinc-700 p-1.5 hover:bg-zinc-800">
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={autoLayoutNodes} className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1 hover:bg-zinc-800">
            <LayoutGrid className="h-3.5 w-3.5" /> 自动布局
          </button>
          <button type="button" onClick={groupSelectedNodes} className="rounded-lg border border-zinc-700 px-2.5 py-1 hover:bg-zinc-800">
            分组
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!activeCanvasId) return;
              await backupActiveCanvas();
              setVersions(await api.listCanvasVersions(activeCanvasId));
              setVersionsOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1 hover:bg-zinc-800"
          >
            <History className="h-3.5 w-3.5" /> 版本历史
          </button>
          <button type="button" onClick={handleExportJson} className="rounded-lg border border-zinc-700 px-2 py-1 hover:bg-zinc-800" title="导出画布 JSON">
            <Download className="h-3.5 w-3.5" />
          </button>
          <label className="cursor-pointer rounded-lg border border-zinc-700 px-2 py-1 hover:bg-zinc-800" title="导入画布 JSON">
            <Upload className="h-3.5 w-3.5" />
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const parsed = JSON.parse(await f.text());
                await createAndOpenCanvas(parsed.name || f.name.replace('.json', ''));
                await api.updateCanvas(useMuseStore.getState().activeCanvasId!, { nodes: parsed.nodes || [], edges: parsed.edges || [] });
                await useMuseStore.getState().loadCanvases();
              }}
            />
          </label>
          <div className="inline-flex items-center rounded-lg border border-zinc-700 bg-zinc-900 text-[11px] text-zinc-300">
            <button
              type="button"
              title="缩小画布"
              onClick={() => zoomOut({ duration: 150 })}
              className="rounded-l-lg px-2 py-1 hover:bg-zinc-800"
            >
              -
            </button>
            <button
              type="button"
              title="重置为 100%"
              onClick={() => zoomTo(1, { duration: 150 })}
              className="border-x border-zinc-700 px-2 py-1 font-mono hover:bg-zinc-800"
            >
              {Math.round(viewport.zoom * 100)}%
            </button>
            <button
              type="button"
              title="放大画布"
              onClick={() => zoomIn({ duration: 150 })}
              className="px-2 py-1 hover:bg-zinc-800"
            >
              +
            </button>
            <button
              type="button"
              title="适应画布"
              onClick={() => fitView({ padding: 0.2, duration: 200 })}
              className="rounded-r-lg border-l border-zinc-700 px-2 py-1 hover:bg-zinc-800"
            >
              适应
            </button>
          </div>
          <button
            type="button"
            onClick={() => saveActiveCanvas().then(() => showToast('已保存当前画布'))}
            className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1 font-semibold text-white hover:bg-violet-500"
          >
            <Save className="h-3.5 w-3.5" /> 保存
          </button>
          <button
            type="button"
            onClick={() => setAgentDrawerOpen(!agentDrawerOpen)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${agentDrawerOpen ? 'bg-indigo-600 text-white' : 'border border-zinc-700'}`}
          >
            <Bot className="h-3.5 w-3.5" /> Agent
          </button>
        </div>
      </div>

      {/* Main Split: Left 4-Tab Panel + ReactFlow + Right Agent */}
      <div className="relative flex flex-1 overflow-hidden">
        {leftOpen && (
          <aside className="flex w-64 flex-col border-r border-zinc-800 bg-zinc-900/70 text-xs">
            <div className="grid grid-cols-4 border-b border-zinc-800">
              {[
                { id: 'canvas', label: '画布' },
                { id: 'assets', label: '资产' },
                { id: 'prompts', label: '提示词' },
                { id: 'nodes', label: '节点库' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLeftTab(t.id as typeof leftTab)}
                  className={`py-2.5 text-[11px] font-medium border-b-2 ${
                    leftTab === t.id ? 'border-violet-500 text-violet-300' : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {leftTab === 'canvas' && (
                <>
                  <div className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1">
                    <Search className="h-3.5 w-3.5 text-zinc-500" />
                    <input
                      value={nodeSearch}
                      onChange={(e) => setNodeSearch(e.target.value)}
                      placeholder="搜索画布节点..."
                      className="w-full bg-transparent text-xs outline-none"
                    />
                  </div>
                  <select
                    value={nodeTypeFilter}
                    onChange={(e) => setNodeTypeFilter(e.target.value)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px]"
                  >
                    <option value="all">全部节点类型 ({nodes.length})</option>
                    {QUICK_ADD_BUTTONS.map((b) => (
                      <option key={b.kind} value={b.kind}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                  <div className="space-y-1.5">
                    {filteredNodes.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => setCenter(n.position.x + 140, n.position.y + 80, { zoom: 1, duration: 300 })}
                        className="flex w-full items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-2 text-left hover:border-violet-500/40"
                      >
                        <span className="truncate font-medium text-zinc-200">{n.data.label}</span>
                        <span className="text-[10px] text-zinc-500">{n.data.nodeType}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {leftTab === 'assets' && (
                <div className="space-y-2">
                  <div className="text-[11px] text-zinc-500">拖入画布即可创建对应节点</div>
                  {assets.map((a) => (
                    <div
                      key={a.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('application/muse-asset', JSON.stringify(a))}
                      className="cursor-grab rounded-xl border border-zinc-800 bg-zinc-950 p-2 hover:border-violet-500/40"
                    >
                      <div className="truncate font-medium text-zinc-200">{a.name}</div>
                      <div className="text-[10px] text-zinc-500">{a.kind} · {a.source_module}</div>
                    </div>
                  ))}
                </div>
              )}

              {leftTab === 'prompts' && (
                <div className="space-y-2">
                  {prompts.map((p) => (
                    <div key={p.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 space-y-1">
                      <div className="font-medium text-zinc-200">{p.title}</div>
                      <div className="line-clamp-2 text-[11px] text-zinc-400">{p.content}</div>
                      <button
                        type="button"
                        onClick={() => addNode('prompt', { label: p.title, prompt: p.content })}
                        className="text-[11px] text-violet-400 hover:underline"
                      >
                        + 添加为提示词节点
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {leftTab === 'nodes' && (
                <div className="grid grid-cols-2 gap-2">
                  {QUICK_ADD_BUTTONS.map((btn) => {
                    const Icon = btn.icon;
                    return (
                      <button
                        key={btn.kind}
                        type="button"
                        draggable
                        onDragStart={(e) => e.dataTransfer.setData('application/muse-node-kind', btn.kind)}
                        onClick={() => addNode(btn.kind)}
                        className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-center hover:border-violet-500/50"
                      >
                        <Icon className="h-4 w-4 text-violet-400" />
                        <span className="text-[11px]">{btn.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Flow Canvas */}
        <div className="relative flex-1" onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            panActivationKeyCode="Space"
            selectionOnDrag
            deleteKeyCode={['Backspace', 'Delete']}
            minZoom={0.15}
            maxZoom={2.5}
            onPaneContextMenu={(e) => {
              e.preventDefault();
              setPaneMenu({
                x: Math.min(e.clientX, window.innerWidth - 260),
                y: Math.min(e.clientY, window.innerHeight - 360),
                flowPos: screenToFlowPosition({ x: e.clientX, y: e.clientY }),
              });
            }}
            onPaneClick={() => setPaneMenu(null)}
            onMoveStart={() => setPaneMenu(null)}
            fitView
            className="bg-zinc-950"
          >
            <Background gap={22} size={1} color="#27272a" />
            <Controls className="!bg-zinc-900 !border-zinc-800" />
            <MiniMap className="!bg-zinc-900 !border-zinc-800" nodeColor="#7c3aed" />
          </ReactFlow>

          {selectedNodes.length > 0 && (
            <div className="absolute bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-900/95 px-3.5 py-2 text-xs shadow-2xl backdrop-blur">
              <span className="text-zinc-300">
                已选中 <strong className="text-violet-300">{selectedNodes.length}</strong> 个节点
              </span>
              <button
                type="button"
                onClick={copySelectedNodes}
                className="rounded-lg border border-zinc-700 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
              >
                复制 (Ctrl+C)
              </button>
              <button
                type="button"
                onClick={deleteSelectedNodes}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
              >
                <Trash2 className="h-3 w-3" /> 删除选中 (Delete)
              </button>
            </div>
          )}

          {paneMenu && (
            <div
              style={{ left: paneMenu.x, top: paneMenu.y }}
              className="fixed z-50 w-60 rounded-2xl border border-zinc-700/80 bg-zinc-900/95 p-2 text-xs shadow-2xl backdrop-blur-md"
              onContextMenu={(e) => e.preventDefault()}
            >
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                在此处添加节点
              </div>
              <div className="mt-1 grid grid-cols-2 gap-1">
                {QUICK_ADD_BUTTONS.map((btn) => {
                  const Icon = btn.icon;
                  return (
                    <button
                      key={btn.kind}
                      type="button"
                      onClick={() => {
                        addNode(btn.kind, {}, paneMenu.flowPos);
                        setPaneMenu(null);
                      }}
                      className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] text-zinc-200 transition hover:bg-violet-600/25 hover:text-white"
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                      <span className="truncate">{btn.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="my-1.5 border-t border-zinc-800" />
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    autoLayoutNodes();
                    setPaneMenu(null);
                  }}
                  className="rounded-lg px-2 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  自动布局
                </button>
                <button
                  type="button"
                  onClick={() => {
                    fitView({ padding: 0.2, duration: 200 });
                    setPaneMenu(null);
                  }}
                  className="rounded-lg px-2 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  适应画布
                </button>
              </div>
              {selectedNodes.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    deleteSelectedNodes();
                    setPaneMenu(null);
                  }}
                  className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-lg bg-rose-600/90 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-500"
                >
                  <Trash2 className="h-3 w-3" /> 删除选中 ({selectedNodes.length})
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right AI Agent Drawer */}
        {agentDrawerOpen && (
          <aside className="flex w-80 flex-col border-l border-zinc-800 bg-zinc-900/80 text-xs">
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <div className="flex items-center gap-2 font-semibold text-zinc-100">
                <Bot className="h-4 w-4 text-indigo-400" /> 画布 AI Agent
              </div>
              <button type="button" onClick={() => setAgentDrawerOpen(false)} className="text-zinc-400 hover:text-zinc-200">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl p-2.5 leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user' ? 'ml-6 bg-violet-600/25 text-zinc-100 border border-violet-500/30' : 'mr-4 bg-zinc-950 text-zinc-300 border border-zinc-800'
                  }`}
                >
                  {m.text}
                </div>
              ))}
            </div>

            <div className="border-t border-zinc-800 p-3 space-y-2">
              {attachedNodeIds.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {attachedNodeIds.map((nid) => {
                    const n = nodes.find((x) => x.id === nid);
                    return (
                      <span key={nid} className="inline-flex items-center gap-1 rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] text-indigo-300">
                        @{n?.data.label || nid}
                        <button type="button" onClick={() => detachNodeFromAgent(nid)}>
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
              <div className="flex flex-wrap gap-1">
                {QUICK_WISH_TEMPLATES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleSendAgent(t)}
                    className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] text-zinc-400 hover:text-zinc-200"
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendAgent()}
                  placeholder="描述工作流需求，自动创建节点..."
                  className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs outline-none"
                />
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => handleSendAgent()}
                  className="rounded-xl bg-indigo-600 px-3 text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Version History Modal */}
      {versionsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">画布历史版本</h3>
              <button type="button" onClick={() => setVersionsOpen(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>
            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
              {versions.map((v) => (
                <div key={v.id} className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                  <div>
                    <div className="font-medium text-zinc-200">{v.label}</div>
                    <div className="text-[10px] text-zinc-500">{new Date(v.created_at).toLocaleString('zh-CN')}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await restoreCanvasVersion(v.id);
                      setVersionsOpen(false);
                    }}
                    className="rounded-lg bg-violet-600 px-2.5 py-1 text-white"
                  >
                    恢复此版本
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function InfiniteCanvas() {
  return (
    <ReactFlowProvider>
      <CanvasInner />
    </ReactFlowProvider>
  );
}
