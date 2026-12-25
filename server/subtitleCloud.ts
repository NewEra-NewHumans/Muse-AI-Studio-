import fs from 'node:fs';
import path from 'node:path';
import { registerAssetFile } from './assets.ts';
import { MEDIA_DIR, sqlite, SUBTITLE_CACHE_DIR } from './db.ts';

export const SUBTITLE_CLOUD_BASE = 'https://tl-subtitle-cloud.wheeler2026.workers.dev';
const HEADERS = {
  'User-Agent': 'vn-sub-cli/4.5',
  'Cache-Control': 'no-cache',
};

export interface CloudCatalogItem {
  id: string;
  base_id?: string;
  name: string;
  title?: string;
  category: string;
  kind?: string;
  font_family?: string;
  downloads_total?: number;
  assets?: {
    webm_alpha_url?: string | null;
    poster_url?: string | null;
    json_url?: string | null;
    required_fonts?: Array<{ family: string; file: string; url: string }>;
  };
  style?: Record<string, unknown>;
}

export async function fetchCloudCatalog(params: {
  cat?: string;
  sort?: string;
  q?: string;
  offset?: number;
  limit?: number;
}) {
  const sp = new URLSearchParams();
  if (params.cat && params.cat !== 'all') sp.set('cat', params.cat);
  if (params.sort) sp.set('sort', params.sort);
  if (params.q) sp.set('q', params.q);
  sp.set('offset', String(params.offset ?? 0));
  sp.set('limit', String(params.limit ?? 30));

  const url = `${SUBTITLE_CLOUD_BASE}/api/v1/items?${sp.toString()}`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!resp.ok) {
    throw new Error(`远程字幕特效库访问失败 (HTTP ${resp.status})`);
  }
  return (await resp.json()) as {
    ok: boolean;
    total: number;
    category_counts?: Record<string, number>;
    items: CloudCatalogItem[];
  };
}

export async function fetchCloudItem(code: string) {
  const url = `${SUBTITLE_CLOUD_BASE}/api/v1/items/${encodeURIComponent(code)}`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!resp.ok) {
    throw new Error(`远程条目 ${code} 获取失败 (HTTP ${resp.status})`);
  }
  return (await resp.json()) as { ok: boolean; item: CloudCatalogItem };
}

export async function fetchCloudFonts() {
  const url = `${SUBTITLE_CLOUD_BASE}/api/v1/fonts`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!resp.ok) {
    throw new Error(`远程字体列表获取失败 (HTTP ${resp.status})`);
  }
  return (await resp.json()) as { ok: boolean; count: number; fonts: Record<string, unknown> };
}

export async function fetchCloudPlan(planCode: string) {
  const url = `${SUBTITLE_CLOUD_BASE}/api/v1/plans/${encodeURIComponent(planCode)}`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!resp.ok) {
    throw new Error(`方案包 ${planCode} 获取失败 (HTTP ${resp.status})`);
  }
  return await resp.json();
}

async function downloadToCacheIfNeeded(remoteUrl: string, localFilename: string): Promise<{ filePath: string; cached: boolean }> {
  const safeName = localFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const target = path.join(SUBTITLE_CACHE_DIR, safeName);
  if (fs.existsSync(target) && fs.statSync(target).size > 0) {
    return { filePath: target, cached: true };
  }
  const resp = await fetch(remoteUrl, { headers: HEADERS, signal: AbortSignal.timeout(30000) });
  if (!resp.ok) {
    throw new Error(`下载资源失败: ${remoteUrl} (HTTP ${resp.status})`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  fs.writeFileSync(target, buf);
  return { filePath: target, cached: false };
}

export async function importCloudItemToLocal(item: CloudCatalogItem): Promise<{
  templateType: 'subtitle' | 'effect';
  templateId: string;
  cachedFiles: string[];
}> {
  const now = new Date().toISOString();
  const cachedFiles: string[] = [];

  // Download required fonts if present
  for (const font of item.assets?.required_fonts || []) {
    if (font.url) {
      const dl = await downloadToCacheIfNeeded(font.url, `font-${font.file}`);
      cachedFiles.push(dl.filePath);
      const mediaCopy = path.join(MEDIA_DIR, `font-${font.file.replace(/[^a-zA-Z0-9._-]/g, '_')}`);
      if (!fs.existsSync(mediaCopy)) fs.copyFileSync(dl.filePath, mediaCopy);
      await registerAssetFile({
        filePath: mediaCopy,
        name: font.family || font.file,
        url: `/media/${path.basename(mediaCopy)}`,
        kind: 'font',
        folder: 'subtitle-cloud-fonts',
        sourceModule: 'subtitle-cloud',
        sourceRef: font.url,
        licenseInfo: 'tl-subtitle-cloud',
        tags: ['字体', 'tl-subtitle-cloud'],
      });
    }
  }

  // Download JSON definition if present
  let jsonCachedPath: string | null = null;
  if (item.assets?.json_url) {
    const dl = await downloadToCacheIfNeeded(item.assets.json_url, `${item.id}.json`);
    jsonCachedPath = dl.filePath;
    cachedFiles.push(dl.filePath);
  }

  // Download webm alpha or poster if present (particles / borders / animations)
  let effectAssetId: string | null = null;
  let localPreviewUrl: string | null = item.assets?.poster_url ?? null;
  const mediaRemote = item.assets?.webm_alpha_url || item.assets?.poster_url;
  if (mediaRemote) {
    const ext = mediaRemote.toLowerCase().includes('.webm') ? '.webm' : '.png';
    const dl = await downloadToCacheIfNeeded(mediaRemote, `${item.id}${ext}`);
    cachedFiles.push(dl.filePath);
    const mediaFilename = `cloud-${item.id.replace(/[^a-zA-Z0-9._-]/g, '_')}${ext}`;
    const mediaCopy = path.join(MEDIA_DIR, mediaFilename);
    if (!fs.existsSync(mediaCopy)) fs.copyFileSync(dl.filePath, mediaCopy);
    const kind =
      item.category === '动态边框'
        ? 'border'
        : item.category === '粒子特效'
          ? 'particle'
          : item.category === '动画小元素'
            ? 'animation'
            : ext === '.webm'
              ? 'video'
              : 'image';
    const reg = await registerAssetFile({
      filePath: mediaCopy,
      name: item.name || item.id,
      url: `/media/${mediaFilename}`,
      kind,
      folder: `subtitle-cloud-${item.category}`,
      sourceModule: 'subtitle-cloud',
      sourceRef: mediaRemote,
      licenseInfo: 'tl-subtitle-cloud (read-only)',
      tags: [item.category, item.id, 'tl-subtitle-cloud'],
    });
    effectAssetId = reg.asset.id;
    localPreviewUrl = reg.asset.url;
  }

  const isSubtitle = ['字幕', '覆层', '字幕组合', 'subtitle', 'overlay'].includes(item.category) || item.kind === 'subtitle';
  if (isSubtitle) {
    const styleObj = item.style || {};
    const rawColors = (styleObj.colors as Record<string, unknown>) || {};
    const rawTypo = (styleObj.typography as Record<string, unknown>) || {};
    const normalizedStyle = {
      fontFamily: (rawTypo.font_family as string) || item.font_family || 'Arial',
      fontsize: Number(rawTypo.fontsize_1080p || 64),
      color: (rawColors.text as string) || '#FFFFFF',
      outlineColor: (rawColors.outline as string) || '#000000',
      outlineWidth: Number(rawColors.outline_width_px ?? 4),
      highlightColor: (rawColors.highlight as string) || '#FACC15',
      bgBox: Boolean(rawColors.box_bg),
      bgColor: (rawColors.box_bg as string) || '#000000',
      position: 'bottom',
      raw: styleObj,
    };
    const tid = `sub-cloud-${item.id}`;
    sqlite
      .prepare(
        `INSERT INTO subtitle_templates (id, code, name, category, source, style_json, font_family, remote_url, cached_path, created_at)
         VALUES (?, ?, ?, ?, 'tl-subtitle-cloud', ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET style_json = excluded.style_json, cached_path = excluded.cached_path`
      )
      .run(
        tid,
        item.id,
        item.name || item.id,
        item.category,
        JSON.stringify(normalizedStyle),
        normalizedStyle.fontFamily,
        `${SUBTITLE_CLOUD_BASE}/api/v1/items/${item.id}`,
        jsonCachedPath,
        now
      );
    return { templateType: 'subtitle', templateId: tid, cachedFiles };
  }

  const eid = `eff-cloud-${item.id}`;
  sqlite
    .prepare(
      `INSERT INTO effect_templates (id, code, name, category, source, asset_id, config_json, remote_url, preview_url, cached_path, created_at)
       VALUES (?, ?, ?, ?, 'tl-subtitle-cloud', ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET asset_id = excluded.asset_id, preview_url = excluded.preview_url, cached_path = excluded.cached_path`
    )
    .run(
      eid,
      item.id,
      item.name || item.id,
      item.category,
      effectAssetId,
      JSON.stringify({ opacity: 0.9, scale: 1, itemStyle: item.style || {} }),
      `${SUBTITLE_CLOUD_BASE}/api/v1/items/${item.id}`,
      localPreviewUrl,
      jsonCachedPath,
      now
    );
  return { templateType: 'effect', templateId: eid, cachedFiles };
}
