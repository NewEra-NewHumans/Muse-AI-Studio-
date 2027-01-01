import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from '@xyflow/react';
import { create } from 'zustand';
import { api } from '../api';
import type { AppLang } from '../i18n';
import type { CanvasProject, MuseNodeData, NodeKind } from '../types';

export type NavTab =
  | 'home'
  | 'canvas'
  | 'factory'
  | 'image-studio'
  | 'video-studio'
  | 'assets'
  | 'prompts'
  | 'accounts'
  | 'tasks'
  | 'settings';

interface HistorySnapshot {
  nodes: Node<MuseNodeData>[];
  edges: Edge[];
}

interface SendToFactoryTarget {
  title?: string;
  mediaUrl?: string;
  textContent?: string;
  kind?: string;
}

interface MuseState {
  activeTab: NavTab;
  lang: AppLang;
  canvases: CanvasProject[];
  activeCanvasId: string | null;
  activeFactoryProjectId: string | null;
  nodes: Node<MuseNodeData>[];
  edges: Edge[];
  clipboardNodes: Node<MuseNodeData>[];
  past: HistorySnapshot[];
  future: HistorySnapshot[];
  attachedNodeIds: string[];
  agentDrawerOpen: boolean;
  sendToFactoryPayload: SendToFactoryTarget | null;
  toast: string | null;

  setActiveTab: (tab: NavTab) => void;
  setLang: (lang: AppLang) => void;
  setActiveFactoryProjectId: (id: string | null) => void;
  setAgentDrawerOpen: (open: boolean) => void;
  setSendToFactoryPayload: (payload: SendToFactoryTarget | null) => void;
  showToast: (msg: string) => void;

  attachNodeToAgent: (id: string) => void;
  detachNodeFromAgent: (id: string) => void;

  loadCanvases: () => Promise<void>;
  openCanvas: (id: string) => void;
  createAndOpenCanvas: (name: string, description?: string) => Promise<void>;
  renameActiveCanvas: (name: string) => Promise<void>;
  duplicateActiveCanvas: () => Promise<void>;
  deleteCanvas: (id: string) => Promise<void>;
  saveActiveCanvas: () => Promise<void>;
  backupActiveCanvas: () => Promise<void>;
  restoreCanvasVersion: (versionId: string) => Promise<void>;

  undo: () => void;
  redo: () => void;
  copySelectedNodes: () => void;
  pasteNodes: () => void;
  autoLayoutNodes: () => void;
  groupSelectedNodes: () => void;

  onNodesChange: (changes: NodeChange<Node<MuseNodeData>>[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (connection: Connection) => void;

  addNode: (nodeType: NodeKind, overrides?: Partial<MuseNodeData>, position?: { x: number; y: number }) => string;
  updateNodeData: (id: string, patch: Partial<MuseNodeData>) => void;
  deleteNode: (id: string) => void;

  runNodeGeneration: (id: string) => Promise<void>;
  runMergeNode: (id: string) => Promise<void>;
  continueTailFrame: (videoNodeId: string) => Promise<void>;
  applyAgentPlan: (
    plannedNodes: Array<{
      tempId: string;
      label: string;
      nodeType: NodeKind;
      content?: string;
      prompt?: string;
      duration?: number;
      aspectRatio?: string;
      resolution?: '480p' | '720p' | '1080p';
      x: number;
      y: number;
    }>,
    plannedEdges: Array<{ sourceTempId?: string; existingSourceId?: string; targetTempId: string }>,
    autoRun?: boolean
  ) => Promise<void>;
}

const DEFAULT_LABELS: Record<NodeKind, string> = {
  script: '文本/剧本',
  prompt: '提示词',
  storyboard: '分镜',
  image: '图片生成',
  video: '视频生成',
  audio: '音频/配音',
  config: '生成配置',
  group: '组节点',
  merge: '视频合成',
  agent: 'AI Agent',
};

function snapshot(state: MuseState): HistorySnapshot {
  return {
    nodes: structuredClone(state.nodes),
    edges: structuredClone(state.edges),
  };
}

let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleAutoSave(saveFn: () => Promise<void>) {
  if (autoSaveTimer) clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    saveFn().catch(() => {});
  }, 1500);
}

export const useMuseStore = create<MuseState>((set, get) => ({
  activeTab: 'factory',
  lang: (() => {
    try {
      const v = localStorage.getItem('muse_app_lang');
      if (v === 'zh-CN' || v === 'zh-TW' || v === 'en' || v === 'tl') return v;
      if (v === 'zh') return 'zh-CN';
    } catch {}
    return 'zh-CN';
  })(),
  canvases: [],
  activeCanvasId: null,
  activeFactoryProjectId: null,
  nodes: [],
  edges: [],
  clipboardNodes: [],
  past: [],
  future: [],
  attachedNodeIds: [],
  agentDrawerOpen: true,
  sendToFactoryPayload: null,
  toast: null,

  setActiveTab: (activeTab) => set({ activeTab }),
  setLang: (lang) => {
    try {
      localStorage.setItem('muse_app_lang', lang);
    } catch {}
    set({ lang });
  },
  setActiveFactoryProjectId: (activeFactoryProjectId) => set({ activeFactoryProjectId }),
  setAgentDrawerOpen: (agentDrawerOpen) => set({ agentDrawerOpen }),
  setSendToFactoryPayload: (sendToFactoryPayload) => set({ sendToFactoryPayload }),

  showToast: (msg) => {
    set({ toast: msg });
    setTimeout(() => {
      if (get().toast === msg) set({ toast: null });
    }, 3200);
  },

  attachNodeToAgent: (id) =>
    set((s) => ({
      agentDrawerOpen: true,
      attachedNodeIds: s.attachedNodeIds.includes(id) ? s.attachedNodeIds : [...s.attachedNodeIds, id],
    })),

  detachNodeFromAgent: (id) =>
    set((s) => ({
      attachedNodeIds: s.attachedNodeIds.filter((x) => x !== id),
    })),

  loadCanvases: async () => {
    const list = await api.listCanvases();
    const curId = get().activeCanvasId;
    const active = list.find((c) => c.id === curId) ?? list[0] ?? null;
    set({
      canvases: list,
      activeCanvasId: active?.id ?? null,
      nodes: (active?.nodes ?? []) as Node<MuseNodeData>[],
      edges: (active?.edges ?? []) as Edge[],
      past: [],
      future: [],
    });
  },

  openCanvas: (id) => {
    const found = get().canvases.find((c) => c.id === id);
    if (!found) return;
    set({
      activeCanvasId: found.id,
      nodes: found.nodes as Node<MuseNodeData>[],
      edges: found.edges as Edge[],
      past: [],
      future: [],
      activeTab: 'canvas',
    });
  },

  createAndOpenCanvas: async (name, description) => {
    const created = await api.createCanvas({ name, description });
    set((s) => ({
      canvases: [created, ...s.canvases],
      activeCanvasId: created.id,
      nodes: [],
      edges: [],
      past: [],
      future: [],
      activeTab: 'canvas',
    }));
  },

  renameActiveCanvas: async (name) => {
    const id = get().activeCanvasId;
    if (!id) return;
    const updated = await api.updateCanvas(id, { name });
    set((s) => ({ canvases: s.canvases.map((c) => (c.id === id ? updated : c)) }));
    get().showToast(`画布已重命名为「${name}」`);
  },

  duplicateActiveCanvas: async () => {
    const id = get().activeCanvasId;
    if (!id) return;
    const dup = await api.duplicateCanvas(id);
    set((s) => ({
      canvases: [dup, ...s.canvases],
      activeCanvasId: dup.id,
      nodes: dup.nodes as Node<MuseNodeData>[],
      edges: dup.edges as Edge[],
    }));
    get().showToast('已复制当前画布');
  },

  deleteCanvas: async (id) => {
    await api.deleteCanvas(id);
    await get().loadCanvases();
    get().showToast('画布已删除');
  },

  saveActiveCanvas: async () => {
    const { activeCanvasId, nodes, edges } = get();
    if (!activeCanvasId) return;
    const updated = await api.updateCanvas(activeCanvasId, {
      nodes: nodes.map((n) => ({ id: n.id, type: n.type ?? 'museNode', position: n.position, data: n.data })),
      edges: edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle,
        targetHandle: e.targetHandle,
        animated: e.animated,
      })),
    });
    set((s) => ({ canvases: s.canvases.map((c) => (c.id === activeCanvasId ? updated : c)) }));
  },

  backupActiveCanvas: async () => {
    const id = get().activeCanvasId;
    if (!id) return;
    await get().saveActiveCanvas();
    await api.backupCanvas(id);
    get().showToast('已保存历史版本快照');
  },

  restoreCanvasVersion: async (versionId) => {
    const id = get().activeCanvasId;
    if (!id) return;
    const restored = await api.restoreCanvasVersion(id, versionId);
    set((s) => ({
      canvases: s.canvases.map((c) => (c.id === id ? restored : c)),
      nodes: restored.nodes as Node<MuseNodeData>[],
      edges: restored.edges as Edge[],
    }));
    get().showToast('已恢复历史版本');
  },

  undo: () => {
    const { past, future, nodes, edges } = get();
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    set({
      past: past.slice(0, -1),
      future: [{ nodes: structuredClone(nodes), edges: structuredClone(edges) }, ...future],
      nodes: prev.nodes,
      edges: prev.edges,
    });
  },

  redo: () => {
    const { past, future, nodes, edges } = get();
    if (future.length === 0) return;
    const next = future[0];
    set({
      past: [...past, { nodes: structuredClone(nodes), edges: structuredClone(edges) }],
      future: future.slice(1),
      nodes: next.nodes,
      edges: next.edges,
    });
  },

  copySelectedNodes: () => {
    const selected = get().nodes.filter((n) => n.selected);
    if (selected.length === 0) return;
    set({ clipboardNodes: structuredClone(selected) });
    get().showToast(`已复制 ${selected.length} 个节点`);
  },

  pasteNodes: () => {
    const clip = get().clipboardNodes;
    if (clip.length === 0) return;
    const snap = snapshot(get());
    const cloned = clip.map((n, idx) => ({
      ...structuredClone(n),
      id: `node-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      position: { x: n.position.x + 60, y: n.position.y + 60 },
      selected: true,
    }));
    set((s) => ({
      past: [...s.past.slice(-29), snap],
      future: [],
      nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), ...cloned],
    }));
    scheduleAutoSave(get().saveActiveCanvas);
  },

  autoLayoutNodes: () => {
    const { nodes, edges } = get();
    if (nodes.length === 0) return;
    const snap = snapshot(get());
    const inDeg = new Map<string, number>();
    nodes.forEach((n) => inDeg.set(n.id, 0));
    edges.forEach((e) => inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1));

    const layerOf = new Map<string, number>();
    const queue = nodes.filter((n) => (inDeg.get(n.id) ?? 0) === 0).map((n) => n.id);
    queue.forEach((id) => layerOf.set(id, 0));
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curL = layerOf.get(cur) ?? 0;
      for (const e of edges.filter((ed) => ed.source === cur)) {
        const nextL = Math.max(layerOf.get(e.target) ?? 0, curL + 1);
        layerOf.set(e.target, nextL);
        queue.push(e.target);
      }
    }

    const columns = new Map<number, Node<MuseNodeData>[]>();
    for (const n of nodes) {
      const col = layerOf.get(n.id) ?? 0;
      if (!columns.has(col)) columns.set(col, []);
      columns.get(col)!.push(n);
    }

    const laidOut = nodes.map((n) => {
      const col = layerOf.get(n.id) ?? 0;
      const list = columns.get(col) ?? [n];
      const rowIdx = list.findIndex((x) => x.id === n.id);
      return { ...n, position: { x: 80 + col * 360, y: 80 + rowIdx * 230 } };
    });

    set((s) => ({ past: [...s.past.slice(-29), snap], future: [], nodes: laidOut }));
    scheduleAutoSave(get().saveActiveCanvas);
    get().showToast('已完成自动布局');
  },

  groupSelectedNodes: () => {
    const selected = get().nodes.filter((n) => n.selected);
    if (selected.length < 2) {
      get().showToast('请先框选或按住 Shift 选中至少 2 个节点');
      return;
    }
    const minX = Math.min(...selected.map((n) => n.position.x)) - 30;
    const minY = Math.min(...selected.map((n) => n.position.y)) - 50;
    get().addNode('group', { label: `节点组 (${selected.length})` }, { x: minX, y: minY });
    get().showToast('已创建组节点');
  },

  onNodesChange: (changes) => {
    set((s) => ({ nodes: applyNodeChanges(changes, s.nodes) }));
    if (changes.some((c) => c.type === 'position' || c.type === 'remove')) {
      scheduleAutoSave(get().saveActiveCanvas);
    }
  },

  onEdgesChange: (changes) => {
    set((s) => ({ edges: applyEdgeChanges(changes, s.edges) }));
    scheduleAutoSave(get().saveActiveCanvas);
  },

  onConnect: (connection) => {
    const snap = snapshot(get());
    set((s) => ({
      past: [...s.past.slice(-29), snap],
      future: [],
      edges: addEdge({ ...connection, animated: true }, s.edges),
    }));
    scheduleAutoSave(get().saveActiveCanvas);
  },

  addNode: (nodeType, overrides = {}, position) => {
    const snap = snapshot(get());
    const id = `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const count = get().nodes.length;
    const pos = position ?? { x: 140 + (count % 4) * 320, y: 120 + Math.floor(count / 4) * 220 };
    const newNode: Node<MuseNodeData> = {
      id,
      type: 'museNode',
      position: pos,
      data: {
        label: overrides.label ?? DEFAULT_LABELS[nodeType],
        nodeType,
        aspectRatio: nodeType === 'video' || nodeType === 'image' ? '9:16' : undefined,
        resolution: nodeType === 'video' ? '720p' : undefined,
        duration: nodeType === 'video' ? 5 : undefined,
        status: 'idle',
        ...overrides,
      },
    };
    set((s) => ({ past: [...s.past.slice(-29), snap], future: [], nodes: [...s.nodes, newNode] }));
    scheduleAutoSave(get().saveActiveCanvas);
    return id;
  },

  updateNodeData: (id, patch) => {
    set((s) => ({
      nodes: s.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)),
    }));
    scheduleAutoSave(get().saveActiveCanvas);
  },

  deleteNode: (id) => {
    const snap = snapshot(get());
    set((s) => ({
      past: [...s.past.slice(-29), snap],
      future: [],
      nodes: s.nodes.filter((n) => n.id !== id),
      edges: s.edges.filter((e) => e.source !== id && e.target !== id),
    }));
    scheduleAutoSave(get().saveActiveCanvas);
  },

  runNodeGeneration: async (id) => {
    const { nodes, edges, activeCanvasId, updateNodeData, showToast } = get();
    const target = nodes.find((n) => n.id === id);
    if (!target) return;

    const incomingSources = edges.filter((e) => e.target === id).map((e) => nodes.find((n) => n.id === e.source)).filter(Boolean) as Node<MuseNodeData>[];
    const promptFromUpstream = incomingSources.map((s) => s.data.prompt || s.data.content).filter(Boolean).join('；');
    const refImg = incomingSources.find((s) => s.data.nodeType === 'image' && s.data.mediaUrl)?.data.mediaUrl;
    const finalPrompt = target.data.prompt || target.data.content || promptFromUpstream || target.data.label;

    updateNodeData(id, { status: 'running', progress: 30, error: undefined });
    try {
      const task = await api.generateTask({
        sourceModule: 'canvas',
        projectId: activeCanvasId ?? undefined,
        nodeId: id,
        kind: target.data.nodeType === 'image' ? 'image' : 'video',
        prompt: finalPrompt,
        aspectRatio: target.data.aspectRatio ?? '9:16',
        resolution: target.data.resolution ?? '720p',
        duration: target.data.duration ?? 5,
        referenceImageUrl: refImg,
      });

      if (task.status === 'done' && task.result_url) {
        updateNodeData(id, { status: 'done', progress: 100, mediaUrl: String(task.result_url), taskId: String(task.id) });
        showToast('生成完成并已回填节点');
      } else {
        const errMsg = String(task.error_message || '生成失败');
        updateNodeData(id, { status: 'error', progress: 0, error: errMsg });
        showToast(errMsg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '生成失败';
      updateNodeData(id, { status: 'error', progress: 0, error: msg });
      showToast(msg);
    }
  },

  runMergeNode: async (id) => {
    const { nodes, edges, updateNodeData, showToast } = get();
    const target = nodes.find((n) => n.id === id);
    if (!target) return;
    const incoming = edges
      .filter((e) => e.target === id)
      .map((e) => nodes.find((n) => n.id === e.source))
      .filter((n): n is Node<MuseNodeData> => Boolean(n?.data.mediaUrl))
      .sort((a, b) => a.position.y - b.position.y);

    if (incoming.length === 0) {
      showToast('请先连接至少 1 个已生成视频的节点');
      return;
    }

    updateNodeData(id, { status: 'running', progress: 40, error: undefined });
    try {
      const res = await api.exportMerge(
        incoming.map((n) => ({ url: n.data.mediaUrl!, trimStart: n.data.trimStart, trimEnd: n.data.trimEnd })),
        target.data.aspectRatio ?? '9:16'
      );
      updateNodeData(id, { status: 'done', progress: 100, mediaUrl: res.outputUrl });
      showToast('FFmpeg 视频合成完成');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '合成失败';
      updateNodeData(id, { status: 'error', progress: 0, error: msg });
      showToast(msg);
    }
  },

  continueTailFrame: async (videoNodeId) => {
    const { nodes, addNode, onConnect, showToast } = get();
    const src = nodes.find((n) => n.id === videoNodeId);
    if (!src?.data.mediaUrl) {
      showToast('请先生成视频后再提取尾帧');
      return;
    }
    try {
      const res = await api.extractTailFrame(src.data.mediaUrl);
      const imgId = addNode('image', { label: `${src.data.label} · 尾帧`, mediaUrl: res.frameUrl, status: 'done' }, { x: src.position.x + 340, y: src.position.y });
      const nextVidId = addNode('video', { label: `${src.data.label} · 续接`, aspectRatio: src.data.aspectRatio, duration: src.data.duration }, { x: src.position.x + 680, y: src.position.y });
      onConnect({ source: videoNodeId, target: imgId, sourceHandle: null, targetHandle: null });
      onConnect({ source: imgId, target: nextVidId, sourceHandle: null, targetHandle: null });
      showToast('已提取尾帧并创建续接节点');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '尾帧提取失败');
    }
  },

  applyAgentPlan: async (plannedNodes, plannedEdges, autoRun = false) => {
    const snap = snapshot(get());
    const idMap = new Map<string, string>();
    const newNodes: Node<MuseNodeData>[] = plannedNodes.map((pn, idx) => {
      const realId = `node-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      idMap.set(pn.tempId, realId);
      return {
        id: realId,
        type: 'museNode',
        position: { x: pn.x, y: pn.y },
        data: {
          label: pn.label,
          nodeType: pn.nodeType,
          content: pn.content,
          prompt: pn.prompt,
          duration: pn.duration ?? 5,
          aspectRatio: pn.aspectRatio ?? '9:16',
          resolution: pn.resolution ?? '720p',
          status: 'idle',
        },
      };
    });

    const newEdges: Edge[] = plannedEdges
      .map((pe, idx): Edge | null => {
        const src = pe.existingSourceId ?? (pe.sourceTempId ? idMap.get(pe.sourceTempId) : undefined);
        const tgt = idMap.get(pe.targetTempId);
        if (!src || !tgt) return null;
        return { id: `edge-${Date.now()}-${idx}`, source: src, target: tgt, animated: true };
      })
      .filter((e): e is Edge => e !== null);

    set((s) => ({
      past: [...s.past.slice(-29), snap],
      future: [],
      nodes: [...s.nodes, ...newNodes],
      edges: [...s.edges, ...newEdges],
    }));
    await get().saveActiveCanvas();

    if (autoRun) {
      const videoNodes = newNodes.filter((n) => n.data.nodeType === 'video' || n.data.nodeType === 'image');
      await Promise.allSettled(videoNodes.map((n) => get().runNodeGeneration(n.id)));
    }
  },
}));
