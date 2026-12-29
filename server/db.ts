import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = process.env.MUSE_STUDIO_DATA_DIR
  ? path.resolve(process.env.MUSE_STUDIO_DATA_DIR)
  : process.env.MUSEFLOW_DATA_DIR
    ? path.resolve(process.env.MUSEFLOW_DATA_DIR)
    : path.join(ROOT_DIR, 'data');

export const MEDIA_DIR = path.join(DATA_DIR, 'media');
export const CACHE_DIR = path.join(DATA_DIR, 'cache');
export const SUBTITLE_CACHE_DIR = path.join(CACHE_DIR, 'subtitle-cloud');
export const EXPORT_DIR = path.join(DATA_DIR, 'exports');
export const BACKUP_DIR = path.join(DATA_DIR, 'backups');
export const DB_PATH = path.join(DATA_DIR, 'muse_studio.db');

for (const dir of [DATA_DIR, MEDIA_DIR, CACHE_DIR, SUBTITLE_CACHE_DIR, EXPORT_DIR, BACKUP_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

export const sqlite = new DatabaseSync(DB_PATH);
sqlite.exec('PRAGMA journal_mode = WAL;');
sqlite.exec('PRAGMA foreign_keys = ON;');
sqlite.exec('PRAGMA busy_timeout = 5000;');

const MIGRATIONS: Array<{ version: number; name: string; sql: string }> = [
  {
    version: 1,
    name: 'initial_muse_ai_studio_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS canvas_projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        viewport_json TEXT DEFAULT '{"x":0,"y":0,"zoom":1}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS canvas_nodes (
        id TEXT PRIMARY KEY,
        canvas_id TEXT NOT NULL REFERENCES canvas_projects(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        position_x REAL NOT NULL DEFAULT 0,
        position_y REAL NOT NULL DEFAULT 0,
        width REAL,
        height REAL,
        parent_id TEXT,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_canvas_nodes_canvas ON canvas_nodes(canvas_id);

      CREATE TABLE IF NOT EXISTS canvas_edges (
        id TEXT PRIMARY KEY,
        canvas_id TEXT NOT NULL REFERENCES canvas_projects(id) ON DELETE CASCADE,
        source TEXT NOT NULL,
        target TEXT NOT NULL,
        source_handle TEXT,
        target_handle TEXT,
        animated INTEGER DEFAULT 0,
        data_json TEXT DEFAULT '{}'
      );
      CREATE INDEX IF NOT EXISTS idx_canvas_edges_canvas ON canvas_edges(canvas_id);

      CREATE TABLE IF NOT EXISTS canvas_versions (
        id TEXT PRIMARY KEY,
        canvas_id TEXT NOT NULL REFERENCES canvas_projects(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_canvas_versions_canvas ON canvas_versions(canvas_id);

      CREATE TABLE IF NOT EXISTS asset_library (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL, -- image | video | audio | subtitle | font | border | particle | animation | prompt | template
        folder TEXT NOT NULL DEFAULT 'default',
        file_path TEXT NOT NULL,
        url TEXT NOT NULL,
        thumbnail_url TEXT,
        sha256 TEXT,
        size_bytes INTEGER DEFAULT 0,
        mime_type TEXT,
        duration REAL DEFAULT 0,
        width INTEGER,
        height INTEGER,
        fps REAL,
        has_audio INTEGER DEFAULT 0,
        tags_json TEXT DEFAULT '[]',
        source_module TEXT DEFAULT 'upload', -- canvas | factory | subtitle-cloud | upload | ai-gen
        source_ref TEXT,
        license_info TEXT,
        favorite INTEGER DEFAULT 0,
        metadata_json TEXT DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_asset_sha256 ON asset_library(sha256);
      CREATE INDEX IF NOT EXISTS idx_asset_kind ON asset_library(kind);

      CREATE TABLE IF NOT EXISTS video_projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        category TEXT DEFAULT 'general',
        template_json TEXT DEFAULT '{}',
        output_config_json TEXT DEFAULT '{"resolution":"1080p","aspectRatio":"9:16","fps":30,"bitrate":"4500k"}',
        status TEXT DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS text_documents (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
        task_code TEXT NOT NULL,
        title TEXT DEFAULT '',
        body TEXT NOT NULL,
        language TEXT DEFAULT 'zh',
        voice_name TEXT DEFAULT '',
        video_code TEXT DEFAULT '',
        subtitle_template_id TEXT DEFAULT '',
        bgm_asset_id TEXT DEFAULT '',
        remark TEXT DEFAULT '',
        sort_order INTEGER DEFAULT 0,
        metadata_json TEXT DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_text_docs_proj ON text_documents(project_id);

      CREATE TABLE IF NOT EXISTS audio_assets (
        id TEXT PRIMARY KEY,
        project_id TEXT REFERENCES video_projects(id) ON DELETE SET NULL,
        asset_id TEXT NOT NULL REFERENCES asset_library(id) ON DELETE CASCADE,
        code TEXT DEFAULT '',
        original_name TEXT NOT NULL,
        duration REAL DEFAULT 0,
        volume_db REAL DEFAULT 0,
        transcript TEXT DEFAULT '',
        waveform_json TEXT DEFAULT '[]',
        language TEXT DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS video_assets (
        id TEXT PRIMARY KEY,
        project_id TEXT REFERENCES video_projects(id) ON DELETE SET NULL,
        asset_id TEXT NOT NULL REFERENCES asset_library(id) ON DELETE CASCADE,
        code TEXT DEFAULT '',
        original_name TEXT NOT NULL,
        category TEXT DEFAULT '其他',
        duration REAL DEFAULT 0,
        width INTEGER DEFAULT 0,
        height INTEGER DEFAULT 0,
        aspect_ratio TEXT DEFAULT '',
        fps REAL DEFAULT 0,
        has_audio INTEGER DEFAULT 0,
        ai_tags_json TEXT DEFAULT '[]',
        ai_summary TEXT DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS media_matches (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
        text_doc_id TEXT NOT NULL REFERENCES text_documents(id) ON DELETE CASCADE,
        audio_asset_id TEXT REFERENCES audio_assets(id) ON DELETE SET NULL,
        video_asset_id TEXT REFERENCES video_assets(id) ON DELETE SET NULL,
        match_layer TEXT NOT NULL DEFAULT 'none',
        match_reason TEXT DEFAULT '',
        confidence REAL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending_review', -- auto_matched | pending_review | missing_audio | missing_video | conflict | failed | confirmed
        locked INTEGER DEFAULT 0,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_matches_proj ON media_matches(project_id);

      CREATE TABLE IF NOT EXISTS match_reviews (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL REFERENCES media_matches(id) ON DELETE CASCADE,
        action TEXT NOT NULL, -- confirm | replace_audio | replace_video | lock | unlock
        previous_json TEXT DEFAULT '{}',
        next_json TEXT DEFAULT '{}',
        note TEXT DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS voice_profiles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'zh-CN',
        timbre_desc TEXT DEFAULT '',
        provider TEXT NOT NULL DEFAULT 'local-sapi', -- local-sapi | edge-tts | openai-tts | local-clone | custom-http
        reference_asset_id TEXT REFERENCES asset_library(id) ON DELETE SET NULL,
        model_source TEXT DEFAULT '',
        authorized INTEGER NOT NULL DEFAULT 0,
        config_json TEXT DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS subtitle_templates (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE,
        name TEXT NOT NULL,
        category TEXT DEFAULT '普通字幕',
        source TEXT DEFAULT 'local', -- local | tl-subtitle-cloud
        style_json TEXT NOT NULL,
        font_family TEXT DEFAULT 'Arial',
        remote_url TEXT,
        cached_path TEXT,
        favorite INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS effect_templates (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE,
        name TEXT NOT NULL,
        category TEXT DEFAULT '动态边框',
        source TEXT DEFAULT 'local', -- local | tl-subtitle-cloud
        asset_id TEXT REFERENCES asset_library(id) ON DELETE SET NULL,
        config_json TEXT NOT NULL DEFAULT '{}',
        remote_url TEXT,
        preview_url TEXT,
        cached_path TEXT,
        favorite INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS muse_accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'muse', -- muse | openai | custom
        auth_mode TEXT NOT NULL DEFAULT 'session-token', -- oauth | session-token | api-key
        status TEXT NOT NULL DEFAULT 'needs-login', -- active | exhausted | disabled | needs-login | error
        health TEXT NOT NULL DEFAULT 'unknown', -- healthy | degraded | offline | unknown
        quota_remaining INTEGER, -- NULL means unknown (never fake!)
        quota_total INTEGER,
        encrypted_secret TEXT DEFAULT '',
        base_url TEXT DEFAULT '',
        proxy_url TEXT DEFAULT '',
        last_used_at TEXT,
        last_checked_at TEXT,
        note TEXT DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS model_providers (
        id TEXT PRIMARY KEY,
        capability TEXT NOT NULL, -- image | video | text | tts | asr | voice_clone | vision
        name TEXT NOT NULL,
        provider_type TEXT NOT NULL,
        base_url TEXT DEFAULT '',
        model_name TEXT DEFAULT '',
        encrypted_api_key TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'unconfigured', -- ready | unconfigured | error
        config_json TEXT DEFAULT '{}',
        is_default INTEGER DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS batch_jobs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        concurrency INTEGER NOT NULL DEFAULT 2,
        status TEXT NOT NULL DEFAULT 'queued', -- queued | running | paused | completed | failed | cancelled
        total_items INTEGER DEFAULT 0,
        completed_items INTEGER DEFAULT 0,
        failed_items INTEGER DEFAULT 0,
        template_json TEXT DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS batch_job_items (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL REFERENCES batch_jobs(id) ON DELETE CASCADE,
        text_doc_id TEXT REFERENCES text_documents(id) ON DELETE SET NULL,
        task_code TEXT NOT NULL,
        title TEXT DEFAULT '',
        script_text TEXT NOT NULL,
        audio_asset_id TEXT,
        video_asset_id TEXT,
        subtitle_template_id TEXT,
        effect_template_ids_json TEXT DEFAULT '[]',
        tts_voice_id TEXT,
        bgm_asset_id TEXT,
        status TEXT NOT NULL DEFAULT 'queued', -- queued | processing | waiting_review | composing | done | failed | cancelled | paused
        progress INTEGER DEFAULT 0,
        output_asset_id TEXT,
        output_url TEXT,
        error_message TEXT,
        retry_count INTEGER DEFAULT 0,
        checkpoint_json TEXT DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_batch_items_job ON batch_job_items(job_id);

      CREATE TABLE IF NOT EXISTS render_tasks (
        id TEXT PRIMARY KEY,
        source_module TEXT NOT NULL, -- canvas | factory | studio
        project_id TEXT,
        node_id TEXT,
        kind TEXT NOT NULL, -- image | video | tts | asr | compose | tail-frame | subtitle-cloud
        provider TEXT NOT NULL,
        account_id TEXT,
        prompt TEXT DEFAULT '',
        params_json TEXT DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'queued', -- queued | running | done | error | paused | cancelled
        progress INTEGER DEFAULT 0,
        result_url TEXT,
        result_asset_id TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS render_results (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL REFERENCES render_tasks(id) ON DELETE CASCADE,
        asset_id TEXT REFERENCES asset_library(id) ON DELETE SET NULL,
        url TEXT NOT NULL,
        metadata_json TEXT DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS task_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT NOT NULL,
        level TEXT NOT NULL DEFAULT 'info', -- info | warn | error
        message TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_task_logs_task ON task_logs(task_id);

      CREATE TABLE IF NOT EXISTS export_records (
        id TEXT PRIMARY KEY,
        source_module TEXT NOT NULL,
        project_id TEXT,
        job_id TEXT,
        file_name TEXT NOT NULL,
        file_path TEXT NOT NULL,
        url TEXT NOT NULL,
        size_bytes INTEGER DEFAULT 0,
        format TEXT DEFAULT 'mp4',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS prompts (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        content TEXT NOT NULL,
        tags_json TEXT DEFAULT '[]',
        favorite INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS skills (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL,
        enabled INTEGER DEFAULT 1,
        builtin INTEGER DEFAULT 0,
        prompt_template TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: 'factory_studio_enhancements',
    sql: `
      ALTER TABLE text_documents ADD COLUMN is_starred INTEGER DEFAULT 0;
      ALTER TABLE text_documents ADD COLUMN script_type TEXT DEFAULT 'short';
      ALTER TABLE text_documents ADD COLUMN paired_audio_id TEXT DEFAULT '';
      ALTER TABLE video_assets ADD COLUMN source_url TEXT DEFAULT '';
    `,
  },
];

function runMigrations() {
  sqlite.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);`);
  const applied = new Set<number>(
    (sqlite.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map((r) => r.version)
  );
  for (const mig of MIGRATIONS) {
    if (!applied.has(mig.version)) {
      sqlite.exec('BEGIN');
      try {
        sqlite.exec(mig.sql);
        sqlite.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
          mig.version,
          mig.name,
          new Date().toISOString()
        );
        sqlite.exec('COMMIT');
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    }
  }
}

runMigrations();

// Recover interrupted tasks on startup so queue is checkpoint-safe
const nowBoot = new Date().toISOString();
sqlite.prepare(`UPDATE batch_job_items SET status = 'queued', updated_at = ? WHERE status IN ('processing', 'composing')`).run(nowBoot);
sqlite.prepare(`UPDATE batch_jobs SET status = 'paused', updated_at = ? WHERE status = 'running'`).run(nowBoot);
sqlite.prepare(`UPDATE render_tasks SET status = 'error', error_message = '服务重启中断，可点击重试', updated_at = ? WHERE status = 'running'`).run(nowBoot);

// Simple local encryption key derived from machine/app secret (never stores plaintext passwords)
const SECRET_KEY_FILE = path.join(DATA_DIR, '.studio.key');
function getOrCreateSecretKey(): Buffer {
  if (fs.existsSync(SECRET_KEY_FILE)) {
    return Buffer.from(fs.readFileSync(SECRET_KEY_FILE, 'utf8').trim(), 'hex');
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(SECRET_KEY_FILE, key.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  return key;
}
const MASTER_KEY = getOrCreateSecretKey();

export function encryptSecret(plain: string): string {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(cipherText: string): string {
  if (!cipherText || !cipherText.includes(':')) return '';
  try {
    const [ivHex, tagHex, dataHex] = cipherText.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', MASTER_KEY, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecret(secret?: string): string {
  if (!secret) return '';
  if (secret.length <= 8) return '****';
  return `${secret.slice(0, 4)}****${secret.slice(-4)}`;
}

export function backupDatabase(): string {
  const filename = `muse_studio-${Date.now()}.db`;
  const target = path.join(BACKUP_DIR, filename);
  sqlite.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  return filename;
}

export function logTask(taskId: string, level: 'info' | 'warn' | 'error', message: string) {
  sqlite
    .prepare('INSERT INTO task_logs (task_id, level, message, created_at) VALUES (?, ?, ?, ?)')
    .run(taskId, level, message, new Date().toISOString());
}

// Seed default settings, providers, prompts, skills, subtitle templates, and initial canvas/video project if empty
function seedDefaults() {
  const now = new Date().toISOString();

  const providerCount = (sqlite.prepare('SELECT COUNT(*) as c FROM model_providers').get() as { c: number }).c;
  if (providerCount === 0) {
    const defaults = [
      ['prov-img-openai', 'image', 'OpenAI / 兼容生图接口', 'openai-image', 'https://api.openai.com/v1', 'gpt-image-1', 'unconfigured', 1],
      ['prov-vid-custom', 'video', 'Muse / 自定义视频生成接口', 'muse-video', '', 'muse-video-v1', 'unconfigured', 1],
      ['prov-txt-agent', 'text', 'AI Agent 文本大模型 (Claude/Codex/OpenAI)', 'openai-chat', 'https://api.openai.com/v1', 'gpt-4o-mini', 'unconfigured', 1],
      ['prov-tts-local', 'tts', 'Windows 本地 SAPI 免费语音合成', 'local-sapi', 'local://sapi', 'Microsoft Speech', 'ready', 1],
      ['prov-tts-openai', 'tts', 'OpenAI TTS / 兼容配音接口', 'openai-tts', 'https://api.openai.com/v1', 'tts-1', 'unconfigured', 0],
      ['prov-asr-whisper', 'asr', 'Whisper 语音转写接口', 'openai-asr', 'https://api.openai.com/v1', 'whisper-1', 'unconfigured', 1],
      ['prov-clone-local', 'voice_clone', '本地开源声音克隆 (GPT-SoVITS / CosyVoice HTTP)', 'local-clone-http', 'http://127.0.0.1:9880', 'custom-clone', 'unconfigured', 1],
      ['prov-vision-api', 'vision', 'AI 视觉画面识别接口', 'openai-vision', 'https://api.openai.com/v1', 'gpt-4o-mini', 'unconfigured', 1],
    ];
    const stmt = sqlite.prepare(
      `INSERT INTO model_providers (id, capability, name, provider_type, base_url, model_name, status, is_default, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const row of defaults) {
      stmt.run(...(row as SQLInputValue[]), now);
    }
  }

  const subCount = (sqlite.prepare('SELECT COUNT(*) as c FROM subtitle_templates').get() as { c: number }).c;
  if (subCount === 0) {
    const defaultSubs = [
      {
        id: 'sub-local-classic',
        code: 'LOCAL-CLASSIC',
        name: '经典白字黑边字幕',
        category: '普通字幕',
        font_family: 'Microsoft YaHei',
        style: {
          fontsize: 52,
          color: '#FFFFFF',
          outlineColor: '#000000',
          outlineWidth: 3,
          shadow: 2,
          position: 'bottom',
          marginV: 120,
          bgBox: false,
          bgColor: 'rgba(0,0,0,0.55)',
          highlightColor: '#FACC15',
          animation: 'none',
        },
      },
      {
        id: 'sub-local-faith-gold',
        code: 'LOCAL-FAITH-GOLD',
        name: '暖金信仰爆款字幕',
        category: '动态字幕',
        font_family: 'Arial',
        style: {
          fontsize: 58,
          color: '#FEF08A',
          outlineColor: '#451A03',
          outlineWidth: 4,
          shadow: 3,
          position: 'center-bottom',
          marginV: 220,
          bgBox: true,
          bgColor: '#1C1917',
          highlightColor: '#F59E0B',
          animation: 'pop',
        },
      },
      {
        id: 'sub-local-bilingual',
        code: 'LOCAL-BILINGUAL',
        name: '双语高亮卡片字幕',
        category: '双语字幕',
        font_family: 'Microsoft YaHei',
        style: {
          fontsize: 46,
          color: '#F8FAFC',
          outlineColor: '#0F172A',
          outlineWidth: 3,
          shadow: 2,
          position: 'bottom',
          marginV: 140,
          bgBox: true,
          bgColor: '#0F172A',
          highlightColor: '#38BDF8',
          animation: 'karaoke',
        },
      },
    ];
    const stmt = sqlite.prepare(
      `INSERT INTO subtitle_templates (id, code, name, category, source, style_json, font_family, created_at)
       VALUES (?, ?, ?, ?, 'local', ?, ?, ?)`
    );
    for (const s of defaultSubs) {
      stmt.run(s.id, s.code, s.name, s.category, JSON.stringify(s.style), s.font_family, now);
    }
  }

  const promptCount = (sqlite.prepare('SELECT COUNT(*) as c FROM prompts').get() as { c: number }).c;
  if (promptCount === 0) {
    const defaultPrompts = [
      ['pr-1', '电影感产品特写镜头', '商品广告', 'Cinematic macro commercial shot, dramatic rim lighting, shallow depth of field, 8k, smooth slow motion', ['商品', '电影感']],
      ['pr-2', '菲律宾信仰清晨阳光教堂', '信仰短片', 'Warm golden sunrise rays streaming through historic stone church stained glass, peaceful atmospheric dust motes, 9:16 vertical', ['信仰', '教堂']],
      ['pr-3', '10 路电商穿搭裂变模板', '批量裂变', 'Keep exact subject consistency from reference image, studio lighting, 4k smooth fashion runway turn', ['电商', '批量']],
    ];
    const stmt = sqlite.prepare('INSERT INTO prompts (id, title, category, content, tags_json, favorite, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)');
    for (const [id, title, cat, content, tags] of defaultPrompts) {
      stmt.run(String(id), String(title), String(cat), String(content), JSON.stringify(tags), now);
    }
  }

  const canvasCount = (sqlite.prepare('SELECT COUNT(*) as c FROM canvas_projects').get() as { c: number }).c;
  if (canvasCount === 0) {
    const cid = 'canvas-welcome';
    sqlite.prepare('INSERT INTO canvas_projects (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
      cid,
      '示例项目 · 双核心创作流',
      '无限画布创意生成 → 右键发送到 AI 视频工厂',
      now,
      now
    );
    const n1 = 'node-script-1';
    const n2 = 'node-prompt-1';
    const n3 = 'node-video-1';
    const insertNode = sqlite.prepare(
      'INSERT INTO canvas_nodes (id, canvas_id, type, position_x, position_y, data_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    insertNode.run(n1, cid, 'museNode', 80, 120, JSON.stringify({ label: '创意剧本', nodeType: 'script', content: '清晨阳光照进教堂，温暖的光束带来希望与宁静。' }), now);
    insertNode.run(n2, cid, 'museNode', 400, 120, JSON.stringify({ label: '分镜提示词', nodeType: 'prompt', prompt: 'Golden sunrise light rays inside a serene stone cathedral, dust motes floating, 9:16 cinematic, 720p' }), now);
    insertNode.run(n3, cid, 'museNode', 740, 120, JSON.stringify({ label: 'Muse 视频生成', nodeType: 'video', aspectRatio: '9:16', resolution: '720p', duration: 5, status: 'idle' }), now);
    const insertEdge = sqlite.prepare('INSERT INTO canvas_edges (id, canvas_id, source, target, animated) VALUES (?, ?, ?, ?, 1)');
    insertEdge.run('edge-1', cid, n1, n2);
    insertEdge.run('edge-2', cid, n2, n3);
  }

  const vpCount = (sqlite.prepare('SELECT COUNT(*) as c FROM video_projects').get() as { c: number }).c;
  if (vpCount === 0) {
    sqlite.prepare(
      `INSERT INTO video_projects (id, name, description, category, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run('vproj-default', '菲律宾信仰短视频生产项目', '支持批量导入文案/音频/视频、7层智能匹配、远程字幕特效与 FFmpeg 自动合成', '信仰短视频', now, now);
  }
}

seedDefaults();

export function getSetting<T>(key: string, fallback: T): T {
  const row = sqlite.prepare('SELECT value_json FROM users_settings WHERE key = ?').get(key) as { value_json: string } | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}

export function setSetting(key: string, value: unknown) {
  sqlite
    .prepare(
      `INSERT INTO users_settings (key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
    )
    .run(key, JSON.stringify(value), new Date().toISOString());
}
