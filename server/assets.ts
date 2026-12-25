import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MEDIA_DIR, sqlite } from './db.ts';
import { extractThumbnail, probeMedia } from './ffmpeg.ts';

export type AssetKind =
  | 'image'
  | 'video'
  | 'audio'
  | 'subtitle'
  | 'font'
  | 'border'
  | 'particle'
  | 'animation'
  | 'prompt'
  | 'template';

export interface AssetRecord {
  id: string;
  name: string;
  kind: AssetKind;
  folder: string;
  file_path: string;
  url: string;
  thumbnail_url: string | null;
  sha256: string | null;
  size_bytes: number;
  mime_type: string | null;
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
  metadata_json: string;
  created_at: string;
  updated_at: string;
}

export function computeFileSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

export function detectAssetKindFromExt(filename: string): AssetKind {
  const ext = path.extname(filename).toLowerCase();
  if (['.mp4', '.mov', '.mkv', '.avi', '.webm'].includes(ext)) return 'video';
  if (['.mp3', '.wav', '.m4a', '.aac', '.ogg'].includes(ext)) return 'audio';
  if (['.srt', '.vtt', '.ass'].includes(ext)) return 'subtitle';
  if (['.ttf', '.otf', '.woff', '.woff2'].includes(ext)) return 'font';
  return 'image';
}

export async function registerAssetFile(params: {
  filePath: string;
  name: string;
  url: string;
  kind?: AssetKind;
  folder?: string;
  sourceModule?: string;
  sourceRef?: string;
  licenseInfo?: string;
  tags?: string[];
  deduplicate?: boolean;
}): Promise<{ asset: AssetRecord; deduplicated: boolean }> {
  const sha256 = computeFileSha256(params.filePath);
  if (params.deduplicate !== false) {
    const existing = sqlite.prepare('SELECT * FROM asset_library WHERE sha256 = ? LIMIT 1').get(sha256) as AssetRecord | undefined;
    if (existing && fs.existsSync(existing.file_path)) {
      return { asset: existing, deduplicated: true };
    }
  }

  const stat = fs.statSync(params.filePath);
  const kind = params.kind ?? detectAssetKindFromExt(params.name);
  const probe = ['video', 'audio', 'image'].includes(kind) ? await probeMedia(params.filePath) : { duration: 0, hasAudio: false };

  let thumbnailUrl: string | null = kind === 'image' ? params.url : null;
  if (kind === 'video') {
    try {
      const thumbName = `thumb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.jpg`;
      thumbnailUrl = await extractThumbnail(params.filePath, thumbName);
    } catch {
      thumbnailUrl = null;
    }
  }

  const now = new Date().toISOString();
  const id = `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  sqlite
    .prepare(
      `INSERT INTO asset_library (
        id, name, kind, folder, file_path, url, thumbnail_url, sha256, size_bytes,
        duration, width, height, fps, has_audio, tags_json, source_module, source_ref, license_info,
        favorite, metadata_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    )
    .run(
      id,
      params.name,
      kind,
      params.folder || 'default',
      params.filePath,
      params.url,
      thumbnailUrl,
      sha256,
      stat.size,
      probe.duration || 0,
      probe.width ?? null,
      probe.height ?? null,
      probe.fps ?? null,
      probe.hasAudio ? 1 : 0,
      JSON.stringify(params.tags ?? []),
      params.sourceModule || 'upload',
      params.sourceRef ?? null,
      params.licenseInfo ?? null,
      JSON.stringify({ aspectRatio: probe.aspectRatio }),
      now,
      now
    );

  const created = sqlite.prepare('SELECT * FROM asset_library WHERE id = ?').get(id) as unknown as AssetRecord;
  return { asset: created, deduplicated: false };
}

export function listAssets(filters?: {
  kind?: string;
  folder?: string;
  q?: string;
  sourceModule?: string;
  favoriteOnly?: boolean;
}): AssetRecord[] {
  const clauses: string[] = [];
  const args: Array<string | number> = [];
  if (filters?.kind && filters.kind !== 'all') {
    clauses.push('kind = ?');
    args.push(filters.kind);
  }
  if (filters?.folder && filters.folder !== 'all') {
    clauses.push('folder = ?');
    args.push(filters.folder);
  }
  if (filters?.sourceModule && filters.sourceModule !== 'all') {
    clauses.push('source_module = ?');
    args.push(filters.sourceModule);
  }
  if (filters?.favoriteOnly) {
    clauses.push('favorite = 1');
  }
  if (filters?.q) {
    clauses.push('(name LIKE ? OR tags_json LIKE ?)');
    args.push(`%${filters.q}%`, `%${filters.q}%`);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  return sqlite.prepare(`SELECT * FROM asset_library ${where} ORDER BY updated_at DESC`).all(...args) as unknown as AssetRecord[];
}
