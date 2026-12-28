import {
  CheckCircle2,
  Download,
  Flame,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sliders,
  Upload,
  X,
} from 'lucide-react';
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useMuseStore } from '../store/useMuseStore';
import type { AudioAssetItem, TextDocumentItem, VideoAssetItem } from '../types';
import { type CustomSubtitleStyle, SubtitleEditorModal } from './SubtitleEditorModal';

export interface StudioEdition {
  id: string;
  name: string;
  textDocId?: string;
  scriptText: string;
  audioId?: string;
  audioName?: string;
  audioUrl?: string;
  bgmUrl?: string;
  bgmName?: string;
  videoId?: string;
  videoName?: string;
  videoUrl?: string;
  subtitleCode?: string;
  subtitleName?: string;
  subtitleStyle?: Record<string, unknown>;
  subtitlePos: { x: number; y: number; scale: number };
  borderCode?: string;
  borderName?: string;
  borderUrl?: string;
  particleCode?: string;
  particleName?: string;
  particleUrl?: string;
  animationCode?: string;
  animationName?: string;
  animationUrl?: string;
  animationPos?: { x: number; y: number; scale: number };
  exportedUrl?: string;
}

type ResourceTab = 'text_audio' | 'video' | 'subtitle' | 'scroll' | 'animation' | 'particle' | 'border' | 'combo' | 'advent';

const CLOUD_CAT_MAP: Record<Exclude<ResourceTab, 'text_audio' | 'video'>, string> = {
  subtitle: '字幕',
  scroll: '覆层',
  animation: '动画小元素',
  particle: '粒子特效',
  border: '动态边框',
  combo: '字幕组合',
  advent: 'advent',
};

const CLOUD_TABS = new Set<ResourceTab>(['subtitle', 'scroll', 'animation', 'particle', 'border', 'combo', 'advent']);

function RichSubtitlePreview({
  text,
  styleObj,
  compact = false,
}: {
  text: string;
  styleObj?: Record<string, unknown>;
  compact?: boolean;
}) {
  const raw = (styleObj?.raw as Record<string, unknown>) || styleObj || {};
  const layers = Array.isArray(raw.layers) ? (raw.layers as Array<Record<string, unknown>>) : null;
  const scrollLayer = layers ? layers.find((l) => l.type === 'scroll') || layers[0] : null;
  const maskLayer = layers ? layers.find((l) => l.type === 'solid_mask') : null;

  const colors = (raw.colors as Record<string, string | number | null>) || (styleObj as Record<string, string | number | null>) || {};
  const typo = (raw.typography as Record<string, unknown>) || {};

  const effectiveText = scrollLayer && typeof scrollLayer.content === 'string' && scrollLayer.content.trim() ? scrollLayer.content : text;
  const textColor = scrollLayer ? String(scrollLayer.color || '#FFFFFF') : String(colors.text || colors.color || '#FFFFFF');
  const highColor = scrollLayer
    ? String(scrollLayer.scroll_tw_active_color || scrollLayer.scroll_title_color || '#FACC15')
    : String(colors.highlight || colors.highlightColor || '#FACC15');
  const highBg = styleObj?.highlightBg ? String(styleObj.highlightBg) : colors.highlight_bg ? String(colors.highlight_bg) : undefined;
  const outlineEnabled = scrollLayer
    ? Boolean(scrollLayer.use_stroke && Number(scrollLayer.stroke_width ?? 0) > 0)
    : styleObj?.outlineEnabled !== undefined
      ? Boolean(styleObj.outlineEnabled)
      : true;
  const outlineColor = scrollLayer
    ? String(scrollLayer.stroke_color || '#000000')
    : colors.outline || colors.outlineColor
      ? String(colors.outline || colors.outlineColor)
      : '#000000';
  const outlineW = scrollLayer ? Number(scrollLayer.stroke_width ?? 2) : Number(styleObj?.outlineWidth ?? colors.outline_width_px ?? 3);
  const bgEnabled = scrollLayer
    ? Boolean(scrollLayer.bg_enabled || scrollLayer.scroll_body_bg_enabled)
    : styleObj?.bgBox !== undefined
      ? Boolean(styleObj.bgBox)
      : Boolean(colors.box_bg || colors.bgColor);
  const boxBg = bgEnabled
    ? String(scrollLayer?.bg_color || scrollLayer?.scroll_body_bg_color || colors.box_bg || colors.bgColor || '#1E3A8A')
    : undefined;
  const boxOpacity = scrollLayer
    ? Math.round((Number(scrollLayer.bg_opacity ?? scrollLayer.scroll_body_bg_opacity ?? 180) / 255) * 100)
    : Number(styleObj?.bgOpacity ?? 90);
  const boxRadius = scrollLayer
    ? Number(scrollLayer.bg_radius ?? scrollLayer.scroll_body_bg_radius ?? 8)
    : Number(styleObj?.bgRadius ?? colors.box_radius_px ?? 8);
  const fontFamily = scrollLayer
    ? String(scrollLayer.font_family || 'system-ui, sans-serif')
    : String(typo.font_family || styleObj?.fontFamily || 'system-ui, sans-serif');
  const isStatic = styleObj?.animation === '静态无动效' || styleObj?.animation === '静态完整显示';

  const hexToRgba = (hex: string, pct: number) => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return hex;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, pct / 100))})`;
  };

  const scrollLines = scrollLayer
    ? effectiveText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
    : [];
  const words = effectiveText.trim().split(/\s+/).filter(Boolean);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const count = scrollLayer ? scrollLines.length : words.length;
    if (isStatic || count <= 1) return;
    const timer = setInterval(() => setTick((t) => (t + 1) % count), scrollLayer ? 900 : 460);
    return () => clearInterval(timer);
  }, [isStatic, scrollLayer, scrollLines.length, words.length]);

  if (scrollLayer) {
    const activeLine = isStatic ? -1 : tick % Math.max(1, scrollLines.length);
    const maskBg = maskLayer
      ? hexToRgba(String(maskLayer.card_color || '#0A1128'), Number(maskLayer.card_opacity ?? 60))
      : undefined;
    const borderEnabled = Boolean(scrollLayer.bg_border_enabled);
    const borderColor = String(scrollLayer.bg_border_color || '#FFD700');
    const shadowCol = String(scrollLayer.shadow_color || '#000000');

    return (
      <div
        className="relative flex h-full w-full items-center justify-center overflow-hidden px-2 py-3"
        style={{
          backgroundColor: maskBg,
          backdropFilter: maskLayer?.card_blur_enabled ? 'blur(4px)' : undefined,
        }}
      >
        <div
          className="flex max-h-[88%] w-[92%] flex-col justify-center gap-1 overflow-hidden px-2 py-2.5 text-center"
          style={{
            fontFamily,
            backgroundColor: boxBg ? hexToRgba(boxBg, boxOpacity) : undefined,
            borderRadius: `${boxRadius}px`,
            border: borderEnabled ? `1px solid ${borderColor}` : undefined,
            maskImage: 'linear-gradient(to bottom, transparent 0%, black 16%, black 84%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 16%, black 84%, transparent 100%)',
          }}
        >
          {scrollLines.map((line, i) => {
            const active = i === activeLine;
            return (
              <div
                key={i}
                className={`leading-tight transition-all duration-300 ${compact ? 'text-[10px]' : 'text-[13px]'} ${
                  active ? 'font-extrabold scale-[1.03]' : 'font-semibold opacity-80'
                }`}
                style={{
                  color: active ? highColor : textColor,
                  textShadow: outlineEnabled
                    ? `0 0 ${outlineW}px ${outlineColor}, 1px 1px 0 ${outlineColor}, -1px -1px 0 ${outlineColor}`
                    : `0 1px 5px ${shadowCol}`,
                }}
              >
                {line}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const highIdx = isStatic ? -1 : words.length > 0 ? tick % words.length : -1;

  return (
    <div
      className={`inline-block max-w-full text-center leading-snug ${compact ? 'text-[13px]' : 'text-base'}`}
      style={{
        fontFamily,
        fontWeight: typo.bold === false ? 500 : 800,
        fontStyle: typo.italic ? 'italic' : 'normal',
        textTransform: typo.uppercase ? 'uppercase' : 'none',
        lineHeight: styleObj?.lineHeightPercent ? `${styleObj.lineHeightPercent}%` : undefined,
        letterSpacing: styleObj?.letterSpacingPx !== undefined ? `${styleObj.letterSpacingPx}px` : undefined,
        backgroundColor: boxBg || 'transparent',
        borderRadius: boxBg ? `${boxRadius}px` : undefined,
        padding: boxBg ? (compact ? '4px 8px' : '6px 12px') : undefined,
        textShadow:
          outlineEnabled && outlineColor
            ? `0 0 ${outlineW * 1.4}px ${outlineColor}, -1px -1px 0 ${outlineColor}, 1px -1px 0 ${outlineColor}, -1px 1px 0 ${outlineColor}, 1px 1px 0 ${outlineColor}, 0 2px 6px rgba(0,0,0,0.8)`
            : '0 2px 6px rgba(0,0,0,0.8)',
      }}
    >
      {words.map((w, i) =>
        i === highIdx ? (
          <span
            key={i}
            className="mx-0.5 inline-block rounded px-1 transition-transform duration-150 scale-110"
            style={{
              color: highColor,
              backgroundColor: highBg || 'transparent',
            }}
          >
            {w}
          </span>
        ) : (
          <span key={i} style={{ color: textColor }}>
            {w}{' '}
          </span>
        )
      )}
    </div>
  );
}

export function FactoryStudioTab({
  projectId,
  texts,
  audios,
  videos,
  onReloadProject,
  onOpenTextImport,
  onTriggerAudioUpload,
  onTriggerVideoUpload,
}: {
  projectId: string;
  texts: TextDocumentItem[];
  audios: AudioAssetItem[];
  videos: VideoAssetItem[];
  onReloadProject: () => void;
  onOpenTextImport: () => void;
  onTriggerAudioUpload: () => void;
  onTriggerVideoUpload: () => void;
}) {
  const { showToast } = useMuseStore();

  const [editions, setEditions] = useState<StudioEdition[]>([
    {
      id: 'ed-1',
      name: '第 1 版',
      scriptText: '',
      subtitlePos: { x: 50, y: 68, scale: 100 },
      animationPos: { x: 50, y: 34, scale: 100 },
    },
  ]);
  const [activeEdId, setActiveEdId] = useState('ed-1');
  const [resTab, setResTab] = useState<ResourceTab>('subtitle');

  const [cloudUrlInput, setCloudUrlInput] = useState('');
  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudSavedUrl, setCloudSavedUrl] = useState('');
  const [cloudCounts, setCloudCounts] = useState<Record<string, number>>({});
  const [cloudPanelOpen, setCloudPanelOpen] = useState(true);
  const [cloudConnecting, setCloudConnecting] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const [cloudItems, setCloudItems] = useState<Array<Record<string, unknown>>>([]);
  const [cloudTotal, setCloudTotal] = useState(0);
  const [cloudOffset, setCloudOffset] = useState(0);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudQuery, setCloudQuery] = useState('');
  const [cloudSort, setCloudSort] = useState<'default' | 'hot' | 'latest' | 'random'>('default');
  const [subCatFilter, setSubCatFilter] = useState<'字幕' | '覆层' | '字幕组合' | 'advent'>('字幕');
  const [editingSubItem, setEditingSubItem] = useState<Record<string, unknown> | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [dragMode, setDragMode] = useState<null | 'sub' | 'sub-resize' | 'anim' | 'anim-resize'>(null);
  const dragOriginRef = useRef<{ clientX: number; clientY: number; scale: number }>({ clientX: 0, clientY: 0, scale: 100 });
  const [exporting, setExporting] = useState(false);

  const activeEd = editions.find((e) => e.id === activeEdId) ?? editions[0];

  const updateActiveEd = (patch: Partial<StudioEdition>) => {
    setEditions((prev) => prev.map((e) => (e.id === activeEd.id ? { ...e, ...patch } : e)));
  };

  useEffect(() => {
    api
      .getCloudConfig()
      .then((cfg) => {
        if (cfg.connected && cfg.url) {
          setCloudConnected(true);
          setCloudSavedUrl(cfg.url);
          setCloudUrlInput(cfg.url);
          setCloudCounts(cfg.categoryCounts || {});
          setCloudPanelOpen(false);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeEd) return;
    const patch: Partial<StudioEdition> = {};
    if (!activeEd.textDocId && texts[0]) {
      patch.textDocId = texts[0].id;
      patch.scriptText = texts[0].body;
    }
    if (!activeEd.audioId && audios[0]) {
      patch.audioId = audios[0].id;
      patch.audioName = audios[0].original_name;
      patch.audioUrl = audios[0].url;
    }
    if (!activeEd.videoId && videos[0]) {
      patch.videoId = videos[0].id;
      patch.videoName = videos[0].original_name;
      patch.videoUrl = videos[0].url;
    }
    if (Object.keys(patch).length > 0) updateActiveEd(patch);
  }, [texts.length, audios.length, videos.length]);

  const loadCloudTabItems = async (
    tab: Exclude<ResourceTab, 'text_audio' | 'video'>,
    q = cloudQuery,
    sort = cloudSort,
    offset = 0,
    append = false
  ) => {
    if (!cloudConnected) return;
    setCloudLoading(true);
    setCloudError(null);
    try {
      const cat = CLOUD_CAT_MAP[tab];
      const res = await api.fetchCloudCatalog({ cat, q, sort, offset, limit: 60 });
      setCloudItems((prev) => (append ? [...prev, ...(res.items || [])] : res.items || []));
      setCloudTotal(res.total || 0);
      setCloudOffset(offset);
      if (res.category_counts) setCloudCounts(res.category_counts);
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : '拉取资源库失败');
    } finally {
      setCloudLoading(false);
    }
  };

  useEffect(() => {
    if (cloudConnected && CLOUD_TABS.has(resTab)) {
      loadCloudTabItems(resTab as Exclude<ResourceTab, 'text_audio' | 'video'>, cloudQuery, cloudSort, 0, false);
    }
  }, [cloudConnected, resTab, cloudSort]);

  const handleConnectCloud = async () => {
    if (!cloudUrlInput.trim()) return;
    setCloudConnecting(true);
    setCloudError(null);
    try {
      const res = await api.connectCloud(cloudUrlInput.trim());
      setCloudConnected(true);
      setCloudSavedUrl(res.url);
      setCloudCounts(res.categoryCounts || {});
      setCloudPanelOpen(false);
      showToast(`已成功连接资源库 (${res.total ?? 0} 款资源)`);
    } catch (err) {
      setCloudConnected(false);
      setCloudError(err instanceof Error ? err.message : '连接资源库失败');
    } finally {
      setCloudConnecting(false);
    }
  };

  const handleSelectCloudItem = async (item: Record<string, unknown>, openModal = false) => {
    const id = String(item.id);
    const name = String(item.name || id);
    if (openModal) {
      setEditingSubItem(item);
    }
    try {
      const imported = await api.importCloudItem(item);
      if (resTab === 'subtitle' || resTab === 'scroll' || resTab === 'combo' || resTab === 'advent') {
        updateActiveEd({
          subtitleCode: id,
          subtitleName: name,
          subtitleStyle: imported.style || (item.style as Record<string, unknown>) || {},
        });
      } else if (resTab === 'border') {
        updateActiveEd({ borderCode: id, borderName: name, borderUrl: imported.localUrl });
      } else if (resTab === 'particle') {
        updateActiveEd({ particleCode: id, particleName: name, particleUrl: imported.localUrl });
      } else if (resTab === 'animation') {
        updateActiveEd({ animationCode: id, animationName: name, animationUrl: imported.localUrl });
      }
      if (!openModal) showToast(`已应用 ${id} 到 ${activeEd.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '应用资源失败');
    }
  };

  const togglePlay = () => {
    if (playing) {
      videoRef.current?.pause();
      audioRef.current?.pause();
      setPlaying(false);
    } else {
      videoRef.current?.play().catch(() => {});
      audioRef.current?.play().catch(() => {});
      setPlaying(true);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragMode || !previewBoxRef.current) return;
    const rect = previewBoxRef.current.getBoundingClientRect();
    const x = Math.max(8, Math.min(92, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(8, Math.min(92, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    if (dragMode === 'sub') {
      updateActiveEd({ subtitlePos: { ...activeEd.subtitlePos, x, y } });
    } else if (dragMode === 'anim') {
      const cur = activeEd.animationPos ?? { x: 50, y: 34, scale: 100 };
      updateActiveEd({ animationPos: { ...cur, x, y } });
    } else if (dragMode === 'sub-resize') {
      const delta = e.clientX - dragOriginRef.current.clientX + (e.clientY - dragOriginRef.current.clientY);
      const nextScale = Math.max(50, Math.min(200, Math.round(dragOriginRef.current.scale + delta * 0.5)));
      updateActiveEd({ subtitlePos: { ...activeEd.subtitlePos, scale: nextScale } });
    } else if (dragMode === 'anim-resize') {
      const cur = activeEd.animationPos ?? { x: 50, y: 34, scale: 100 };
      const delta = e.clientX - dragOriginRef.current.clientX + (e.clientY - dragOriginRef.current.clientY);
      const nextScale = Math.max(30, Math.min(240, Math.round(dragOriginRef.current.scale + delta * 0.6)));
      updateActiveEd({ animationPos: { ...cur, scale: nextScale } });
    }
  };

  const handleBatchExportEditions = async () => {
    const valid = editions.filter((e) => e.videoUrl);
    if (valid.length === 0) return showToast('请先为至少 1 个版本选择视频');
    setExporting(true);
    try {
      let okCount = 0;
      for (const ed of valid) {
        const overlayUrls = [ed.borderUrl, ed.particleUrl].filter((u): u is string => Boolean(u));
        const res = await api.composeEdition({
          projectId,
          editionName: ed.name,
          videoUrl: ed.videoUrl!,
          audioUrl: ed.audioUrl,
          bgmUrl: ed.bgmUrl,
          scriptText: ed.scriptText,
          subtitleStyle: ed.subtitleStyle,
          subtitlePos: ed.subtitlePos,
          overlayUrls,
          animationOverlay: ed.animationUrl
            ? {
                url: ed.animationUrl,
                x: ed.animationPos?.x ?? 50,
                y: ed.animationPos?.y ?? 34,
                scale: ed.animationPos?.scale ?? 100,
              }
            : undefined,
        });
        setEditions((prev) => prev.map((x) => (x.id === ed.id ? { ...x, exportedUrl: res.outputUrl } : x)));
        okCount++;
      }
      onReloadProject();
      showToast(`批量导出完成：已生成 ${okCount} 版 MP4！`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败');
    } finally {
      setExporting(false);
    }
  };

  const addNewEdition = () => {
    const nextId = `ed-${Date.now()}`;
    const nextEd: StudioEdition = {
      id: nextId,
      name: `第 ${editions.length + 1} 版`,
      scriptText: texts[editions.length % Math.max(1, texts.length)]?.body || '',
      textDocId: texts[editions.length % Math.max(1, texts.length)]?.id,
      audioId: audios[editions.length % Math.max(1, audios.length)]?.id,
      audioName: audios[editions.length % Math.max(1, audios.length)]?.original_name,
      audioUrl: audios[editions.length % Math.max(1, audios.length)]?.url,
      videoId: videos[editions.length % Math.max(1, videos.length)]?.id,
      videoName: videos[editions.length % Math.max(1, videos.length)]?.original_name,
      videoUrl: videos[editions.length % Math.max(1, videos.length)]?.url,
      subtitlePos: { x: 50, y: 68, scale: 100 },
    };
    setEditions((prev) => [...prev, nextEd]);
    setActiveEdId(nextId);
    showToast(`已新增 ${nextEd.name}`);
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      {/* Top Studio Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/70 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-zinc-100">制作框 {editions.length} 版</span>
          <button
            type="button"
            onClick={addNewEdition}
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" /> 新增制作框
          </button>
          <button type="button" onClick={onTriggerVideoUpload} className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1 hover:bg-zinc-800">
            <Plus className="h-3.5 w-3.5 text-violet-400" /> 加视频
          </button>
          <button type="button" onClick={onOpenTextImport} className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1 hover:bg-zinc-800">
            <Plus className="h-3.5 w-3.5 text-sky-400" /> 加文案
          </button>
          <button type="button" onClick={onTriggerAudioUpload} className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1 hover:bg-zinc-800">
            <Plus className="h-3.5 w-3.5 text-amber-400" /> 加配音
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activeEd.exportedUrl && (
            <a href={activeEd.exportedUrl} download={`${activeEd.name}.mp4`} className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-emerald-300">
              <Download className="h-3.5 w-3.5" /> 下载当前版 MP4
            </a>
          )}
          <button
            type="button"
            disabled={exporting}
            onClick={handleBatchExportEditions}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-1.5 font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
          >
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {exporting ? 'FFmpeg 合成中...' : `批量导出 MP4 (${editions.length} 版)`}
          </button>
        </div>
      </div>

      {/* Main Split */}
      <div className="flex flex-1 gap-4 overflow-hidden">
        {/* Left Preview Column */}
        <div className="flex w-72 xl:w-80 shrink-0 flex-col gap-2.5 overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3 text-xs">
          <div className="flex items-center justify-between gap-1">
            <div className="flex flex-wrap gap-1">
              {editions.map((ed) => (
                <button
                  key={ed.id}
                  type="button"
                  onClick={() => setActiveEdId(ed.id)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-medium ${
                    ed.id === activeEd.id ? 'bg-amber-600 text-white' : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {ed.name}
                </button>
              ))}
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => {
                  const nextId = `ed-${Date.now()}`;
                  const dup: StudioEdition = { ...structuredClone(activeEd), id: nextId, name: `第 ${editions.length + 1} 版`, exportedUrl: undefined };
                  setEditions((p) => [...p, dup]);
                  setActiveEdId(nextId);
                }}
                className="rounded-lg border border-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-800"
              >
                复制
              </button>
              {editions.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const rest = editions.filter((e) => e.id !== activeEd.id);
                    setEditions(rest);
                    setActiveEdId(rest[0].id);
                  }}
                  className="rounded-lg border border-zinc-700 px-2 py-1 text-[11px] text-rose-400 hover:bg-zinc-800"
                >
                  删除
                </button>
              )}
            </div>
          </div>

          {/* 9:16 Phone Preview Box */}
          <div
            ref={previewBoxRef}
            onPointerMove={handlePointerMove}
            onPointerUp={() => setDragMode(null)}
            onPointerLeave={() => setDragMode(null)}
            className="relative aspect-[9/16] w-full shrink-0 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 select-none"
          >
            {activeEd.videoUrl ? (
              <video
                ref={videoRef}
                src={activeEd.videoUrl}
                loop
                muted={Boolean(activeEd.audioUrl)}
                onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime || 0)}
                onLoadedMetadata={() => setDuration(videoRef.current?.duration || 0)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-zinc-500">请从右侧选择视频素材</div>
            )}

            {activeEd.borderUrl && (
              activeEd.borderUrl.endsWith('.webm') ? (
                <video src={activeEd.borderUrl} autoPlay loop muted className="pointer-events-none absolute inset-0 h-full w-full object-fill opacity-90" />
              ) : (
                <img src={activeEd.borderUrl} alt="border" className="pointer-events-none absolute inset-0 h-full w-full object-fill opacity-90" />
              )
            )}
            {activeEd.particleUrl && (
              activeEd.particleUrl.endsWith('.webm') ? (
                <video src={activeEd.particleUrl} autoPlay loop muted className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-75 mix-blend-screen" />
              ) : (
                <img src={activeEd.particleUrl} alt="particle" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-75 mix-blend-screen" />
              )
            )}
            {activeEd.animationUrl && (() => {
              const animPos = activeEd.animationPos ?? { x: 50, y: 34, scale: 100 };
              return (
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDragMode('anim');
                  }}
                  onWheel={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const nextScale = Math.max(30, Math.min(240, animPos.scale + (e.deltaY < 0 ? 8 : -8)));
                    updateActiveEd({ animationPos: { ...animPos, scale: nextScale } });
                  }}
                  style={{
                    left: `${animPos.x}%`,
                    top: `${animPos.y}%`,
                    transform: `translate(-50%, -50%) scale(${animPos.scale / 100})`,
                  }}
                  title="拖动调整动画元素位置，拖动右下角或滚轮放大缩小"
                  className="group/anim absolute z-10 h-32 w-32 cursor-move rounded-xl border border-dashed border-sky-400/70 p-1 hover:border-sky-300"
                >
                  {activeEd.animationUrl.endsWith('.webm') ? (
                    <video src={activeEd.animationUrl} autoPlay loop muted playsInline className="pointer-events-none h-full w-full object-contain" />
                  ) : (
                    <img src={activeEd.animationUrl} alt="anim" className="pointer-events-none h-full w-full object-contain" />
                  )}
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      dragOriginRef.current = { clientX: e.clientX, clientY: e.clientY, scale: animPos.scale };
                      setDragMode('anim-resize');
                    }}
                    title="拖动右下角放大/缩小动画元素"
                    className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-zinc-950 bg-sky-400 shadow"
                  />
                </div>
              );
            })()}

            {/* Top HUD */}
            <div className="absolute left-2 right-2 top-2 z-20 flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => updateActiveEd({ subtitlePos: { x: 50, y: 68, scale: 100 }, animationPos: { x: 50, y: 34, scale: 100 } })}
                className="inline-flex items-center gap-1 rounded-md bg-black/70 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-black"
              >
                <RotateCcw className="h-2.5 w-2.5" /> 重置
              </button>
              <span className="rounded-md bg-black/70 px-2 py-0.5 text-[10px] text-zinc-200">
                字幕 {activeEd.subtitlePos.scale}%{activeEd.animationUrl ? ` · 元素 ${(activeEd.animationPos ?? { scale: 100 }).scale}%` : ''}
              </span>
            </div>

            {/* Draggable Live Rich Subtitle Overlay */}
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                setDragMode('sub');
              }}
              onWheel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const nextScale = Math.max(50, Math.min(200, activeEd.subtitlePos.scale + (e.deltaY < 0 ? 6 : -6)));
                updateActiveEd({ subtitlePos: { ...activeEd.subtitlePos, scale: nextScale } });
              }}
              style={{
                left: `${activeEd.subtitlePos.x}%`,
                top: `${activeEd.subtitlePos.y}%`,
                transform: `translate(-50%, -50%) scale(${activeEd.subtitlePos.scale / 100})`,
              }}
              title="拖动调整字幕位置，拖动右下角或滚轮放大缩小"
              className="absolute z-10 w-[86%] cursor-move rounded-lg border border-dashed border-amber-400/75 px-1.5 py-1 text-center"
            >
              <RichSubtitlePreview
                text={(activeEd.scriptText || '拖动此框可调整字幕位置').slice(0, 42)}
                styleObj={activeEd.subtitleStyle}
              />
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragOriginRef.current = { clientX: e.clientX, clientY: e.clientY, scale: activeEd.subtitlePos.scale };
                  setDragMode('sub-resize');
                }}
                title="拖动右下角放大/缩小字幕"
                className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-zinc-950 bg-amber-400 shadow"
              />
            </div>

            {/* Bottom Playback Bar */}
            <div className="absolute bottom-2 left-2 right-2 flex items-center gap-2 rounded-xl bg-black/75 px-2.5 py-1.5">
              <button type="button" onClick={togglePlay} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-600 text-white">
                {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              </button>
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-700">
                <div className="h-full bg-amber-500" style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }} />
              </div>
              <span className="font-mono text-[10px] text-zinc-300">
                {Math.floor(currentTime)}s / {Math.floor(duration)}s
              </span>
            </div>
            {activeEd.audioUrl && <audio ref={audioRef} src={activeEd.audioUrl} loop className="hidden" />}
          </div>

          {/* 6 Quick Slot Cards */}
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { tab: 'text_audio' as ResourceTab, label: '文案音频', val: activeEd.audioName || (activeEd.scriptText ? '已选文案' : '+ 选文案音频'), onClear: () => updateActiveEd({ audioId: undefined, audioName: undefined, audioUrl: undefined, scriptText: '' }) },
              { tab: 'video' as ResourceTab, label: '视频', val: activeEd.videoName || '+ 选视频', onClear: () => updateActiveEd({ videoId: undefined, videoName: undefined, videoUrl: undefined }) },
              { tab: 'subtitle' as ResourceTab, label: '字幕效果', val: activeEd.subtitleCode || '+ 选字幕', onClear: () => updateActiveEd({ subtitleCode: undefined, subtitleName: undefined, subtitleStyle: undefined }) },
              { tab: 'border' as ResourceTab, label: '动态边框', val: activeEd.borderCode || '+ 选边框', onClear: () => updateActiveEd({ borderCode: undefined, borderName: undefined, borderUrl: undefined }) },
              { tab: 'particle' as ResourceTab, label: '粒子特效', val: activeEd.particleCode || '+ 选粒子', onClear: () => updateActiveEd({ particleCode: undefined, particleName: undefined, particleUrl: undefined }) },
              { tab: 'animation' as ResourceTab, label: '动画元素', val: activeEd.animationCode || '+ 选动画', onClear: () => updateActiveEd({ animationCode: undefined, animationName: undefined, animationUrl: undefined }) },
            ].map((slot) => (
              <div
                key={slot.tab}
                onClick={() => setResTab(slot.tab)}
                className={`cursor-pointer rounded-xl border p-2 transition ${
                  resTab === slot.tab ? 'border-amber-500/60 bg-amber-500/10' : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] text-zinc-500">
                  <span>{slot.label}</span>
                  {!slot.val.startsWith('+') && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        slot.onClear();
                      }}
                      className="text-zinc-500 hover:text-rose-400"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
                <div className="mt-0.5 truncate text-[11px] font-medium text-zinc-200">{slot.val}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Resource Workspace */}
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto pr-1 text-xs">
          {/* Connect Resource Library Card */}
          {cloudPanelOpen || !cloudConnected ? (
            <div className="rounded-2xl border border-amber-500/40 bg-zinc-900/70 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-100">先连接资源库（不内置）</h3>
                {cloudConnected && (
                  <button type="button" onClick={() => setCloudPanelOpen(false)} className="text-zinc-400 hover:text-zinc-200">
                    收起
                  </button>
                )}
              </div>
              <p className="text-[11px] text-zinc-400">
                字幕效果、动态边框、粒子特效、动画元素均从字幕资源库实时拉取。把资源库链接粘贴进来连接一次（带 `?sort=latest` 也可），之后打开不用再填。
              </p>
              <div className="flex gap-2">
                <input
                  value={cloudUrlInput}
                  onChange={(e) => setCloudUrlInput(e.target.value)}
                  placeholder="粘贴字幕资源库链接，如 https://tl-subtitle-cloud.wheeler2026.workers.dev/"
                  className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  disabled={cloudConnecting}
                  onClick={handleConnectCloud}
                  className="rounded-xl bg-amber-600 px-5 py-2 font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                >
                  {cloudConnecting ? '连接中...' : '连接'}
                </button>
              </div>
              {cloudError && <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-300">{cloudError}</div>}
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-[11px]">
              <span className="flex items-center gap-1.5 text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> 已连接资源库：{cloudSavedUrl}
              </span>
              <div className="flex gap-3">
                <button type="button" onClick={() => setCloudPanelOpen(true)} className="text-zinc-300 hover:underline">
                  更换链接
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await api.disconnectCloud();
                    setCloudConnected(false);
                    setCloudItems([]);
                    setCloudCounts({});
                    setCloudPanelOpen(true);
                  }}
                  className="text-rose-400 hover:underline"
                >
                  断开
                </button>
              </div>
            </div>
          )}

          {/* 9 Category Tabs matching remote library */}
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'text_audio' as ResourceTab, label: '文案音频', sub: `${texts.length} 条 / ${audios.length} 音` },
              { id: 'video' as ResourceTab, label: '视频', sub: `${videos.length} 个` },
              { id: 'subtitle' as ResourceTab, label: '动态字幕', sub: cloudConnected ? `${cloudCounts['字幕'] ?? 0} 款` : '未连接' },
              { id: 'scroll' as ResourceTab, label: '滚动字幕', sub: cloudConnected ? `${cloudCounts['覆层'] ?? 0} 款` : '未连接' },
              { id: 'animation' as ResourceTab, label: '动画元素', sub: cloudConnected ? `${cloudCounts['动画小元素'] ?? 0} 款` : '未连接' },
              { id: 'particle' as ResourceTab, label: '粒子特效', sub: cloudConnected ? `${cloudCounts['粒子特效'] ?? 0} 款` : '未连接' },
              { id: 'border' as ResourceTab, label: '动态边框', sub: cloudConnected ? `${cloudCounts['动态边框'] ?? 0} 款` : '未连接' },
              { id: 'combo' as ResourceTab, label: '字幕组合', sub: cloudConnected ? `${cloudCounts['字幕组合'] ?? 0} 款` : '未连接' },
              { id: 'advent' as ResourceTab, label: '圣诞专区', sub: cloudConnected ? `${cloudCounts['advent'] ?? 0} 款` : '未连接' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setResTab(t.id)}
                className={`min-w-[92px] flex-1 rounded-xl border px-2.5 py-2 text-center transition ${
                  resTab === t.id ? 'border-amber-500 bg-amber-600 text-white' : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="font-semibold">{t.label}</div>
                <div className={`text-[10px] ${resTab === t.id ? 'text-amber-100' : 'text-zinc-500'}`}>{t.sub}</div>
              </button>
            ))}
          </div>

          {/* Tab Content */}
          {resTab === 'text_audio' && (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">文案 ({texts.length})</span>
                  <button type="button" onClick={onOpenTextImport} className="text-sky-400 hover:underline">+ 导入文案</button>
                </div>
                {texts.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => updateActiveEd({ textDocId: t.id, scriptText: t.body })}
                    className={`cursor-pointer rounded-xl border p-2.5 ${activeEd.textDocId === t.id ? 'border-amber-500 bg-amber-500/10' : 'border-zinc-800 bg-zinc-950'}`}
                  >
                    <div className="text-[11px] font-semibold text-zinc-200">{t.task_code} · {t.title}</div>
                    <div className="mt-1 line-clamp-2 text-[11px] text-zinc-400">{t.body}</div>
                  </div>
                ))}
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">音频 / 配音 / 音效 ({audios.length})</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!activeEd.scriptText.trim()) return showToast('请先选择或输入文案');
                        try {
                          const tts = await api.synthesizeVoice({ text: activeEd.scriptText });
                          updateActiveEd({ audioUrl: tts.url, audioName: 'AI生成配音.mp3' });
                          onReloadProject();
                          showToast('已一键生成配音并绑定到当前版');
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : '配音失败');
                        }
                      }}
                      className="text-emerald-400 hover:underline"
                    >
                      一键 AI 配音
                    </button>
                    <button type="button" onClick={onTriggerAudioUpload} className="text-amber-400 hover:underline">+ 上传音频/音效</button>
                  </div>
                </div>
                {audios.map((a) => (
                  <div
                    key={a.id}
                    className={`rounded-xl border p-2.5 ${activeEd.audioId === a.id || activeEd.bgmUrl === a.url ? 'border-amber-500 bg-amber-500/10' : 'border-zinc-800 bg-zinc-950'}`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-medium text-zinc-200">
                      <span className="truncate">{a.original_name}</span>
                      <span className="text-zinc-500">{a.duration.toFixed(1)}s</span>
                    </div>
                    <div className="mt-1.5 flex gap-2 text-[10px]">
                      <button
                        type="button"
                        onClick={() => updateActiveEd({ audioId: a.id, audioName: a.original_name, audioUrl: a.url })}
                        className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-200 hover:bg-amber-600"
                      >
                        设为配音
                      </button>
                      <button
                        type="button"
                        onClick={() => updateActiveEd({ bgmUrl: a.url, bgmName: a.original_name })}
                        className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-200 hover:bg-emerald-600"
                      >
                        设为背景音效(BGM)
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {resTab === 'video' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">点选视频换到「{activeEd.name}」，自动适应 9:16 预览</span>
                <button type="button" onClick={onTriggerVideoUpload} className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 font-semibold text-white">
                  <Upload className="h-3.5 w-3.5" /> + 导入视频
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {videos.map((v) => (
                  <div
                    key={v.id}
                    onClick={() => updateActiveEd({ videoId: v.id, videoName: v.original_name, videoUrl: v.url })}
                    className={`cursor-pointer overflow-hidden rounded-2xl border transition ${
                      activeEd.videoId === v.id ? 'border-amber-500 ring-2 ring-amber-500/30' : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-600'
                    }`}
                  >
                    <div className="relative h-36 bg-zinc-950">
                      {v.thumbnail_url ? <img src={v.thumbnail_url} alt={v.original_name} className="h-full w-full object-cover" /> : <video src={v.url} className="h-full w-full object-cover" muted />}
                      <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px]">{v.duration.toFixed(0)}s</span>
                    </div>
                    <div className="truncate p-2 text-[11px] font-medium text-zinc-200">{v.original_name}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {CLOUD_TABS.has(resTab) && (
            <div className="space-y-3">
              {!cloudConnected ? (
                <div className="rounded-2xl border border-dashed border-zinc-700 p-10 text-center text-zinc-400">
                  请先在上方粘贴字幕资源库链接并点击「连接」，连接成功后即可在此浏览并点选真实资源。
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-1 gap-2 min-w-[200px]">
                      <input
                        value={cloudQuery}
                        onChange={(e) => setCloudQuery(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && loadCloudTabItems(resTab as Exclude<ResourceTab, 'text_audio' | 'video'>, cloudQuery, cloudSort, 0, false)}
                        placeholder="查找编号或名称 (如 S-026 / 水彩 / 霓虹)"
                        className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5"
                      />
                      <button
                        type="button"
                        onClick={() => loadCloudTabItems(resTab as Exclude<ResourceTab, 'text_audio' | 'video'>, cloudQuery, cloudSort, 0, false)}
                        className="inline-flex items-center gap-1 rounded-xl bg-zinc-800 px-3 py-1.5 hover:bg-zinc-700"
                      >
                        <Search className="h-3.5 w-3.5" /> 查找 ({cloudItems.length}/{cloudTotal})
                      </button>
                    </div>
                    <div className="flex gap-1">
                      {[
                        { id: 'default', label: '综合推荐' },
                        { id: 'hot', label: '最多调用' },
                        { id: 'latest', label: '最新上新' },
                        { id: 'random', label: '随机洗牌' },
                      ].map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setCloudSort(s.id as typeof cloudSort)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] ${
                            cloudSort === s.id ? 'bg-amber-600 text-white' : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {cloudLoading && cloudItems.length === 0 ? (
                    <div className="py-12 text-center text-zinc-400">正在从资源库拉取...</div>
                  ) : (
                    <>
                      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                        {cloudItems.map((item) => {
                          const id = String(item.id);
                          const style = (item.style as Record<string, unknown>) || {};
                          const assets = (item.assets as Record<string, string>) || {};
                          const downloads = Number(item.downloads_total ?? 0);
                          const isHot = downloads >= 30 || Number(item.sort_weight ?? 0) >= 90;
                          const selected =
                            (['subtitle', 'scroll', 'combo', 'advent'].includes(resTab) && activeEd.subtitleCode === id) ||
                            (resTab === 'border' && activeEd.borderCode === id) ||
                            (resTab === 'particle' && activeEd.particleCode === id) ||
                            (resTab === 'animation' && activeEd.animationCode === id);

                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => handleSelectCloudItem(item, true)}
                              className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition ${
                                selected ? 'border-amber-500 ring-2 ring-amber-500/30 bg-zinc-900' : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-600'
                              }`}
                            >
                              <div
                                className="relative aspect-[9/16] w-full overflow-hidden flex items-center justify-center px-2"
                                style={{
                                  background:
                                    item.stage_bg === 'photo'
                                      ? 'radial-gradient(circle at 50% 25%, #3f4d36 0%, #242b1f 45%, #111315 100%)'
                                      : 'radial-gradient(circle at 50% 35%, #1e1b2e 0%, #09090d 100%)',
                                }}
                              >
                                {isHot && (
                                  <span className="absolute left-2 top-2 z-10 inline-flex items-center gap-0.5 rounded-full bg-amber-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                    <Flame className="h-2.5 w-2.5" /> 爆款
                                  </span>
                                )}
                                {selected && (
                                  <span className="absolute right-2 top-2 z-10 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                                    已选用
                                  </span>
                                )}

                                {assets.webm_alpha_url ? (
                                  <video
                                    src={assets.webm_alpha_url}
                                    poster={assets.poster_url || undefined}
                                    autoPlay
                                    loop
                                    muted
                                    playsInline
                                    className="h-full w-full object-contain"
                                  />
                                ) : assets.poster_url ? (
                                  <img src={assets.poster_url} alt={id} className="h-full w-full object-contain" />
                                ) : (
                                  <RichSubtitlePreview
                                    text={String((style.sample_text as string) || 'Ang Diyos ay laging gumagabay')}
                                    styleObj={style}
                                    compact
                                  />
                                )}
                              </div>

                              <div className="p-2.5 space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-mono font-bold text-zinc-100">{id}</span>
                                  <span className="text-[10px] text-zinc-500">调用 {downloads}</span>
                                </div>
                                <div className="line-clamp-1 text-[11px] text-zinc-300">{String(item.name)}</div>
                                <div className="flex items-center justify-between pt-0.5">
                                  <span className="text-[10px] text-zinc-500">{String(item.font_family || item.category)}</span>
                                  <span
                                    role="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingSubItem(item);
                                    }}
                                    className="inline-flex items-center gap-0.5 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-amber-300 hover:bg-amber-600 hover:text-white"
                                  >
                                    <Sliders className="h-2.5 w-2.5" /> 精调
                                  </span>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {cloudItems.length < cloudTotal && (
                        <div className="flex items-center justify-center gap-3 py-3">
                          <span className="text-[11px] text-zinc-400">
                            当前已加载 {cloudItems.length} / {cloudTotal} 款
                          </span>
                          <button
                            type="button"
                            disabled={cloudLoading}
                            onClick={() =>
                              loadCloudTabItems(
                                resTab as Exclude<ResourceTab, 'text_audio' | 'video'>,
                                cloudQuery,
                                cloudSort,
                                cloudOffset + 60,
                                true
                              )
                            }
                            className="rounded-xl bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-100 hover:bg-amber-600 disabled:opacity-50"
                          >
                            {cloudLoading ? '加载中...' : '加载更多 (+60 款)'}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {editingSubItem && (
        <SubtitleEditorModal
          item={editingSubItem}
          initialStyle={activeEd.subtitleCode === String(editingSubItem.id) ? (activeEd.subtitleStyle as CustomSubtitleStyle) : undefined}
          onClose={() => setEditingSubItem(null)}
          onSave={async (customStyle) => {
            const imported = await api.importCloudItem(editingSubItem).catch(() => null);
            const id = String(editingSubItem.id);
            const name = String(editingSubItem.name || id);
            const cat = String(editingSubItem.category || '');
            if (cat === '动态边框') {
              updateActiveEd({ borderCode: id, borderName: name, borderUrl: imported?.localUrl });
            } else if (cat === '粒子特效') {
              updateActiveEd({ particleCode: id, particleName: name, particleUrl: imported?.localUrl });
            } else if (cat === '动画小元素') {
              updateActiveEd({
                animationCode: id,
                animationName: name,
                animationUrl: imported?.localUrl,
                animationPos: {
                  x: 50 + (customStyle.offsetXPercent ?? 0),
                  y: 34 + (customStyle.offsetYPercent ?? 0),
                  scale: customStyle.scalePercent ?? 100,
                },
              });
            } else {
              updateActiveEd({
                subtitleCode: customStyle.customCode || id,
                subtitleName: name,
                subtitleStyle: customStyle as unknown as Record<string, unknown>,
                subtitlePos: {
                  ...activeEd.subtitlePos,
                  scale: customStyle.scalePercent ?? activeEd.subtitlePos.scale,
                },
              });
            }
          }}
        />
      )}
    </div>
  );
}
