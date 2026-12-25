import type { SQLInputValue } from 'node:sqlite';
import path from 'node:path';
import { registerAssetFile } from './assets.ts';
import { EXPORT_DIR, logTask, MEDIA_DIR, sqlite } from './db.ts';
import { buildSubtitleCuesFromText, composeFactoryVideo, probeMedia, type SubtitleStyleConfig } from './ffmpeg.ts';
import { synthesizeSpeech } from './voice.ts';

const activeRunners = new Set<string>();

interface BatchJobRow {
  id: string;
  project_id: string;
  name: string;
  concurrency: number;
  status: string;
  template_json: string;
}

interface BatchItemRow {
  id: string;
  job_id: string;
  task_code: string;
  title: string;
  script_text: string;
  audio_asset_id: string | null;
  video_asset_id: string | null;
  subtitle_template_id: string | null;
  effect_template_ids_json: string;
  tts_voice_id: string | null;
  bgm_asset_id: string | null;
  status: string;
  retry_count: number;
}

function refreshJobStats(jobId: string) {
  const counts = sqlite
    .prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) as done,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
         SUM(CASE WHEN status IN ('queued','processing','composing') THEN 1 ELSE 0 END) as remaining
       FROM batch_job_items WHERE job_id = ?`
    )
    .get(jobId) as { total: number; done: number; failed: number; remaining: number };

  const job = sqlite.prepare('SELECT status FROM batch_jobs WHERE id = ?').get(jobId) as { status: string } | undefined;
  if (!job) return;

  let nextStatus = job.status;
  if (job.status === 'running' && (counts.remaining ?? 0) === 0) {
    nextStatus = (counts.failed ?? 0) > 0 && (counts.done ?? 0) === 0 ? 'failed' : 'completed';
  }

  sqlite
    .prepare('UPDATE batch_jobs SET total_items = ?, completed_items = ?, failed_items = ?, status = ?, updated_at = ? WHERE id = ?')
    .run(counts.total ?? 0, counts.done ?? 0, counts.failed ?? 0, nextStatus, new Date().toISOString(), jobId);
}

async function processSingleBatchItem(job: BatchJobRow, item: BatchItemRow) {
  const now = () => new Date().toISOString();
  const updateItem = (fields: Record<string, SQLInputValue>) => {
    const keys = Object.keys(fields);
    const sets = keys.map((k) => `${k} = ?`).join(', ');
    sqlite.prepare(`UPDATE batch_job_items SET ${sets}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => fields[k]), now(), item.id);
  };

  try {
    updateItem({ status: 'processing', progress: 15, error_message: null });
    logTask(item.id, 'info', `开始处理批量任务项 ${item.task_code}`);

    const proj = sqlite.prepare('SELECT * FROM video_projects WHERE id = ?').get(job.project_id) as { output_config_json: string; template_json: string } | undefined;
    const outputCfg = JSON.parse(proj?.output_config_json || '{}');
    const jobTpl = JSON.parse(job.template_json || '{}');

    // 1. Resolve audio (uploaded audio_asset or TTS)
    let audioPath: string | undefined;
    if (item.audio_asset_id) {
      const aRow = sqlite
        .prepare(
          `SELECT al.file_path FROM audio_assets aa JOIN asset_library al ON aa.asset_id = al.id WHERE aa.id = ? OR al.id = ? LIMIT 1`
        )
        .get(item.audio_asset_id, item.audio_asset_id) as { file_path: string } | undefined;
      if (aRow?.file_path) audioPath = aRow.file_path;
    }

    if (!audioPath && item.script_text.trim()) {
      updateItem({ progress: 30 });
      logTask(item.id, 'info', '未绑定配音文件，正在调用 TTS 自动生成配音...');
      const ttsRes = await synthesizeSpeech({
        text: item.script_text,
        voiceName: item.tts_voice_id || jobTpl.ttsVoiceName || undefined,
      });
      audioPath = ttsRes.filePath;
    }

    // 2. Resolve video or fallback image
    let videoPath: string | undefined;
    let imagePath: string | undefined;
    if (item.video_asset_id) {
      const vRow = sqlite
        .prepare(
          `SELECT al.file_path, al.kind FROM video_assets va JOIN asset_library al ON va.asset_id = al.id WHERE va.id = ? OR al.id = ? LIMIT 1`
        )
        .get(item.video_asset_id, item.video_asset_id) as { file_path: string; kind: string } | undefined;
      if (vRow?.file_path) {
        if (vRow.kind === 'image') imagePath = vRow.file_path;
        else videoPath = vRow.file_path;
      }
    }

    if (!videoPath && !imagePath) {
      throw new Error('缺少视频或图片素材，请先完成素材匹配或上传视频素材');
    }

    // 3. Resolve BGM
    let bgmPath: string | undefined;
    const bgmId = item.bgm_asset_id || jobTpl.bgmAssetId;
    if (bgmId) {
      const bRow = sqlite.prepare('SELECT file_path FROM asset_library WHERE id = ?').get(bgmId) as { file_path: string } | undefined;
      if (bRow?.file_path) bgmPath = bRow.file_path;
    }

    // 4. Resolve subtitle style & cues
    let subtitleStyle: SubtitleStyleConfig = {};
    const subId = item.subtitle_template_id || jobTpl.subtitleTemplateId;
    if (subId) {
      const sRow = sqlite.prepare('SELECT style_json FROM subtitle_templates WHERE id = ? OR code = ? LIMIT 1').get(subId, subId) as { style_json: string } | undefined;
      if (sRow?.style_json) {
        try { subtitleStyle = JSON.parse(sRow.style_json); } catch { /* ignore */ }
      }
    }

    const audioMeta = audioPath ? await probeMedia(audioPath) : null;
    const videoMeta = videoPath ? await probeMedia(videoPath) : null;
    const estDur = audioMeta?.duration || videoMeta?.duration || 6;
    const cues = item.script_text.trim() ? buildSubtitleCuesFromText(item.script_text, estDur) : [];

    // 5. Resolve effect overlays
    const effectIds: string[] = JSON.parse(item.effect_template_ids_json || '[]');
    const overlays: Array<{ filePath: string; opacity?: number; scale?: number }> = [];
    for (const eid of effectIds) {
      const eRow = sqlite
        .prepare(
          `SELECT al.file_path, et.config_json FROM effect_templates et JOIN asset_library al ON et.asset_id = al.id WHERE et.id = ? OR et.code = ? LIMIT 1`
        )
        .get(eid, eid) as { file_path: string; config_json: string } | undefined;
      if (eRow?.file_path) {
        const cfg = JSON.parse(eRow.config_json || '{}');
        overlays.push({ filePath: eRow.file_path, opacity: cfg.opacity ?? 0.9, scale: cfg.scale ?? 1 });
      }
    }

    updateItem({ status: 'composing', progress: 65 });
    const outFilename = `factory-${item.task_code.replace(/[^a-zA-Z0-9_-]/g, '_')}-${Date.now()}.mp4`;
    const outMediaPath = path.join(MEDIA_DIR, outFilename);

    await composeFactoryVideo({
      videoPath,
      imagePath,
      audioPath,
      bgmPath,
      bgmVolume: jobTpl.bgmVolume ?? 0.18,
      subtitles: cues,
      subtitleStyle,
      overlays,
      watermarkText: jobTpl.watermarkText || undefined,
      resolution: outputCfg.resolution || '1080p',
      aspectRatio: outputCfg.aspectRatio || '9:16',
      fps: outputCfg.fps || 30,
      bitrate: outputCfg.bitrate || '4000k',
      outputPath: outMediaPath,
    });

    const reg = await registerAssetFile({
      filePath: outMediaPath,
      name: `${item.task_code}_${item.title || '成片'}.mp4`,
      url: `/media/${outFilename}`,
      kind: 'video',
      folder: `factory-${job.project_id}`,
      sourceModule: 'factory',
      sourceRef: item.id,
      tags: ['视频工厂成片', item.task_code],
      deduplicate: false,
    });

    sqlite
      .prepare(
        `INSERT INTO export_records (id, source_module, project_id, job_id, file_name, file_path, url, size_bytes, format, created_at)
         VALUES (?, 'factory', ?, ?, ?, ?, ?, ?, 'mp4', ?)`
      )
      .run(
        `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        job.project_id,
        job.id,
        outFilename,
        outMediaPath,
        `/media/${outFilename}`,
        reg.asset.size_bytes,
        now()
      );

    updateItem({
      status: 'done',
      progress: 100,
      output_asset_id: reg.asset.id,
      output_url: reg.asset.url,
    });
    logTask(item.id, 'info', `合成成功: ${reg.asset.url}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    updateItem({
      status: 'failed',
      progress: 0,
      error_message: msg,
      retry_count: item.retry_count + 1,
    });
    logTask(item.id, 'error', `合成失败: ${msg}`);
  } finally {
    refreshJobStats(job.id);
  }
}

export async function triggerBatchJobRunner(jobId: string) {
  if (activeRunners.has(jobId)) return;
  activeRunners.add(jobId);

  (async () => {
    try {
      while (true) {
        const job = sqlite.prepare('SELECT * FROM batch_jobs WHERE id = ?').get(jobId) as BatchJobRow | undefined;
        if (!job || job.status !== 'running') break;

        const concurrency = Math.max(1, Math.min(10, job.concurrency || 2));
        const runningCount = (
          sqlite.prepare(`SELECT COUNT(*) as c FROM batch_job_items WHERE job_id = ? AND status IN ('processing', 'composing')`).get(jobId) as {
            c: number;
          }
        ).c;

        const slots = concurrency - runningCount;
        if (slots <= 0) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }

        const nextItems = sqlite
          .prepare(`SELECT * FROM batch_job_items WHERE job_id = ? AND status = 'queued' ORDER BY created_at ASC LIMIT ?`)
          .all(jobId, slots) as unknown as BatchItemRow[];

        if (nextItems.length === 0) {
          if (runningCount === 0) {
            refreshJobStats(jobId);
            break;
          }
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }

        await Promise.all(nextItems.map((it) => processSingleBatchItem(job, it)));
      }
    } finally {
      activeRunners.delete(jobId);
      refreshJobStats(jobId);
    }
  })().catch(() => {
    activeRunners.delete(jobId);
  });
}

export { EXPORT_DIR };
