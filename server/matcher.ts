import { sqlite } from './db.ts';

function extractLeadingCode(str: string): string {
  const m = str.trim().match(/(?:^|[^0-9])(\d{1,5})(?:[^0-9]|$)/);
  return m ? m[1].replace(/^0+/, '') || '0' : '';
}

function normalizeText(s: string): string {
  return s.toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9\u4e00-\u9fa5]+/g, ' ').trim();
}

function tokenize(s: string): string[] {
  return normalizeText(s).split(/\s+/).filter((t) => t.length >= 2);
}

export interface TextDocRow {
  id: string;
  project_id: string;
  task_code: string;
  title: string;
  body: string;
  video_code: string;
  voice_name: string;
}

export interface AudioRow {
  id: string;
  code: string;
  original_name: string;
  duration: number;
  transcript: string;
}

export interface VideoRow {
  id: string;
  code: string;
  original_name: string;
  category: string;
  duration: number;
  ai_tags_json: string;
  ai_summary: string;
}

function normalizeCompact(s: string): string {
  return s.toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '').trim();
}

function bigramDice(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return a.includes(b) || b.includes(a) ? 0.6 : 0;
  const setA = new Set<string>();
  for (let i = 0; i < a.length - 1; i++) setA.add(a.slice(i, i + 2));
  let inter = 0;
  let totalB = 0;
  for (let i = 0; i < b.length - 1; i++) {
    totalB++;
    if (setA.has(b.slice(i, i + 2))) inter++;
  }
  return (2 * inter) / (setA.size + totalB);
}

export function runSmartMatching(projectId: string) {
  const docs = sqlite.prepare('SELECT * FROM text_documents WHERE project_id = ? ORDER BY sort_order ASC, created_at ASC').all(projectId) as unknown as TextDocRow[];
  const audios = sqlite.prepare('SELECT * FROM audio_assets WHERE project_id = ? OR project_id IS NULL ORDER BY created_at ASC').all(projectId) as unknown as AudioRow[];
  const videos = sqlite.prepare('SELECT * FROM video_assets WHERE project_id = ? OR project_id IS NULL ORDER BY created_at ASC').all(projectId) as unknown as VideoRow[];

  const existingMatches = sqlite.prepare('SELECT * FROM media_matches WHERE project_id = ?').all(projectId) as Array<{
    id: string;
    text_doc_id: string;
    audio_asset_id?: string | null;
    locked: number;
  }>;
  const lockedMap = new Map(existingMatches.map((m) => [m.text_doc_id, m]));
  const usedAudioIds = new Set<string>();
  for (const m of existingMatches) {
    if (m.locked === 1 && m.audio_asset_id) usedAudioIds.add(m.audio_asset_id);
  }

  const now = new Date().toISOString();
  const results: Array<{ textDocId: string; status: string; confidence: number; reason: string }> = [];

  // Pass 1: score high-confidence matches (code / filename / fuzzy title / transcript)
  const audioPicks = new Map<string, { row: AudioRow; score: number; layer: string; reason: string }>();
  const unmatchedDocs: TextDocRow[] = [];

  for (const doc of docs) {
    const existing = lockedMap.get(doc.id);
    if (existing?.locked === 1) continue;

    const docCode = extractLeadingCode(doc.task_code || doc.title);
    const docTokens = tokenize(`${doc.title} ${doc.body}`);
    const tNorm = normalizeText(doc.title || doc.task_code);
    const tCompact = normalizeCompact(doc.title || doc.task_code);
    const bodyHeadCompact = normalizeCompact(doc.body.slice(0, 48));

    let bestAudio: { row: AudioRow; score: number; layer: string; reason: string } | null = null;
    for (const a of audios) {
      if (usedAudioIds.has(a.id)) continue;
      const aCode = extractLeadingCode(a.code || a.original_name);
      const aNorm = normalizeText(a.original_name);
      const aCompact = normalizeCompact(a.original_name);

      if (tCompact && aCompact && tCompact === aCompact) {
        bestAudio = { row: a, score: 0.99, layer: 'layer1_exact_name', reason: `同名精确匹配 (${a.original_name})` };
        break;
      }
      if (docCode && aCode && docCode === aCode) {
        const cand = { row: a, score: 0.98, layer: 'layer1_code', reason: `编号匹配 (${doc.task_code || docCode} ↔ ${a.original_name})` };
        if (!bestAudio || cand.score > bestAudio.score) bestAudio = cand;
        continue;
      }
      if (tCompact && aCompact && (aCompact.includes(tCompact) || tCompact.includes(aCompact))) {
        const cand = { row: a, score: 0.88, layer: 'layer2_filename', reason: `文件名包含匹配 (${a.original_name})` };
        if (!bestAudio || cand.score > bestAudio.score) bestAudio = cand;
        continue;
      }
      if (bodyHeadCompact && aCompact && (aCompact.includes(bodyHeadCompact.slice(0, 12)) || bodyHeadCompact.includes(aCompact.slice(0, 12)))) {
        const cand = { row: a, score: 0.82, layer: 'layer2_body_name', reason: `正文首句文件名匹配 (${a.original_name})` };
        if (!bestAudio || cand.score > bestAudio.score) bestAudio = cand;
        continue;
      }
      const dice = Math.max(bigramDice(tCompact, aCompact), bigramDice(bodyHeadCompact, aCompact));
      if (dice >= 0.34) {
        const cand = { row: a, score: Math.min(0.86, 0.52 + dice * 0.4), layer: 'layer2_fuzzy', reason: `模糊名称匹配 (${a.original_name}, ${Math.round(dice * 100)}%)` };
        if (!bestAudio || cand.score > bestAudio.score) bestAudio = cand;
        continue;
      }
      if (a.transcript) {
        const aTokens = new Set(tokenize(a.transcript));
        const overlap = docTokens.filter((t) => aTokens.has(t)).length;
        if (overlap > 0) {
          const score = Math.min(0.84, 0.55 + overlap * 0.08);
          if (!bestAudio || score > bestAudio.score) {
            bestAudio = { row: a, score, layer: 'layer4_transcript', reason: `转写文本关键词匹配 (${overlap}词)` };
          }
        }
      }
    }

    if (bestAudio) {
      audioPicks.set(doc.id, bestAudio);
      usedAudioIds.add(bestAudio.row.id);
    } else {
      unmatchedDocs.push(doc);
    }
  }

  // Pass 2: Ordered 1:1 fallback pairing for remaining organized texts & audios
  const remainingAudios = audios.filter((a) => !usedAudioIds.has(a.id));
  for (let i = 0; i < unmatchedDocs.length && i < remainingAudios.length; i++) {
    const d = unmatchedDocs[i];
    const a = remainingAudios[i];
    audioPicks.set(d.id, {
      row: a,
      score: 0.8,
      layer: 'layer5_order',
      reason: `顺序对齐匹配 (#${i + 1} ↔ ${a.original_name})`,
    });
    usedAudioIds.add(a.id);
  }

  for (const doc of docs) {
    const existing = lockedMap.get(doc.id);
    if (existing?.locked === 1) {
      results.push({ textDocId: doc.id, status: 'confirmed', confidence: 1, reason: '人工已锁定，跳过自动覆盖' });
      continue;
    }

    const docCode = extractLeadingCode(doc.task_code || doc.title);
    const docTokens = tokenize(`${doc.title} ${doc.body}`);
    const estSpeechDur = Math.max(2, doc.body.length / 4.2);
    const bestAudio = audioPicks.get(doc.id) || null;

    // Score videos
    let bestVideo: { row: VideoRow; score: number; layer: string; reason: string } | null = null;
    for (const v of videos) {
      const vCode = extractLeadingCode(v.code || v.original_name);
      const targetVCode = doc.video_code ? extractLeadingCode(doc.video_code) : docCode;
      if (targetVCode && vCode && targetVCode === vCode) {
        bestVideo = { row: v, score: 0.98, layer: 'layer1_code', reason: `视频编号匹配 (${v.original_name})` };
        break;
      }
      const vNorm = normalizeText(v.original_name);
      const tNorm = normalizeText(doc.title || doc.task_code);
      if (tNorm && vNorm && (vNorm.includes(tNorm) || tNorm.includes(vNorm))) {
        const cand = { row: v, score: 0.84, layer: 'layer2_filename', reason: `视频文件名匹配 (${v.original_name})` };
        if (!bestVideo || cand.score > bestVideo.score) bestVideo = cand;
        continue;
      }
      let tags: string[] = [];
      try { tags = JSON.parse(v.ai_tags_json || '[]'); } catch { tags = []; }
      const vTokens = new Set([...tokenize(v.original_name), ...tokenize(v.category), ...tags.map((t) => t.toLowerCase())]);
      const overlap = docTokens.filter((t) => vTokens.has(t)).length;
      if (overlap > 0) {
        let score = Math.min(0.8, 0.5 + overlap * 0.1);
        if (v.duration > 0 && Math.abs(v.duration - estSpeechDur) < 5) score += 0.08;
        if (!bestVideo || score > bestVideo.score) {
          bestVideo = { row: v, score, layer: 'layer3_theme_duration', reason: `主题/关键词匹配 (${overlap}词)` };
        }
      }
    }
    if (!bestVideo && videos.length > 0) {
      const vIdx = docs.indexOf(doc) % videos.length;
      bestVideo = { row: videos[vIdx], score: 0.72, layer: 'layer5_order', reason: `视频顺序轮循 (${videos[vIdx].original_name})` };
    }

    const confidence = bestAudio && bestVideo
      ? Math.round(((bestAudio.score + bestVideo.score) / 2) * 100) / 100
      : Math.round(((bestAudio?.score ?? bestVideo?.score ?? 0) * 0.75) * 100) / 100;

    let status = 'pending_review';
    if (bestAudio && bestVideo && confidence >= 0.75) status = 'auto_matched';
    else if (!bestAudio && !bestVideo) status = 'failed';
    else if (!bestAudio) status = 'missing_audio';
    else if (!bestVideo) status = 'missing_video';

    const reason = [bestAudio?.reason, bestVideo?.reason].filter(Boolean).join('；') || '未找到匹配素材，需人工指定或使用 AI 配音';
    const layer = bestAudio?.layer || bestVideo?.layer || 'none';

    if (existing) {
      sqlite
        .prepare(
          `UPDATE media_matches SET audio_asset_id = ?, video_asset_id = ?, match_layer = ?, match_reason = ?, confidence = ?, status = ?, updated_at = ? WHERE id = ?`
        )
        .run(bestAudio?.row.id ?? null, bestVideo?.row.id ?? null, layer, reason, confidence, status, now, existing.id);
    } else {
      const id = `match-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      sqlite
        .prepare(
          `INSERT INTO media_matches (id, project_id, text_doc_id, audio_asset_id, video_asset_id, match_layer, match_reason, confidence, status, locked, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
        )
        .run(id, projectId, doc.id, bestAudio?.row.id ?? null, bestVideo?.row.id ?? null, layer, reason, confidence, status, now);
    }

    results.push({ textDocId: doc.id, status, confidence, reason });
  }

  return results;
}
