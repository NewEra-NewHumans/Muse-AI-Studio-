import fs from 'node:fs';
import path from 'node:path';
import { registerAssetFile } from './assets.ts';
import { getSetting, MEDIA_DIR, setSetting, sqlite, SUBTITLE_CACHE_DIR } from './db.ts';
import { assertPublicHostname, assertPublicUrlWithDns } from './security.ts';

const HEADERS = {
  'User-Agent': 'vn-sub-cli/4.5',
  'Cache-Control': 'no-cache',
};

export interface CloudLibraryEntry {
  url: string;
  label: string;
  enabled?: boolean;
  total: number;
  categoryCounts: Record<string, number>;
}

export interface SubtitleCloudConfig {
  url: string;
  urls?: string[];
  libraries?: CloudLibraryEntry[];
  connected: boolean;
  categoryCounts?: Record<string, number>;
  total?: number;
  lastConnectedAt?: string;
}

function deriveLibraryLabel(baseUrl: string): string {
  const h = new URL(baseUrl).hostname.toLowerCase();
  if (h.startsWith('tl-')) return '菲律宾库';
  if (h.startsWith('vn-')) return '越南库';
  if (h.startsWith('mm')) return '缅甸库';
  return h.split('.')[0].slice(0, 12);
}

function normalizeCategoryKey(k: string): string {
  if (k === '自动包装字幕' || k === '字幕组合' || k === '动态字幕') return '字幕';
  if (k === '滚动字幕') return '覆层';
  if (k === '动画元素') return '动画小元素';
  return k;
}

function normalizeCategoryCounts(raw: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw || {})) {
    const nk = normalizeCategoryKey(k);
    out[nk] = (out[nk] || 0) + (Number(v) || 0);
  }
  return out;
}

function mergeLibraryCounts(libs: CloudLibraryEntry[]): { total: number; categoryCounts: Record<string, number> } {
  let total = 0;
  const categoryCounts: Record<string, number> = {};
  for (const lib of libs) {
    if (lib.enabled === false) continue;
    total += lib.total || 0;
    for (const [k, v] of Object.entries(lib.categoryCounts || {})) {
      const nk = normalizeCategoryKey(k);
      categoryCounts[nk] = (categoryCounts[nk] || 0) + (Number(v) || 0);
    }
  }
  return { total, categoryCounts };
}

export function normalizeCloudBaseUrl(rawUrl: string): string {
  let trimmed = rawUrl.trim();
  if (!trimmed) throw new Error('请输入资源库链接');
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('资源库链接格式无效，请输入完整 http/https 地址');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`不支持的协议: ${parsed.protocol}`);
  }
  assertPublicHostname(parsed.hostname);
  return parsed.origin;
}

export function getSavedCloudConfig(): SubtitleCloudConfig {
  const cfg = getSetting<SubtitleCloudConfig>('subtitle_cloud_config', {
    url: '',
    urls: [],
    libraries: [],
    connected: false,
  });
  if (cfg.connected && cfg.url && (!cfg.urls || cfg.urls.length === 0)) {
    cfg.urls = [cfg.url];
    cfg.libraries = [
      {
        url: cfg.url,
        label: deriveLibraryLabel(cfg.url),
        enabled: true,
        total: cfg.total || 0,
        categoryCounts: cfg.categoryCounts || {},
      },
    ];
  } else if (cfg.libraries) {
    cfg.libraries = cfg.libraries.map((l) => ({
      ...l,
      label: !l.label || l.label === '资源库' ? deriveLibraryLabel(l.url) : l.label,
      enabled: l.enabled !== false,
    }));
  }
  return cfg;
}

function requireCloudBaseUrl(): string {
  const cfg = getSavedCloudConfig();
  if (!cfg.connected || !cfg.url) {
    throw new Error('尚未连接资源库，请先粘贴资源库链接并点击「连接」');
  }
  return cfg.url;
}

function requireCloudBaseUrls(): string[] {
  const cfg = getSavedCloudConfig();
  if (!cfg.connected) {
    throw new Error('尚未连接资源库，请先粘贴资源库链接并点击「连接」');
  }
  if (cfg.libraries && cfg.libraries.length > 0) {
    return cfg.libraries.filter((l) => l.enabled !== false).map((l) => l.url).filter(Boolean);
  }
  return (cfg.urls && cfg.urls.length > 0 ? cfg.urls : cfg.url ? [cfg.url] : []).filter(Boolean);
}

function extractAllCloudUrls(rawInput: string): string[] {
  const matches = rawInput.match(/https?:\/\/(?:(?!https?:\/\/)[^\s,，;；、'"<>])+/gi);
  if (matches && matches.length > 0) {
    return [...new Set(matches.map((u) => normalizeCloudBaseUrl(u)))];
  }
  const parts = rawInput
    .split(/[\s,，;；、\n\r]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(parts.map((p) => normalizeCloudBaseUrl(p)))];
}

export async function connectSubtitleCloud(rawUrl: string, append = false): Promise<SubtitleCloudConfig> {
  const baseUrls = extractAllCloudUrls(rawUrl);
  if (baseUrls.length === 0) throw new Error('请输入资源库链接');

  const newEntries: CloudLibraryEntry[] = [];
  for (const baseUrl of baseUrls) {
    await assertPublicUrlWithDns(baseUrl);
    const testUrl = `${baseUrl}/api/v1/items?limit=1`;
    let resp: Response;
    try {
      resp = await fetch(testUrl, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
    } catch (err) {
      throw new Error(`网络请求失败 (${baseUrl})：${err instanceof Error ? err.message : '无法连接到该资源库'}`);
    }
    if (!resp.ok) {
      throw new Error(`资源库返回错误 HTTP ${resp.status} (${baseUrl})`);
    }
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      total?: number;
      category_counts?: Record<string, number>;
    } | null;
    if (!data || !data.ok) {
      throw new Error(`该链接返回的数据格式不符合资源库协议 (/api/v1/items): ${baseUrl}`);
    }
    newEntries.push({
      url: baseUrl,
      label: deriveLibraryLabel(baseUrl),
      enabled: true,
      total: data.total || 0,
      categoryCounts: data.category_counts || {},
    });
  }

  const prev = getSavedCloudConfig();
  const prevLibs = append && prev.connected ? (prev.libraries || []) : [];
  const addedSet = new Set(newEntries.map((e) => e.url));
  const libs = [...prevLibs.filter((l) => !addedSet.has(l.url)), ...newEntries];
  const merged = mergeLibraryCounts(libs);

  const nextCfg: SubtitleCloudConfig = {
    url: libs[0].url,
    urls: libs.map((l) => l.url),
    libraries: libs,
    connected: true,
    categoryCounts: merged.categoryCounts,
    total: merged.total,
    lastConnectedAt: new Date().toISOString(),
  };
  setSetting('subtitle_cloud_config', nextCfg);
  return nextCfg;
}

export function toggleSubtitleCloudUrl(rawUrl: string, enabled: boolean): SubtitleCloudConfig {
  const prev = getSavedCloudConfig();
  const libs = (prev.libraries || []).map((l) => (l.url === rawUrl ? { ...l, enabled } : l));
  const merged = mergeLibraryCounts(libs);
  const nextCfg: SubtitleCloudConfig = {
    ...prev,
    libraries: libs,
    categoryCounts: merged.categoryCounts,
    total: merged.total,
    lastConnectedAt: new Date().toISOString(),
  };
  setSetting('subtitle_cloud_config', nextCfg);
  return nextCfg;
}

export async function syncAllSubtitleClouds(): Promise<SubtitleCloudConfig> {
  const prev = getSavedCloudConfig();
  const libs = prev.libraries || [];
  if (!prev.connected || libs.length === 0) return prev;
  const refreshed = await Promise.all(
    libs.map(async (lib) => {
      try {
        const resp = await fetch(`${lib.url}/api/v1/items?limit=1`, {
          headers: HEADERS,
          signal: AbortSignal.timeout(10000),
        });
        if (!resp.ok) return lib;
        const data = (await resp.json()) as { ok?: boolean; total?: number; category_counts?: Record<string, number> };
        if (!data?.ok) return lib;
        return {
          ...lib,
          total: data.total ?? lib.total,
          categoryCounts: data.category_counts || lib.categoryCounts,
        };
      } catch {
        return lib;
      }
    })
  );
  const merged = mergeLibraryCounts(refreshed);
  const nextCfg: SubtitleCloudConfig = {
    ...prev,
    libraries: refreshed,
    categoryCounts: merged.categoryCounts,
    total: merged.total,
    lastConnectedAt: new Date().toISOString(),
  };
  setSetting('subtitle_cloud_config', nextCfg);
  return nextCfg;
}

export function removeSubtitleCloudUrl(rawUrl: string): SubtitleCloudConfig {
  const prev = getSavedCloudConfig();
  let normTarget = rawUrl.trim();
  try {
    normTarget = normalizeCloudBaseUrl(normTarget);
  } catch {
    // keep rawUrl
  }
  const libs = (prev.libraries || []).filter((l) => l.url !== rawUrl && l.url !== normTarget);
  if (libs.length === 0) {
    const empty: SubtitleCloudConfig = { url: '', urls: [], libraries: [], connected: false };
    setSetting('subtitle_cloud_config', empty);
    return empty;
  }
  const merged = mergeLibraryCounts(libs);
  const nextCfg: SubtitleCloudConfig = {
    url: libs[0].url,
    urls: libs.map((l) => l.url),
    libraries: libs,
    connected: true,
    categoryCounts: merged.categoryCounts,
    total: merged.total,
    lastConnectedAt: new Date().toISOString(),
  };
  setSetting('subtitle_cloud_config', nextCfg);
  return nextCfg;
}

export function disconnectSubtitleCloud() {
  clearCloudCatalogCache();
  setSetting('subtitle_cloud_config', { url: '', urls: [], libraries: [], connected: false });
}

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

const catalogMemCache = new Map<string, { at: number; data: unknown }>();
const CATALOG_CACHE_TTL_MS = 60_000;

export function clearCloudCatalogCache() {
  catalogMemCache.clear();
}

export async function fetchCloudCatalog(params: {
  cat?: string;
  sort?: string;
  q?: string;
  offset?: number;
  limit?: number;
  priority?: string;
}) {
  const baseUrls = requireCloudBaseUrls();
  const limit = params.limit ?? 24;
  const offset = params.offset ?? 0;

  if (baseUrls.length === 0) {
    return { ok: true, total: 0, category_counts: {}, items: [] };
  }

  const cacheKey = `${baseUrls.join(',')}|${params.cat || ''}|${params.sort || ''}|${params.q || ''}|${offset}|${limit}|${params.priority || ''}`;
  const cached = catalogMemCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CATALOG_CACHE_TTL_MS) {
    return cached.data as {
      ok: boolean;
      total: number;
      category_counts: Record<string, number>;
      items: Array<CloudCatalogItem & { _cloudBaseUrl: string; _cloudLabel: string }>;
    };
  }

  if (baseUrls.length === 1) {
    const baseUrl = baseUrls[0];
    const sp = new URLSearchParams();
    if (params.cat && params.cat !== 'all') sp.set('category', params.cat);
    if (params.sort) sp.set('sort', params.sort);
    const effectiveQ = params.q || (params.cat === '覆层' ? 'O-' : '');
    if (effectiveQ) sp.set('q', effectiveQ);
    sp.set('offset', String(offset));
    sp.set('limit', String(limit));

    const url = `${baseUrl}/api/v1/items?${sp.toString()}`;
    const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
    if (!resp.ok) {
      throw new Error(`远程字幕特效库访问失败 (HTTP ${resp.status})`);
    }
    const data = (await resp.json()) as {
      ok: boolean;
      total: number;
      category_counts?: Record<string, number>;
      items: CloudCatalogItem[];
    };
    const label = deriveLibraryLabel(baseUrl);
    let singleItems = (data.items || []).map((it) => ({ ...it, _cloudBaseUrl: baseUrl, _cloudLabel: label }));
    if (params.cat === '粒子特效') {
      singleItems = singleItems.filter((it) => !(/框/.test(String(it.name || '')) && !/粒子/.test(String(it.name || ''))));
    }
    const singleRes = {
      ...data,
      category_counts: normalizeCategoryCounts(data.category_counts),
      items: singleItems,
    };
    catalogMemCache.set(cacheKey, { at: Date.now(), data: singleRes });
    return singleRes;
  }

  // Multi-library merge: if a priority library is pinned, place its items FIRST at the top
  const priorityUrl = params.priority && baseUrls.includes(params.priority) ? params.priority : '';
  const orderedUrls = priorityUrl
    ? [priorityUrl, ...baseUrls.filter((u) => u !== priorityUrl)]
    : baseUrls;

  const perLimit = Math.max(8, Math.ceil(limit / orderedUrls.length));
  const perOffset = Math.floor(offset / orderedUrls.length);
  const results = await Promise.allSettled(
    orderedUrls.map(async (baseUrl) => {
      const isPriority = priorityUrl && baseUrl === priorityUrl;
      const sp = new URLSearchParams();
      if (params.cat && params.cat !== 'all') sp.set('category', params.cat);
      if (params.sort) sp.set('sort', params.sort);
      const effectiveQ = params.q || (params.cat === '覆层' ? 'O-' : '');
      if (effectiveQ) sp.set('q', effectiveQ);
      sp.set('offset', String(isPriority ? offset : perOffset));
      sp.set('limit', String(isPriority ? limit : perLimit));
      const resp = await fetch(`${baseUrl}/api/v1/items?${sp.toString()}`, {
        headers: HEADERS,
        signal: AbortSignal.timeout(15000),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as {
        ok: boolean;
        total: number;
        category_counts?: Record<string, number>;
        items: CloudCatalogItem[];
      };
      const label = deriveLibraryLabel(baseUrl);
      return { baseUrl, label, json, isPriority: Boolean(isPriority) };
    })
  );

  let total = 0;
  const categoryCounts: Record<string, number> = {};
  const priorityItems: Array<CloudCatalogItem & { _cloudBaseUrl: string; _cloudLabel: string }> = [];
  const otherBuckets: Array<Array<CloudCatalogItem & { _cloudBaseUrl: string; _cloudLabel: string }>> = [];
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    const { baseUrl, label, json, isPriority } = r.value;
    total += json.total || 0;
    for (const [k, v] of Object.entries(json.category_counts || {})) {
      const nk = normalizeCategoryKey(k);
      categoryCounts[nk] = (categoryCounts[nk] || 0) + (Number(v) || 0);
    }
    const mapped = (json.items || []).map((it) => ({ ...it, _cloudBaseUrl: baseUrl, _cloudLabel: label }));
    if (isPriority) {
      priorityItems.push(...mapped);
    } else {
      otherBuckets.push(mapped);
    }
  }

  // If pinned, priority library items come FIRST; otherwise round-robin interleave
  const mergedItems: Array<CloudCatalogItem & { _cloudBaseUrl: string; _cloudLabel: string }> = [...priorityItems];
  const maxLen = Math.max(0, ...otherBuckets.map((b) => b.length));
  for (let i = 0; i < maxLen; i++) {
    for (const b of otherBuckets) {
      if (b[i]) mergedItems.push(b[i]);
    }
  }

  const finalItems =
    params.cat === '粒子特效'
      ? mergedItems.filter((it) => !(/框/.test(String(it.name || '')) && !/粒子/.test(String(it.name || ''))))
      : mergedItems;

  const multiRes = {
    ok: true,
    total,
    category_counts: categoryCounts,
    items: finalItems.slice(0, limit),
  };
  catalogMemCache.set(cacheKey, { at: Date.now(), data: multiRes });
  return multiRes;
}

export async function fetchCloudItem(code: string) {
  const baseUrl = requireCloudBaseUrl();
  const url = `${baseUrl}/api/v1/items/${encodeURIComponent(code)}`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!resp.ok) {
    throw new Error(`远程条目 ${code} 获取失败 (HTTP ${resp.status})`);
  }
  return (await resp.json()) as { ok: boolean; item: CloudCatalogItem };
}

export async function fetchCloudFonts() {
  const baseUrl = requireCloudBaseUrl();
  const url = `${baseUrl}/api/v1/fonts`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!resp.ok) {
    throw new Error(`远程字体列表获取失败 (HTTP ${resp.status})`);
  }
  return (await resp.json()) as { ok: boolean; count: number; fonts: Record<string, unknown> };
}

export async function fetchCloudFontFile(relPath: string): Promise<string> {
  const clean = relPath.replace(/^\/+/, '').replace(/\\/g, '/');
  if (!clean.startsWith('fonts/') || clean.includes('..') || !/\.(ttf|otf|woff2?)$/i.test(clean)) {
    throw new Error('无效字体路径');
  }
  const fontCacheDir = path.join(SUBTITLE_CACHE_DIR, 'fonts');
  fs.mkdirSync(fontCacheDir, { recursive: true });
  const localPath = path.join(fontCacheDir, path.basename(clean));
  if (fs.existsSync(localPath) && fs.statSync(localPath).size > 256) {
    return localPath;
  }
  const urls = requireCloudBaseUrls();
  for (const baseUrl of urls) {
    try {
      const resp = await fetch(`${baseUrl}/r2/${clean}`, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
      if (resp.ok) {
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length > 256) {
          fs.writeFileSync(localPath, buf);
          return localPath;
        }
      }
    } catch {
      // try next library
    }
  }
  throw new Error(`字体文件下载失败: ${clean}`);
}

export async function fetchCloudPlan(planCode: string) {
  const baseUrl = requireCloudBaseUrl();
  const url = `${baseUrl}/api/v1/plans/${encodeURIComponent(planCode)}`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!resp.ok) {
    throw new Error(`方案包 ${planCode} 获取失败 (HTTP ${resp.status})`);
  }
  return await resp.json();
}

function assertSafeCatalogAssetUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('无效的远程资源 URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`不允许的资源协议: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal' || host.endsWith('.internal')) {
    throw new Error('禁止访问云元数据或内部保留地址');
  }
  return parsed.toString();
}

async function downloadToCacheIfNeeded(remoteUrl: string, localFilename: string): Promise<{ filePath: string; cached: boolean }> {
  const safeUrl = assertSafeCatalogAssetUrl(remoteUrl);
  const safeName = localFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const target = path.join(SUBTITLE_CACHE_DIR, safeName);
  if (fs.existsSync(target) && fs.statSync(target).size > 0) {
    return { filePath: target, cached: true };
  }
  const resp = await fetch(safeUrl, { headers: HEADERS, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!resp.ok) {
    throw new Error(`下载资源失败: ${safeUrl} (HTTP ${resp.status})`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.byteLength > 100 * 1024 * 1024) {
    throw new Error('远程资源超过 100MB 大小限制');
  }
  fs.writeFileSync(target, buf);
  return { filePath: target, cached: false };
}

export async function importCloudItemToLocal(item: CloudCatalogItem & { _cloudBaseUrl?: string }): Promise<{
  templateType: 'subtitle' | 'effect';
  templateId: string;
  localUrl?: string;
  style?: Record<string, unknown>;
  cachedFiles: string[];
}> {
  const baseUrl = item._cloudBaseUrl || requireCloudBaseUrl();
  const now = new Date().toISOString();
  const cachedFiles: string[] = [];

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
        licenseInfo: baseUrl,
        tags: ['字体', 'subtitle-cloud'],
      });
    }
  }

  let jsonCachedPath: string | null = null;
  if (item.assets?.json_url) {
    try {
      const dl = await downloadToCacheIfNeeded(item.assets.json_url, `${item.id}.json`);
      jsonCachedPath = dl.filePath;
      cachedFiles.push(dl.filePath);
    } catch {
      // Optional metadata JSON may be missing (404) on remote storage; catalog item already carries style
    }
  }

  let effectAssetId: string | null = null;
  let localPreviewUrl: string | undefined = item.assets?.poster_url ?? undefined;
  const assetsExtra = item.assets as Record<string, string | null | undefined> | undefined;
  const mediaCandidates = [
    item.assets?.webm_alpha_url,
    assetsExtra?.preview_webm_url,
    item.assets?.poster_url,
  ].filter((u): u is string => Boolean(u));
  let downloadedMedia: { filePath: string; url: string } | null = null;
  for (const candidate of mediaCandidates) {
    const ext = candidate.toLowerCase().includes('.webm') ? '.webm' : '.png';
    try {
      const dl = await downloadToCacheIfNeeded(candidate, `${item.id}${ext}`);
      downloadedMedia = { filePath: dl.filePath, url: candidate };
      break;
    } catch {
      // Try next fallback URL if remote R2 returns 404
    }
  }
  if (mediaCandidates.length > 0 && !downloadedMedia) {
    throw new Error(`该远程素材文件在资源库中不存在或已失效 (${item.id})，请换一个素材`);
  }
  if (downloadedMedia) {
    const mediaRemote = downloadedMedia.url;
    const ext = mediaRemote.toLowerCase().includes('.webm') ? '.webm' : '.png';
    cachedFiles.push(downloadedMedia.filePath);
    const mediaFilename = `cloud-${item.id.replace(/[^a-zA-Z0-9._-]/g, '_')}${ext}`;
    const mediaCopy = path.join(MEDIA_DIR, mediaFilename);
    if (!fs.existsSync(mediaCopy)) fs.copyFileSync(downloadedMedia.filePath, mediaCopy);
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
      licenseInfo: baseUrl,
      tags: [item.category, item.id, 'subtitle-cloud'],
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
        `${baseUrl}/api/v1/items/${item.id}`,
        jsonCachedPath,
        now
      );
    return { templateType: 'subtitle', templateId: tid, style: normalizedStyle, cachedFiles };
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
      `${baseUrl}/api/v1/items/${item.id}`,
      localPreviewUrl ?? null,
      jsonCachedPath,
      now
    );
  return { templateType: 'effect', templateId: eid, localUrl: localPreviewUrl, cachedFiles };
}

/* ==================== 原站 1:1 渲染内核代理与缓存 ==================== */

const ORIGIN_KERNEL_PLAIN = [
  '/vk-kernel/vk-kernel.bundle.min.js',
  '/vk-kernel/reels-ae-typography.js',
  '/advent/player.js',
];

const ORIGIN_KERNEL_MODULES = [
  { varName: 'vnStyleMerge', path: '/vn-style-merge.js', optional: true },
  { varName: 'vnSubtitle', path: '/vn-subtitle-renderer.js', optional: false },
  { varName: 'vnOverlay', path: '/vn-overlay-renderer.js', optional: false },
  { varName: 'vnBridge', path: '/vk-kernel-bridge.js', optional: false },
];

const originBundleMemCache = new Map<string, { code: string; fontsJson: string; baseUrl: string; at: number }>();

async function fetchOriginTextFromBase(baseUrl: string, relPath: string, timeoutMs = 18000): Promise<string> {
  const resp = await fetch(`${baseUrl}${relPath}`, {
    headers: HEADERS,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) throw new Error(`资源库返回 HTTP ${resp.status} (${relPath})`);
  return await resp.text();
}

function transformOriginEsModule(src: string): {
  body: string;
  imports: Array<{ file: string; names: string[] }>;
  exports: string[];
} {
  const imports: Array<{ file: string; names: string[] }> = [];
  const exports: string[] = [];
  let body = src.replace(/import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"];?/g, (_m, namesRaw: string, from: string) => {
    const names = namesRaw.split(',').map((n) => n.trim()).filter(Boolean);
    imports.push({ file: from.split('?')[0]?.split('/').pop() ?? '', names });
    return '';
  });
  body = body.replace(/export\s*\{([^}]*)\};?/g, (_m, namesRaw: string) => {
    for (const n of namesRaw.split(',').map((s) => s.trim()).filter(Boolean)) {
      exports.push(n.split(/\s+as\s+/).pop() ?? n);
    }
    return '';
  });
  body = body.replace(/export\s+((?:async\s+)?function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g, (_m, kind: string, name: string) => {
    exports.push(name);
    return `${kind} ${name}`;
  });
  return { body, imports, exports: [...new Set(exports)] };
}

export async function getOriginBundle(): Promise<{ code: string; fontsJson: string; baseUrl: string }> {
  const cfg = getSavedCloudConfig();
  const baseUrl = cfg.connected && cfg.url ? cfg.url : 'https://tl-subtitle-cloud.wheeler2026.workers.dev';
  const cached = originBundleMemCache.get(baseUrl);
  if (cached && Date.now() - cached.at < 3600_000) {
    return { code: cached.code, fontsJson: cached.fontsJson, baseUrl: cached.baseUrl };
  }

  const diskFile = path.join(SUBTITLE_CACHE_DIR, `origin-bundle-v2-${Buffer.from(baseUrl).toString('base64url').slice(0, 24)}.json`);
  try {
    const [plainParts, moduleParts, fontsRaw] = await Promise.all([
      Promise.all(ORIGIN_KERNEL_PLAIN.map((p) => fetchOriginTextFromBase(baseUrl, p).catch(() => ''))),
      Promise.all(
        ORIGIN_KERNEL_MODULES.map(async (m) => {
          let code = m.optional ? await fetchOriginTextFromBase(baseUrl, m.path).catch(() => '') : await fetchOriginTextFromBase(baseUrl, m.path);
          if (m.path === '/vk-kernel-bridge.js' && !code.includes('customText')) {
            const customBridge = await fetchOriginTextFromBase('https://vn-subtitle-cloud.fb-muse-dad32d.workers.dev', '/vk-kernel-bridge.js').catch(() => '');
            if (customBridge && customBridge.includes('customText')) {
              code = customBridge;
            }
          }
          return code;
        })
      ),
      fetchOriginTextFromBase(baseUrl, '/api/v1/fonts'),
    ]);
    const fileToVar = new Map(ORIGIN_KERNEL_MODULES.map((m) => [m.path.split('/').pop() ?? '', m.varName]));
    const moduleCode = ORIGIN_KERNEL_MODULES.map((m, i) => {
      const rawSrc = moduleParts[i] ?? '';
      if (!rawSrc.trim()) return `window.__vnModules.${m.varName}={};`;
      const src = rawSrc.replaceAll('url(/r2/', `url(${baseUrl}/r2/`);
      const { body, imports, exports } = transformOriginEsModule(src);
      const destructure = imports
        .map((imp) => {
          const varName = fileToVar.get(imp.file);
          if (!varName) return '';
          return `const {${imp.names.join(',')}}=window.__vnModules.${varName};`;
        })
        .join('\n');
      return `window.__vnModules.${m.varName}=(function(){'use strict';\n${destructure}\n${body}\nreturn {${exports.join(',')}};\n})();`;
    });
    const inner = [
      'window.__vnModules={};',
      ...plainParts,
      ...moduleCode,
      'window.__vnBridge=window.__vnModules.vnBridge;',
    ].join('\n;\n');
    const code = `if(window.__vnKernelBase!==${JSON.stringify(baseUrl)}){window.__vnKernelBase=${JSON.stringify(baseUrl)};\n${inner}\n}`;
    const parsedFonts = JSON.parse(fontsRaw) as { fonts?: Record<string, unknown> };
    const fontsJson = JSON.stringify(parsedFonts?.fonts || {});
    const result = { code, fontsJson, baseUrl, at: Date.now() };
    originBundleMemCache.set(baseUrl, result);
    try {
      fs.writeFileSync(diskFile, JSON.stringify({ code, fontsJson, baseUrl }), 'utf8');
    } catch { /* ignore */ }
    return { code, fontsJson, baseUrl };
  } catch (err) {
    if (fs.existsSync(diskFile)) {
      const disk = JSON.parse(fs.readFileSync(diskFile, 'utf8')) as { code: string; fontsJson: string; baseUrl: string };
      return disk;
    }
    throw err;
  }
}

export async function proxyCloudAdventAsset(relPath: string, prefix: 'advent' | 'r2' = 'advent'): Promise<{ buffer: Buffer; contentType: string }> {
  const clean = relPath.replace(/^\/+/, '').replace(/\\/g, '/');
  if (!clean || clean.includes('..') || clean.includes('\0') || !/\.(png|jpe?g|webp|gif|svg|ttf|otf|woff2?|js|json)$/i.test(clean)) {
    throw new Error(`非法的 ${prefix} 资源路径`);
  }
  const cacheDir = path.join(SUBTITLE_CACHE_DIR, prefix);
  const localPath = path.resolve(cacheDir, clean);
  if (!localPath.startsWith(path.resolve(cacheDir))) {
    throw new Error('非法的路径访问');
  }
  const ext = path.extname(clean).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
  };
  const contentType = mimeMap[ext] || 'application/octet-stream';

  if (fs.existsSync(localPath) && fs.statSync(localPath).size > 0) {
    return { buffer: fs.readFileSync(localPath), contentType };
  }

  const urls = requireCloudBaseUrls();
  for (const baseUrl of urls) {
    try {
      const resp = await fetch(`${baseUrl}/${prefix}/${clean}`, {
        headers: HEADERS,
        signal: AbortSignal.timeout(15000),
      });
      if (resp.ok) {
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length > 0) {
          fs.mkdirSync(path.dirname(localPath), { recursive: true });
          fs.writeFileSync(localPath, buf);
          return { buffer: buf, contentType };
        }
      }
    } catch {
      // try next library
    }
  }
  throw new Error(`${prefix} 资源下载失败: ${clean}`);
}
