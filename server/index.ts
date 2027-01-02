import AdmZip from 'adm-zip';
import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { assertPublicUrlWithDns, fetchSafeExternal } from './security.ts';
import { runAgentChat, testAgentConnection, type AgentConfig } from './agent.ts';
import { listAssets, registerAssetFile } from './assets.ts';
import { triggerBatchJobRunner } from './batchRunner.ts';
import {
  backupDatabase,
  DATA_DIR,
  decryptSecret,
  encryptSecret,
  EXPORT_DIR,
  getSetting,
  logTask,
  maskSecret,
  MEDIA_DIR,
  ROOT_DIR,
  setSetting,
  sqlite,
} from './db.ts';
import {
  buildSubtitleCuesFromText,
  checkFfmpegHealth,
  composeFactoryVideo,
  detectAudioSpeechSegments,
  dubVideoAudio,
  ensureBrowserCompatibleMp4,
  extractAudioWaveform,
  extractLastFrame,
  mergeVideoClips,
  probeMedia,
  processAudioFile,
} from './ffmpeg.ts';
import { runSmartMatching } from './matcher.ts';
import { getHuohuBridgeStatus, listHuohuAccounts, syncHuohuAccountsToPool } from './huohuBridge.ts';
import { addMuseAccount, executeGenerationTask, listMuseAccountsSafe } from './pool.ts';
import {
  connectSubtitleCloud,
  disconnectSubtitleCloud,
  fetchCloudCatalog,
  fetchCloudFontFile,
  fetchCloudFonts,
  fetchCloudItem,
  fetchCloudPlan,
  getOriginBundle,
  getSavedCloudConfig,
  importCloudItemToLocal,
  proxyCloudAdventAsset,
  removeSubtitleCloudUrl,
  syncAllSubtitleClouds,
  toggleSubtitleCloudUrl,
} from './subtitleCloud.ts';
import {
  getElevenLabsConfig,
  listElevenLabsVoices,
  listWindowsSapiVoices,
  saveElevenLabsKey,
  searchElevenLabsSharedVoices,
  synthesizeElevenLabsSpeech,
  synthesizeSpeech,
} from './voice.ts';

const app = express();
const PORT = Number(process.env.PORT ?? 3100);
let APP_VERSION = '1.1.5';
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8')) as { version?: string };
  if (pkg.version) APP_VERSION = pkg.version;
} catch {
  // fallback
}

const ALLOWED_ORIGINS = new Set(
  (process.env.CORS_ORIGINS ?? `http://127.0.0.1:${PORT},http://localhost:${PORT},http://127.0.0.1:5173,http://localhost:5173`)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || ALLOWED_ORIGINS.has(origin)) callback(null, true);
      else callback(new Error('不允许的跨域来源'));
    },
  })
);
app.use(express.json({ limit: '250mb' }));

const ALLOWED_MEDIA_EXTS = new Set([
  '.mp4', '.mov', '.mkv', '.avi', '.webm',
  '.png', '.jpg', '.jpeg', '.webp',
  '.mp3', '.wav', '.aac', '.m4a', '.ogg',
  '.srt', '.vtt', '.ass', '.ttf', '.otf',
]);
const ALLOWED_UPLOAD_EXTS = new Set([...ALLOWED_MEDIA_EXTS, '.zip', '.txt']);
const SAFE_INLINE_EXTS = new Set(['.mp4', '.mov', '.webm', '.png', '.jpg', '.jpeg', '.webp', '.mp3', '.wav', '.aac', '.m4a', '.ogg']);

function staticSecurityHeaders(res: express.Response, filePath: string) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const ext = path.extname(filePath).toLowerCase();
  if (!SAFE_INLINE_EXTS.has(ext)) {
    res.setHeader('Content-Disposition', 'attachment');
  }
}

app.use('/media', express.static(MEDIA_DIR, { setHeaders: staticSecurityHeaders }));
app.use('/exports', express.static(EXPORT_DIR, { setHeaders: staticSecurityHeaders }));

const upload = multer({
  limits: { fileSize: 2 * 1024 * 1024 * 1024, files: 100 },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
      cb(new Error(`不支持的上传文件类型: ${ext || '未知'}`));
      return;
    }
    cb(null, true);
  },
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, MEDIA_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${ext}`);
    },
  }),
});

const docUpload = multer({
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
  storage: multer.memoryStorage(),
});

function resolveMediaFile(urlOrPath: string): string {
  const clean = urlOrPath.replace(/^\/?media\//, '');
  const baseResolved = path.resolve(MEDIA_DIR);
  const full = path.resolve(baseResolved, clean);
  const rel = path.relative(baseResolved, full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('非法的路径访问');
  return full;
}

function calcDirSizeBytes(dir: string): number {
  let total = 0;
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) total += calcDirSizeBytes(full);
      else total += fs.statSync(full).size;
    }
  } catch {
    // ignore
  }
  return total;
}

// 1. Health & Dashboard Summary
app.get('/api/health', async (_req, res) => {
  const ffmpeg = await checkFfmpegHealth();
  const runningRender = (sqlite.prepare("SELECT COUNT(*) as c FROM render_tasks WHERE status = 'running'").get() as { c: number }).c;
  const runningBatch = (sqlite.prepare("SELECT COUNT(*) as c FROM batch_jobs WHERE status = 'running'").get() as { c: number }).c;
  const readyProviders = (sqlite.prepare("SELECT COUNT(*) as c FROM model_providers WHERE status = 'ready'").get() as { c: number }).c;
  const totalProviders = (sqlite.prepare('SELECT COUNT(*) as c FROM model_providers').get() as { c: number }).c;

  res.json({
    ok: true,
    app: 'Muse AI Studio',
    version: APP_VERSION,
    ffmpeg,
    runningTasks: runningRender + runningBatch,
    providers: { ready: readyProviders, total: totalProviders },
    storageBytes: calcDirSizeBytes(DATA_DIR),
    time: new Date().toISOString(),
  });
});

app.get('/api/system/latest-release', async (_req, res) => {
  try {
    const resp = await fetch('https://api.github.com/repos/NewEra-NewHumans/Muse-AI-Studio-/releases/latest', {
      headers: { 'User-Agent': 'Muse-AI-Studio-Updater', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) return res.status(502).json({ ok: false, error: `HTTP ${resp.status}` });
    const rel = (await resp.json()) as {
      tag_name?: string;
      body?: string;
      html_url?: string;
      assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
    };
    const latestVersion = String(rel.tag_name || '').replace(/^v/i, '').trim();
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const winExe = assets.find((a) => String(a.name || '').endsWith('.exe'));
    const macDmg = assets.find((a) => String(a.name || '').endsWith('.dmg'));
    const preferred = process.platform === 'darwin' ? macDmg || winExe : winExe || macDmg;
    const sizeMb = preferred?.size ? (preferred.size / (1024 * 1024)).toFixed(1) : undefined;
    res.json({
      ok: true,
      currentVersion: APP_VERSION,
      latestVersion,
      notes: rel.body || '',
      sizeMb,
      releaseUrl: rel.html_url || 'https://github.com/NewEra-NewHumans/Muse-AI-Studio-/releases',
      downloadUrl: preferred?.browser_download_url || rel.html_url,
    });
  } catch (err) {
    res.status(502).json({ ok: false, error: err instanceof Error ? err.message : '检查更新失败' });
  }
});

app.get('/api/dashboard/summary', (_req, res) => {
  const recentCanvases = sqlite.prepare('SELECT id, name, description, updated_at FROM canvas_projects ORDER BY updated_at DESC LIMIT 5').all();
  const recentVideoProjects = sqlite.prepare('SELECT id, name, description, category, updated_at FROM video_projects ORDER BY updated_at DESC LIMIT 5').all();
  const recentImages = sqlite.prepare("SELECT * FROM asset_library WHERE kind = 'image' ORDER BY created_at DESC LIMIT 8").all();
  const recentVideos = sqlite.prepare("SELECT * FROM asset_library WHERE kind = 'video' ORDER BY created_at DESC LIMIT 8").all();
  const runningTasks = sqlite.prepare("SELECT * FROM render_tasks WHERE status IN ('queued','running') ORDER BY created_at DESC LIMIT 10").all();
  const recentBatches = sqlite
    .prepare(
      `SELECT bj.*, vp.name as project_name FROM batch_jobs bj LEFT JOIN video_projects vp ON bj.project_id = vp.id ORDER BY bj.updated_at DESC LIMIT 6`
    )
    .all();
  const accounts = listMuseAccountsSafe();
  const assetStats = sqlite.prepare('SELECT kind, COUNT(*) as count, COALESCE(SUM(size_bytes),0) as bytes FROM asset_library GROUP BY kind').all();

  res.json({
    recentCanvases,
    recentVideoProjects,
    recentImages,
    recentVideos,
    runningTasks,
    recentBatches,
    accounts,
    assetStats,
  });
});

// 2. Unified Asset Library
app.get('/api/assets', (req, res) => {
  const { kind, folder, q, sourceModule, favoriteOnly } = req.query as Record<string, string>;
  res.json(
    listAssets({
      kind,
      folder,
      q,
      sourceModule,
      favoriteOnly: favoriteOnly === 'true',
    })
  );
});

app.post('/api/assets/upload', upload.array('files', 50), async (req, res) => {
  try {
    const files = (req.files as Express.Multer.File[]) || [];
    const folder = String(req.body?.folder || 'default');
    const sourceModule = String(req.body?.sourceModule || 'upload');
    const registered = [];
    for (const f of files) {
      const ext = path.extname(f.originalname).toLowerCase();
      if (!ALLOWED_MEDIA_EXTS.has(ext)) continue;
      const originalName = Buffer.from(f.originalname, 'latin1').toString('utf8');
      const r = await registerAssetFile({
        filePath: f.path,
        name: originalName,
        url: `/media/${f.filename}`,
        folder,
        sourceModule,
      });
      registered.push(r);
    }
    res.json({ ok: true, items: registered });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '上传失败' });
  }
});

app.patch('/api/assets/:id', (req, res) => {
  const { name, folder, favorite, tags } = req.body ?? {};
  const existing = sqlite.prepare('SELECT * FROM asset_library WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '资产不存在' });
  const now = new Date().toISOString();
  if (name !== undefined) sqlite.prepare('UPDATE asset_library SET name = ?, updated_at = ? WHERE id = ?').run(String(name), now, req.params.id);
  if (folder !== undefined) sqlite.prepare('UPDATE asset_library SET folder = ?, updated_at = ? WHERE id = ?').run(String(folder), now, req.params.id);
  if (favorite !== undefined) sqlite.prepare('UPDATE asset_library SET favorite = ?, updated_at = ? WHERE id = ?').run(favorite ? 1 : 0, now, req.params.id);
  if (Array.isArray(tags)) sqlite.prepare('UPDATE asset_library SET tags_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(tags), now, req.params.id);
  res.json(sqlite.prepare('SELECT * FROM asset_library WHERE id = ?').get(req.params.id));
});

app.delete('/api/assets/:id', (req, res) => {
  const row = sqlite.prepare('SELECT * FROM asset_library WHERE id = ?').get(req.params.id) as { file_path: string } | undefined;
  if (!row) return res.status(404).json({ error: '资产不存在' });
  sqlite.prepare('DELETE FROM asset_library WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// 3. Infinite Canvas Projects + Nodes + Edges + Versions
function loadCanvasFull(id: string) {
  const proj = sqlite.prepare('SELECT * FROM canvas_projects WHERE id = ?').get(id) as
    | { id: string; name: string; description: string; viewport_json: string; created_at: string; updated_at: string }
    | undefined;
  if (!proj) return null;
  const nodeRows = sqlite.prepare('SELECT * FROM canvas_nodes WHERE canvas_id = ?').all(id) as Array<{
    id: string;
    type: string;
    position_x: number;
    position_y: number;
    width: number | null;
    height: number | null;
    parent_id: string | null;
    data_json: string;
  }>;
  const edgeRows = sqlite.prepare('SELECT * FROM canvas_edges WHERE canvas_id = ?').all(id) as Array<{
    id: string;
    source: string;
    target: string;
    source_handle: string | null;
    target_handle: string | null;
    animated: number;
  }>;
  return {
    id: proj.id,
    name: proj.name,
    description: proj.description,
    createdAt: proj.created_at,
    updatedAt: proj.updated_at,
    nodes: nodeRows.map((n) => ({
      id: n.id,
      type: n.type,
      position: { x: n.position_x, y: n.position_y },
      ...(n.width ? { width: n.width } : {}),
      ...(n.height ? { height: n.height } : {}),
      ...(n.parent_id ? { parentId: n.parent_id } : {}),
      data: JSON.parse(n.data_json),
    })),
    edges: edgeRows.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.source_handle,
      targetHandle: e.target_handle,
      animated: Boolean(e.animated),
    })),
  };
}

app.get('/api/canvases', (_req, res) => {
  const list = sqlite.prepare('SELECT id FROM canvas_projects ORDER BY updated_at DESC').all() as Array<{ id: string }>;
  res.json(list.map((r) => loadCanvasFull(r.id)).filter(Boolean));
});

app.get('/api/canvases/:id', (req, res) => {
  const c = loadCanvasFull(req.params.id);
  if (!c) return res.status(404).json({ error: '画布不存在' });
  res.json(c);
});

app.post('/api/canvases', (req, res) => {
  const now = new Date().toISOString();
  const id = `canvas-${Date.now()}`;
  const name = req.body?.name || '未命名画布';
  const description = req.body?.description || '';
  sqlite
    .prepare('INSERT INTO canvas_projects (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, name, description, now, now);

  const nodes = Array.isArray(req.body?.nodes) ? req.body.nodes : [];
  const edges = Array.isArray(req.body?.edges) ? req.body.edges : [];
  const insN = sqlite.prepare(
    'INSERT INTO canvas_nodes (id, canvas_id, type, position_x, position_y, data_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const n of nodes) {
    insN.run(n.id, id, n.type || 'museNode', n.position?.x ?? 0, n.position?.y ?? 0, JSON.stringify(n.data || {}), now);
  }
  const insE = sqlite.prepare(
    'INSERT INTO canvas_edges (id, canvas_id, source, target, source_handle, target_handle, animated) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const e of edges) {
    insE.run(e.id, id, e.source, e.target, e.sourceHandle ?? null, e.targetHandle ?? null, e.animated ? 1 : 0);
  }
  res.status(201).json(loadCanvasFull(id));
});

app.put('/api/canvases/:id', (req, res) => {
  const existing = sqlite.prepare('SELECT id FROM canvas_projects WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '画布不存在' });
  const now = new Date().toISOString();
  sqlite.exec('BEGIN');
  try {
    if (req.body?.name !== undefined || req.body?.description !== undefined) {
      sqlite
        .prepare('UPDATE canvas_projects SET name = COALESCE(?, name), description = COALESCE(?, description), updated_at = ? WHERE id = ?')
        .run(req.body?.name ?? null, req.body?.description ?? null, now, req.params.id);
    } else {
      sqlite.prepare('UPDATE canvas_projects SET updated_at = ? WHERE id = ?').run(now, req.params.id);
    }
    if (Array.isArray(req.body?.nodes)) {
      sqlite.prepare('DELETE FROM canvas_nodes WHERE canvas_id = ?').run(req.params.id);
      const insN = sqlite.prepare(
        'INSERT INTO canvas_nodes (id, canvas_id, type, position_x, position_y, width, height, parent_id, data_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const n of req.body.nodes) {
        insN.run(
          n.id,
          req.params.id,
          n.type || 'museNode',
          n.position?.x ?? 0,
          n.position?.y ?? 0,
          n.width ?? null,
          n.height ?? null,
          n.parentId ?? null,
          JSON.stringify(n.data || {}),
          now
        );
      }
    }
    if (Array.isArray(req.body?.edges)) {
      sqlite.prepare('DELETE FROM canvas_edges WHERE canvas_id = ?').run(req.params.id);
      const insE = sqlite.prepare(
        'INSERT INTO canvas_edges (id, canvas_id, source, target, source_handle, target_handle, animated) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      for (const e of req.body.edges) {
        insE.run(e.id, req.params.id, e.source, e.target, e.sourceHandle ?? null, e.targetHandle ?? null, e.animated ? 1 : 0);
      }
    }
    sqlite.exec('COMMIT');
    res.json(loadCanvasFull(req.params.id));
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(400).json({ error: err instanceof Error ? err.message : '保存画布失败' });
  }
});

app.delete('/api/canvases/:id', (req, res) => {
  sqlite.prepare('DELETE FROM canvas_projects WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/canvases/:id/duplicate', (req, res) => {
  const src = loadCanvasFull(req.params.id);
  if (!src) return res.status(404).json({ error: '画布不存在' });
  const now = new Date().toISOString();
  const newId = `canvas-${Date.now()}`;
  sqlite
    .prepare('INSERT INTO canvas_projects (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(newId, `${src.name} (副本)`, src.description, now, now);
  const insN = sqlite.prepare(
    'INSERT INTO canvas_nodes (id, canvas_id, type, position_x, position_y, data_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const n of src.nodes) {
    insN.run(n.id, newId, n.type, n.position.x, n.position.y, JSON.stringify(n.data), now);
  }
  const insE = sqlite.prepare(
    'INSERT INTO canvas_edges (id, canvas_id, source, target, source_handle, target_handle, animated) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const e of src.edges) {
    insE.run(e.id, newId, e.source, e.target, e.sourceHandle ?? null, e.targetHandle ?? null, e.animated ? 1 : 0);
  }
  res.status(201).json(loadCanvasFull(newId));
});

app.get('/api/canvases/:id/versions', (req, res) => {
  const rows = sqlite
    .prepare('SELECT id, canvas_id, label, created_at FROM canvas_versions WHERE canvas_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.params.id);
  res.json(rows);
});

app.post('/api/canvases/:id/backup', (req, res) => {
  const c = loadCanvasFull(req.params.id);
  if (!c) return res.status(404).json({ error: '画布不存在' });
  const vid = `ver-${Date.now()}`;
  const now = new Date().toISOString();
  const label = req.body?.label || `版本快照 ${new Date().toLocaleTimeString('zh-CN')}`;
  sqlite
    .prepare('INSERT INTO canvas_versions (id, canvas_id, label, snapshot_json, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(vid, c.id, label, JSON.stringify(c), now);
  res.json({ ok: true, versionId: vid, label });
});

app.post('/api/canvases/:id/restore/:versionId', (req, res) => {
  const ver = sqlite
    .prepare('SELECT * FROM canvas_versions WHERE id = ? AND canvas_id = ?')
    .get(req.params.versionId, req.params.id) as { snapshot_json: string } | undefined;
  if (!ver) return res.status(404).json({ error: '历史版本不存在' });
  const snap = JSON.parse(ver.snapshot_json);
  const now = new Date().toISOString();
  sqlite.exec('BEGIN');
  try {
    sqlite.prepare('DELETE FROM canvas_nodes WHERE canvas_id = ?').run(req.params.id);
    sqlite.prepare('DELETE FROM canvas_edges WHERE canvas_id = ?').run(req.params.id);
    const insN = sqlite.prepare(
      'INSERT INTO canvas_nodes (id, canvas_id, type, position_x, position_y, data_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const n of snap.nodes || []) {
      insN.run(n.id, req.params.id, n.type || 'museNode', n.position?.x ?? 0, n.position?.y ?? 0, JSON.stringify(n.data || {}), now);
    }
    const insE = sqlite.prepare(
      'INSERT INTO canvas_edges (id, canvas_id, source, target, source_handle, target_handle, animated) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const e of snap.edges || []) {
      insE.run(e.id, req.params.id, e.source, e.target, e.sourceHandle ?? null, e.targetHandle ?? null, e.animated ? 1 : 0);
    }
    sqlite.exec('COMMIT');
    res.json(loadCanvasFull(req.params.id));
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(400).json({ error: '恢复版本失败' });
  }
});

// Bidirectional: Canvas -> Video Factory
app.post('/api/collaboration/canvas-to-factory', async (req, res) => {
  try {
    const { projectId, mediaUrl, textContent, title, kind = 'video' } = req.body ?? {};
    if (!projectId) return res.status(400).json({ error: '请选择目标视频工厂项目' });
    const now = new Date().toISOString();

    if (textContent) {
      const docId = `td-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const existingCount = (sqlite.prepare('SELECT COUNT(*) as c FROM text_documents WHERE project_id = ?').get(projectId) as { c: number }).c;
      const code = String(existingCount + 1).padStart(3, '0');
      sqlite
        .prepare(
          `INSERT INTO text_documents (id, project_id, task_code, title, body, language, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'zh', ?, ?, ?)`
        )
        .run(docId, projectId, code, title || `画布导入 ${code}`, String(textContent), existingCount, now, now);
    }

    if (mediaUrl) {
      const filePath = resolveMediaFile(mediaUrl);
      if (fs.existsSync(filePath)) {
        const reg = await registerAssetFile({
          filePath,
          name: title || path.basename(filePath),
          url: mediaUrl,
          kind: kind === 'audio' ? 'audio' : kind === 'image' ? 'image' : 'video',
          folder: `factory-${projectId}`,
          sourceModule: 'canvas',
        });
        if (reg.asset.kind === 'audio') {
          const aid = `aud-${Date.now()}`;
          sqlite
            .prepare('INSERT INTO audio_assets (id, project_id, asset_id, code, original_name, duration, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .run(aid, projectId, reg.asset.id, '', reg.asset.name, reg.asset.duration, now);
        } else if (reg.asset.kind === 'video' || reg.asset.kind === 'image') {
          const vid = `vid-${Date.now()}`;
          sqlite
            .prepare(
              'INSERT INTO video_assets (id, project_id, asset_id, code, original_name, duration, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
            .run(vid, projectId, reg.asset.id, '', reg.asset.name, reg.asset.duration, reg.asset.width ?? 0, reg.asset.height ?? 0, now);
        }
      }
    }

    res.json({ ok: true, message: '已发送到视频工厂项目（共享统一资产 ID，无重复文件复制）' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '发送失败' });
  }
});

// Bidirectional: Video Factory -> Canvas
app.post('/api/collaboration/factory-to-canvas', (req, res) => {
  try {
    const { canvasId, newCanvasName, items = [] } = req.body ?? {};
    let targetCanvasId = canvasId;
    const now = new Date().toISOString();

    if (!targetCanvasId) {
      targetCanvasId = `canvas-${Date.now()}`;
      sqlite
        .prepare('INSERT INTO canvas_projects (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
        .run(targetCanvasId, newCanvasName || '视频工厂导入画布', '从 AI 视频工厂批量转换的工作流', now, now);
    }

    const existingNodes = sqlite.prepare('SELECT COUNT(*) as c FROM canvas_nodes WHERE canvas_id = ?').get(targetCanvasId) as { c: number };
    const startY = existingNodes.c * 60 + 80;
    const insN = sqlite.prepare(
      'INSERT INTO canvas_nodes (id, canvas_id, type, position_x, position_y, data_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const insE = sqlite.prepare('INSERT INTO canvas_edges (id, canvas_id, source, target, animated) VALUES (?, ?, ?, ?, 1)');

    (items as Array<{ title?: string; scriptText?: string; videoUrl?: string; audioUrl?: string }>).forEach((it, idx) => {
      const y = startY + idx * 210;
      const txtId = `f2c-txt-${Date.now()}-${idx}`;
      const vidId = `f2c-vid-${Date.now()}-${idx}`;
      insN.run(
        txtId,
        targetCanvasId,
        'museNode',
        80,
        y,
        JSON.stringify({ label: it.title || `文案 ${idx + 1}`, nodeType: 'script', content: it.scriptText || '' }),
        now
      );
      insN.run(
        vidId,
        targetCanvasId,
        'museNode',
        440,
        y,
        JSON.stringify({
          label: `${it.title || `镜头 ${idx + 1}`} 视频`,
          nodeType: 'video',
          mediaUrl: it.videoUrl || '',
          status: it.videoUrl ? 'done' : 'idle',
        }),
        now
      );
      insE.run(`f2c-edge-${Date.now()}-${idx}`, targetCanvasId, txtId, vidId);
    });

    res.json({ ok: true, canvasId: targetCanvasId });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '转换画布失败' });
  }
});

// 4. AI Agent Config & Execution
app.get('/api/agent/config', (_req, res) => {
  const cfg = getSetting<AgentConfig>('agent_config', {
    activeProvider: 'local-planner',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
    systemPrompt: '你是 Muse AI Studio 智能工作流编排助手，负责分析用户需求并创建无限画布节点与连接。',
  });
  res.json({ ...cfg, apiKey: cfg.apiKey ? maskSecret(cfg.apiKey) : '' });
});

app.put('/api/agent/config', (req, res) => {
  const cur = getSetting<AgentConfig>('agent_config', {
    activeProvider: 'local-planner',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
    systemPrompt: '',
  });
  const next = { ...cur, ...req.body };
  if (typeof req.body?.apiKey === 'string' && req.body.apiKey.includes('****')) {
    next.apiKey = cur.apiKey;
  }
  setSetting('agent_config', next);
  res.json({ ...next, apiKey: next.apiKey ? maskSecret(next.apiKey) : '' });
});

app.post('/api/agent/test', async (req, res) => {
  const cur = getSetting<AgentConfig>('agent_config', {
    activeProvider: 'local-planner',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
    systemPrompt: '',
  });
  const rawKey = typeof req.body?.apiKey === 'string' && !req.body.apiKey.includes('****') ? req.body.apiKey : cur.apiKey;
  const result = await testAgentConnection({
    activeProvider: req.body?.activeProvider ?? cur.activeProvider,
    baseUrl: req.body?.baseUrl ?? cur.baseUrl,
    apiKey: rawKey,
    model: req.body?.model ?? cur.model,
  });
  res.json(result);
});

app.post('/api/agent/chat', async (req, res) => {
  try {
    const { message = '', canvasSummary, attachedNodes = [] } = req.body ?? {};
    const result = await runAgentChat(String(message), canvasSummary, attachedNodes);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Agent 执行失败' });
  }
});

// 5. Muse Account Pool (max 5) + Model Providers + Render Tasks
app.get('/api/muse/accounts', (_req, res) => {
  res.json(listMuseAccountsSafe());
});

app.post('/api/muse/accounts', (req, res) => {
  try {
    const acc = addMuseAccount(req.body ?? {});
    res.status(201).json(acc);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '添加账号失败' });
  }
});

app.patch('/api/muse/accounts/:id', (req, res) => {
  const existing = sqlite.prepare('SELECT * FROM muse_accounts WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '账号不存在' });
  const { name, status, health, authMode, secret, baseUrl, proxyUrl, note, quotaRemaining, quotaTotal } = req.body ?? {};
  if (name !== undefined) sqlite.prepare('UPDATE muse_accounts SET name = ? WHERE id = ?').run(name, req.params.id);
  if (status !== undefined) sqlite.prepare('UPDATE muse_accounts SET status = ? WHERE id = ?').run(status, req.params.id);
  if (health !== undefined) sqlite.prepare('UPDATE muse_accounts SET health = ? WHERE id = ?').run(health, req.params.id);
  if (authMode !== undefined) sqlite.prepare('UPDATE muse_accounts SET auth_mode = ? WHERE id = ?').run(authMode, req.params.id);
  if (baseUrl !== undefined) sqlite.prepare('UPDATE muse_accounts SET base_url = ? WHERE id = ?').run(baseUrl, req.params.id);
  if (proxyUrl !== undefined) sqlite.prepare('UPDATE muse_accounts SET proxy_url = ? WHERE id = ?').run(proxyUrl, req.params.id);
  if (note !== undefined) sqlite.prepare('UPDATE muse_accounts SET note = ? WHERE id = ?').run(note, req.params.id);
  if (quotaRemaining !== undefined) sqlite.prepare('UPDATE muse_accounts SET quota_remaining = ? WHERE id = ?').run(quotaRemaining, req.params.id);
  if (quotaTotal !== undefined) sqlite.prepare('UPDATE muse_accounts SET quota_total = ? WHERE id = ?').run(quotaTotal, req.params.id);
  if (typeof secret === 'string' && secret.trim() && !secret.includes('****')) {
    sqlite.prepare("UPDATE muse_accounts SET encrypted_secret = ?, status = 'active', health = 'healthy' WHERE id = ?").run(encryptSecret(secret.trim()), req.params.id);
  }
  res.json(listMuseAccountsSafe().find((a) => a.id === req.params.id));
});

app.get('/api/huohu/status', async (_req, res) => {
  res.json(await getHuohuBridgeStatus());
});

app.get('/api/huohu/accounts', async (_req, res) => {
  try {
    res.json({ ok: true, accounts: await listHuohuAccounts() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '读取火狐多账户失败' });
  }
});

app.post('/api/huohu/sync', async (_req, res) => {
  try {
    res.json({ ok: true, ...(await syncHuohuAccountsToPool()) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '同步火狐多账户失败' });
  }
});

app.delete('/api/muse/accounts/:id', (req, res) => {
  sqlite.prepare('DELETE FROM muse_accounts WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/providers', (_req, res) => {
  const rows = sqlite.prepare('SELECT * FROM model_providers ORDER BY capability ASC, is_default DESC').all() as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      ...r,
      encrypted_api_key: undefined,
      api_key_masked: r.encrypted_api_key ? maskSecret(decryptSecret(String(r.encrypted_api_key))) : '',
    }))
  );
});

app.patch('/api/providers/:id', (req, res) => {
  const existing = sqlite.prepare('SELECT * FROM model_providers WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '接口配置不存在' });
  const { base_url, model_name, apiKey, status, is_default } = req.body ?? {};
  const now = new Date().toISOString();
  if (base_url !== undefined) sqlite.prepare('UPDATE model_providers SET base_url = ?, updated_at = ? WHERE id = ?').run(base_url, now, req.params.id);
  if (model_name !== undefined) sqlite.prepare('UPDATE model_providers SET model_name = ?, updated_at = ? WHERE id = ?').run(model_name, now, req.params.id);
  if (status !== undefined) sqlite.prepare('UPDATE model_providers SET status = ?, updated_at = ? WHERE id = ?').run(status, now, req.params.id);
  if (is_default !== undefined) sqlite.prepare('UPDATE model_providers SET is_default = ?, updated_at = ? WHERE id = ?').run(is_default ? 1 : 0, now, req.params.id);
  if (typeof apiKey === 'string' && apiKey.trim() && !apiKey.includes('****')) {
    sqlite
      .prepare("UPDATE model_providers SET encrypted_api_key = ?, status = 'ready', updated_at = ? WHERE id = ?")
      .run(encryptSecret(apiKey.trim()), now, req.params.id);
  }
  res.json({ ok: true });
});

app.get('/api/tasks', (_req, res) => {
  const renderTasks = sqlite.prepare('SELECT * FROM render_tasks ORDER BY created_at DESC LIMIT 100').all();
  const batchJobs = sqlite
    .prepare('SELECT bj.*, vp.name as project_name FROM batch_jobs bj LEFT JOIN video_projects vp ON bj.project_id = vp.id ORDER BY bj.created_at DESC LIMIT 50')
    .all();
  res.json({ renderTasks, batchJobs });
});

app.get('/api/tasks/:id/logs', (req, res) => {
  res.json(sqlite.prepare('SELECT * FROM task_logs WHERE task_id = ? ORDER BY id ASC').all(req.params.id));
});

app.post('/api/tasks/generate', async (req, res) => {
  const {
    sourceModule = 'canvas',
    projectId,
    nodeId,
    kind = 'video',
    prompt = '',
    aspectRatio = '9:16',
    resolution = '720p',
    duration = 5,
    accountId,
    referenceImageUrl,
  } = req.body ?? {};
  const taskId = `rtask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT INTO render_tasks (id, source_module, project_id, node_id, kind, provider, account_id, prompt, params_json, status, progress, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'muse', ?, ?, ?, 'running', 20, ?, ?)`
    )
    .run(taskId, sourceModule, projectId ?? null, nodeId ?? null, kind, accountId ?? null, prompt, JSON.stringify({ aspectRatio, resolution, duration }), now, now);

  try {
    const out = await executeGenerationTask({ taskId, kind, prompt, aspectRatio, resolution, duration, accountId, referenceImageUrl });
    sqlite
      .prepare("UPDATE render_tasks SET status = 'done', progress = 100, result_url = ?, result_asset_id = ?, account_id = ?, updated_at = ? WHERE id = ?")
      .run(out.resultUrl, out.assetId, out.accountId ?? null, new Date().toISOString(), taskId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '生成失败';
    sqlite.prepare("UPDATE render_tasks SET status = 'error', progress = 0, error_message = ?, updated_at = ? WHERE id = ?").run(msg, new Date().toISOString(), taskId);
    logTask(taskId, 'error', msg);
  }
  res.json(sqlite.prepare('SELECT * FROM render_tasks WHERE id = ?').get(taskId));
});

// 6. AI Video Factory: Projects, Texts (Excel/CSV/DOCX/TXT/JSON), Audios, Videos, Smart Match, Batch Jobs
app.get('/api/factory/projects', (_req, res) => {
  const rows = sqlite.prepare('SELECT * FROM video_projects ORDER BY updated_at DESC').all() as Array<Record<string, unknown>>;
  const enriched = rows.map((p) => {
    const pid = String(p.id);
    const textCount = (sqlite.prepare('SELECT COUNT(*) as c FROM text_documents WHERE project_id = ?').get(pid) as { c: number }).c;
    const jobCount = (sqlite.prepare('SELECT COUNT(*) as c FROM batch_jobs WHERE project_id = ?').get(pid) as { c: number }).c;
    return { ...p, textCount, jobCount };
  });
  res.json(enriched);
});

app.post('/api/factory/projects', (req, res) => {
  const now = new Date().toISOString();
  const id = `vproj-${Date.now()}`;
  sqlite
    .prepare('INSERT INTO video_projects (id, name, description, category, output_config_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(
      id,
      req.body?.name || '新建视频生产项目',
      req.body?.description || '',
      req.body?.category || '通用短视频',
      JSON.stringify(req.body?.outputConfig || { resolution: '1080p', aspectRatio: '9:16', fps: 30, bitrate: '4000k' }),
      now,
      now
    );
  res.status(201).json(sqlite.prepare('SELECT * FROM video_projects WHERE id = ?').get(id));
});

app.post('/api/factory/projects/:id/duplicate', (req, res) => {
  const src = sqlite.prepare('SELECT * FROM video_projects WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!src) return res.status(404).json({ error: '项目不存在' });
  const now = new Date().toISOString();
  const newId = `vproj-${Date.now()}`;
  sqlite
    .prepare('INSERT INTO video_projects (id, name, description, category, template_json, output_config_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(newId, `${String(src.name)} (副本)`, String(src.description || ''), String(src.category || ''), String(src.template_json || '{}'), String(src.output_config_json || '{}'), now, now);
  res.status(201).json(sqlite.prepare('SELECT * FROM video_projects WHERE id = ?').get(newId));
});

app.patch('/api/factory/projects/:id', (req, res) => {
  const now = new Date().toISOString();
  if (req.body?.outputConfig) {
    sqlite.prepare('UPDATE video_projects SET output_config_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(req.body.outputConfig), now, req.params.id);
  }
  if (req.body?.template) {
    sqlite.prepare('UPDATE video_projects SET template_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(req.body.template), now, req.params.id);
  }
  res.json(sqlite.prepare('SELECT * FROM video_projects WHERE id = ?').get(req.params.id));
});

app.delete('/api/factory/projects/:id', (req, res) => {
  sqlite.prepare('DELETE FROM video_projects WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// Texts & Excel/CSV/TXT/JSON/DOCX import
app.get('/api/factory/projects/:id/texts', (req, res) => {
  res.json(sqlite.prepare('SELECT * FROM text_documents WHERE project_id = ? ORDER BY sort_order ASC, created_at ASC').all(req.params.id));
});

app.post('/api/factory/projects/:id/texts/import-file', docUpload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: '未收到文件' });
    const ext = path.extname(req.file.originalname).toLowerCase();
    const rows: Array<Record<string, string>> = [];

    if (ext === '.xlsx' || ext === '.xls' || ext === '.csv') {
      const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      for (const r of jsonRows) {
        const mapped: Record<string, string> = {};
        for (const [k, v] of Object.entries(r)) {
          mapped[k.trim()] = String(v ?? '').trim();
        }
        rows.push(mapped);
      }
    } else if (ext === '.json') {
      const parsed = JSON.parse(req.file.buffer.toString('utf8'));
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of arr) {
        if (typeof item === 'string') rows.push({ body: item });
        else rows.push(item);
      }
    } else if (ext === '.docx') {
      const zip = new AdmZip(req.file.buffer);
      const xmlEntry = zip.getEntry('word/document.xml');
      if (!xmlEntry) throw new Error('无法解析 DOCX 内容');
      const xml = xmlEntry.getData().toString('utf8');
      const paras = xml.split(/<\/w:p>/).map((p) => p.replace(/<[^>]+>/g, '').trim()).filter(Boolean);
      paras.forEach((p, idx) => rows.push({ task_code: String(idx + 1).padStart(3, '0'), body: p }));
    } else {
      // .txt
      const lines = req.file.buffer.toString('utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      lines.forEach((l, idx) => rows.push({ task_code: String(idx + 1).padStart(3, '0'), body: l }));
    }

    res.json({ ok: true, previewRows: rows, headers: rows[0] ? Object.keys(rows[0]) : [] });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '解析文件失败' });
  }
});

app.post('/api/factory/projects/:id/texts/bulk', (req, res) => {
  const { items = [], clearExisting = false } = req.body ?? {};
  if (!Array.isArray(items)) return res.status(400).json({ error: 'items 必须是数组' });
  const now = new Date().toISOString();
  sqlite.exec('BEGIN');
  try {
    if (clearExisting) {
      sqlite.prepare('DELETE FROM text_documents WHERE project_id = ?').run(req.params.id);
    }
    const existingCount = (sqlite.prepare('SELECT COUNT(*) as c FROM text_documents WHERE project_id = ?').get(req.params.id) as { c: number }).c;
    const ins = sqlite.prepare(
      `INSERT INTO text_documents (id, project_id, task_code, title, body, language, voice_name, video_code, subtitle_template_id, bgm_asset_id, remark, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertedIds: string[] = [];
    items.forEach((it: Record<string, string>, idx: number) => {
      const body = String(it.body || it['文案正文'] || it.text || '').trim();
      if (!body) return;
      const id = `td-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      const code = String(it.task_code || it['任务编号'] || String(existingCount + idx + 1).padStart(3, '0'));
      const title = String(it.title || it['文案标题'] || `文案 ${code}`);
      ins.run(
        id,
        req.params.id,
        code,
        title,
        body,
        String(it.language || it['语言'] || 'zh'),
        String(it.voice_name || it['声音'] || ''),
        String(it.video_code || it['视频素材编号'] || ''),
        String(it.subtitle_template_id || it['字幕模板'] || ''),
        String(it.bgm_asset_id || it['背景音乐'] || ''),
        String(it.remark || it['备注'] || ''),
        existingCount + idx,
        now,
        now
      );
      insertedIds.push(id);
    });
    sqlite.exec('COMMIT');
    res.json({ ok: true, insertedCount: insertedIds.length, insertedIds });
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(400).json({ error: err instanceof Error ? err.message : '导入文案失败' });
  }
});

app.patch('/api/factory/texts/:docId', (req, res) => {
  const { task_code, title, body, language, is_starred, script_type, paired_audio_id } = req.body ?? {};
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `UPDATE text_documents SET
        task_code = COALESCE(?, task_code),
        title = COALESCE(?, title),
        body = COALESCE(?, body),
        language = COALESCE(?, language),
        is_starred = COALESCE(?, is_starred),
        script_type = COALESCE(?, script_type),
        paired_audio_id = COALESCE(?, paired_audio_id),
        updated_at = ?
       WHERE id = ?`
    )
    .run(
      task_code ?? null,
      title ?? null,
      body ?? null,
      language ?? null,
      typeof is_starred === 'number' || typeof is_starred === 'boolean' ? (is_starred ? 1 : 0) : null,
      script_type ?? null,
      paired_audio_id ?? null,
      now,
      req.params.docId
    );
  res.json(sqlite.prepare('SELECT * FROM text_documents WHERE id = ?').get(req.params.docId));
});

app.delete('/api/factory/texts/:docId', (req, res) => {
  sqlite.prepare('DELETE FROM text_documents WHERE id = ?').run(req.params.docId);
  res.json({ ok: true });
});

app.post('/api/factory/texts/batch-delete', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? (req.body.ids as string[]).filter((x) => typeof x === 'string') : [];
  const del = sqlite.prepare('DELETE FROM text_documents WHERE id = ?');
  for (const id of ids) del.run(id);
  res.json({ ok: true, deleted: ids.length });
});

// Factory Audio Assets
app.get('/api/factory/projects/:id/audios', (req, res) => {
  const rows = sqlite
    .prepare(
      `SELECT aa.*, al.url, al.size_bytes FROM audio_assets aa JOIN asset_library al ON aa.asset_id = al.id WHERE aa.project_id = ? OR aa.project_id IS NULL ORDER BY aa.created_at DESC`
    )
    .all(req.params.id);
  res.json(rows);
});

app.post('/api/factory/projects/:id/audios/upload', upload.array('files', 100), async (req, res) => {
  try {
    const files = (req.files as Express.Multer.File[]) || [];
    const now = new Date().toISOString();
    const created = [];
    for (const f of files) {
      const originalName = Buffer.from(f.originalname, 'latin1').toString('utf8');
      const reg = await registerAssetFile({
        filePath: f.path,
        name: originalName,
        url: `/media/${f.filename}`,
        kind: 'audio',
        folder: `factory-${req.params.id}`,
        sourceModule: 'factory',
      });
      const waveform = await extractAudioWaveform(reg.asset.file_path, 40);
      const codeMatch = originalName.match(/^(\d{1,5})/);
      const aid = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      sqlite
        .prepare(
          `INSERT INTO audio_assets (id, project_id, asset_id, code, original_name, duration, waveform_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(aid, String(req.params.id), reg.asset.id, codeMatch?.[1] || '', originalName, reg.asset.duration, JSON.stringify(waveform), now);
      created.push({ id: aid, assetId: reg.asset.id, name: originalName, url: reg.asset.url, duration: reg.asset.duration, waveform });
    }
    res.json({ ok: true, items: created });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '音频上传失败' });
  }
});

app.post('/api/factory/audios/:id/process', async (req, res) => {
  try {
    const row = sqlite
      .prepare('SELECT aa.*, al.file_path FROM audio_assets aa JOIN asset_library al ON aa.asset_id = al.id WHERE aa.id = ?')
      .get(req.params.id) as { id: string; project_id: string; original_name: string; file_path: string } | undefined;
    if (!row) return res.status(404).json({ error: '音频不存在' });
    const outName = `proc-aud-${Date.now()}.mp3`;
    const url = await processAudioFile({
      inputPath: row.file_path,
      outputFilename: outName,
      trimStart: req.body?.trimStart,
      trimEnd: req.body?.trimEnd,
      volumeDb: req.body?.volumeDb,
      fadeInSec: req.body?.fadeInSec,
      fadeOutSec: req.body?.fadeOutSec,
      denoise: Boolean(req.body?.denoise),
    });
    const outPath = resolveMediaFile(url);
    const reg = await registerAssetFile({
      filePath: outPath,
      name: `处理-${row.original_name}`,
      url,
      kind: 'audio',
      folder: `factory-${row.project_id}`,
      sourceModule: 'factory',
    });
    res.json({ ok: true, url: reg.asset.url, assetId: reg.asset.id, duration: reg.asset.duration });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '音频处理失败' });
  }
});

// Factory Video Assets (supports multi-file and ZIP!)
app.get('/api/factory/projects/:id/videos', (req, res) => {
  const rows = sqlite
    .prepare(
      `SELECT va.*, al.url, al.thumbnail_url, al.size_bytes FROM video_assets va JOIN asset_library al ON va.asset_id = al.id WHERE va.project_id = ? OR va.project_id IS NULL ORDER BY va.created_at DESC`
    )
    .all(req.params.id);
  res.json(rows);
});

app.post('/api/factory/projects/:id/videos/upload', upload.array('files', 100), async (req, res) => {
  try {
    const files = (req.files as Express.Multer.File[]) || [];
    const category = String(req.body?.category || '其他');
    const now = new Date().toISOString();
    const created: Array<Record<string, unknown>> = [];

    const ingestVideoFile = async (filePath: string, originalName: string, url: string) => {
      const reg = await registerAssetFile({
        filePath,
        name: originalName,
        url,
        kind: 'video',
        folder: `factory-${req.params.id}`,
        sourceModule: 'factory',
        tags: [category],
      });
      const meta = JSON.parse(reg.asset.metadata_json || '{}');
      const codeMatch = originalName.match(/^(\d{1,5})/);
      const vid = `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      sqlite
        .prepare(
          `INSERT INTO video_assets (id, project_id, asset_id, code, original_name, category, duration, width, height, aspect_ratio, fps, has_audio, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          vid,
          String(req.params.id),
          reg.asset.id,
          codeMatch?.[1] || '',
          originalName,
          category,
          reg.asset.duration,
          reg.asset.width ?? 0,
          reg.asset.height ?? 0,
          meta.aspectRatio || '',
          reg.asset.fps ?? 0,
          reg.asset.has_audio,
          now
        );
      created.push({ id: vid, assetId: reg.asset.id, name: originalName, url: reg.asset.url, thumbnailUrl: reg.asset.thumbnail_url, duration: reg.asset.duration });
    };

    for (const f of files) {
      const originalName = Buffer.from(f.originalname, 'latin1').toString('utf8');
      const ext = path.extname(originalName).toLowerCase();
      if (ext === '.zip') {
        const zip = new AdmZip(f.path);
        const entries = zip.getEntries();
        if (entries.length > 200) throw new Error('ZIP 包内文件数量超过 200 上限');
        let totalUncompressed = 0;
        for (const entry of entries) {
          if (entry.isDirectory) continue;
          const entrySize = entry.header.size;
          if (entrySize < 0 || entrySize > 250 * 1024 * 1024) {
            throw new Error(`ZIP 条目 ${path.basename(entry.entryName)} 大小异常或超过 250MB 限制`);
          }
          totalUncompressed += entrySize;
          if (totalUncompressed > 1024 * 1024 * 1024) {
            throw new Error('ZIP 解压总大小超过 1GB 限制');
          }
          const eExt = path.extname(entry.entryName).toLowerCase();
          if (['.mp4', '.mov', '.mkv', '.avi', '.webm'].includes(eExt)) {
            const outName = `zip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${eExt}`;
            const outPath = path.join(MEDIA_DIR, outName);
            fs.writeFileSync(outPath, entry.getData());
            await ingestVideoFile(outPath, path.basename(entry.entryName), `/media/${outName}`);
          }
        }
        try { fs.unlinkSync(f.path); } catch { /* ignore */ }
      } else {
        await ingestVideoFile(f.path, originalName, `/media/${f.filename}`);
      }
    }
    res.json({ ok: true, items: created });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '视频上传失败' });
  }
});

app.delete('/api/factory/videos/:vidId', (req, res) => {
  sqlite.prepare('DELETE FROM video_assets WHERE id = ?').run(req.params.vidId);
  res.json({ ok: true });
});

app.post('/api/factory/videos/batch-delete', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? (req.body.ids as string[]).filter((x) => typeof x === 'string') : [];
  const del = sqlite.prepare('DELETE FROM video_assets WHERE id = ?');
  for (const id of ids) del.run(id);
  res.json({ ok: true, deleted: ids.length });
});

app.post('/api/factory/projects/:id/videos/import-url', async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || '').trim();
    if (!rawUrl) return res.status(400).json({ error: '请输入视频链接' });
    let parsed: URL;
    try {
      parsed = await assertPublicUrlWithDns(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : '链接格式无效或受限' });
    }

    let downloadUrl = parsed.toString();
    let displayName = path.basename(parsed.pathname) || `link-video-${Date.now()}.mp4`;

    // Google Drive share link -> direct download URL (handles large-file confirm bypass)
    const gdMatch = downloadUrl.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?.*id=)([A-Za-z0-9_-]{10,})/i);
    if (gdMatch) {
      const fileId = gdMatch[1];
      downloadUrl = `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`;
      displayName = `GDrive-${fileId.slice(0, 10)}.mp4`;
    }

    // Dropbox share link -> force raw download
    if (/dropbox\.com/i.test(parsed.hostname)) {
      const u = new URL(downloadUrl);
      u.searchParams.set('dl', '1');
      downloadUrl = u.toString();
    }

    // Pexels video page -> resolve redirect from /download/video/<id>/ (supports /zh-cn/video/ etc.)
    const pexelsPageMatch = downloadUrl.match(/pexels\.com\/(?:[a-z-]+\/)?video\/(?:[a-z0-9-]*-)?(\d+)/i);
    if (pexelsPageMatch && !downloadUrl.includes('.mp4')) {
      const pid = pexelsPageMatch[1];
      const probeResp = await fetch(`https://www.pexels.com/download/video/${pid}/`, {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(15000),
      });
      const loc = probeResp.headers.get('location');
      if (loc && /^https?:\/\//i.test(loc)) {
        await assertPublicUrlWithDns(loc);
        downloadUrl = loc;
        displayName = `Pexels-${pid}.mp4`;
      } else {
        return res.status(400).json({ error: '未能解析该 Pexels 视频链接，请确认视频公开或粘贴直达 MP4 链接' });
      }
    }

    let { response: resp } = await fetchSafeExternal(downloadUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      maxBytes: 500 * 1024 * 1024,
      timeoutMs: 60000,
    });
    if (!resp.ok) {
      return res.status(400).json({ error: `拉取视频失败 (HTTP ${resp.status})，请确认链接公开可访问` });
    }
    let ctype = (resp.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('text/html') && gdMatch) {
      const htmlText = await resp.text();
      const actionMatch = htmlText.match(/action="(https:\/\/drive\.usercontent\.google\.com\/download[^"]*)"/i);
      const confirmMatch = htmlText.match(/name="confirm"\s+value="([^"]+)"/i);
      const uuidMatch = htmlText.match(/name="uuid"\s+value="([^"]+)"/i);
      if (actionMatch || confirmMatch) {
        const retryUrl = new URL(actionMatch ? actionMatch[1].replace(/&amp;/g, '&') : `https://drive.usercontent.google.com/download?id=${gdMatch[1]}&export=download`);
        retryUrl.searchParams.set('id', gdMatch[1]);
        retryUrl.searchParams.set('export', 'download');
        retryUrl.searchParams.set('confirm', confirmMatch?.[1] || 't');
        if (uuidMatch?.[1]) retryUrl.searchParams.set('uuid', uuidMatch[1]);
        const retryRes = await fetchSafeExternal(retryUrl.toString(), {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          maxBytes: 500 * 1024 * 1024,
          timeoutMs: 60000,
        });
        resp = retryRes.response;
        ctype = (resp.headers.get('content-type') || '').toLowerCase();
      }
      if (ctype.includes('text/html')) {
        return res.status(400).json({ error: 'Google Drive 链接未设为「知道链接的任何人可查看」或已被限流，请确认权限后重试' });
      }
    } else if (ctype.includes('text/html')) {
      return res.status(400).json({ error: '该链接返回的是网页而不是视频文件，请粘贴视频直链或 Pexels / Google Drive 公开分享链接' });
    }

    const extMatch = displayName.match(/\.(mp4|mov|webm|mkv|avi)$/i);
    const ext = extMatch ? extMatch[0].toLowerCase() : '.mp4';
    if (!displayName.toLowerCase().endsWith(ext)) displayName += ext;
    const outName = `url-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${ext}`;
    const rawOutPath = path.join(MEDIA_DIR, outName);
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length < 1024) {
      return res.status(400).json({ error: '下载的文件过小或不是有效视频' });
    }
    fs.writeFileSync(rawOutPath, buf);
    const outPath = await ensureBrowserCompatibleMp4(rawOutPath);
    const finalOutName = path.basename(outPath);

    const reg = await registerAssetFile({
      filePath: outPath,
      name: displayName,
      url: `/media/${finalOutName}`,
      kind: 'video',
      folder: `factory-${req.params.id}`,
      sourceModule: 'factory-url',
      tags: ['链接导入'],
    });
    const meta = JSON.parse(reg.asset.metadata_json || '{}');
    const vid = `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO video_assets (id, project_id, asset_id, code, original_name, category, duration, width, height, aspect_ratio, fps, has_audio, source_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        vid,
        String(req.params.id),
        reg.asset.id,
        '',
        displayName,
        '其他',
        reg.asset.duration,
        reg.asset.width ?? 0,
        reg.asset.height ?? 0,
        meta.aspectRatio || '',
        reg.asset.fps ?? 0,
        reg.asset.has_audio,
        rawUrl,
        now
      );

    res.json({
      ok: true,
      item: {
        id: vid,
        asset_id: reg.asset.id,
        original_name: displayName,
        url: reg.asset.url,
        thumbnail_url: reg.asset.thumbnail_url,
        duration: reg.asset.duration,
        width: reg.asset.width ?? 0,
        height: reg.asset.height ?? 0,
        source_url: rawUrl,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '链接导入视频失败' });
  }
});

// Smart Matching & Reviews
app.post('/api/factory/projects/:id/match', (req, res) => {
  const results = runSmartMatching(req.params.id);
  res.json({ ok: true, count: results.length, results });
});

app.get('/api/factory/projects/:id/matches', (req, res) => {
  const rows = sqlite
    .prepare(
      `SELECT mm.*, td.task_code, td.title as doc_title, td.body as doc_body,
              aa.original_name as audio_name, al_a.url as audio_url,
              va.original_name as video_name, al_v.url as video_url, al_v.thumbnail_url as video_thumb
       FROM media_matches mm
       JOIN text_documents td ON mm.text_doc_id = td.id
       LEFT JOIN audio_assets aa ON mm.audio_asset_id = aa.id
       LEFT JOIN asset_library al_a ON aa.asset_id = al_a.id
       LEFT JOIN video_assets va ON mm.video_asset_id = va.id
       LEFT JOIN asset_library al_v ON va.asset_id = al_v.id
       WHERE mm.project_id = ?
       ORDER BY td.sort_order ASC`
    )
    .all(req.params.id);
  res.json(rows);
});

app.patch('/api/factory/matches/:matchId', (req, res) => {
  const existing = sqlite.prepare('SELECT * FROM media_matches WHERE id = ?').get(req.params.matchId) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: '匹配记录不存在' });
  const { audio_asset_id, video_asset_id, locked, status } = req.body ?? {};
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `UPDATE media_matches
       SET audio_asset_id = COALESCE(?, audio_asset_id),
           video_asset_id = COALESCE(?, video_asset_id),
           locked = COALESCE(?, locked),
           status = COALESCE(?, status),
           updated_at = ?
       WHERE id = ?`
    )
    .run(
      audio_asset_id !== undefined ? audio_asset_id : null,
      video_asset_id !== undefined ? video_asset_id : null,
      locked !== undefined ? (locked ? 1 : 0) : null,
      status ?? (locked ? 'confirmed' : null),
      now,
      req.params.matchId
    );
  sqlite
    .prepare('INSERT INTO match_reviews (id, match_id, action, previous_json, next_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(`rev-${Date.now()}`, req.params.matchId, locked ? 'confirm_lock' : 'manual_edit', JSON.stringify(existing), JSON.stringify(req.body ?? {}), now);
  res.json(sqlite.prepare('SELECT * FROM media_matches WHERE id = ?').get(req.params.matchId));
});

// Voice Profiles & TTS
app.get('/api/voice/system-voices', async (_req, res) => {
  const voices = await listWindowsSapiVoices();
  res.json({ voices });
});

app.get('/api/voice/profiles', (_req, res) => {
  res.json(
    sqlite
      .prepare(
        `SELECT vp.*, al.url as reference_url FROM voice_profiles vp LEFT JOIN asset_library al ON vp.reference_asset_id = al.id ORDER BY vp.created_at DESC`
      )
      .all()
  );
});

app.post('/api/voice/profiles', upload.single('sample'), async (req, res) => {
  try {
    const { name, language = 'zh-CN', timbre_desc = '', provider = 'local-clone', model_source = 'GPT-SoVITS / CosyVoice', authorized } = req.body ?? {};
    if (authorized !== 'true' && authorized !== true) {
      return res.status(400).json({ error: '创建声音克隆档案必须勾选声音授权确认' });
    }
    let refAssetId: string | null = null;
    if (req.file) {
      const reg = await registerAssetFile({
        filePath: req.file.path,
        name: Buffer.from(req.file.originalname, 'latin1').toString('utf8'),
        url: `/media/${req.file.filename}`,
        kind: 'audio',
        folder: 'voice-samples',
        sourceModule: 'factory',
        licenseInfo: 'user-authorized-voice',
      });
      refAssetId = reg.asset.id;
    }
    const id = `vp-${Date.now()}`;
    sqlite
      .prepare(
        `INSERT INTO voice_profiles (id, name, language, timbre_desc, provider, reference_asset_id, model_source, authorized, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(id, name || '自定义声音档案', language, timbre_desc, provider, refAssetId, model_source, new Date().toISOString());
    res.status(201).json(sqlite.prepare('SELECT * FROM voice_profiles WHERE id = ?').get(id));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '创建声音档案失败' });
  }
});

app.delete('/api/voice/profiles/:id', (req, res) => {
  sqlite.prepare('DELETE FROM voice_profiles WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/voice/synthesize', async (req, res) => {
  try {
    const { text, providerId, voiceName, rate } = req.body ?? {};
    const out = await synthesizeSpeech({ text: String(text || ''), providerId, voiceName, rate: Number(rate ?? 0) });
    res.json({ ok: true, ...out });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '配音合成失败' });
  }
});

// ElevenLabs TTS
app.get('/api/voice/elevenlabs/config', (_req, res) => {
  res.json(getElevenLabsConfig());
});

app.post('/api/voice/elevenlabs/config', (req, res) => {
  const cfg = saveElevenLabsKey(String(req.body?.apiKey || ''));
  res.json(cfg);
});

app.get('/api/voice/elevenlabs/voices', async (_req, res) => {
  try {
    const voices = await listElevenLabsVoices();
    res.json({ voices });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '获取 ElevenLabs 音色失败' });
  }
});

app.get('/api/voice/elevenlabs/shared-voices', async (req, res) => {
  try {
    const q = String(req.query?.q || '');
    const voices = await searchElevenLabsSharedVoices(q, 30);
    res.json({ voices });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '搜索共享音色库失败' });
  }
});

app.post('/api/voice/elevenlabs/tts', async (req, res) => {
  try {
    const { text, voiceId, publicOwnerId, voiceName, modelId, projectId, textDocId } = req.body ?? {};
    const out = await synthesizeElevenLabsSpeech({
      text: String(text || ''),
      voiceId: String(voiceId || ''),
      publicOwnerId: publicOwnerId ? String(publicOwnerId) : undefined,
      voiceName: voiceName ? String(voiceName) : undefined,
      modelId: modelId ? String(modelId) : undefined,
      projectId: projectId ? String(projectId) : undefined,
      textDocId: textDocId ? String(textDocId) : undefined,
    });
    res.json({ ok: true, ...out });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'ElevenLabs 配音失败' });
  }
});

// Origin 1:1 Subtitle Renderer Bundle & Advent/R2 Asset Proxy
app.use('/advent', async (req, res) => {
  try {
    const rel = req.path.replace(/^\/+/, '');
    const { buffer, contentType } = await proxyCloudAdventAsset(rel, 'advent');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Advent 资源不存在' });
  }
});

app.use('/r2', async (req, res) => {
  try {
    const rel = req.path.replace(/^\/+/, '');
    const { buffer, contentType } = await proxyCloudAdventAsset(rel, 'r2');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'R2 资源不存在' });
  }
});

app.get('/api/subtitle-cloud/origin-bundle', async (_req, res) => {
  try {
    const bundle = await getOriginBundle();
    res.json(bundle);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : '获取原站渲染内核失败' });
  }
});

// Remote Subtitle & Effect Cloud + Local Templates
app.get('/api/subtitle-cloud/config', (_req, res) => {
  res.json(getSavedCloudConfig());
});

app.post('/api/subtitle-cloud/connect', async (req, res) => {
  try {
    const cfg = await connectSubtitleCloud(String(req.body?.url || ''), Boolean(req.body?.append));
    res.json(cfg);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '连接资源库失败' });
  }
});

app.post('/api/subtitle-cloud/remove', (req, res) => {
  const cfg = removeSubtitleCloudUrl(String(req.body?.url || ''));
  res.json(cfg);
});

app.post('/api/subtitle-cloud/toggle', (req, res) => {
  const cfg = toggleSubtitleCloudUrl(String(req.body?.url || ''), Boolean(req.body?.enabled));
  res.json(cfg);
});

app.post('/api/subtitle-cloud/sync', async (_req, res) => {
  try {
    const cfg = await syncAllSubtitleClouds();
    res.json(cfg);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : '同步资源库失败' });
  }
});

app.post('/api/subtitle-cloud/disconnect', (_req, res) => {
  disconnectSubtitleCloud();
  res.json({ ok: true });
});

app.get('/api/subtitle-cloud/catalog', async (req, res) => {
  try {
    const { cat, sort, q, offset, limit, priority } = req.query as Record<string, string>;
    const data = await fetchCloudCatalog({
      cat,
      sort,
      q,
      offset: offset ? Number(offset) : 0,
      limit: limit ? Number(limit) : 24,
      priority: priority || undefined,
    });
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : '无法连接远程字幕特效库' });
  }
});

app.get('/api/subtitle-cloud/item/:code', async (req, res) => {
  try {
    res.json(await fetchCloudItem(req.params.code));
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : '获取远程条目失败' });
  }
});

app.get('/api/subtitle-cloud/fonts', async (_req, res) => {
  try {
    res.json(await fetchCloudFonts());
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : '获取字体列表失败' });
  }
});

app.get('/api/subtitle-cloud/font-file', async (req, res) => {
  try {
    const filePath = await fetchCloudFontFile(String(req.query.path || ''));
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(filePath);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : '字体不存在' });
  }
});

app.get('/api/subtitle-cloud/plan/:code', async (req, res) => {
  try {
    res.json(await fetchCloudPlan(req.params.code));
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : '获取方案包失败' });
  }
});

app.post('/api/subtitle-cloud/import', async (req, res) => {
  try {
    const item = req.body?.item ?? (req.body?.code ? (await fetchCloudItem(req.body.code)).item : null);
    if (!item) return res.status(400).json({ error: '缺少远程条目数据或编号' });
    const imported = await importCloudItemToLocal(item);
    res.json({ ok: true, ...imported });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '导入远程资源失败' });
  }
});

app.get('/api/factory/subtitle-templates', (_req, res) => {
  res.json(sqlite.prepare('SELECT * FROM subtitle_templates ORDER BY favorite DESC, created_at DESC').all());
});

app.get('/api/factory/effect-templates', (_req, res) => {
  res.json(
    sqlite
      .prepare(
        `SELECT et.*, al.url as asset_url FROM effect_templates et LEFT JOIN asset_library al ON et.asset_id = al.id ORDER BY et.favorite DESC, et.created_at DESC`
      )
      .all()
  );
});

// Batch Jobs & Queue Control
app.get('/api/factory/projects/:id/batch-jobs', (req, res) => {
  res.json(sqlite.prepare('SELECT * FROM batch_jobs WHERE project_id = ? ORDER BY created_at DESC').all(req.params.id));
});

app.post('/api/factory/projects/:id/batch-jobs', (req, res) => {
  const { name, concurrency = 2, subtitleTemplateId, effectTemplateIds = [], ttsVoiceName, bgmAssetId, watermarkText, autoStart = false } = req.body ?? {};
  const docs = sqlite.prepare('SELECT * FROM text_documents WHERE project_id = ? ORDER BY sort_order ASC').all(req.params.id) as Array<{
    id: string;
    task_code: string;
    title: string;
    body: string;
    subtitle_template_id: string;
    bgm_asset_id: string;
  }>;
  if (docs.length === 0) return res.status(400).json({ error: '该项目暂无文案，请先导入文案' });

  const matches = sqlite.prepare('SELECT * FROM media_matches WHERE project_id = ?').all(req.params.id) as Array<{
    text_doc_id: string;
    audio_asset_id: string | null;
    video_asset_id: string | null;
  }>;
  const matchMap = new Map(matches.map((m) => [m.text_doc_id, m]));

  const jobId = `job-${Date.now()}`;
  const now = new Date().toISOString();
  const tplJson = JSON.stringify({ subtitleTemplateId, effectTemplateIds, ttsVoiceName, bgmAssetId, watermarkText });

  sqlite.exec('BEGIN');
  try {
    sqlite
      .prepare(
        `INSERT INTO batch_jobs (id, project_id, name, concurrency, status, total_items, completed_items, failed_items, template_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`
      )
      .run(jobId, req.params.id, name || `批量生产 ${new Date().toLocaleTimeString('zh-CN')}`, Math.max(1, Math.min(10, Number(concurrency))), autoStart ? 'running' : 'queued', docs.length, tplJson, now, now);

    const insItem = sqlite.prepare(
      `INSERT INTO batch_job_items (id, job_id, text_doc_id, task_code, title, script_text, audio_asset_id, video_asset_id, subtitle_template_id, effect_template_ids_json, tts_voice_id, bgm_asset_id, status, progress, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?)`
    );

    docs.forEach((doc, idx) => {
      const m = matchMap.get(doc.id);
      insItem.run(
        `bi-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        jobId,
        doc.id,
        doc.task_code,
        doc.title,
        doc.body,
        m?.audio_asset_id ?? null,
        m?.video_asset_id ?? null,
        doc.subtitle_template_id || subtitleTemplateId || null,
        JSON.stringify(effectTemplateIds),
        ttsVoiceName || null,
        doc.bgm_asset_id || bgmAssetId || null,
        now,
        now
      );
    });
    sqlite.exec('COMMIT');
  } catch (err) {
    sqlite.exec('ROLLBACK');
    return res.status(400).json({ error: err instanceof Error ? err.message : '创建批量任务失败' });
  }

  if (autoStart) triggerBatchJobRunner(jobId);
  res.status(201).json(sqlite.prepare('SELECT * FROM batch_jobs WHERE id = ?').get(jobId));
});

app.get('/api/factory/batch-jobs/:jobId', (req, res) => {
  const job = sqlite.prepare('SELECT * FROM batch_jobs WHERE id = ?').get(req.params.jobId);
  if (!job) return res.status(404).json({ error: '批量任务不存在' });
  const items = sqlite
    .prepare(
      `SELECT bi.*, aa.original_name as audio_name, va.original_name as video_name
       FROM batch_job_items bi
       LEFT JOIN audio_assets aa ON bi.audio_asset_id = aa.id
       LEFT JOIN video_assets va ON bi.video_asset_id = va.id
       WHERE bi.job_id = ? ORDER BY bi.created_at ASC`
    )
    .all(req.params.jobId);
  res.json({ job, items });
});

app.post('/api/factory/batch-jobs/:jobId/action', (req, res) => {
  const { action } = req.body ?? {};
  const now = new Date().toISOString();
  if (action === 'start' || action === 'resume') {
    sqlite.prepare("UPDATE batch_jobs SET status = 'running', updated_at = ? WHERE id = ?").run(now, req.params.jobId);
    sqlite.prepare("UPDATE batch_job_items SET status = 'queued', updated_at = ? WHERE job_id = ? AND status = 'paused'").run(now, req.params.jobId);
    triggerBatchJobRunner(req.params.jobId);
  } else if (action === 'pause') {
    sqlite.prepare("UPDATE batch_jobs SET status = 'paused', updated_at = ? WHERE id = ?").run(now, req.params.jobId);
  } else if (action === 'cancel') {
    sqlite.prepare("UPDATE batch_jobs SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, req.params.jobId);
    sqlite.prepare("UPDATE batch_job_items SET status = 'cancelled', updated_at = ? WHERE job_id = ? AND status IN ('queued','paused')").run(now, req.params.jobId);
  } else if (action === 'retry_failed') {
    sqlite.prepare("UPDATE batch_job_items SET status = 'queued', progress = 0, error_message = NULL, updated_at = ? WHERE job_id = ? AND status = 'failed'").run(now, req.params.jobId);
    sqlite.prepare("UPDATE batch_jobs SET status = 'running', updated_at = ? WHERE id = ?").run(now, req.params.jobId);
    triggerBatchJobRunner(req.params.jobId);
  }
  res.json(sqlite.prepare('SELECT * FROM batch_jobs WHERE id = ?').get(req.params.jobId));
});

app.post('/api/factory/batch-jobs/:jobId/items/:itemId/action', (req, res) => {
  const { action, video_asset_id, audio_asset_id, script_text } = req.body ?? {};
  const now = new Date().toISOString();
  if (action === 'retry') {
    sqlite.prepare("UPDATE batch_job_items SET status = 'queued', progress = 0, error_message = NULL, updated_at = ? WHERE id = ?").run(now, req.params.itemId);
    sqlite.prepare("UPDATE batch_jobs SET status = 'running', updated_at = ? WHERE id = ?").run(now, req.params.jobId);
    triggerBatchJobRunner(req.params.jobId);
  } else if (action === 'pause') {
    sqlite.prepare("UPDATE batch_job_items SET status = 'paused', updated_at = ? WHERE id = ?").run(now, req.params.itemId);
  } else if (action === 'cancel') {
    sqlite.prepare("UPDATE batch_job_items SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, req.params.itemId);
  } else if (action === 'update') {
    sqlite
      .prepare('UPDATE batch_job_items SET video_asset_id = COALESCE(?, video_asset_id), audio_asset_id = COALESCE(?, audio_asset_id), script_text = COALESCE(?, script_text), updated_at = ? WHERE id = ?')
      .run(video_asset_id ?? null, audio_asset_id ?? null, script_text ?? null, now, req.params.itemId);
  }
  res.json(sqlite.prepare('SELECT * FROM batch_job_items WHERE id = ?').get(req.params.itemId));
});

app.post('/api/factory/batch-jobs/:jobId/export-zip', (req, res) => {
  const items = sqlite
    .prepare("SELECT task_code, title, output_url FROM batch_job_items WHERE job_id = ? AND status = 'done' AND output_url IS NOT NULL")
    .all(req.params.jobId) as Array<{ task_code: string; title: string; output_url: string }>;
  if (items.length === 0) return res.status(400).json({ error: '暂无已完成的可导出成片' });

  const zip = new AdmZip();
  for (const it of items) {
    const filePath = resolveMediaFile(it.output_url);
    if (fs.existsSync(filePath)) {
      zip.addLocalFile(filePath, '', `${it.task_code}_${(it.title || 'video').replace(/[\\/:*?"<>|]/g, '_')}.mp4`);
    }
  }
  const zipName = `batch-export-${req.params.jobId}-${Date.now()}.zip`;
  const zipPath = path.join(EXPORT_DIR, zipName);
  zip.writeZip(zipPath);
  res.json({ ok: true, count: items.length, url: `/exports/${zipName}`, filename: zipName });
});

app.post('/api/factory/compose-edition', async (req, res) => {
  try {
    const {
      projectId = 'vproj-default',
      editionName = '第1版',
      videoUrl,
      audioUrl,
      bgmUrl,
      scriptText = '',
      subtitleStyle = {},
      subtitlePos = { x: 50, y: 68, scale: 100 },
      subtitleCuesPngs = [],
      overlayAboveSubtitle = false,
      outputFilename,
      overlayUrls = [],
      borderOverlay,
      animationOverlay,
      animationOverlays = [],
      videoAdjust,
      videoLayout,
      videoCrop,
      watermark,
      transparentWebm = false,
      resolution = '1080p',
      aspectRatio = '9:16',
    } = req.body ?? {};
    if (!transparentWebm && !videoUrl) return res.status(400).json({ error: '请先为该版本选择或导入视频素材' });

    const videoPath = videoUrl ? resolveMediaFile(String(videoUrl)) : undefined;
    const audioPath = audioUrl ? resolveMediaFile(String(audioUrl)) : undefined;
    const bgmPath = bgmUrl ? resolveMediaFile(String(bgmUrl)) : undefined;
    const probe = audioPath ? await probeMedia(audioPath) : videoPath ? await probeMedia(videoPath) : { duration: 6 };
    const cues = String(scriptText).trim() ? buildSubtitleCuesFromText(String(scriptText), probe.duration || 6) : [];
    const overlays: Array<{
      filePath: string;
      opacity: number;
      scale: number;
      scaleRelativeToWidth?: boolean;
      x?: number;
      y?: number;
      motion?: {
        kind: 'none' | 'from-left' | 'from-right' | 'from-top' | 'from-bottom' | 'fade' | 'zoom' | 'drop-bounce' | 'path';
        durationSec?: number;
        delaySec?: number;
        points?: Array<{ dx: number; dy: number }>;
      };
    }> = (Array.isArray(overlayUrls) ? overlayUrls : [])
      .filter((u): u is string => typeof u === 'string' && u.startsWith('/media/'))
      .map((u) => ({ filePath: resolveMediaFile(u), opacity: 0.92, scale: 1 }));

    if (borderOverlay && typeof borderOverlay.url === 'string' && borderOverlay.url.startsWith('/media/')) {
      overlays.push({
        filePath: resolveMediaFile(borderOverlay.url),
        opacity: 0.92,
        x: Math.max(0.05, Math.min(0.95, Number(borderOverlay.x ?? 50) / 100)),
        y: Math.max(0.05, Math.min(0.95, Number(borderOverlay.y ?? 50) / 100)),
        scale: Math.max(0.3, Math.min(1.8, Number(borderOverlay.scale ?? 100) / 100)),
      });
    }

    const animList = Array.isArray(animationOverlays) && animationOverlays.length > 0
      ? animationOverlays
      : animationOverlay
      ? [animationOverlay]
      : [];

    for (const anim of animList.slice(0, 20)) {
      if (anim && typeof anim.url === 'string' && anim.url.startsWith('/media/')) {
        const ax = Math.max(0.05, Math.min(0.95, Number(anim.x ?? 50) / 100));
        const ay = Math.max(0.05, Math.min(0.95, Number(anim.y ?? 34) / 100));
        const ascale = Math.max(0.08, Math.min(2.5, 0.46 * (Number(anim.scale ?? 100) / 100)));
        overlays.push({
          filePath: resolveMediaFile(anim.url),
          opacity: 1,
          x: ax,
          y: ay,
          scale: ascale,
          scaleRelativeToWidth: true,
          motion: anim.motion,
        });
      }
    }

    const subtitleOverlayCues: Array<{ filePath: string; durationSec: number }> = [];
    const subTmpFiles: string[] = [];
    if (Array.isArray(subtitleCuesPngs) && subtitleCuesPngs.length > 0) {
      for (let ci = 0; ci < subtitleCuesPngs.length; ci++) {
        const item = subtitleCuesPngs[ci] as { dataUrl?: string; durationSec?: number };
        if (typeof item?.dataUrl === 'string' && item.dataUrl.startsWith('data:image/png;base64,')) {
          const buf = Buffer.from(item.dataUrl.slice('data:image/png;base64,'.length), 'base64');
          const tmpPng = path.join(MEDIA_DIR, `.tmp-subcue-${Date.now()}-${ci}.png`);
          fs.writeFileSync(tmpPng, buf);
          subTmpFiles.push(tmpPng);
          subtitleOverlayCues.push({
            filePath: tmpPng,
            durationSec: Math.max(0.2, Number(item.durationSec || 3)),
          });
        }
      }
    }

    const ext = transparentWebm ? 'webm' : 'mp4';
    const rawTitle = String(outputFilename || editionName || 'export').replace(/[\\/:*?"<>|\r\n]+/g, '_').trim().slice(0, 80) || 'export';
    const outName = `edition-${Date.now()}-${Math.random().toString(36).slice(2, 5)}.${ext}`;
    const outPath = path.join(MEDIA_DIR, outName);
    try {
      await composeFactoryVideo({
        videoPath,
        audioPath,
        bgmPath,
        bgmVolume: 0.22,
        subtitles: cues,
        subtitleStyle: {
          ...subtitleStyle,
          posXPercent: Number(subtitlePos?.x ?? 50),
          posYPercent: Number(subtitlePos?.y ?? 68),
          scalePercent: Number(subtitlePos?.scale ?? 100),
        },
        subtitleOverlayCues: subtitleOverlayCues.length > 0 ? subtitleOverlayCues : undefined,
        overlayAboveSubtitle: Boolean(overlayAboveSubtitle),
        overlays,
        videoAdjust,
        videoLayout,
        videoCrop,
        watermark,
        transparentWebm: Boolean(transparentWebm),
        resolution,
        aspectRatio,
        outputPath: outPath,
      });
    } finally {
      for (const f of subTmpFiles) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {
          // ignore
        }
      }
    }

    const reg = await registerAssetFile({
      filePath: outPath,
      name: `${rawTitle}.${ext}`,
      url: `/media/${outName}`,
      kind: 'video',
      folder: `factory-${projectId}`,
      sourceModule: 'factory',
      tags: ['制作框导出', rawTitle, ...(transparentWebm ? ['透明WebM'] : [])],
      deduplicate: false,
    });
    res.json({ ok: true, outputUrl: reg.asset.url, assetId: reg.asset.id, format: ext, filename: `${rawTitle}.${ext}`, savedPath: outPath });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '合成失败' });
  }
});

app.post('/api/factory/save-to-folder', async (req, res) => {
  try {
    const { url, folderPath, filename } = req.body ?? {};
    if (!url || !folderPath) return res.status(400).json({ error: '缺少文件路径或保存目录' });
    const srcPath = resolveMediaFile(String(url));
    if (!fs.existsSync(srcPath)) return res.status(404).json({ error: '源文件不存在' });
    const rawDir = String(folderPath).trim();
    if (!rawDir || rawDir.includes('\0')) return res.status(400).json({ error: '无效的保存目录' });
    const targetDir = path.resolve(rawDir);
    fs.mkdirSync(targetDir, { recursive: true });
    const safeName = String(filename || path.basename(srcPath)).replace(/[\\/:*?"<>|\r\n]+/g, '_').trim() || `export-${Date.now()}.mp4`;
    const parsedName = path.parse(safeName);
    let finalName = safeName;
    let destPath = path.join(targetDir, finalName);
    let suffix = 2;
    while (fs.existsSync(destPath)) {
      finalName = `${parsedName.name}_${suffix}${parsedName.ext}`;
      destPath = path.join(targetDir, finalName);
      suffix++;
    }
    fs.copyFileSync(srcPath, destPath);
    res.json({ ok: true, savedPath: destPath, filename: finalName });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '保存到指定目录失败' });
  }
});

// Speech-activity based audio ↔ script alignment (returns real voice-aligned subtitle cues)
app.post('/api/factory/align-subtitles', async (req, res) => {
  try {
    const { audioUrl, scriptText = '', maxWordsPerScreen = 7 } = req.body ?? {};
    const clean = String(scriptText || '').trim();
    if (!audioUrl || !clean) return res.status(400).json({ error: '缺少音频或文案内容' });
    const audioPath = resolveMediaFile(String(audioUrl));
    if (!fs.existsSync(audioPath)) return res.status(404).json({ error: '音频文件不存在' });
    const probe = await probeMedia(audioPath);
    const totalDur = Math.max(1, probe.duration || 6);
    const speechSegments = await detectAudioSpeechSegments(audioPath, totalDur);

    const maxPer = Math.max(3, Math.min(20, Number(maxWordsPerScreen) || 7));
    const chunks = clean
      .split(/\r?\n+/)
      .flatMap((line) => {
        const words = line.trim().split(/\s+/).filter(Boolean);
        if (words.length <= maxPer) return words.length ? [words.join(' ')] : [];
        const out: string[] = [];
        for (let i = 0; i < words.length; i += maxPer) out.push(words.slice(i, i + maxPer).join(' '));
        return out;
      })
      .filter(Boolean);

    const totalSpeechDur = speechSegments.reduce((acc, s) => acc + Math.max(0.1, s.endSec - s.startSec), 0) || totalDur;
    const totalChars = chunks.reduce((acc, c) => acc + Math.max(4, c.length), 0) || 1;

    const mapSpeechToAudioTime = (speechOffset: number): number => {
      let rem = Math.max(0, Math.min(totalSpeechDur, speechOffset));
      for (const seg of speechSegments) {
        const segLen = Math.max(0.05, seg.endSec - seg.startSec);
        if (rem <= segLen) return seg.startSec + rem;
        rem -= segLen;
      }
      return speechSegments[speechSegments.length - 1]?.endSec ?? totalDur;
    };

    let speechCursor = 0;
    const cues = chunks.map((text) => {
      const share = (Math.max(4, text.length) / totalChars) * totalSpeechDur;
      const startSec = Number(mapSpeechToAudioTime(speechCursor).toFixed(3));
      speechCursor += share;
      const endSec = Number(Math.max(startSec + 0.35, mapSpeechToAudioTime(speechCursor)).toFixed(3));
      return { startSec, endSec, text };
    });

    res.json({ ok: true, duration: totalDur, speechSegmentsCount: speechSegments.length, cues });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '音字对齐失败' });
  }
});

// Batch upload paired audio (.mp3/.wav/...) + subtitle (.srt/.vtt/.txt) files and auto-match by filename
app.post('/api/factory/projects/:id/media-pairs/upload', upload.array('files', 100), async (req, res) => {
  try {
    const projectId = String(req.params.id || '');
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) return res.status(400).json({ error: '请选择音频或字幕文件' });

    const parseSrtOrVtt = (content: string): Array<{ startSec: number; endSec: number; text: string }> => {
      const toSec = (ts: string) => {
        const m = ts.trim().replace(',', '.').match(/(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)/);
        if (!m) return 0;
        return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
      };
      const blocks = content.replace(/^\uFEFF/, '').split(/\r?\n\s*\r?\n/);
      const out: Array<{ startSec: number; endSec: number; text: string }> = [];
      for (const blk of blocks) {
        const lines = blk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const timeIdx = lines.findIndex((l) => l.includes('-->'));
        if (timeIdx === -1) continue;
        const [sRaw, eRaw] = lines[timeIdx].split('-->');
        const text = lines.slice(timeIdx + 1).join('\n').replace(/<[^>]+>/g, '').trim();
        if (!text) continue;
        out.push({ startSec: toSec(sRaw), endSec: Math.max(toSec(sRaw) + 0.3, toSec(eRaw.split(/\s+/)[0])), text });
      }
      return out;
    };

    const normBase = (name: string) => path.parse(name).name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '');
    const audioExts = new Set(['.mp3', '.wav', '.aac', '.m4a', '.ogg']);
    const subExts = new Set(['.srt', '.vtt', '.txt']);

    const audioMap = new Map<string, { id: string; url: string; originalName: string; duration: number }>();
    const subFiles: Array<{ file: Express.Multer.File; originalName: string; ext: string; base: string }> = [];
    const now = new Date().toISOString();
    let audioCount = 0;

    for (const f of files) {
      const originalName = Buffer.from(f.originalname, 'latin1').toString('utf8');
      const ext = path.extname(originalName).toLowerCase();
      if (audioExts.has(ext)) {
        const probe = await probeMedia(f.path);
        const peaks = await extractAudioWaveform(f.path, 40);
        const url = `/media/${f.filename}`;
        const reg = await registerAssetFile({
          filePath: f.path,
          name: originalName,
          url,
          kind: 'audio',
          folder: `factory-${projectId}-audio`,
          sourceModule: 'factory',
          tags: ['批量音字导入'],
        });
        const id = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        sqlite
          .prepare(
            `INSERT INTO audio_assets (id, project_id, asset_id, code, original_name, duration, waveform_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, projectId, reg.asset.id, path.parse(originalName).name, originalName, probe.duration, JSON.stringify(peaks), now);
        audioMap.set(normBase(originalName), { id, url, originalName, duration: probe.duration });
        audioCount++;
      } else if (subExts.has(ext)) {
        subFiles.push({ file: f, originalName, ext, base: normBase(originalName) });
      }
    }

    const pairs: Array<{
      title: string;
      textDocId: string;
      scriptText: string;
      audioId?: string;
      audioUrl?: string;
      audioName?: string;
      srtCues?: Array<{ startSec: number; endSec: number; text: string }>;
    }> = [];

    for (const sf of subFiles) {
      const rawText = fs.readFileSync(sf.file.path, 'utf8');
      try { fs.unlinkSync(sf.file.path); } catch {}
      const cues = sf.ext === '.srt' || sf.ext === '.vtt' ? parseSrtOrVtt(rawText) : [];
      const fullText = cues.length > 0 ? cues.map((c) => c.text).join('\n') : rawText.trim();
      const title = path.parse(sf.originalName).name;
      const docId = `tdoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      sqlite
        .prepare(
          `INSERT INTO text_documents (id, project_id, task_code, title, body, language, voice_name, video_code, subtitle_template_id, bgm_asset_id, remark, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'zh', '', '', '', '', ?, 0, ?, ?)`
        )
        .run(docId, projectId, title, title, fullText, cues.length > 0 ? JSON.stringify(cues) : '', now, now);

      const matchedAudio = audioMap.get(sf.base);
      if (matchedAudio) {
        const matchId = `match-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        sqlite
          .prepare(
            `INSERT INTO media_matches (id, project_id, text_doc_id, audio_asset_id, video_asset_id, match_layer, match_reason, confidence, status, locked, updated_at)
             VALUES (?, ?, ?, ?, NULL, 'layer1_exact_name', ?, 1.0, 'auto_matched', 1, ?)`
          )
          .run(matchId, projectId, docId, matchedAudio.id, `同名音字自动匹配 (${matchedAudio.originalName} ↔ ${sf.originalName})`, now);
      }
      pairs.push({
        title,
        textDocId: docId,
        scriptText: fullText,
        audioId: matchedAudio?.id,
        audioUrl: matchedAudio?.url,
        audioName: matchedAudio?.originalName,
        srtCues: cues.length > 0 ? cues : undefined,
      });
    }

    res.json({ ok: true, audioCount, subtitleCount: subFiles.length, pairedCount: pairs.filter((p) => p.audioId).length, pairs });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '批量音字导入失败' });
  }
});

// 7. Direct FFmpeg Export (Canvas Merge / Tail Frame / Dubbing)
app.post('/api/export/merge', async (req, res) => {
  try {
    const { clips = [], aspectRatio = '16:9' } = req.body ?? {};
    if (!Array.isArray(clips) || clips.length === 0) return res.status(400).json({ error: '请至少连接 1 个视频节点' });
    const size = aspectRatio === '9:16' ? '720x1280' : aspectRatio === '1:1' ? '720x720' : '1280x720';
    const resolved = (clips as Array<{ url: string; trimStart?: number; trimEnd?: number }>).map((c) => ({
      filePath: resolveMediaFile(c.url),
      trimStart: c.trimStart,
      trimEnd: c.trimEnd,
    }));
    const outputUrl = await mergeVideoClips(resolved, `merge-${Date.now()}.mp4`, size);
    const reg = await registerAssetFile({
      filePath: resolveMediaFile(outputUrl),
      name: `画布合成-${Date.now()}.mp4`,
      url: outputUrl,
      kind: 'video',
      folder: 'canvas-exports',
      sourceModule: 'canvas',
    });
    res.json({ ok: true, outputUrl, assetId: reg.asset.id });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '合成失败' });
  }
});

app.post('/api/export/tail-frame', async (req, res) => {
  try {
    const { videoUrl } = req.body ?? {};
    if (!videoUrl) return res.status(400).json({ error: '缺少 videoUrl' });
    const frameUrl = await extractLastFrame(resolveMediaFile(videoUrl), `tail-${Date.now()}.jpg`);
    res.json({ ok: true, frameUrl });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '尾帧提取失败' });
  }
});

app.post('/api/export/dub', async (req, res) => {
  try {
    const { videoUrl, audioUrl, keepAmbience = true } = req.body ?? {};
    if (!videoUrl || !audioUrl) return res.status(400).json({ error: '缺少视频或音频地址' });
    const outputUrl = await dubVideoAudio(resolveMediaFile(videoUrl), resolveMediaFile(audioUrl), `dub-${Date.now()}.mp4`, Boolean(keepAmbience));
    res.json({ ok: true, outputUrl });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '配音替换失败' });
  }
});

// 8. Prompts, Settings & Backup
app.get('/api/prompts', (_req, res) => {
  res.json(sqlite.prepare('SELECT * FROM prompts ORDER BY favorite DESC, created_at DESC').all());
});

app.post('/api/prompts', (req, res) => {
  const id = `pr-${Date.now()}`;
  sqlite
    .prepare('INSERT INTO prompts (id, title, category, content, tags_json, favorite, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)')
    .run(id, req.body?.title || '新提示词', req.body?.category || '通用', req.body?.content || '', JSON.stringify(req.body?.tags || []), new Date().toISOString());
  res.status(201).json(sqlite.prepare('SELECT * FROM prompts WHERE id = ?').get(id));
});

app.delete('/api/prompts/:id', (req, res) => {
  sqlite.prepare('DELETE FROM prompts WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/system/backup', (_req, res) => {
  const backupFile = backupDatabase();
  res.json({ ok: true, backupFile });
});

app.post('/api/system/open-folder', async (req, res) => {
  try {
    const raw = String(req.body?.filePath || '').trim();
    if (!raw || raw.includes('\0') || raw.includes('"')) return res.status(400).json({ error: '缺少或非法的路径' });
    let resolved: string;
    if (raw.startsWith('/media/')) {
      resolved = resolveMediaFile(raw);
    } else if (raw.startsWith('/exports/')) {
      const clean = raw.replace(/^\/?exports\//, '');
      const baseResolved = path.resolve(EXPORT_DIR);
      resolved = path.resolve(baseResolved, clean);
      const rel = path.relative(baseResolved, resolved);
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('非法的路径访问');
    } else {
      resolved = path.resolve(raw);
    }
    if (resolved.includes('"') || resolved.includes('\0')) return res.status(400).json({ error: '非法路径字符' });
    const { execFile } = await import('node:child_process');
    if (process.platform === 'win32') {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        execFile('explorer.exe', [`/select,"${resolved}"`], { windowsVerbatimArguments: true }, () => {});
      } else {
        const dir = fs.existsSync(resolved) ? resolved : path.dirname(resolved);
        execFile('explorer.exe', [`"${dir}"`], { windowsVerbatimArguments: true }, () => {});
      }
    } else if (process.platform === 'darwin') {
      execFile('open', ['-R', resolved], () => {});
    }
    res.json({ ok: true, path: resolved });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '打开目录失败' });
  }
});

app.post('/api/system/pick-folder', async (_req, res) => {
  try {
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const execFileAsync = promisify(execFile);
    let chosen = '';
    if (process.platform === 'win32') {
      const psScript = [
        'Add-Type -AssemblyName System.Windows.Forms',
        '$f = New-Object System.Windows.Forms.FolderBrowserDialog',
        '$f.Description = "选择视频导出保存文件夹"',
        '$f.ShowNewFolderButton = $true',
        'if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }',
      ].join('; ');
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-STA', '-Command', psScript], { timeout: 60000 });
      chosen = stdout.trim();
    } else if (process.platform === 'darwin') {
      const { stdout } = await execFileAsync('osascript', ['-e', 'POSIX path of (choose folder with prompt "选择视频导出保存文件夹")'], { timeout: 60000 });
      chosen = stdout.trim();
    } else {
      return res.status(400).json({ error: '当前系统请手动输入保存路径' });
    }
    res.json({ ok: true, cancelled: !chosen, folderPath: chosen });
  } catch (err) {
    res.json({ ok: true, cancelled: true, folderPath: '', message: err instanceof Error ? err.message : '' });
  }
});

// Serve built frontend in production
const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/media') || req.path.startsWith('/exports')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Muse AI Studio backend running at http://127.0.0.1:${PORT}`);
});
