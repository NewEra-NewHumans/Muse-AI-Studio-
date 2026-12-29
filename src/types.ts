export type NodeKind =
  | 'script'
  | 'prompt'
  | 'storyboard'
  | 'image'
  | 'video'
  | 'audio'
  | 'config'
  | 'group'
  | 'merge'
  | 'agent';

export interface MuseNodeData extends Record<string, unknown> {
  label: string;
  nodeType: NodeKind;
  content?: string;
  prompt?: string;
  negativePrompt?: string;
  model?: string;
  aspectRatio?: string;
  resolution?: '480p' | '720p' | '1080p';
  customWidth?: number;
  customHeight?: number;
  generationMode?: 'first-last-frame' | 'omni-reference';
  imageCount?: number;
  duration?: number;
  mediaUrl?: string;
  thumbnailUrl?: string;
  status?: 'idle' | 'queued' | 'running' | 'done' | 'error';
  progress?: number;
  error?: string;
  trimStart?: number;
  trimEnd?: number;
  voiceId?: string;
  speed?: number;
  keepAmbience?: boolean;
  taskId?: string;
  collapsed?: boolean;
}

export interface CanvasProject {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  nodes: Array<{
    id: string;
    type: string;
    position: { x: number; y: number };
    data: MuseNodeData;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
    animated?: boolean;
  }>;
}

export interface AssetItem {
  id: string;
  name: string;
  kind: string;
  folder: string;
  url: string;
  thumbnail_url: string | null;
  size_bytes: number;
  duration: number;
  width: number | null;
  height: number | null;
  fps: number | null;
  has_audio: number;
  tags_json: string;
  source_module: string;
  source_ref: string | null;
  license_info: string | null;
  favorite: number;
  created_at: string;
  updated_at: string;
}

export interface VideoProject {
  id: string;
  name: string;
  description: string;
  category: string;
  template_json: string;
  output_config_json: string;
  status: string;
  textCount?: number;
  jobCount?: number;
  created_at: string;
  updated_at: string;
}

export interface TextDocumentItem {
  id: string;
  project_id: string;
  task_code: string;
  title: string;
  body: string;
  language: string;
  voice_name: string;
  video_code: string;
  subtitle_template_id: string;
  bgm_asset_id: string;
  remark: string;
  is_starred?: number;
  script_type?: string;
  paired_audio_id?: string;
}

export interface AudioAssetItem {
  id: string;
  asset_id: string;
  code: string;
  original_name: string;
  duration: number;
  waveform_json: string;
  url: string;
}

export interface VideoAssetItem {
  id: string;
  asset_id: string;
  code: string;
  original_name: string;
  category: string;
  duration: number;
  width: number;
  height: number;
  aspect_ratio: string;
  fps: number;
  has_audio: number;
  url: string;
  thumbnail_url: string | null;
  source_url?: string;
}

export interface MediaMatchItem {
  id: string;
  project_id: string;
  text_doc_id: string;
  audio_asset_id: string | null;
  video_asset_id: string | null;
  match_layer: string;
  match_reason: string;
  confidence: number;
  status: string;
  locked: number;
  task_code: string;
  doc_title: string;
  doc_body: string;
  audio_name: string | null;
  audio_url: string | null;
  video_name: string | null;
  video_url: string | null;
  video_thumb: string | null;
}

export interface BatchJob {
  id: string;
  project_id: string;
  project_name?: string;
  name: string;
  concurrency: number;
  status: string;
  total_items: number;
  completed_items: number;
  failed_items: number;
  created_at: string;
  updated_at: string;
}

export interface BatchJobItem {
  id: string;
  job_id: string;
  task_code: string;
  title: string;
  script_text: string;
  audio_asset_id: string | null;
  video_asset_id: string | null;
  audio_name: string | null;
  video_name: string | null;
  status: string;
  progress: number;
  output_url: string | null;
  error_message: string | null;
  retry_count: number;
}

export interface MuseAccount {
  id: string;
  name: string;
  provider: string;
  auth_mode: string;
  status: string;
  health: string;
  quota_remaining: number | null;
  quota_total: number | null;
  secret_masked: string;
  base_url: string;
  note: string;
  last_used_at: string | null;
}

export interface ModelProvider {
  id: string;
  capability: string;
  name: string;
  provider_type: string;
  base_url: string;
  model_name: string;
  api_key_masked: string;
  status: string;
  is_default: number;
}

export interface AgentConfig {
  activeProvider: 'openai' | 'anthropic' | 'codex' | 'local-planner';
  preset?: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
}

export interface PromptTemplate {
  id: string;
  title: string;
  category: string;
  content: string;
  tags_json: string;
  favorite: number;
}

export interface HealthInfo {
  ok: boolean;
  app: string;
  version: string;
  ffmpeg: { available: boolean; ffmpegPath: string; version?: string };
  runningTasks: number;
  providers: { ready: number; total: number };
  storageBytes: number;
}
