import type {
  AgentConfig,
  AssetItem,
  AudioAssetItem,
  BatchJob,
  BatchJobItem,
  CanvasProject,
  HealthInfo,
  MediaMatchItem,
  ModelProvider,
  MuseAccount,
  PromptTemplate,
  TextDocumentItem,
  VideoAssetItem,
  VideoProject,
} from './types';

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, init);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error((data as { error?: string }).error || `请求失败 (${resp.status})`);
  }
  return data as T;
}

export const api = {
  health: () => req<HealthInfo>('/api/health'),
  dashboardSummary: () =>
    req<{
      recentCanvases: Array<{ id: string; name: string; description: string; updated_at: string }>;
      recentVideoProjects: Array<{ id: string; name: string; description: string; category: string; updated_at: string }>;
      recentImages: AssetItem[];
      recentVideos: AssetItem[];
      runningTasks: Array<Record<string, unknown>>;
      recentBatches: BatchJob[];
      accounts: MuseAccount[];
      assetStats: Array<{ kind: string; count: number; bytes: number }>;
    }>('/api/dashboard/summary'),

  // Assets
  listAssets: (params?: { kind?: string; folder?: string; q?: string; favoriteOnly?: boolean }) => {
    const sp = new URLSearchParams();
    if (params?.kind) sp.set('kind', params.kind);
    if (params?.folder) sp.set('folder', params.folder);
    if (params?.q) sp.set('q', params.q);
    if (params?.favoriteOnly) sp.set('favoriteOnly', 'true');
    return req<AssetItem[]>(`/api/assets?${sp.toString()}`);
  },
  uploadAssets: async (files: FileList | File[], folder = 'default', sourceModule = 'upload') => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('files', f));
    fd.append('folder', folder);
    fd.append('sourceModule', sourceModule);
    return req<{ ok: boolean; items: Array<{ asset: AssetItem; deduplicated: boolean }> }>('/api/assets/upload', {
      method: 'POST',
      body: fd,
    });
  },
  updateAsset: (id: string, patch: { name?: string; folder?: string; favorite?: boolean; tags?: string[] }) =>
    req<AssetItem>(`/api/assets/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
  deleteAsset: (id: string) => req(`/api/assets/${id}`, { method: 'DELETE' }),

  // Canvases
  listCanvases: () => req<CanvasProject[]>('/api/canvases'),
  createCanvas: (payload: { name: string; description?: string; nodes?: unknown[]; edges?: unknown[] }) =>
    req<CanvasProject>('/api/canvases', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  updateCanvas: (id: string, payload: Partial<CanvasProject>) =>
    req<CanvasProject>(`/api/canvases/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  deleteCanvas: (id: string) => req(`/api/canvases/${id}`, { method: 'DELETE' }),
  duplicateCanvas: (id: string) => req<CanvasProject>(`/api/canvases/${id}/duplicate`, { method: 'POST' }),
  listCanvasVersions: (id: string) => req<Array<{ id: string; label: string; created_at: string }>>(`/api/canvases/${id}/versions`),
  backupCanvas: (id: string, label?: string) =>
    req(`/api/canvases/${id}/backup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label }) }),
  restoreCanvasVersion: (id: string, versionId: string) => req<CanvasProject>(`/api/canvases/${id}/restore/${versionId}`, { method: 'POST' }),

  // Collaboration
  sendCanvasToFactory: (payload: { projectId: string; mediaUrl?: string; textContent?: string; title?: string; kind?: string }) =>
    req<{ ok: boolean; message: string }>('/api/collaboration/canvas-to-factory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  sendFactoryToCanvas: (payload: { canvasId?: string; newCanvasName?: string; items: Array<{ title?: string; scriptText?: string; videoUrl?: string }> }) =>
    req<{ ok: boolean; canvasId: string }>('/api/collaboration/factory-to-canvas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Agent
  getAgentConfig: () => req<AgentConfig>('/api/agent/config'),
  saveAgentConfig: (cfg: Partial<AgentConfig>) =>
    req<AgentConfig>('/api/agent/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg) }),
  testAgent: (cfg: Partial<AgentConfig>) =>
    req<{ ok: boolean; message: string }>('/api/agent/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg) }),
  chatAgent: (payload: { message: string; canvasSummary?: { name: string; nodeCount: number }; attachedNodes?: unknown[] }) =>
    req<{ reply: string; nodes: unknown[]; edges: unknown[]; autoRunVideoNodes?: boolean }>('/api/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Muse Accounts & Providers & Tasks
  listMuseAccounts: () => req<MuseAccount[]>('/api/muse/accounts'),
  addMuseAccount: (payload: { name: string; provider?: string; authMode?: string; secret?: string; baseUrl?: string; note?: string }) =>
    req<MuseAccount>('/api/muse/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  updateMuseAccount: (id: string, patch: Record<string, unknown>) =>
    req<MuseAccount>(`/api/muse/accounts/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
  deleteMuseAccount: (id: string) => req(`/api/muse/accounts/${id}`, { method: 'DELETE' }),
  huohuStatus: () => req<{ connected: boolean; url: string; message: string }>('/api/huohu/status'),
  huohuSync: () => req<{ ok: boolean; added: number; accounts: MuseAccount[] }>('/api/huohu/sync', { method: 'POST' }),
  listProviders: () => req<ModelProvider[]>('/api/providers'),
  updateProvider: (id: string, patch: Record<string, unknown>) =>
    req(`/api/providers/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
  listTasks: () => req<{ renderTasks: Array<Record<string, unknown>>; batchJobs: BatchJob[] }>('/api/tasks'),
  getTaskLogs: (taskId: string) => req<Array<{ id: number; level: string; message: string; created_at: string }>>(`/api/tasks/${taskId}/logs`),
  generateTask: (payload: {
    sourceModule?: string;
    projectId?: string;
    nodeId?: string;
    kind: 'image' | 'video';
    prompt: string;
    aspectRatio?: string;
    resolution?: string;
    duration?: number;
    accountId?: string;
    referenceImageUrl?: string;
  }) => req<Record<string, unknown>>('/api/tasks/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),

  // Video Factory
  listFactoryProjects: () => req<VideoProject[]>('/api/factory/projects'),
  createFactoryProject: (payload: { name: string; description?: string; category?: string; outputConfig?: Record<string, unknown> }) =>
    req<VideoProject>('/api/factory/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  duplicateFactoryProject: (id: string) => req<VideoProject>(`/api/factory/projects/${id}/duplicate`, { method: 'POST' }),
  updateFactoryProject: (id: string, patch: { outputConfig?: Record<string, unknown>; template?: Record<string, unknown> }) =>
    req<VideoProject>(`/api/factory/projects/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
  deleteFactoryProject: (id: string) => req(`/api/factory/projects/${id}`, { method: 'DELETE' }),

  listProjectTexts: (projectId: string) => req<TextDocumentItem[]>(`/api/factory/projects/${projectId}/texts`),
  parseTextFile: async (projectId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return req<{ ok: boolean; previewRows: Array<Record<string, string>>; headers: string[] }>(`/api/factory/projects/${projectId}/texts/import-file`, {
      method: 'POST',
      body: fd,
    });
  },
  bulkInsertTexts: (projectId: string, items: Array<Record<string, string>>, clearExisting = false) =>
    req<{ ok: boolean; insertedCount: number }>(`/api/factory/projects/${projectId}/texts/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, clearExisting }),
    }),
  deleteTextDoc: (docId: string) => req(`/api/factory/texts/${docId}`, { method: 'DELETE' }),

  listProjectAudios: (projectId: string) => req<AudioAssetItem[]>(`/api/factory/projects/${projectId}/audios`),
  uploadProjectAudios: async (projectId: string, files: FileList | File[]) => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('files', f));
    return req<{ ok: boolean; items: unknown[] }>(`/api/factory/projects/${projectId}/audios/upload`, { method: 'POST', body: fd });
  },
  processAudio: (audioId: string, opts: { trimStart?: number; trimEnd?: number; volumeDb?: number; fadeInSec?: number; fadeOutSec?: number; denoise?: boolean }) =>
    req<{ ok: boolean; url: string; assetId: string; duration: number }>(`/api/factory/audios/${audioId}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
    }),

  listProjectVideos: (projectId: string) => req<VideoAssetItem[]>(`/api/factory/projects/${projectId}/videos`),
  uploadProjectVideos: async (projectId: string, files: FileList | File[], category = '其他') => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('files', f));
    fd.append('category', category);
    return req<{ ok: boolean; items: unknown[] }>(`/api/factory/projects/${projectId}/videos/upload`, { method: 'POST', body: fd });
  },

  runSmartMatch: (projectId: string) => req<{ ok: boolean; count: number }>(`/api/factory/projects/${projectId}/match`, { method: 'POST' }),
  listMatches: (projectId: string) => req<MediaMatchItem[]>(`/api/factory/projects/${projectId}/matches`),
  updateMatch: (matchId: string, patch: { audio_asset_id?: string; video_asset_id?: string; locked?: boolean; status?: string }) =>
    req(`/api/factory/matches/${matchId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),

  // Voice & TTS
  listSystemVoices: () => req<{ voices: Array<{ name: string; culture: string; gender: string }> }>('/api/voice/system-voices'),
  listVoiceProfiles: () => req<Array<Record<string, unknown>>>('/api/voice/profiles'),
  createVoiceProfile: async (formData: FormData) => req('/api/voice/profiles', { method: 'POST', body: formData }),
  deleteVoiceProfile: (id: string) => req(`/api/voice/profiles/${id}`, { method: 'DELETE' }),
  synthesizeVoice: (payload: { text: string; voiceName?: string; rate?: number }) =>
    req<{ ok: boolean; assetId: string; url: string; providerUsed: string }>('/api/voice/synthesize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Subtitle Cloud & Templates
  getCloudConfig: () =>
    req<{
      url: string;
      urls?: string[];
      libraries?: Array<{ url: string; label: string; enabled?: boolean; total: number; categoryCounts: Record<string, number> }>;
      connected: boolean;
      categoryCounts?: Record<string, number>;
      total?: number;
    }>('/api/subtitle-cloud/config'),
  connectCloud: (url: string, append = false) =>
    req<{
      url: string;
      urls?: string[];
      libraries?: Array<{ url: string; label: string; enabled?: boolean; total: number; categoryCounts: Record<string, number> }>;
      connected: boolean;
      categoryCounts?: Record<string, number>;
      total?: number;
    }>('/api/subtitle-cloud/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, append }),
    }),
  removeCloudUrl: (url: string) =>
    req<{
      url: string;
      urls?: string[];
      libraries?: Array<{ url: string; label: string; enabled?: boolean; total: number; categoryCounts: Record<string, number> }>;
      connected: boolean;
      categoryCounts?: Record<string, number>;
      total?: number;
    }>('/api/subtitle-cloud/remove', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }),
  toggleCloudUrl: (url: string, enabled: boolean) =>
    req<{
      url: string;
      urls?: string[];
      libraries?: Array<{ url: string; label: string; enabled?: boolean; total: number; categoryCounts: Record<string, number> }>;
      connected: boolean;
      categoryCounts?: Record<string, number>;
      total?: number;
    }>('/api/subtitle-cloud/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, enabled }),
    }),
  syncCloudLibraries: () =>
    req<{
      url: string;
      urls?: string[];
      libraries?: Array<{ url: string; label: string; enabled?: boolean; total: number; categoryCounts: Record<string, number> }>;
      connected: boolean;
      categoryCounts?: Record<string, number>;
      total?: number;
    }>('/api/subtitle-cloud/sync', { method: 'POST' }),
  disconnectCloud: () => req('/api/subtitle-cloud/disconnect', { method: 'POST' }),
  fetchCloudCatalog: (params: { cat?: string; sort?: string; q?: string; offset?: number; limit?: number; priority?: string }) => {
    const sp = new URLSearchParams();
    if (params.cat) sp.set('cat', params.cat);
    if (params.sort) sp.set('sort', params.sort);
    if (params.q) sp.set('q', params.q);
    if (params.offset !== undefined) sp.set('offset', String(params.offset));
    if (params.limit !== undefined) sp.set('limit', String(params.limit));
    if (params.priority) sp.set('priority', params.priority);
    return req<{ ok: boolean; total: number; category_counts?: Record<string, number>; items: Array<Record<string, unknown>> }>(
      `/api/subtitle-cloud/catalog?${sp.toString()}`
    );
  },
  importCloudItem: (item: Record<string, unknown>) =>
    req<{ ok: boolean; templateType: string; templateId: string; localUrl?: string; style?: Record<string, unknown> }>('/api/subtitle-cloud/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item }),
    }),
  composeEdition: (payload: {
    projectId?: string;
    editionName?: string;
    videoUrl?: string;
    audioUrl?: string;
    bgmUrl?: string;
    scriptText?: string;
    subtitleStyle?: Record<string, unknown>;
    subtitlePos?: { x: number; y: number; scale: number };
    subtitleCuesPngs?: Array<{ dataUrl: string; durationSec: number }>;
    overlayAboveSubtitle?: boolean;
    outputFilename?: string;
    overlayUrls?: string[];
    borderOverlay?: { url: string; x?: number; y?: number; scale?: number };
    animationOverlay?: { url: string; x: number; y: number; scale: number };
    animationOverlays?: Array<{ url: string; x: number; y: number; scale: number; motion?: Record<string, unknown> }>;
    videoAdjust?: Record<string, number>;
    videoLayout?: { x: number; y: number; wPct: number; hPct: number };
    videoCrop?: { xPct: number; zoom: number };
    watermark?: Record<string, unknown>;
    transparentWebm?: boolean;
    resolution?: string;
    aspectRatio?: string;
  }) =>
    req<{ ok: boolean; outputUrl: string; assetId: string; format?: string; filename?: string; savedPath?: string }>('/api/factory/compose-edition', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  openFolder: (filePath: string) =>
    req<{ ok: boolean; path: string }>('/api/system/open-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath }),
    }),
  saveToFolder: (payload: { url: string; folderPath: string; filename?: string }) =>
    req<{ ok: boolean; savedPath: string; filename: string }>('/api/factory/save-to-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  alignSubtitles: (payload: { audioUrl: string; scriptText: string; maxWordsPerScreen?: number }) =>
    req<{ ok: boolean; duration: number; speechSegmentsCount: number; cues: Array<{ startSec: number; endSec: number; text: string }> }>(
      '/api/factory/align-subtitles',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),
  uploadMediaPairs: async (projectId: string, files: File[]) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    const resp = await fetch(`/api/factory/projects/${encodeURIComponent(projectId)}/media-pairs/upload`, {
      method: 'POST',
      body: fd,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || `上传失败 (${resp.status})`);
    return data as {
      ok: boolean;
      audioCount: number;
      subtitleCount: number;
      pairedCount: number;
      pairs: Array<{
        title: string;
        textDocId: string;
        scriptText: string;
        audioId?: string;
        audioUrl?: string;
        audioName?: string;
        srtCues?: Array<{ startSec: number; endSec: number; text: string }>;
      }>;
    };
  },
  pickFolder: () =>
    req<{ ok: boolean; cancelled?: boolean; folderPath: string }>('/api/system/pick-folder', {
      method: 'POST',
    }),
  listSubtitleTemplates: () => req<Array<Record<string, unknown>>>('/api/factory/subtitle-templates'),
  listEffectTemplates: () => req<Array<Record<string, unknown>>>('/api/factory/effect-templates'),

  // Batch Jobs
  listBatchJobs: (projectId: string) => req<BatchJob[]>(`/api/factory/projects/${projectId}/batch-jobs`),
  createBatchJob: (
    projectId: string,
    payload: {
      name?: string;
      concurrency?: number;
      subtitleTemplateId?: string;
      effectTemplateIds?: string[];
      ttsVoiceName?: string;
      bgmAssetId?: string;
      watermarkText?: string;
      autoStart?: boolean;
    }
  ) =>
    req<BatchJob>(`/api/factory/projects/${projectId}/batch-jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getBatchJobDetail: (jobId: string) => req<{ job: BatchJob; items: BatchJobItem[] }>(`/api/factory/batch-jobs/${jobId}`),
  batchJobAction: (jobId: string, action: 'start' | 'pause' | 'resume' | 'cancel' | 'retry_failed') =>
    req<BatchJob>(`/api/factory/batch-jobs/${jobId}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    }),
  batchItemAction: (jobId: string, itemId: string, payload: Record<string, unknown>) =>
    req(`/api/factory/batch-jobs/${jobId}/items/${itemId}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  exportBatchZip: (jobId: string) => req<{ ok: boolean; count: number; url: string; filename: string }>(`/api/factory/batch-jobs/${jobId}/export-zip`, { method: 'POST' }),

  // Direct FFmpeg
  exportMerge: (clips: Array<{ url: string; trimStart?: number; trimEnd?: number }>, aspectRatio: string) =>
    req<{ ok: boolean; outputUrl: string }>('/api/export/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clips, aspectRatio }),
    }),
  extractTailFrame: (videoUrl: string) =>
    req<{ ok: boolean; frameUrl: string }>('/api/export/tail-frame', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoUrl }),
    }),
  dubVideo: (videoUrl: string, audioUrl: string, keepAmbience = true) =>
    req<{ ok: boolean; outputUrl: string }>('/api/export/dub', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoUrl, audioUrl, keepAmbience }),
    }),

  // Prompts & Backup
  listPrompts: () => req<PromptTemplate[]>('/api/prompts'),
  createPrompt: (payload: { title: string; category: string; content: string; tags?: string[] }) =>
    req<PromptTemplate>('/api/prompts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  deletePrompt: (id: string) => req(`/api/prompts/${id}`, { method: 'DELETE' }),
  backupDb: () => req<{ ok: boolean; backupFile: string }>('/api/system/backup', { method: 'POST' }),

  // Texts / Videos management & URL import
  updateFactoryText: (docId: string, patch: Record<string, unknown>) =>
    req<Record<string, unknown>>(`/api/factory/texts/${docId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  deleteFactoryText: (docId: string) => req(`/api/factory/texts/${docId}`, { method: 'DELETE' }),
  batchDeleteFactoryTexts: (ids: string[]) =>
    req<{ ok: boolean; deleted: number }>('/api/factory/texts/batch-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    }),
  deleteFactoryVideo: (vidId: string) => req(`/api/factory/videos/${vidId}`, { method: 'DELETE' }),
  batchDeleteFactoryVideos: (ids: string[]) =>
    req<{ ok: boolean; deleted: number }>('/api/factory/videos/batch-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    }),
  importFactoryVideoUrl: (projectId: string, url: string) =>
    req<{ ok: boolean; item: Record<string, unknown> }>(`/api/factory/projects/${projectId}/videos/import-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }),

  // Origin 1:1 Subtitle Bundle
  getCloudOriginBundle: () => req<{ code: string; fontsJson: string; baseUrl: string }>('/api/subtitle-cloud/origin-bundle'),

  // ElevenLabs TTS
  getElevenLabsConfig: () => req<{ connected: boolean; maskedKey: string }>('/api/voice/elevenlabs/config'),
  saveElevenLabsConfig: (apiKey: string) =>
    req<{ connected: boolean; maskedKey: string }>('/api/voice/elevenlabs/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    }),
  listElevenLabsVoices: () =>
    req<{ voices: Array<{ voice_id: string; public_owner_id?: string; name: string; category?: string; labels?: Record<string, string>; preview_url?: string }> }>(
      '/api/voice/elevenlabs/voices'
    ),
  searchElevenLabsSharedVoices: (q: string) =>
    req<{ voices: Array<{ voice_id: string; public_owner_id?: string; name: string; category?: string; labels?: Record<string, string>; preview_url?: string }> }>(
      `/api/voice/elevenlabs/shared-voices?q=${encodeURIComponent(q)}`
    ),
  synthesizeElevenLabs: (payload: { text: string; voiceId: string; publicOwnerId?: string; voiceName?: string; modelId?: string; projectId?: string; textDocId?: string }) =>
    req<{ ok: boolean; audioId: string; assetId: string; url: string; originalName: string; duration: number; waveform: number[] }>(
      '/api/voice/elevenlabs/tts',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),
};
