import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  Download,
  Flame,
  FolderOpen,
  Layers,
  Loader2,
  Pause,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sliders,
  Stamp,
  Star,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useT } from '../i18n';
import { useMuseStore } from '../store/useMuseStore';
import type { AudioAssetItem, TextDocumentItem, VideoAssetItem } from '../types';
import { DEFAULT_MOTION, type LayerMotion, MOTION_OPTIONS, motionAt } from '../utils/layerMotion';
import { DEFAULT_VIDEO_ADJUST, type VideoAdjust, videoAdjustToCssFilter } from '../utils/videoAdjust';
import { ensureOriginKernelLoaded, OriginSubtitleCanvas, renderSubtitleCuesToPngs, resetOriginKernelCache, splitScriptToTimedCues } from './OriginSubtitleCanvas';
import { CustomAssetModal, type CustomAssetCategory } from './CustomAssetModal';
import { GroupTemplateModal, type StudioGroup, type StudioPresetTemplate } from './GroupTemplateModal';
import { type CustomSubtitleStyle, SubtitleEditorModal } from './SubtitleEditorModal';
import { TextAudioModal } from './TextAudioModal';
import { VideoAdjustModal } from './VideoAdjustModal';
import { DEFAULT_WATERMARK, WatermarkModal, type WatermarkSettings } from './WatermarkModal';

const LOCAL_SUBTITLE_PRESETS: Array<Record<string, unknown>> = [
  {
    id: 'LOCAL-01',
    name: 'LOCAL-01_黑字白光流动出字',
    category: '字幕',
    font_family: 'Liberation Serif',
    downloads_total: 999,
    sort_weight: 999,
    stage_bg: 'photo',
    _cloudLabel: '本地新款',
    _isLocalPreset: true,
    assets: {},
    style: {
      localEffect: 'black_white_glow_flow',
      sample_text: 'Panginoon,\nsalamat',
      font_family: 'Liberation Serif',
      typography: {
        font_family: 'Liberation Serif',
        fontsize_1080p: 68,
      },
      colors: {
        text: '#111111',
        highlight: '#FFFFFF',
        outline: '#FFFFFF',
        outline_width_px: 5,
        shadow: '#FFFFFF',
        shadow_blur: 18,
      },
    },
  },
  {
    id: 'LOCAL-02',
    name: 'LOCAL-02_Reels全屏平铺_阶梯底框',
    category: '字幕',
    font_family: 'Be Vietnam Pro',
    downloads_total: 998,
    sort_weight: 998,
    stage_bg: 'photo',
    _cloudLabel: 'Reels平铺',
    _isLocalPreset: true,
    assets: {},
    style: {
      localEffect: 'reels_tiled_prayer',
      tiledFullScreen: true,
      tiledTitle: 'PAGALINGIN MO AKO',
      tiledTitleStyle: 'pill',
      tiledTitleBgColor: '#165B25',
      tiledTitleBorderColor: '#FACC15',
      tiledLineBg: true,
      tiledKaraoke: false,
      bgColor: '#4A192C',
      bgOpacity: 88,
      bgRadius: 10,
      sample_text:
        'Panginoon Ama sa Langit, hipuin Mo po ang bawat bahagi ng aking katawan at pagalingin ang anumang bahaging may iniindang sakit. Alisin Mo po ang aking mga kirot, karamdaman, at mga alalahanin. Ibalik Mo ang aking lakas, payapain ang aking isipan, at punuin ang aking puso ng pag-asa.',
      font_family: 'Be Vietnam Pro',
      typography: {
        font_family: 'Be Vietnam Pro',
        fontsize_1080p: 42,
      },
      colors: {
        text: '#FFFFFF',
        highlight: '#FDE047',
        outline: '#000000',
        outline_width_px: 2,
      },
    },
  },
  {
    id: 'LOCAL-03',
    name: 'LOCAL-03_Reels全屏平铺_金字长文',
    category: '字幕',
    font_family: 'Be Vietnam Pro',
    downloads_total: 997,
    sort_weight: 997,
    stage_bg: 'dark',
    _cloudLabel: 'Reels平铺',
    _isLocalPreset: true,
    assets: {},
    style: {
      localEffect: 'reels_tiled_prayer',
      tiledFullScreen: true,
      tiledTitle: 'SINSERONG\nPANALANGIN',
      tiledTitleStyle: 'gold3d',
      tiledLineBg: false,
      tiledKaraoke: false,
      sample_text:
        'Lord, maraming salamat po sa araw na ito. Hindi ko po alam kung ano ang inilaan Mo para sa akin ngayong araw, ngunit patuloy po akong umaasa na ito ay magiging mabuti. At kung hindi man po maging magaan ang araw na ito, alam kong sasamahan at tutulungan Mo ako.',
      font_family: 'Be Vietnam Pro',
      typography: {
        font_family: 'Be Vietnam Pro',
        fontsize_1080p: 42,
      },
      colors: {
        text: '#FFFFFF',
        highlight: '#FDE047',
        outline: '#000000',
        outline_width_px: 4,
      },
    },
  },
];

/**
 * Renders a cloud video/poster card with graceful 404 fallback, instant poster-underneath
 * buffering (prevents black flashes), and reliable hover-to-play WebM preview.
 */
function CloudMediaPreview({
  id,
  name,
  webmAlphaUrl,
  previewWebmUrl,
  posterUrl,
  active,
}: {
  id: string;
  name: string;
  webmAlphaUrl?: string;
  previewWebmUrl?: string;
  posterUrl?: string;
  active: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [posterFailed, setPosterFailed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [useFallbackWebm, setUseFallbackWebm] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const primaryVideoUrl = !useFallbackWebm && previewWebmUrl ? previewWebmUrl : webmAlphaUrl;

  useEffect(() => {
    setVideoReady(false);
    setVideoFailed(false);
  }, [active, primaryVideoUrl]);

  useEffect(() => {
    if (!active || !primaryVideoUrl || videoFailed) return;
    const el = videoRef.current;
    if (el) {
      el.play().catch(() => {});
    }
  }, [active, primaryVideoUrl, videoFailed]);

  const showVideo = Boolean(primaryVideoUrl) && (active || (!posterUrl || posterFailed)) && !videoFailed;
  const bothFailed = (!posterUrl || posterFailed) && (!primaryVideoUrl || videoFailed);

  if (bothFailed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center">
        <div className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-700/80 bg-zinc-900/90 text-[10px] text-zinc-400">
          暂缺
        </div>
        <div className="text-[10px] font-medium text-zinc-300 line-clamp-2">{name || id}</div>
        <div className="rounded bg-zinc-800/90 px-1.5 py-0.5 text-[9px] text-zinc-500">远端未上传</div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full items-center justify-center">
      {posterUrl && !posterFailed && (!showVideo || !videoReady) && (
        <img
          src={posterUrl}
          alt={id}
          loading="lazy"
          onError={() => setPosterFailed(true)}
          className="h-full w-full object-contain"
        />
      )}

      {showVideo && primaryVideoUrl && (
        <video
          key={primaryVideoUrl}
          ref={videoRef}
          src={active ? primaryVideoUrl : `${primaryVideoUrl}#t=0.5`}
          autoPlay={active}
          loop={active}
          muted
          playsInline
          preload={active ? 'auto' : 'metadata'}
          onCanPlay={() => {
            setVideoReady(true);
            if (active) videoRef.current?.play().catch(() => {});
          }}
          onPlaying={() => setVideoReady(true)}
          onError={() => {
            if (!useFallbackWebm && previewWebmUrl && webmAlphaUrl && previewWebmUrl !== webmAlphaUrl) {
              setUseFallbackWebm(true);
            } else {
              setVideoFailed(true);
            }
          }}
          className={`h-full w-full object-contain ${
            posterUrl && !posterFailed && !videoReady ? 'absolute inset-0 opacity-0' : 'opacity-100'
          }`}
        />
      )}

      {!active && primaryVideoUrl && !videoFailed && (
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[9px] text-zinc-300">
          悬停动效
        </span>
      )}
      {active && primaryVideoUrl && !videoReady && !videoFailed && (
        <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-[9px] text-amber-300">
          <Loader2 className="h-2.5 w-2.5 animate-spin" /> 加载中
        </span>
      )}
    </div>
  );
}

export interface StudioAnimationLayer {
  id: string;
  code: string;
  name: string;
  url: string;
  x: number;
  y: number;
  scale: number;
  motion: LayerMotion;
}

export interface StudioEdition {
  id: string;
  name: string;
  selectedForExport?: boolean;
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
  videoAdjust?: VideoAdjust;
  videoLayout?: { x: number; y: number; wPct: number; hPct: number };
  videoDims?: { width: number; height: number };
  videoCrop?: { xPct: number; zoom: number };
  subtitleCode?: string;
  subtitleName?: string;
  subtitleItem?: Record<string, unknown>;
  subtitleStyle?: Record<string, unknown>;
  srtCues?: Array<{ startSec: number; endSec: number; text: string }>;
  subtitlePos: { x: number; y: number; scale: number };
  borderCode?: string;
  borderName?: string;
  borderUrl?: string;
  borderPos?: { x: number; y: number; scale: number };
  particleCode?: string;
  particleName?: string;
  particleUrl?: string;
  animationCode?: string;
  animationName?: string;
  animationUrl?: string;
  animationPos?: { x: number; y: number; scale: number };
  animationLayers?: StudioAnimationLayer[];
  overlayAboveSubtitle?: boolean;
  groupId?: string;
  exportedUrl?: string;
  exportedWebmUrl?: string;
}

type ResourceTab =
  | 'text_audio'
  | 'video'
  | 'subtitle'
  | 'scroll'
  | 'animation'
  | 'particle'
  | 'border';

const CLOUD_CAT_MAP: Record<Exclude<ResourceTab, 'text_audio' | 'video'>, string> = {
  subtitle: '字幕',
  scroll: '覆层',
  animation: '动画小元素',
  particle: '粒子特效',
  border: '动态边框',
};

const CLOUD_TABS = new Set<ResourceTab>(['subtitle', 'scroll', 'animation', 'particle', 'border']);

const loadedFontCache = new Set<string>();
function ensureCloudFontLoaded(assets?: Record<string, unknown>) {
  const fonts = Array.isArray(assets?.required_fonts) ? (assets.required_fonts as Array<{ family?: string; url?: string }>) : [];
  for (const f of fonts) {
    if (!f?.family || !f?.url || loadedFontCache.has(f.family)) continue;
    loadedFontCache.add(f.family);
    try {
      const face = new FontFace(f.family, `url(${f.url})`);
      face.load().then((loaded) => document.fonts.add(loaded)).catch(() => {});
    } catch {}
  }
}

function RichSubtitlePreview({
  text,
  styleObj,
  assetsObj,
  compact = false,
  animate = true,
}: {
  text: string;
  styleObj?: Record<string, unknown>;
  assetsObj?: Record<string, unknown>;
  compact?: boolean;
  animate?: boolean;
}) {
  useEffect(() => {
    ensureCloudFontLoaded(assetsObj);
  }, [assetsObj]);

  const raw = (styleObj?.raw as Record<string, unknown>) || styleObj || {};
  const layers = Array.isArray(raw.layers) ? (raw.layers as Array<Record<string, unknown>>) : null;
  const scrollLayer = layers ? layers.find((l) => l.type === 'scroll') || layers[0] : null;
  const maskLayer = layers ? layers.find((l) => l.type === 'solid_mask') : null;

  const rsp = (raw.raw_style_params as Record<string, unknown>) || {};
  const colors = (raw.colors as Record<string, string | number | null>) || (styleObj as Record<string, string | number | null>) || {};
  const typo = (raw.typography as Record<string, unknown>) || {};

  const effectiveText =
    scrollLayer && typeof scrollLayer.content === 'string' && scrollLayer.content.trim()
      ? scrollLayer.content
      : text;

  const rawColorStr = String(rsp.color_text || colors.text || colors.color || '#FFFFFF');
  const firstSolidColor = rawColorStr.includes(',') ? rawColorStr.split(',')[0].trim() : rawColorStr;
  const textColor = scrollLayer ? String(scrollLayer.color || '#FFFFFF') : firstSolidColor;

  const gradColorsRaw = String(rsp.text_gradient_colors || colors.gradient_colors || (rawColorStr.includes(',') ? rawColorStr : ''));
  const hasGradient = Boolean(rsp.text_gradient_enabled || colors.gradient_text_enabled || rawColorStr.includes(',')) && gradColorsRaw.includes(',');
  const gradDir = String(rsp.text_gradient_direction || 'vertical') === 'horizontal' ? 'to right' : 'to bottom';
  const gradList = gradColorsRaw.split(',').map((s) => s.trim()).filter(Boolean);

  const highEnabled = rsp.highlight_enabled !== false && rsp.karaoke_highlight !== false;
  const highColor = scrollLayer
    ? String(scrollLayer.scroll_tw_active_color || scrollLayer.scroll_title_color || '#FACC15')
    : String(rsp.color_high || colors.highlight || colors.highlightColor || '#FACC15');
  const highBg = styleObj?.highlightBg
    ? String(styleObj.highlightBg)
    : rsp.color_high_bg && (rsp.dynamic_box || rsp.opacity_high_bg)
      ? String(rsp.color_high_bg)
      : colors.highlight_bg
        ? String(colors.highlight_bg)
        : undefined;
  const highScale = Number(rsp.highlight_scale ?? 112) / 100;

  const outlineEnabled = scrollLayer
    ? Boolean(scrollLayer.use_stroke && Number(scrollLayer.stroke_width ?? 0) > 0)
    : styleObj?.outlineEnabled !== undefined
      ? Boolean(styleObj.outlineEnabled)
      : rsp.use_stroke !== undefined
        ? Boolean(rsp.use_stroke)
        : true;
  const outlineColor = scrollLayer
    ? String(scrollLayer.stroke_color || '#000000')
    : String(rsp.color_outline || colors.outline || colors.outlineColor || '#000000');
  const outlineW = scrollLayer
    ? Number(scrollLayer.stroke_width ?? 2)
    : Number(styleObj?.outlineWidth ?? rsp.border_width ?? colors.outline_width_px ?? 3);

  const shadowColor = String(rsp.color_shadow || colors.shadow || '#000000');
  const shadowBlur = Number(rsp.shadow_blur ?? colors.shadow_blur ?? 6);
  const shadowOffY = Number(rsp.shadow_offset_y ?? 2);

  const bgEnabled = scrollLayer
    ? Boolean(scrollLayer.bg_enabled || scrollLayer.scroll_body_bg_enabled)
    : styleObj?.bgBox !== undefined
      ? Boolean(styleObj.bgBox)
      : Boolean(rsp.use_box || colors.box_bg || colors.bgColor);
  const boxBg = bgEnabled
    ? String(scrollLayer?.bg_color || scrollLayer?.scroll_body_bg_color || rsp.color_bg || colors.box_bg || colors.bgColor || '#1E3A8A')
    : undefined;
  const boxOpacity = scrollLayer
    ? Math.round((Number(scrollLayer.bg_opacity ?? scrollLayer.scroll_body_bg_opacity ?? 180) / 255) * 100)
    : rsp.opacity_bg !== undefined
      ? Math.round((Number(rsp.opacity_bg) / 255) * 100)
      : Number(styleObj?.bgOpacity ?? 92);
  const boxRadius = scrollLayer
    ? Number(scrollLayer.bg_radius ?? scrollLayer.scroll_body_bg_radius ?? 8)
    : Number(styleObj?.bgRadius ?? rsp.box_radius ?? colors.box_radius_px ?? 8);
  const fontFamily = scrollLayer
    ? String(scrollLayer.font_family || 'system-ui, sans-serif')
    : String(rsp.font_family || typo.font_family || styleObj?.fontFamily || 'system-ui, sans-serif');
  const isItalic = Boolean(rsp.italic || typo.italic);
  const isUppercase = Boolean(rsp.uppercase || typo.uppercase || rsp.text_transform === 'uppercase');
  const isStatic = styleObj?.animation === '静态无动效' || styleObj?.animation === '静态完整显示' || !highEnabled;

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
    if (!animate || isStatic || count <= 1) return;
    const timer = setInterval(() => setTick((t) => (t + 1) % count), scrollLayer ? 900 : 460);
    return () => clearInterval(timer);
  }, [animate, isStatic, scrollLayer, scrollLines.length, words.length]);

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
        fontWeight: typo.bold === false || rsp.bold === false ? 500 : 800,
        fontStyle: isItalic ? 'italic' : 'normal',
        textTransform: isUppercase ? 'uppercase' : 'none',
        lineHeight: styleObj?.lineHeightPercent ? `${styleObj.lineHeightPercent}%` : undefined,
        letterSpacing: styleObj?.letterSpacingPx !== undefined ? `${styleObj.letterSpacingPx}px` : rsp.letter_spacing ? `${rsp.letter_spacing}px` : undefined,
        backgroundColor: boxBg ? hexToRgba(boxBg, boxOpacity) : 'transparent',
        borderRadius: boxBg ? `${boxRadius}px` : undefined,
        padding: boxBg ? (compact ? '4px 8px' : '6px 12px') : undefined,
        textShadow:
          outlineEnabled && outlineColor
            ? `0 0 ${Math.min(12, outlineW * 1.2)}px ${outlineColor}, -1px -1px 0 ${outlineColor}, 1px -1px 0 ${outlineColor}, -1px 1px 0 ${outlineColor}, 1px 1px 0 ${outlineColor}, 0 ${shadowOffY}px ${shadowBlur}px ${shadowColor}`
            : `0 ${shadowOffY}px ${shadowBlur}px ${shadowColor}`,
      }}
    >
      {words.map((w, i) =>
        i === highIdx ? (
          <span
            key={i}
            className="mx-0.5 inline-block rounded px-1 transition-transform duration-150"
            style={{
              color: highColor,
              backgroundColor: highBg || 'transparent',
              transform: `scale(${Math.max(1.05, Math.min(1.25, highScale))})`,
            }}
          >
            {w}
          </span>
        ) : (
          <span
            key={i}
            style={
              hasGradient && gradList.length >= 2
                ? {
                    backgroundImage: `linear-gradient(${gradDir}, ${gradList.join(', ')})`,
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                  }
                : { color: textColor }
            }
          >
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
  const { t } = useT();

  const editionsStorageKey = `muse_studio_editions_${projectId || 'default'}`;
  const activeEdStorageKey = `muse_studio_active_ed_${projectId || 'default'}`;
  const watermarkStorageKey = `muse_studio_watermark_${projectId || 'default'}`;

  const [editions, setEditions] = useState<StudioEdition[]>(() => {
    try {
      const saved = localStorage.getItem(`muse_studio_editions_${projectId || 'default'}`);
      if (saved) {
        const parsed = JSON.parse(saved) as StudioEdition[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [
      {
        id: 'ed-1',
        name: '第 1 版',
        selectedForExport: true,
        scriptText: '',
        subtitlePos: { x: 50, y: 68, scale: 100 },
        animationPos: { x: 50, y: 34, scale: 100 },
        animationLayers: [],
      },
    ];
  });
  const [activeEdId, setActiveEdId] = useState<string>(() => {
    try {
      return localStorage.getItem(`muse_studio_active_ed_${projectId || 'default'}`) || 'ed-1';
    } catch {
      return 'ed-1';
    }
  });
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  const [activeLayerMode, setActiveLayerMode] = useState<'video' | 'subtitle' | 'element' | 'border' | 'particle' | 'watermark'>('subtitle');
  const [resTab, setResTab] = useState<ResourceTab>('subtitle');

  // Modals & Drawers
  const [watermark, setWatermark] = useState<WatermarkSettings>(() => {
    try {
      const saved = localStorage.getItem(`muse_studio_watermark_${projectId || 'default'}`);
      if (saved) return { ...DEFAULT_WATERMARK, ...(JSON.parse(saved) as Partial<WatermarkSettings>) };
    } catch {
      // ignore
    }
    return DEFAULT_WATERMARK;
  });

  useEffect(() => {
    try {
      localStorage.setItem(editionsStorageKey, JSON.stringify(editions));
    } catch {
      // ignore quota error
    }
  }, [editionsStorageKey, editions]);

  useEffect(() => {
    try {
      localStorage.setItem(activeEdStorageKey, activeEdId);
    } catch {
      // ignore
    }
  }, [activeEdStorageKey, activeEdId]);

  useEffect(() => {
    try {
      localStorage.setItem(watermarkStorageKey, JSON.stringify(watermark));
    } catch {
      // ignore
    }
  }, [watermarkStorageKey, watermark]);
  const [watermarkModalOpen, setWatermarkModalOpen] = useState(false);
  const [videoAdjustModalOpen, setVideoAdjustModalOpen] = useState(false);
  const [textAudioModalOpen, setTextAudioModalOpen] = useState(false);
  const [textAudioDefaultType, setTextAudioDefaultType] = useState<'auto' | 'short' | 'long'>('auto');
  const [customAssetModalOpen, setCustomAssetModalOpen] = useState(false);
  const [showCustomAssets, setShowCustomAssets] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('muse_show_custom_assets');
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  });
  const [pinCustomAssets, setPinCustomAssets] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('muse_pin_custom_assets');
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  });
  const [customAssets, setCustomAssets] = useState<Array<Record<string, unknown>>>([]);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groups, setGroups] = useState<StudioGroup[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('muse_studio_groups') || '[]') as StudioGroup[];
    } catch {
      return [];
    }
  });
  const [templates, setTemplates] = useState<StudioPresetTemplate[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('muse_studio_templates') || '[]') as StudioPresetTemplate[];
    } catch {
      return [];
    }
  });
  const [animDrawerOpen, setAnimDrawerOpen] = useState(true);
  const [motionDrawerOpen, setMotionDrawerOpen] = useState(true);
  const motionRafRef = useRef<number | null>(null);

  const triggerPreviewMotionOnce = (durSec: number, delaySec: number) => {
    if (motionRafRef.current) cancelAnimationFrame(motionRafRef.current);
    const totalMs = Math.max(300, (durSec + delaySec + 0.15) * 1000);
    const start = performance.now();
    const tick = (now: number) => {
      const elapsedSec = (now - start) / 1000;
      setCurrentTime(elapsedSec);
      if (now - start < totalMs) {
        motionRafRef.current = requestAnimationFrame(tick);
      } else {
        motionRafRef.current = null;
      }
    };
    motionRafRef.current = requestAnimationFrame(tick);
  };

  // Batch delete selection for scripts & videos in Studio
  const [selectedTextIds, setSelectedTextIds] = useState<Set<string>>(new Set());
  const [selectedVideoIds, setSelectedVideoIds] = useState<Set<string>>(new Set());
  const lastClickedVideoIdxRef = useRef<number | null>(null);
  const videoGridRef = useRef<HTMLDivElement | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoUrlBusy, setVideoUrlBusy] = useState(false);
  const [batchUrlModalOpen, setBatchUrlModalOpen] = useState(false);
  const [batchUrlText, setBatchUrlText] = useState('');
  const [batchUrlBusy, setBatchUrlBusy] = useState(false);
  const [alignBusy, setAlignBusy] = useState(false);
  const mediaPairsInputRef = useRef<HTMLInputElement | null>(null);

  const [cloudUrlInput, setCloudUrlInput] = useState('');
  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudSavedUrl, setCloudSavedUrl] = useState('');
  const [cloudLibraries, setCloudLibraries] = useState<Array<{ url: string; label: string; enabled?: boolean; total: number }>>([]);
  const [addCloudOpen, setAddCloudOpen] = useState(false);
  const [addCloudUrlInput, setAddCloudUrlInput] = useState('');
  const [syncingClouds, setSyncingClouds] = useState(false);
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
  const [hoveredCloudId, setHoveredCloudId] = useState<string | null>(null);
  const [editingSubItem, setEditingSubItem] = useState<Record<string, unknown> | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [dragMode, setDragMode] = useState<
    null | 'video' | 'video-w' | 'video-h' | 'video-scale' | 'sub' | 'sub-resize' | 'anim' | 'anim-resize' | 'border' | 'border-resize' | 'wm'
  >(null);
  const dragOriginRef = useRef<{ clientX: number; clientY: number; scale: number; wPct?: number; hPct?: number }>({
    clientX: 0,
    clientY: 0,
    scale: 100,
  });
  const [exporting, setExporting] = useState(false);
  const [exportPickerOpen, setExportPickerOpen] = useState(false);
  const [exportDir, setExportDir] = useState<string>(() => {
    try {
      return localStorage.getItem('muse_export_dir') || '';
    } catch {
      return '';
    }
  });
  const [exportElapsedSec, setExportElapsedSec] = useState(0);
  const [exportProgress, setExportProgress] = useState<{
    current: number;
    total: number;
    currentName: string;
    percent: number;
    done?: boolean;
    elapsedSec?: number;
    savedItems?: Array<{ name: string; path: string; url: string }>;
  } | null>(null);
  const exportCancelRef = useRef(false);

  useEffect(() => {
    if (!exporting) {
      setExportElapsedSec(0);
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - start) / 1000);
      setExportElapsedSec(elapsed);
      setExportProgress((prev) => {
        if (!prev || prev.done) return prev;
        const basePct = Math.round((prev.current / Math.max(1, prev.total)) * 100);
        const spanPct = Math.round(100 / Math.max(1, prev.total));
        const smoothInItem = Math.round(spanPct * 0.88 * (1 - Math.exp(-elapsed / 10)));
        const nextPct = Math.max(prev.percent, Math.min(95, basePct + Math.max(12, smoothInItem)));
        return nextPct === prev.percent ? prev : { ...prev, percent: nextPct };
      });
    }, 500);
    return () => clearInterval(timer);
  }, [exporting]);

  const activeEd = editions.find((e) => e.id === activeEdId) ?? editions[0];

  useEffect(() => {
    if (activeEd?.audioUrl) {
      if (audioDuration > 0) setDuration(audioDuration);
    } else {
      setDuration(videoDuration);
    }
  }, [activeEd?.audioUrl, audioDuration, videoDuration]);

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
          setCloudLibraries(cfg.libraries || [{ url: cfg.url, label: '资源库', enabled: true, total: cfg.total || 0 }]);
          setCloudCounts(cfg.categoryCounts || {});
          setCloudPanelOpen(false);
          // Background auto-sync to pick up any newly added remote items on startup
          api
            .syncCloudLibraries()
            .then((synced) => {
              if (synced.connected) {
                setCloudLibraries(synced.libraries || []);
                setCloudCounts(synced.categoryCounts || {});
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  const loadCustomAssetsForTab = async (tab: ResourceTab) => {
    if (!CLOUD_TABS.has(tab)) {
      setCustomAssets([]);
      return;
    }
    try {
      const list = await api.listAssets({ folder: `custom-${tab}` });
      const mapped = (list || []).map((a) => ({
        id: `CUSTOM-${a.id.slice(-6).toUpperCase()}`,
        _assetId: a.id,
        _isCustomAsset: true,
        _cloudLabel: '本地自定义',
        name: a.name,
        category: CLOUD_CAT_MAP[tab as Exclude<ResourceTab, 'text_audio' | 'video'>] || tab,
        font_family: '本地素材',
        downloads_total: 0,
        localUrl: a.url,
        assets: a.url.toLowerCase().endsWith('.webm') || a.url.toLowerCase().endsWith('.mp4')
          ? { webm_alpha_url: a.url, poster_url: a.thumbnail_url || undefined }
          : { poster_url: a.url },
        style: {},
      }));
      setCustomAssets(mapped);
    } catch {
      setCustomAssets([]);
    }
  };

  useEffect(() => {
    loadCustomAssetsForTab(resTab);
  }, [resTab]);

  useEffect(() => {
    if (!activeEd) return;
    const patch: Partial<StudioEdition> = {};
    if (!activeEd.textDocId && texts[0]) {
      patch.textDocId = texts[0].id;
      patch.scriptText = texts[0].body;
      const paired = texts[0].paired_audio_id ? audios.find((a) => a.id === texts[0].paired_audio_id) : undefined;
      if (paired && !activeEd.audioId) {
        patch.audioId = paired.id;
        patch.audioName = paired.original_name;
        patch.audioUrl = paired.url;
      }
    }
    if (!activeEd.audioId && !patch.audioId && audios[0]) {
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

  const [cloudPriorityUrl, setCloudPriorityUrl] = useState<string>('');
  const cloudReqSeqRef = useRef(0);

  const loadCloudTabItems = async (
    tab: Exclude<ResourceTab, 'text_audio' | 'video'>,
    q = cloudQuery,
    sort = cloudSort,
    offset = 0,
    append = false,
    priorityUrl = cloudPriorityUrl
  ) => {
    if (!cloudConnected) return;
    const reqId = ++cloudReqSeqRef.current;
    if (!append) setCloudItems([]);
    setCloudLoading(true);
    setCloudError(null);
    try {
      const cat = CLOUD_CAT_MAP[tab];
      const res = await api.fetchCloudCatalog({ cat, q, sort, offset, limit: 24, priority: priorityUrl || undefined });
      if (reqId !== cloudReqSeqRef.current) return;
      const remoteItems = res.items || [];
      const qLower = (q || '').trim().toLowerCase();
      const localMatches =
        tab === 'subtitle' && offset === 0
          ? LOCAL_SUBTITLE_PRESETS.filter(
              (p) =>
                !qLower ||
                String(p.id).toLowerCase().includes(qLower) ||
                String(p.name).toLowerCase().includes(qLower)
            )
          : [];
      const merged = append ? undefined : [...localMatches, ...remoteItems];
      setCloudItems((prev) => (append ? [...prev, ...remoteItems] : merged || remoteItems));
      setCloudTotal((res.total || 0) + (tab === 'subtitle' ? LOCAL_SUBTITLE_PRESETS.length : 0));
      setCloudOffset(offset);
      if (res.category_counts) setCloudCounts(res.category_counts);
    } catch (err) {
      if (reqId !== cloudReqSeqRef.current) return;
      setCloudError(err instanceof Error ? err.message : '拉取资源库失败');
    } finally {
      if (reqId === cloudReqSeqRef.current) {
        setCloudLoading(false);
      }
    }
  };

  const [originKernelReady, setOriginKernelReady] = useState(Boolean(window.__vnBridge));

  useEffect(() => {
    if (cloudConnected) {
      resetOriginKernelCache();
      ensureOriginKernelLoaded(cloudSavedUrl).then((ok) => setOriginKernelReady(ok));
    }
  }, [cloudConnected, cloudSavedUrl]);

  const cloudLibKey = cloudLibraries.map((l) => `${l.url}:${l.enabled !== false}:${l.total}`).join('|');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (document.activeElement as HTMLElement)?.isContentEditable) return;
      if (activeLayerMode === 'element') {
        const layers = activeEd.animationLayers ?? [];
        if (layers.length === 0 && activeEd.animationUrl) {
          e.preventDefault();
          updateActiveEd({ animationLayers: [], animationCode: undefined, animationName: undefined, animationUrl: undefined, animationPos: undefined });
          setActiveLayerId(null);
          showToast('已删除动画元素');
          return;
        }
        const target = layers.find((l) => l.id === activeLayerId) || layers[0];
        if (!target) return;
        e.preventDefault();
        const rest = layers.filter((l) => l.id !== target.id);
        updateActiveEd({
          animationLayers: rest,
          ...(rest.length === 0 ? { animationCode: undefined, animationName: undefined, animationUrl: undefined, animationPos: undefined } : {}),
        });
        setActiveLayerId(rest[0]?.id || null);
        showToast(`已删除动画元素「${target.code}」`);
      } else if (activeLayerMode === 'border' && activeEd.borderUrl) {
        e.preventDefault();
        updateActiveEd({ borderCode: undefined, borderName: undefined, borderUrl: undefined, borderPos: undefined });
        setActiveLayerMode('subtitle');
        showToast('已删除动态边框');
      } else if (activeLayerMode === 'particle' && activeEd.particleUrl) {
        e.preventDefault();
        updateActiveEd({ particleCode: undefined, particleName: undefined, particleUrl: undefined });
        setActiveLayerMode('subtitle');
        showToast('已删除粒子特效');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeLayerMode, activeLayerId, activeEd.animationLayers, activeEd.animationUrl, activeEd.borderUrl, activeEd.particleUrl]);

  useEffect(() => {
    if (cloudConnected && CLOUD_TABS.has(resTab)) {
      loadCloudTabItems(resTab as Exclude<ResourceTab, 'text_audio' | 'video'>, cloudQuery, cloudSort, 0, false, cloudPriorityUrl);
    }
  }, [cloudConnected, cloudLibKey, resTab, cloudSort, cloudPriorityUrl]);

  const handleConnectCloud = async (append = false, explicitRaw?: string) => {
    const raw = (explicitRaw !== undefined ? explicitRaw : append ? addCloudUrlInput : cloudUrlInput).trim();
    if (!raw) return;
    setCloudConnecting(true);
    setCloudError(null);
    try {
      const res = await api.connectCloud(raw, append);
      const counts = res.categoryCounts || {};
      setCloudConnected(true);
      setCloudSavedUrl(res.url);
      setCloudLibraries(res.libraries || [{ url: res.url, label: '资源库', total: res.total || 0 }]);
      setCloudCounts(counts);
      setCloudPanelOpen(false);
      if (append) {
        setAddCloudUrlInput('');
        setAddCloudOpen(false);
      }
      if (CLOUD_TABS.has(resTab)) {
        const cat = CLOUD_CAT_MAP[resTab as Exclude<ResourceTab, 'text_audio' | 'video'>];
        if (cat && (counts[cat] ?? 0) === 0) {
          setResTab('subtitle');
        }
        loadCloudTabItems(resTab as Exclude<ResourceTab, 'text_audio' | 'video'>, cloudQuery, cloudSort, 0, false);
      }
      showToast(
        append
          ? `已合并新增资源库，当前共 ${(res.libraries || []).length} 个库（${res.total ?? 0} 款资源）`
          : `已成功连接资源库 (${res.total ?? 0} 款资源)`
      );
    } catch (err) {
      if (!append) setCloudConnected(false);
      setCloudError(err instanceof Error ? err.message : '连接资源库失败');
    } finally {
      setCloudConnecting(false);
    }
  };

  const handleSelectCloudItem = async (item: Record<string, unknown>, openModal = false) => {
    const id = String(item.id);
    const name = String(item.name || id);
    if (openModal && !['animation'].includes(resTab)) {
      setEditingSubItem(item);
    }
    if (item._isCustomAsset) {
      const localUrl = String(item.localUrl || '');
      if (resTab === 'border') {
        updateActiveEd({ borderCode: id, borderName: name, borderUrl: localUrl });
      } else if (resTab === 'particle') {
        updateActiveEd({ particleCode: id, particleName: name, particleUrl: localUrl });
      } else if (resTab === 'animation' && localUrl) {
        const existingLayers = activeEd.animationLayers ?? [];
        if (existingLayers.length >= 20) return showToast('单版最多叠加 20 个动画元素');
        const newLayer: StudioAnimationLayer = {
          id: `layer-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          code: id,
          name,
          url: localUrl,
          x: 50 + ((existingLayers.length % 3) - 1) * 14,
          y: 34 + (Math.floor(existingLayers.length / 3) % 3) * 10,
          scale: 100,
          motion: { ...DEFAULT_MOTION },
        };
        const nextLayers = [...existingLayers, newLayer];
        updateActiveEd({ animationCode: id, animationName: name, animationUrl: localUrl, animationLayers: nextLayers });
        setActiveLayerId(newLayer.id);
      } else {
        updateActiveEd({
          subtitleCode: id,
          subtitleName: name,
          subtitleItem: item,
          subtitleStyle: (item.style as Record<string, unknown>) || {},
        });
      }
      showToast(`已应用自定义素材 ${name}`);
      return;
    }
    if (item._isLocalPreset) {
      updateActiveEd({
        subtitleCode: id,
        subtitleName: name,
        subtitleItem: item,
        subtitleStyle: (item.style as Record<string, unknown>) || {},
      });
      showToast(`已选用本地新款字幕 ${id}`);
      return;
    }
    if (['subtitle', 'scroll', 'combo', 'autopack', 'advent'].includes(resTab)) {
      updateActiveEd({
        subtitleCode: id,
        subtitleName: name,
        subtitleItem: item,
        subtitleStyle: (item.style as Record<string, unknown>) || {},
      });
      showToast(`已选用字幕 ${id}`);
      api
        .importCloudItem(item)
        .then((imported) => {
          if (imported?.style) {
            const merged = {
              ...((item.style as Record<string, unknown>) || {}),
              ...(imported.style || {}),
            };
            updateActiveEd({
              subtitleStyle: merged,
              subtitleItem: { ...item, style: merged },
            });
          }
        })
        .catch(() => {});
      return;
    }
    try {
      const imported = await api.importCloudItem(item);
      if (resTab === 'border') {
        updateActiveEd({ borderCode: id, borderName: name, borderUrl: imported.localUrl });
      } else if (resTab === 'particle') {
        updateActiveEd({ particleCode: id, particleName: name, particleUrl: imported.localUrl });
      } else if (resTab === 'animation' && imported.localUrl) {
        const existingLayers = activeEd.animationLayers ?? [];
        if (existingLayers.length >= 20) {
          return showToast('单版最多叠加 20 个动画元素');
        }
        const newLayer: StudioAnimationLayer = {
          id: `layer-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          code: id,
          name,
          url: imported.localUrl,
          x: 50 + ((existingLayers.length % 3) - 1) * 14,
          y: 34 + (Math.floor(existingLayers.length / 3) % 3) * 10,
          scale: 100,
          motion: { ...DEFAULT_MOTION },
        };
        const nextLayers = [...existingLayers, newLayer];
        updateActiveEd({
          animationCode: id,
          animationName: name,
          animationUrl: imported.localUrl,
          animationLayers: nextLayers,
        });
        setActiveLayerId(newLayer.id);
        showToast(`已添加元素 ${id} (${nextLayers.length}/20)`);
      }
      if (!openModal && resTab !== 'animation') showToast(`已应用 ${id} 到 ${activeEd.name}`);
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

  const pathDraftRef = useRef<Array<{ dx: number; dy: number }>>([]);

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragMode || !previewBoxRef.current) return;
    const rect = previewBoxRef.current.getBoundingClientRect();
    const x = Math.max(5, Math.min(95, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(5, Math.min(95, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    const curVid = activeEd.videoLayout ?? { x: 50, y: 50, wPct: 100, hPct: 100 };

    if (dragMode === 'video') {
      updateActiveEd({ videoLayout: { ...curVid, x, y } });
    } else if (dragMode === 'video-w') {
      const dx = e.clientX - dragOriginRef.current.clientX;
      const wPct = Math.max(30, Math.min(220, Math.round((dragOriginRef.current.wPct ?? 100) + (dx / rect.width) * 200)));
      updateActiveEd({ videoLayout: { ...curVid, wPct } });
    } else if (dragMode === 'video-h') {
      const dy = e.clientY - dragOriginRef.current.clientY;
      const hPct = Math.max(30, Math.min(220, Math.round((dragOriginRef.current.hPct ?? 100) + (dy / rect.height) * 200)));
      updateActiveEd({ videoLayout: { ...curVid, hPct } });
    } else if (dragMode === 'video-scale') {
      const delta = e.clientX - dragOriginRef.current.clientX + (e.clientY - dragOriginRef.current.clientY);
      const factor = Math.max(30, Math.min(220, Math.round(dragOriginRef.current.scale + delta * 0.5)));
      updateActiveEd({ videoLayout: { ...curVid, wPct: factor, hPct: factor } });
    } else if (dragMode === 'wm') {
      setWatermark((w) => ({ ...w, xPct: x, yPct: y }));
    } else if (dragMode === 'border') {
      const cur = activeEd.borderPos ?? { x: 50, y: 50, scale: 100 };
      updateActiveEd({ borderPos: { ...cur, x, y } });
    } else if (dragMode === 'border-resize') {
      const delta = e.clientX - dragOriginRef.current.clientX + (e.clientY - dragOriginRef.current.clientY);
      const nextScale = Math.max(40, Math.min(200, Math.round(dragOriginRef.current.scale + delta * 0.5)));
      const cur = activeEd.borderPos ?? { x: 50, y: 50, scale: 100 };
      updateActiveEd({ borderPos: { ...cur, scale: nextScale } });
    } else if (dragMode === 'sub') {
      updateActiveEd({ subtitlePos: { ...activeEd.subtitlePos, x, y } });
    } else if (dragMode === 'anim') {
      const layers = activeEd.animationLayers ?? [];
      const targetLayer = layers.find((l) => l.id === activeLayerId) || layers[0];
      if (targetLayer) {
        if (e.shiftKey) {
          const dx = Math.round(x - targetLayer.x);
          const dy = Math.round(y - targetLayer.y);
          pathDraftRef.current = [...pathDraftRef.current.slice(-39), { dx, dy }];
        } else {
          const nextLayers = layers.map((l) => (l.id === targetLayer.id ? { ...l, x, y } : l));
          updateActiveEd({ animationLayers: nextLayers });
        }
      } else {
        const cur = activeEd.animationPos ?? { x: 50, y: 34, scale: 100 };
        updateActiveEd({ animationPos: { ...cur, x, y } });
      }
    } else if (dragMode === 'sub-resize') {
      const delta = e.clientX - dragOriginRef.current.clientX + (e.clientY - dragOriginRef.current.clientY);
      const nextScale = Math.max(50, Math.min(200, Math.round(dragOriginRef.current.scale + delta * 0.5)));
      updateActiveEd({ subtitlePos: { ...activeEd.subtitlePos, scale: nextScale } });
    } else if (dragMode === 'anim-resize') {
      const delta = e.clientX - dragOriginRef.current.clientX + (e.clientY - dragOriginRef.current.clientY);
      const nextScale = Math.max(30, Math.min(350, Math.round(dragOriginRef.current.scale + delta * 0.6)));
      const layers = activeEd.animationLayers ?? [];
      const targetLayer = layers.find((l) => l.id === activeLayerId) || layers[0];
      if (targetLayer) {
        const nextLayers = layers.map((l) => (l.id === targetLayer.id ? { ...l, scale: nextScale } : l));
        updateActiveEd({ animationLayers: nextLayers });
      } else {
        const cur = activeEd.animationPos ?? { x: 50, y: 34, scale: 100 };
        updateActiveEd({ animationPos: { ...cur, scale: nextScale } });
      }
    }
  };

  const finishPointerDrag = () => {
    if (dragMode === 'anim' && pathDraftRef.current.length >= 2) {
      const layers = activeEd.animationLayers ?? [];
      const targetLayer = layers.find((l) => l.id === activeLayerId) || layers[0];
      if (targetLayer) {
        const pts = [...pathDraftRef.current, { dx: 0, dy: 0 }];
        const nextLayers = layers.map((l) =>
          l.id === targetLayer.id
            ? {
                ...l,
                motion: {
                  ...l.motion,
                  kind: 'path' as const,
                  durationSec: l.motion?.durationSec || 1.0,
                  delaySec: l.motion?.delaySec || 0,
                  points: pts,
                },
              }
            : l
        );
        updateActiveEd({ animationLayers: nextLayers });
        showToast(`已为「${targetLayer.code}」录制自定义入场路径 (${pts.length} 点)`);
      }
    }
    pathDraftRef.current = [];
    setDragMode(null);
  };

  const exportEditionsList = async (targets: StudioEdition[], transparentWebm = false) => {
    const valid = transparentWebm ? targets : targets.filter((e) => e.videoUrl);
    if (valid.length === 0) return showToast('请先为目标版本选择视频素材');
    exportCancelRef.current = false;
    setExportPickerOpen(false);
    setExporting(true);
    const startMs = Date.now();
    setExportProgress({ current: 0, total: valid.length, currentName: valid[0].name, percent: 8 });
    try {
      let okCount = 0;
      let firstDownloadUrl = '';
      let firstDownloadName = '';
      let savedFolderCount = 0;
      let lastSavedPath = '';
      const savedItems: Array<{ name: string; path: string; url: string }> = [];
      for (let idx = 0; idx < valid.length; idx++) {
        if (exportCancelRef.current) break;
        const ed = valid[idx];
        const pairedDoc = texts.find((t) => t.id === ed.textDocId);
        const chineseTitle = (pairedDoc?.title || ed.name || 'export').replace(/[\\/:*?"<>|\r\n]+/g, '_').trim();
        setExportProgress({
          current: idx,
          total: valid.length,
          currentName: chineseTitle,
          percent: Math.round(((idx + 0.15) / valid.length) * 100),
        });
        const overlayUrls = [ed.particleUrl].filter((u): u is string => Boolean(u));
        const anims =
          ed.animationLayers && ed.animationLayers.length > 0
            ? ed.animationLayers.map((l) => ({
                url: l.url,
                x: l.x,
                y: l.y,
                scale: l.scale,
                motion: l.motion as unknown as Record<string, unknown>,
              }))
            : ed.animationUrl
              ? [
                  {
                    url: ed.animationUrl,
                    x: ed.animationPos?.x ?? 50,
                    y: ed.animationPos?.y ?? 34,
                    scale: ed.animationPos?.scale ?? 100,
                  },
                ]
              : [];
        const audioItem = audios.find((a) => a.id === ed.audioId);
        const estDuration = audioItem?.duration || duration || 12;
        const subtitleCuesPngs =
          ed.subtitleItem && originKernelReady && ed.scriptText?.trim()
            ? renderSubtitleCuesToPngs({
                item: ed.subtitleItem,
                styleObj: ed.subtitleStyle,
                scriptText: ed.scriptText,
                durationSec: estDuration,
                adjust: ed.subtitleStyle || null,
                explicitCues: ed.srtCues,
                posXPercent: ed.subtitlePos.x,
                posYPercent: ed.subtitlePos.y,
                scalePercent: ed.subtitlePos.scale,
              })
            : [];
        const res = await api.composeEdition({
          projectId,
          editionName: transparentWebm ? `${chineseTitle}-透明字幕底` : chineseTitle,
          outputFilename: transparentWebm ? `${chineseTitle}-透明字幕底` : chineseTitle,
          videoUrl: ed.videoUrl,
          audioUrl: ed.audioUrl,
          bgmUrl: ed.bgmUrl,
          scriptText: ed.scriptText,
          subtitleStyle: ed.subtitleStyle,
          subtitlePos: ed.subtitlePos,
          subtitleCuesPngs,
          overlayAboveSubtitle: Boolean(ed.overlayAboveSubtitle),
          overlayUrls,
          borderOverlay: ed.borderUrl ? { url: ed.borderUrl, ...(ed.borderPos ?? { x: 50, y: 50, scale: 100 }) } : undefined,
          animationOverlays: anims,
          videoAdjust: ed.videoAdjust as unknown as Record<string, number> | undefined,
          videoLayout: ed.videoLayout,
          videoCrop: ed.videoCrop,
          watermark: watermark.text.trim() ? (watermark as unknown as Record<string, unknown>) : undefined,
          transparentWebm,
        });
        setEditions((prev) =>
          prev.map((x) =>
            x.id === ed.id
              ? transparentWebm
                ? { ...x, exportedWebmUrl: res.outputUrl }
                : { ...x, exportedUrl: res.outputUrl }
              : x
          )
        );
        const fileOutName = res.filename || `${chineseTitle}${transparentWebm ? '-透明字幕底.webm' : '.mp4'}`;
        const effectiveExportDir = (() => {
          try {
            return (exportDir.trim() || localStorage.getItem('muse_export_dir') || '').trim();
          } catch {
            return exportDir.trim();
          }
        })();
        const autoDlEnabled = (() => {
          try {
            const v = localStorage.getItem('muse_auto_download');
            return v === null ? true : v === 'true';
          } catch {
            return true;
          }
        })();
        if (autoDlEnabled && effectiveExportDir) {
          try {
            const saved = await api.saveToFolder({
              url: res.outputUrl,
              folderPath: effectiveExportDir,
              filename: fileOutName,
            });
            savedFolderCount++;
            lastSavedPath = saved.savedPath;
            savedItems.push({ name: fileOutName, path: saved.savedPath, url: res.outputUrl });
          } catch {
            savedItems.push({ name: fileOutName, path: res.savedPath || res.outputUrl, url: res.outputUrl });
          }
        } else {
          savedItems.push({ name: fileOutName, path: res.savedPath || res.outputUrl, url: res.outputUrl });
        }
        if (!firstDownloadUrl) {
          firstDownloadUrl = res.outputUrl;
          firstDownloadName = fileOutName;
        }
        okCount++;
        setExportProgress({
          current: okCount,
          total: valid.length,
          currentName: chineseTitle,
          percent: Math.round((okCount / valid.length) * 100),
        });
      }
      onReloadProject();
      const totalSec = Math.max(1, Math.round((Date.now() - startMs) / 1000));
      if (exportCancelRef.current) {
        showToast(`已取消导出（已完成 ${okCount} 版，耗时 ${totalSec}s）`);
        setExportProgress(null);
      } else {
        setExportProgress({
          current: okCount,
          total: valid.length,
          currentName: firstDownloadName || '导出完成',
          percent: 100,
          done: true,
          elapsedSec: totalSec,
          savedItems,
        });
        showToast(
          transparentWebm
            ? `导出完成：已生成 ${okCount} 版透明 WebM（耗时 ${totalSec}s）`
            : `导出完成：已生成 ${okCount} 版 MP4（耗时 ${totalSec}s）`
        );
        if (savedFolderCount > 0) {
          setTimeout(() => showToast(`下载完成：已保存到 ${lastSavedPath}`), 1200);
        } else if (
          valid.length === 1 &&
          firstDownloadUrl &&
          (() => {
            try {
              const v = localStorage.getItem('muse_auto_download');
              return v === null ? true : v === 'true';
            } catch {
              return true;
            }
          })()
        ) {
          const a = document.createElement('a');
          a.href = firstDownloadUrl;
          a.download = firstDownloadName;
          a.click();
          setTimeout(() => showToast(`下载完成：${firstDownloadName}`), 1200);
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败');
      setExportProgress(null);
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

  // Smooth 60fps audio/video playback sync loop so subtitles never stutter at 4fps timeupdate
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const syncTick = () => {
      if (audioRef.current && !audioRef.current.paused) {
        setCurrentTime(audioRef.current.currentTime || 0);
      } else if (videoRef.current && !videoRef.current.paused) {
        setCurrentTime(videoRef.current.currentTime || 0);
      }
      raf = requestAnimationFrame(syncTick);
    };
    raf = requestAnimationFrame(syncTick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const selectedExportCount = editions.filter((e) => e.selectedForExport).length;

  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden">
      {/* Top Studio Header Bar (Compact) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-zinc-100">制作框 {editions.length} 版</span>
          <button
            type="button"
            onClick={addNewEdition}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
          >
            <Plus className="h-3 w-3" /> 新增制作框
          </button>
          <button type="button" onClick={onTriggerVideoUpload} className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] hover:bg-zinc-800">
            <Plus className="h-3 w-3 text-violet-400" /> 加视频
          </button>
          <button type="button" onClick={onOpenTextImport} className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] hover:bg-zinc-800">
            <Plus className="h-3 w-3 text-sky-400" /> 加文案
          </button>
          <button type="button" onClick={onTriggerAudioUpload} className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] hover:bg-zinc-800">
            <Plus className="h-3 w-3 text-amber-400" /> 加配音
          </button>
          <input
            ref={mediaPairsInputRef}
            type="file"
            multiple
            accept=".mp3,.wav,.m4a,.aac,.ogg,.srt,.vtt,.txt"
            className="hidden"
            onChange={async (e) => {
              const fileList = Array.from(e.target.files || []);
              e.target.value = '';
              if (fileList.length === 0) return;
              try {
                const res = await api.uploadMediaPairs(projectId, fileList);
                onReloadProject();
                if (res.pairs && res.pairs.length > 0) {
                  const first = res.pairs[0];
                  updateActiveEd({
                    textDocId: first.textDocId,
                    scriptText: first.scriptText,
                    ...(first.audioId ? { audioId: first.audioId, audioUrl: first.audioUrl, audioName: first.audioName } : {}),
                    ...(first.srtCues ? { srtCues: first.srtCues } : {}),
                  });
                }
                showToast(`已批量导入 ${res.audioCount} 个音频 + ${res.subtitleCount} 个字幕，同名自动匹配 ${res.pairedCount} 组`);
              } catch (err) {
                showToast(err instanceof Error ? err.message : '批量音字导入失败');
              }
            }}
          />
          <button
            type="button"
            onClick={() => mediaPairsInputRef.current?.click()}
            title="同时选择同名音频(.mp3/.wav)与字幕(.srt/.vtt/.txt)文件，自动按文件名精确匹配并保留 SRT 时间轴"
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-600/15 px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-600/25"
          >
            <Upload className="h-3 w-3" /> 批量音字同传
          </button>
          <button
            type="button"
            onClick={() => setWatermarkModalOpen(true)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] ${
              watermark.text.trim()
                ? 'border-emerald-500/50 bg-emerald-600/20 text-emerald-200'
                : 'border-zinc-700 bg-zinc-950 hover:bg-zinc-800'
            }`}
          >
            <Stamp className="h-3 w-3 text-emerald-400" /> + 加水印{watermark.text.trim() ? ' (已开)' : ''}
          </button>
          <button
            type="button"
            onClick={() => setCustomAssetModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-600/15 px-2 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-600/25"
          >
            <Plus className="h-3 w-3" /> 自定义素材
          </button>
          <div className="inline-flex items-center overflow-hidden rounded-lg border border-zinc-700 bg-zinc-950 text-[10px]">
            <button
              type="button"
              onClick={() => {
                const next = !showCustomAssets;
                setShowCustomAssets(next);
                try {
                  localStorage.setItem('muse_show_custom_assets', String(next));
                } catch {}
                showToast(next ? '已开启自定义素材展示' : '已隐藏自定义素材');
              }}
              className={`px-2 py-1 font-medium ${showCustomAssets ? 'bg-emerald-600/30 text-emerald-200' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              素材展示:{showCustomAssets ? '开' : '关'}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !pinCustomAssets;
                setPinCustomAssets(next);
                try {
                  localStorage.setItem('muse_pin_custom_assets', String(next));
                } catch {}
                showToast(next ? '已将自定义素材置顶展示' : '已取消自定义素材置顶');
              }}
              title="切换自定义素材置顶"
              className={`inline-flex items-center gap-0.5 border-l border-zinc-700 px-2 py-1 ${pinCustomAssets ? 'bg-amber-600/30 text-amber-200' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              <Pin className="h-2.5 w-2.5" /> 置顶
            </button>
          </div>
          <button
            type="button"
            onClick={() => setGroupModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-600/15 px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-600/25"
          >
            <Layers className="h-3 w-3" /> 分组/模板库 ({groups.length})
          </button>
        </div>

        <div className="relative flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={exporting}
            onClick={() => exportEditionsList([activeEd], false)}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-600/30 disabled:opacity-50"
            title="渲染当前这一版并自动下载 MP4"
          >
            <Download className="h-3 w-3 text-emerald-400" /> 导出当前版 MP4
          </button>
          <div className="relative">
            <button
              type="button"
              disabled={exporting}
              onClick={() => setExportPickerOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-600/20 px-2.5 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-600/30 disabled:opacity-40"
            >
              <Download className="h-3 w-3" /> {t('selective_export')} ({selectedExportCount}/{editions.length})
            </button>
            {exportPickerOpen && (
              <div className="absolute right-0 top-full z-40 mt-1.5 w-60 rounded-2xl border border-zinc-700 bg-zinc-900 p-3 text-xs shadow-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-100">选要导出的版 ({selectedExportCount}/{editions.length})</span>
                  <button type="button" onClick={() => setExportPickerOpen(false)} className="text-zinc-400 hover:text-white">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
                  {editions.map((ed) => (
                    <label key={ed.id} className="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 hover:border-zinc-700">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(ed.selectedForExport)}
                          onChange={() =>
                            setEditions((prev) =>
                              prev.map((x) => (x.id === ed.id ? { ...x, selectedForExport: !x.selectedForExport } : x))
                            )
                          }
                          className="h-3.5 w-3.5 accent-amber-500"
                        />
                        <span className="text-zinc-200">{ed.name}</span>
                      </span>
                      <span className={`text-[10px] ${ed.videoUrl ? 'text-emerald-400' : 'text-zinc-500'}`}>
                        {ed.videoUrl ? '已配视频' : '未选视频'}
                      </span>
                    </label>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditions((p) => p.map((x) => ({ ...x, selectedForExport: true })))}
                    className="flex-1 rounded-lg border border-zinc-700 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
                  >
                    全选
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditions((p) => p.map((x) => ({ ...x, selectedForExport: false })))}
                    className="flex-1 rounded-lg border border-zinc-700 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
                  >
                    全不选
                  </button>
                </div>
                <div className="space-y-1 pt-1 border-t border-zinc-800">
                  <div className="flex items-center justify-between text-[10px] text-zinc-400">
                    <span>{t('save_dir_label')}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      value={exportDir}
                      onChange={(e) => {
                        const v = e.target.value;
                        setExportDir(v);
                        try {
                          localStorage.setItem('muse_export_dir', v);
                        } catch {}
                      }}
                      placeholder="如 D:\MuseExports"
                      className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await api.pickFolder();
                          if (res.folderPath) {
                            setExportDir(res.folderPath);
                            try {
                              localStorage.setItem('muse_export_dir', res.folderPath);
                            } catch {}
                            showToast(`已选择保存位置：${res.folderPath}`);
                          }
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : '打开文件夹选择框失败');
                        }
                      }}
                      className="shrink-0 rounded-lg border border-sky-500/40 bg-sky-600/20 px-2 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-600/30"
                    >
                      选择文件夹
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={selectedExportCount === 0}
                  onClick={() => exportEditionsList(editions.filter((e) => e.selectedForExport), false)}
                  className="w-full rounded-xl bg-amber-600 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40"
                >
                  开始导出 ({selectedExportCount} 版)
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={() => exportEditionsList([activeEd], true)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-600/20 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-600/30 disabled:opacity-40"
            title="仅导出透明底字幕与特效 WebM（无背景视频），可直接拖入 Canva 叠加"
          >
            {t('transparent_webm')}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => exportEditionsList(editions, false)}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
          >
            {exporting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
            {exporting ? t('exporting') : `${t('export_all')} (${editions.length})`}
          </button>
        </div>
      </div>

      {/* Main Split */}
      <div className="flex flex-1 gap-3 overflow-hidden">
        {/* Left Preview Column (responsive for 1080p / 2K / 4K) */}
        <div className="flex w-[350px] xl:w-[400px] 2xl:w-[460px] min-[2100px]:w-[560px] shrink-0 flex-col gap-1.5 overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900/60 p-2.5 text-xs">
          <div className="flex items-center justify-between gap-1">
            <div className="flex flex-wrap gap-1">
              {editions.map((ed) => (
                <div
                  key={ed.id}
                  className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-medium ${
                    ed.id === activeEd.id ? 'bg-amber-600 text-white' : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(ed.selectedForExport)}
                    onChange={(e) => {
                      e.stopPropagation();
                      setEditions((prev) =>
                        prev.map((x) => (x.id === ed.id ? { ...x, selectedForExport: !x.selectedForExport } : x))
                      );
                    }}
                    title="勾选参与「自选导出」"
                    className="h-3 w-3 accent-violet-500 cursor-pointer"
                  />
                  <button type="button" onClick={() => setActiveEdId(ed.id)}>
                    {ed.name}
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => {
                  const nextId = `ed-${Date.now()}`;
                  const dup: StudioEdition = { ...structuredClone(activeEd), id: nextId, name: `第 ${editions.length + 1} 版`, exportedUrl: undefined, exportedWebmUrl: undefined };
                  setEditions((p) => [...p, dup]);
                  setActiveEdId(nextId);
                }}
                className="rounded-lg border border-zinc-700 px-2 py-0.5 text-[11px] hover:bg-zinc-800"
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
                  className="rounded-lg border border-zinc-700 px-2 py-0.5 text-[11px] text-rose-400 hover:bg-zinc-800"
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
            onPointerUp={finishPointerDrag}
            onPointerLeave={finishPointerDrag}
            onPointerDown={() => {
              if (activeLayerMode === 'video' && activeEd.videoUrl) {
                setDragMode('video');
              } else if (activeLayerMode === 'subtitle') {
                setDragMode('sub');
              }
            }}
            className="relative aspect-[9/16] w-full max-w-[265px] xl:max-w-[290px] mx-auto shrink-0 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 select-none"
          >
            {activeEd.videoUrl ? (() => {
              const vl = activeEd.videoLayout ?? { x: 50, y: 50, wPct: 100, hPct: 100 };
              const isVidActive = activeLayerMode === 'video';
              return (
                <div
                  onPointerDown={(e) => {
                    if (activeLayerMode === 'video') {
                      e.stopPropagation();
                      setDragMode('video');
                    }
                  }}
                  style={{
                    left: `${vl.x}%`,
                    top: `${vl.y}%`,
                    width: `${vl.wPct}%`,
                    height: `${vl.hPct}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`absolute ${isVidActive ? 'cursor-move ring-2 ring-amber-400/80 border border-dashed border-amber-400' : ''}`}
                >
                  <video
                    ref={videoRef}
                    src={activeEd.videoUrl}
                    loop
                    muted={Boolean(activeEd.audioUrl)}
                    onTimeUpdate={() => {
                      if (!activeEd.audioUrl) {
                        setCurrentTime(videoRef.current?.currentTime || 0);
                      }
                    }}
                    onLoadedMetadata={() => {
                      const v = videoRef.current;
                      if (!v) return;
                      const vd = v.duration || 0;
                      setVideoDuration(vd);
                      if (!activeEd.audioUrl) setDuration(vd);
                      if (v.videoWidth && v.videoHeight) {
                        updateActiveEd({ videoDims: { width: v.videoWidth, height: v.videoHeight } });
                      }
                    }}
                    style={{
                      filter: videoAdjustToCssFilter(activeEd.videoAdjust) || undefined,
                      objectPosition: `${activeEd.videoCrop?.xPct ?? 50}% 50%`,
                      transform: activeEd.videoCrop?.zoom && activeEd.videoCrop.zoom > 1 ? `scale(${activeEd.videoCrop.zoom})` : undefined,
                    }}
                    className="pointer-events-none h-full w-full object-cover"
                  />
                  {isVidActive && (
                    <>
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          dragOriginRef.current = { clientX: e.clientX, clientY: e.clientY, scale: 100, wPct: vl.wPct };
                          setDragMode('video-w');
                        }}
                        title="左右拖动调视频宽度"
                        className="absolute right-1 top-1/2 -translate-y-1/2 z-20 flex h-6 w-6 cursor-ew-resize items-center justify-center rounded-full border border-white/80 bg-amber-600 text-[10px] font-bold text-white shadow"
                      >
                        ↔
                      </div>
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          dragOriginRef.current = { clientX: e.clientX, clientY: e.clientY, scale: 100, hPct: vl.hPct };
                          setDragMode('video-h');
                        }}
                        title="上下拖动调视频高度"
                        className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 flex h-6 w-6 cursor-ns-resize items-center justify-center rounded-full border border-white/80 bg-amber-600 text-[10px] font-bold text-white shadow"
                      >
                        ↕
                      </div>
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          dragOriginRef.current = { clientX: e.clientX, clientY: e.clientY, scale: Math.round((vl.wPct + vl.hPct) / 2) };
                          setDragMode('video-scale');
                        }}
                        title="等比放大缩小视频"
                        className="absolute bottom-10 right-2 z-20 h-4 w-4 cursor-nwse-resize rounded-full border border-white bg-amber-500 shadow"
                      />
                    </>
                  )}
                </div>
              );
            })() : (
              <div className="flex h-full items-center justify-center text-zinc-500">请从右侧选择视频素材</div>
            )}

            {activeEd.borderUrl && (() => {
              const bp = activeEd.borderPos ?? { x: 50, y: 50, scale: 100 };
              const isBorderActive = activeLayerMode === 'border';
              return (
                <div
                  onPointerDown={(e) => {
                    if (activeLayerMode === 'border') {
                      e.stopPropagation();
                      setDragMode('border');
                    }
                  }}
                  onWheel={(e) => {
                    if (activeLayerMode !== 'border') return;
                    e.preventDefault();
                    e.stopPropagation();
                    const nextScale = Math.max(40, Math.min(200, bp.scale + (e.deltaY < 0 ? 6 : -6)));
                    updateActiveEd({ borderPos: { ...bp, scale: nextScale } });
                  }}
                  style={{
                    left: `${bp.x}%`,
                    top: `${bp.y}%`,
                    width: '100%',
                    height: '100%',
                    transform: `translate(-50%, -50%) scale(${bp.scale / 100})`,
                  }}
                  className={`absolute ${
                    isBorderActive
                      ? 'z-20 cursor-move border border-dashed border-fuchsia-400/90'
                      : 'pointer-events-none z-10'
                  }`}
                  title="拖动调整边框位置，滚轮或右下角缩放边框"
                >
                  {/\.webm(\?|$)/i.test(activeEd.borderUrl) ? (
                    <video key={activeEd.borderUrl} src={activeEd.borderUrl} autoPlay loop muted playsInline className="pointer-events-none h-full w-full object-fill opacity-90" />
                  ) : (
                    <img src={activeEd.borderUrl} alt="border" className="pointer-events-none h-full w-full object-fill opacity-90" />
                  )}
                  {isBorderActive && (
                    <>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          updateActiveEd({ borderCode: undefined, borderName: undefined, borderUrl: undefined, borderPos: undefined });
                          setActiveLayerMode('subtitle');
                          showToast('已删除动态边框');
                        }}
                        title="删除动态边框（也可按 Delete 键）"
                        className="absolute right-2 top-11 z-30 flex h-6 w-6 items-center justify-center rounded-full border border-zinc-950 bg-rose-600 text-white shadow hover:bg-rose-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          dragOriginRef.current = { clientX: e.clientX, clientY: e.clientY, scale: bp.scale };
                          setDragMode('border-resize');
                        }}
                        title="拖动右下角放大/缩小边框"
                        className="absolute bottom-2 right-2 h-4 w-4 cursor-nwse-resize rounded-sm border border-zinc-950 bg-fuchsia-400 shadow"
                      />
                    </>
                  )}
                </div>
              );
            })()}
            {activeEd.particleUrl && (
              <div
                className={`absolute inset-0 ${
                  activeLayerMode === 'particle'
                    ? 'z-20 border-2 border-dashed border-emerald-400/90'
                    : 'pointer-events-none z-10'
                }`}
              >
                {/\.webm(\?|$)/i.test(activeEd.particleUrl) ? (
                  <video key={activeEd.particleUrl} src={activeEd.particleUrl} autoPlay loop muted playsInline className="pointer-events-none h-full w-full object-cover opacity-75 mix-blend-screen" />
                ) : (
                  <img src={activeEd.particleUrl} alt="particle" className="pointer-events-none h-full w-full object-cover opacity-75 mix-blend-screen" />
                )}
                {activeLayerMode === 'particle' && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      updateActiveEd({ particleCode: undefined, particleName: undefined, particleUrl: undefined });
                      setActiveLayerMode('subtitle');
                      showToast('已删除粒子特效');
                    }}
                    title="删除粒子特效（也可按 Delete 键）"
                    className="absolute right-2 top-11 z-30 flex h-6 w-6 items-center justify-center rounded-full border border-zinc-950 bg-rose-600 text-white shadow hover:bg-rose-500"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Multi-element Animated Overlays (up to 20) */}
            {(activeEd.animationLayers && activeEd.animationLayers.length > 0
              ? activeEd.animationLayers
              : activeEd.animationUrl
                ? [
                    {
                      id: 'legacy-anim',
                      code: activeEd.animationCode || 'anim',
                      name: activeEd.animationName || 'anim',
                      url: activeEd.animationUrl,
                      x: activeEd.animationPos?.x ?? 50,
                      y: activeEd.animationPos?.y ?? 34,
                      scale: activeEd.animationPos?.scale ?? 100,
                      motion: DEFAULT_MOTION,
                    },
                  ]
                : []
            ).map((layer) => {
              const ms = motionAt(layer.motion, currentTime, { x: layer.x, y: layer.y });
              const isActiveLayer = activeLayerMode === 'element' && (layer.id === activeLayerId || !activeLayerId);
              return (
                <div key={layer.id}>
                  {isActiveLayer && layer.motion?.kind === 'path' && layer.motion.points && layer.motion.points.length >= 2 && (
                    <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                      <polyline
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="0.7"
                        strokeDasharray="1.5 1.5"
                        points={layer.motion.points.map((p) => `${layer.x + p.dx},${layer.y + p.dy}`).join(' ')}
                      />
                    </svg>
                  )}
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setActiveLayerMode('element');
                      setActiveLayerId(layer.id);
                      pathDraftRef.current = [];
                      setDragMode('anim');
                    }}
                    onWheel={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const nextScale = Math.max(30, Math.min(350, layer.scale + (e.deltaY < 0 ? 8 : -8)));
                      const nextLayers = (activeEd.animationLayers ?? []).map((l) =>
                        l.id === layer.id ? { ...l, scale: nextScale } : l
                      );
                      updateActiveEd({ animationLayers: nextLayers });
                    }}
                    style={{
                      left: `${layer.x + ms.dxPct}%`,
                      top: `${layer.y + ms.dyPct}%`,
                      width: `${Math.min(82, Math.max(20, 26 * (layer.scale / 100)))}%`,
                      aspectRatio: '1 / 1',
                      opacity: ms.opacity,
                      transform: `translate(-50%, -50%) scale(${ms.scaleMul})`,
                    }}
                    title="点击拖动调整位置；按住 Shift+拖动录制自定义飞入路径；滚轮缩放"
                    className={`group/anim absolute cursor-move rounded-lg p-0.5 ${
                      activeLayerMode === 'element' ? 'z-20' : activeEd.overlayAboveSubtitle ? 'z-15' : 'z-10'
                    } ${
                      isActiveLayer ? 'border border-dashed border-sky-300 ring-1 ring-sky-400/60' : 'border border-transparent hover:border-sky-400/50'
                    }`}
                  >
                    {(() => {
                      const boxW = Math.min(82, Math.max(20, 26 * (layer.scale / 100)));
                      const mediaZoom = (46 * (layer.scale / 100)) / boxW;
                      return layer.url.endsWith('.webm') ? (
                        <video
                          src={layer.url}
                          autoPlay
                          loop
                          muted
                          playsInline
                          style={{ transform: `scale(${mediaZoom.toFixed(3)})` }}
                          className="pointer-events-none h-full w-full object-contain"
                        />
                      ) : (
                        <img
                          src={layer.url}
                          alt={layer.name}
                          style={{ transform: `scale(${mediaZoom.toFixed(3)})` }}
                          className="pointer-events-none h-full w-full object-contain"
                        />
                      );
                    })()}
                    {isActiveLayer && (
                      <>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            const nextLayers = (activeEd.animationLayers ?? []).filter((l) => l.id !== layer.id);
                            updateActiveEd({
                              animationLayers: nextLayers,
                              ...(nextLayers.length === 0 ? { animationCode: undefined, animationName: undefined, animationUrl: undefined, animationPos: undefined } : {}),
                            });
                            setActiveLayerId(nextLayers[0]?.id || null);
                            showToast(`已删除动画元素「${layer.code}」`);
                          }}
                          title="删除此动画元素（也可按 Delete 键）"
                          className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border border-zinc-950 bg-rose-600 text-white shadow hover:bg-rose-500"
                        >
                          <X className="h-3 w-3" />
                        </button>
                        <div
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setActiveLayerMode('element');
                            setActiveLayerId(layer.id);
                            dragOriginRef.current = { clientX: e.clientX, clientY: e.clientY, scale: layer.scale };
                            setDragMode('anim-resize');
                          }}
                          title="拖动右下角放大/缩小"
                          className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-zinc-950 bg-sky-400 shadow"
                        />
                      </>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Live Global Watermark */}
            {watermark.text.trim() && (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setActiveLayerMode('watermark');
                  setDragMode('wm');
                }}
                style={{
                  left: `${watermark.xPct}%`,
                  top: `${watermark.yPct}%`,
                  transform: `translate(-${watermark.xPct}%, -${watermark.yPct}%)`,
                  fontFamily: watermark.fontFamily,
                  fontSize: `${Math.round(13 * (watermark.scalePct / 100))}px`,
                  opacity: watermark.opacityPct / 100,
                  color: watermark.color,
                  textShadow: watermark.strokeEnabled
                    ? `0 0 ${watermark.strokeWidth}px ${watermark.strokeColor}, 1px 1px 0 ${watermark.strokeColor}, -1px -1px 0 ${watermark.strokeColor}`
                    : undefined,
                }}
                className={`absolute cursor-move whitespace-nowrap font-bold px-1.5 py-0.5 rounded ${
                  activeLayerMode === 'watermark' ? 'z-20 border border-dashed border-emerald-400' : 'z-15'
                }`}
              >
                {watermark.text}
              </div>
            )}

            {/* Top HUD: 视频 / 字幕 / 元素 / 水印 Switcher + Coordinates + Reset */}
            <div className="pointer-events-none absolute left-2 right-2 top-2 z-30 flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-black/75 p-0.5">
                  {([
                    { id: 'video', label: t('hud_video') },
                    { id: 'subtitle', label: t('hud_subtitle') },
                    { id: 'element', label: t('hud_element') },
                    ...(activeEd.borderUrl ? [{ id: 'border', label: t('hud_border') }] : []),
                    ...(activeEd.particleUrl ? [{ id: 'particle', label: t('hud_particle') }] : []),
                    ...(watermark.text.trim() ? [{ id: 'watermark', label: t('hud_watermark') }] : []),
                  ] as Array<{ id: typeof activeLayerMode; label: string }>).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveLayerMode(m.id);
                      }}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                        activeLayerMode === m.id ? 'bg-amber-600 text-white' : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <span className="rounded-full bg-black/75 px-2 py-0.5 text-[10px] text-zinc-200 font-mono">
                  {activeLayerMode === 'video' && (() => {
                    const vl = activeEd.videoLayout ?? { x: 50, y: 50, wPct: 100, hPct: 100 };
                    return `x=${vl.x}% y=${vl.y}% 宽${vl.wPct}% 高${vl.hPct}%`;
                  })()}
                  {activeLayerMode === 'subtitle' && `x=${activeEd.subtitlePos.x}% y=${activeEd.subtitlePos.y}% ${activeEd.subtitlePos.scale}%`}
                  {activeLayerMode === 'element' && (() => {
                    const l = (activeEd.animationLayers || []).find((x) => x.id === activeLayerId) || activeEd.animationLayers?.[0];
                    return l ? `x=${l.x}% y=${l.y}% ${l.scale}%` : '未加元素';
                  })()}
                  {activeLayerMode === 'watermark' && `x=${watermark.xPct}% y=${watermark.yPct}%`}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (activeLayerMode === 'video') {
                      updateActiveEd({ videoLayout: { x: 50, y: 50, wPct: 100, hPct: 100 } });
                    } else {
                      updateActiveEd({
                        subtitlePos: { x: 50, y: 68, scale: 100 },
                        videoLayout: { x: 50, y: 50, wPct: 100, hPct: 100 },
                      });
                    }
                  }}
                  className="pointer-events-auto inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-black"
                >
                  <RotateCcw className="h-2.5 w-2.5" /> {activeLayerMode === 'video' ? t('reset_fit') : t('reset')}
                </button>
              </div>
            </div>

            {/* Full 9:16 Live 1:1 Subtitle Canvas (audio-synced cue + rotation) */}
            {activeEd.subtitleItem && originKernelReady && (() => {
              const stMerged = {
                ...((activeEd.subtitleItem?.style as Record<string, unknown>) || {}),
                ...(activeEd.subtitleStyle || {}),
              };
              const isTiled = Boolean(stMerged.tiledFullScreen || stMerged.localEffect === 'reels_tiled_prayer');
              const cues =
                !isTiled && activeEd.srtCues && activeEd.srtCues.length > 0
                  ? activeEd.srtCues
                  : splitScriptToTimedCues(activeEd.scriptText || '', duration || 15, stMerged);
              const activeCue = cues.length > 0 ? cues.find((c) => currentTime >= c.startSec && currentTime < c.endSec) || (currentTime === 0 ? cues[0] : cues[cues.length - 1]) : null;
              const cueText = isTiled ? (activeEd.scriptText || '') : (activeCue ? activeCue.text : activeEd.scriptText || '');
              const cueLocalT = isTiled
                ? currentTime
                : currentTime > 0 && activeCue
                  ? (() => {
                      const cueDur = Math.max(0.6, activeCue.endSec - activeCue.startSec);
                      const frac = Math.max(0, Math.min(1, (currentTime - activeCue.startSec) / cueDur));
                      return 0.15 + frac * Math.max(2.6, cueDur * 0.95);
                    })()
                  : 1.6;
              const rotDeg = Number((activeEd.subtitleStyle as Record<string, unknown> | undefined)?.rotateDeg ?? 0);
              return (
                <div
                  style={{
                    transform: isTiled
                      ? `translate(${activeEd.subtitlePos.x - 50}%, ${activeEd.subtitlePos.y - 68}%) scale(${activeEd.subtitlePos.scale / 100}) rotate(${rotDeg}deg)`
                      : `translate(${activeEd.subtitlePos.x - 50}%, ${activeEd.subtitlePos.y - 68}%) scale(${activeEd.subtitlePos.scale / 100}) rotate(${rotDeg}deg)`,
                    transformOrigin: isTiled ? '50% 50%' : '50% 68%',
                  }}
                  className={`pointer-events-none absolute inset-0 ${activeEd.overlayAboveSubtitle ? 'z-10' : 'z-20'}`}
                >
                  <OriginSubtitleCanvas
                    key={`${activeEd.subtitleCode || 'none'}-${activeEd.textDocId || activeEd.scriptText?.slice(0, 24) || 'default'}`}
                    item={activeEd.subtitleItem}
                    styleObj={activeEd.subtitleStyle}
                    customText={cueText}
                    timeSec={cueLocalT}
                    durationSec={duration || 15}
                    adjust={activeEd.subtitleStyle || null}
                    width={360}
                    height={640}
                    className="h-full w-full pointer-events-none"
                  />
                </div>
              );
            })()}

            {/* Draggable Live 1:1 Subtitle Handle (only rendered when a subtitle effect is actually selected — zero ghost default subtitle when deleted) */}
            {activeEd.subtitleItem && (
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                setActiveLayerMode('subtitle');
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
              title="直接点击字幕文字拖动位置，滚轮或右下角放大缩小"
              className={`absolute w-[86%] min-h-[84px] cursor-move rounded-lg px-1.5 py-1 text-center ${
                activeLayerMode === 'subtitle' ? 'z-20 border border-dashed border-amber-400/70' : 'z-10 border border-transparent hover:border-amber-400/40'
              }`}
            >
              {!originKernelReady && (
                <RichSubtitlePreview
                  text={(activeEd.scriptText || '').slice(0, 42)}
                  styleObj={activeEd.subtitleStyle}
                />
              )}
              {activeLayerMode === 'subtitle' && (
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setActiveLayerMode('subtitle');
                    dragOriginRef.current = { clientX: e.clientX, clientY: e.clientY, scale: activeEd.subtitlePos.scale };
                    setDragMode('sub-resize');
                  }}
                  title="拖动右下角放大/缩小字幕"
                  className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-zinc-950 bg-amber-400 shadow"
                />
              )}
            </div>
            )}

            {/* Bottom Playback Bar */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-2 left-2 right-2 z-30 flex items-center gap-2 rounded-xl bg-black/75 px-2.5 py-1.5"
            >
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
            {activeEd.audioUrl && (
              <audio
                key={activeEd.audioUrl}
                ref={audioRef}
                src={activeEd.audioUrl}
                onLoadedMetadata={() => {
                  const a = audioRef.current;
                  if (!a) return;
                  const ad = a.duration || 0;
                  setAudioDuration(ad);
                  if (ad > 0) setDuration(ad);
                }}
                onTimeUpdate={() => {
                  if (audioRef.current) {
                    setCurrentTime(audioRef.current.currentTime || 0);
                  }
                }}
                onEnded={() => {
                  videoRef.current?.pause();
                  setPlaying(false);
                }}
                className="hidden"
              />
            )}
          </div>

          {/* Landscape Video Crop Card (横屏取景) */}
          {activeEd.videoUrl && activeEd.videoDims && activeEd.videoDims.width > activeEd.videoDims.height && (() => {
            const vd = activeEd.videoDims;
            const vc = activeEd.videoCrop ?? { xPct: 50, zoom: 1 };
            const frameWidthPct = Math.min(100, Math.max(18, ((vd.height * (9 / 16)) / vd.width) * (100 / vc.zoom)));
            const leftEdgePct = (vc.xPct / 100) * (100 - frameWidthPct);
            return (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-1">
                  <div>
                    <div className="text-[11px] font-semibold text-zinc-100">横屏取景</div>
                    <div className="text-[10px] text-zinc-400">
                      {vd.width}×{vd.height} · 拖框选左右范围，框内就是 9:16 主画面
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateActiveEd({ videoCrop: { ...vc, xPct: 50 } })}
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] hover:bg-zinc-800"
                    >
                      居中
                    </button>
                    <button
                      type="button"
                      onClick={() => updateActiveEd({ videoCrop: { ...vc, zoom: 1 } })}
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] hover:bg-zinc-800"
                    >
                      全高
                    </button>
                  </div>
                </div>

                {/* Landscape Frame + Orange 9:16 Crop Box */}
                <div
                  onPointerMove={(e) => {
                    if (e.buttons !== 1) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const rel = Math.max(0, Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
                    updateActiveEd({ videoCrop: { ...vc, xPct: rel } });
                  }}
                  onPointerDown={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const rel = Math.max(0, Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
                    updateActiveEd({ videoCrop: { ...vc, xPct: rel } });
                  }}
                  className="relative aspect-video w-full cursor-ew-resize overflow-hidden rounded-lg border border-zinc-800 bg-black select-none"
                >
                  <video src={activeEd.videoUrl} muted className="pointer-events-none h-full w-full object-cover opacity-45" />
                  <div
                    style={{ left: `${leftEdgePct}%`, width: `${frameWidthPct}%` }}
                    className="pointer-events-none absolute top-0 bottom-0 overflow-hidden border-2 border-amber-500 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
                  >
                    <span className="absolute left-1/2 top-1 -translate-x-1/2 rounded-full bg-amber-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                      9:16
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-0.5">
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>左右位置</span>
                      <span className="font-mono text-amber-400">{vc.xPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={vc.xPct}
                      onChange={(e) => updateActiveEd({ videoCrop: { ...vc, xPct: Number(e.target.value) } })}
                      className="w-full accent-amber-500"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>取景缩放</span>
                      <span className="font-mono text-amber-400">{vc.zoom === 1 ? '全高' : `${vc.zoom.toFixed(1)}x`}</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={2.2}
                      step={0.1}
                      value={vc.zoom}
                      onChange={(e) => updateActiveEd({ videoCrop: { ...vc, zoom: Number(e.target.value) } })}
                      className="w-full accent-amber-500"
                    />
                  </label>
                </div>
              </div>
            );
          })()}

          {/* 6 Quick Slot Cards */}
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { tab: 'text_audio' as ResourceTab, label: '文案音频', val: activeEd.audioName || (activeEd.scriptText ? '已选文案' : '+ 选文案音频'), onClear: () => updateActiveEd({ audioId: undefined, audioName: undefined, audioUrl: undefined, scriptText: '' }) },
              { tab: 'video' as ResourceTab, label: '视频', val: activeEd.videoName || '+ 选视频', onClear: () => updateActiveEd({ videoId: undefined, videoName: undefined, videoUrl: undefined }) },
              { tab: 'subtitle' as ResourceTab, label: '字幕效果', val: activeEd.subtitleCode || '+ 选字幕', onClear: () => updateActiveEd({ subtitleCode: undefined, subtitleName: undefined, subtitleItem: undefined, subtitleStyle: undefined }) },
              { tab: 'border' as ResourceTab, label: '动态边框', val: activeEd.borderCode || '+ 选边框', onClear: () => updateActiveEd({ borderCode: undefined, borderName: undefined, borderUrl: undefined }) },
              { tab: 'particle' as ResourceTab, label: '粒子特效', val: activeEd.particleCode || '+ 选粒子', onClear: () => updateActiveEd({ particleCode: undefined, particleName: undefined, particleUrl: undefined }) },
              { tab: 'animation' as ResourceTab, label: '动画元素', val: (activeEd.animationLayers?.length ?? 0) > 0 ? `已加 ${activeEd.animationLayers?.length}/20` : (activeEd.animationCode || '+ 选动画'), onClear: () => updateActiveEd({ animationCode: undefined, animationName: undefined, animationUrl: undefined, animationLayers: [] }) },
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

          {/* Collapsible Animation Elements & Entrance Motion Drawer */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-2 space-y-1.5">
            <button
              type="button"
              onClick={() => setAnimDrawerOpen((o) => !o)}
              className="flex w-full items-center justify-between text-[11px] font-semibold text-zinc-200"
            >
              <span>动画元素 ({activeEd.animationLayers?.length ?? 0}个)</span>
              {animDrawerOpen ? <ChevronUp className="h-3.5 w-3.5 text-zinc-400" /> : <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />}
            </button>
            {animDrawerOpen && (
              <div className="space-y-1.5 pt-1">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/70 px-2 py-1 text-[10px] text-zinc-200">
                  <input
                    type="checkbox"
                    checked={Boolean(activeEd.overlayAboveSubtitle)}
                    onChange={(e) => updateActiveEd({ overlayAboveSubtitle: e.target.checked })}
                    className="h-3 w-3 accent-amber-500"
                  />
                  <span>覆层显示在动态字幕上方（不勾选则文字在人物/特效前面）</span>
                </label>
                {(activeEd.animationLayers ?? []).map((l, idx) => (
                  <div
                    key={l.id}
                    onClick={() => {
                      setActiveLayerId(l.id);
                      setActiveLayerMode('element');
                    }}
                    className={`rounded-lg border p-1.5 text-[10px] cursor-pointer ${
                      activeLayerId === l.id ? 'border-sky-500/70 bg-sky-500/10' : 'border-zinc-800 bg-zinc-900/70'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-zinc-100 truncate">{idx + 1}. {l.code} {l.name}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateActiveEd({ animationLayers: (activeEd.animationLayers ?? []).filter((x) => x.id !== l.id) });
                        }}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="mt-1 flex items-center gap-1">
                      <select
                        value={l.motion.kind}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const kind = e.target.value as LayerMotion['kind'];
                          updateActiveEd({
                            animationLayers: (activeEd.animationLayers ?? []).map((x) =>
                              x.id === l.id ? { ...x, motion: { ...x.motion, kind } } : x
                            ),
                          });
                        }}
                        className="flex-1 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-zinc-200"
                      >
                        {MOTION_OPTIONS.map((o) => (
                          <option key={o.kind} value={o.kind}>入场：{o.label}</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        max={15}
                        step={0.5}
                        value={l.motion.delaySec}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          updateActiveEd({
                            animationLayers: (activeEd.animationLayers ?? []).map((x) =>
                              x.id === l.id ? { ...x, motion: { ...x.motion, delaySec: Number(e.target.value) } } : x
                            ),
                          })
                        }
                        title="延迟(秒)"
                        className="w-11 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-center"
                      />
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setResTab('animation')}
                  className="w-full rounded-lg border border-dashed border-amber-500/40 py-1 text-[10px] font-medium text-amber-300 hover:bg-amber-500/10"
                >
                  + 再加一个动画元素
                </button>
              </div>
            )}
          </div>

          {/* Entrance Motion Card for Selected Animation Element */}
          {(() => {
            const layers = activeEd.animationLayers ?? [];
            if (layers.length === 0) return null;
            const selIdx = Math.max(0, layers.findIndex((l) => l.id === activeLayerId));
            const selLayer = layers[selIdx] || layers[0];
            const mLabel = MOTION_OPTIONS.find((o) => o.kind === selLayer.motion.kind)?.label || '无动画';
            const updateSelMotion = (patch: Partial<LayerMotion>) => {
              const nextMotion = { ...selLayer.motion, ...patch };
              updateActiveEd({
                animationLayers: layers.map((x) => (x.id === selLayer.id ? { ...x, motion: nextMotion } : x)),
              });
              if (patch.kind && patch.kind !== 'none') {
                triggerPreviewMotionOnce(nextMotion.durationSec, nextMotion.delaySec);
              }
            };
            return (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-2.5 space-y-2">
                <button
                  type="button"
                  onClick={() => setMotionDrawerOpen((o) => !o)}
                  className="flex w-full items-center justify-between gap-1 text-[11px]"
                >
                  <span className="font-semibold text-zinc-100 truncate">
                    入场动画 · 第 {selIdx + 1} 个动画元素{' '}
                    <span className="font-normal text-amber-400">{mLabel}</span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-400 shrink-0">
                    {motionDrawerOpen ? '折叠' : '打开'}
                    {motionDrawerOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  </span>
                </button>

                {motionDrawerOpen && (
                  <div className="space-y-2 pt-0.5">
                    <select
                      value={selLayer.motion.kind}
                      onChange={(e) => updateSelMotion({ kind: e.target.value as LayerMotion['kind'] })}
                      className="w-full rounded-xl border border-amber-500/60 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                    >
                      {MOTION_OPTIONS.map((o) => (
                        <option key={o.kind} value={o.kind}>
                          {o.label}
                        </option>
                      ))}
                    </select>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-zinc-400">
                        <span>速度（时长 {selLayer.motion.durationSec.toFixed(1)} 秒）</span>
                        <span>快 ←→ 慢</span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={4}
                        step={0.1}
                        value={selLayer.motion.durationSec}
                        onChange={(e) => updateSelMotion({ durationSec: Number(e.target.value) })}
                        className="w-full accent-amber-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-zinc-400">
                        <span>延迟 {selLayer.motion.delaySec.toFixed(1)} 秒后入场</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={15}
                        step={0.2}
                        value={selLayer.motion.delaySec}
                        onChange={(e) => updateSelMotion({ delaySec: Number(e.target.value) })}
                        className="w-full accent-amber-500"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => triggerPreviewMotionOnce(selLayer.motion.durationSec, selLayer.motion.delaySec)}
                      className="flex w-full items-center justify-center gap-1 rounded-xl bg-amber-600 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-500"
                    >
                      <Play className="h-3 w-3" /> 预览入场（播一遍，停在最后位置）
                    </button>

                    <p className="text-[10px] leading-relaxed text-zinc-400">
                      选好入场后预览框会自动播一遍，进入后停在最后位置、不循环；点上面按钮可重看；按住 Shift 拖动预览框里的这个元素可重画路径。
                    </p>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Quick Video Link Row (auto-reads on paste or Enter) */}
          <div className="flex items-center gap-1">
            <input
              value={videoUrlInput}
              onChange={(e) => setVideoUrlInput(e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData('text').trim();
                if (/^https?:\/\//i.test(pasted) || /pexels\.com|drive\.google\.com/i.test(pasted)) {
                  setVideoUrlInput(pasted);
                  setTimeout(() => {
                    if (videoUrlBusy) return;
                    setVideoUrlBusy(true);
                    api
                      .importFactoryVideoUrl(projectId, pasted)
                      .then((res) => {
                        setVideoUrlInput('');
                        onReloadProject();
                        if (res.item?.url) {
                          const w = Number(res.item.width || 0);
                          const h = Number(res.item.height || 0);
                          updateActiveEd({
                            videoId: String(res.item.id),
                            videoName: String(res.item.original_name),
                            videoUrl: String(res.item.url),
                            videoDims: w > 0 && h > 0 ? { width: w, height: h } : undefined,
                            videoCrop: w > h ? { xPct: 50, zoom: 1 } : undefined,
                          });
                        }
                        showToast('链接视频已自动读取并套用！');
                      })
                      .catch((err) => showToast(err instanceof Error ? err.message : '自动读取失败'))
                      .finally(() => setVideoUrlBusy(false));
                  }, 10);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && videoUrlInput.trim() && !videoUrlBusy) {
                  e.preventDefault();
                  const targetUrl = videoUrlInput.trim();
                  setVideoUrlBusy(true);
                  api
                    .importFactoryVideoUrl(projectId, targetUrl)
                    .then((res) => {
                      setVideoUrlInput('');
                      onReloadProject();
                      if (res.item?.url) {
                        const w = Number(res.item.width || 0);
                        const h = Number(res.item.height || 0);
                        updateActiveEd({
                          videoId: String(res.item.id),
                          videoName: String(res.item.original_name),
                          videoUrl: String(res.item.url),
                          videoDims: w > 0 && h > 0 ? { width: w, height: h } : undefined,
                          videoCrop: w > h ? { xPct: 50, zoom: 1 } : undefined,
                        });
                      }
                      showToast('链接视频已读取并套用！');
                    })
                    .catch((err) => showToast(err instanceof Error ? err.message : '读取失败'))
                    .finally(() => setVideoUrlBusy(false));
                }
              }}
              placeholder="粘贴 Pexels / 网盘视频链接，自动读取"
              className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[10px] text-zinc-100"
            />
            <button
              type="button"
              disabled={videoUrlBusy || !videoUrlInput.trim()}
              onClick={async () => {
                setVideoUrlBusy(true);
                try {
                  const res = await api.importFactoryVideoUrl(projectId, videoUrlInput.trim());
                  setVideoUrlInput('');
                  onReloadProject();
                  if (res.item?.url) {
                    const w = Number(res.item.width || 0);
                    const h = Number(res.item.height || 0);
                    updateActiveEd({
                      videoId: String(res.item.id),
                      videoName: String(res.item.original_name),
                      videoUrl: String(res.item.url),
                      videoDims: w > 0 && h > 0 ? { width: w, height: h } : undefined,
                      videoCrop: w > h ? { xPct: 50, zoom: 1 } : undefined,
                    });
                  }
                  showToast('链接视频已读取并套用！');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : '读取失败');
                } finally {
                  setVideoUrlBusy(false);
                }
              }}
              className="rounded-lg bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-amber-500 disabled:opacity-40"
            >
              {videoUrlBusy ? '读取中...' : '读取'}
            </button>
            {videoUrlInput && (
              <button
                type="button"
                onClick={() => setVideoUrlInput('')}
                className="rounded-lg border border-zinc-700 px-1.5 py-1 text-[10px] text-zinc-400 hover:text-zinc-200"
              >
                清除
              </button>
            )}
          </div>

          {/* 调节字幕 + 音字对齐 + 调节视频 Buttons */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (activeEd.subtitleItem) {
                  setEditingSubItem(activeEd.subtitleItem);
                } else {
                  setEditingSubItem({
                    id: activeEd.subtitleCode || 'custom',
                    name: activeEd.subtitleName || '自定义字幕样式',
                    category: '字幕',
                    style: activeEd.subtitleStyle || {},
                  });
                }
              }}
              className="rounded-xl border border-zinc-700 bg-zinc-950 p-2 text-center hover:border-amber-500/60"
            >
              <div className="text-[11px] font-semibold text-zinc-100">调节字幕</div>
              <div className="text-[9px] text-zinc-500">光效 · 描边 · 预设</div>
            </button>
            <button
              type="button"
              disabled={alignBusy || !activeEd.audioUrl || !activeEd.scriptText?.trim()}
              onClick={async () => {
                if (!activeEd.audioUrl || !activeEd.scriptText?.trim()) return;
                setAlignBusy(true);
                try {
                  const res = await api.alignSubtitles({
                    audioUrl: activeEd.audioUrl,
                    scriptText: activeEd.scriptText,
                    maxWordsPerScreen: Number((activeEd.subtitleStyle as Record<string, unknown> | undefined)?.maxWordsPerScreen || 7),
                  });
                  updateActiveEd({ srtCues: res.cues });
                  showToast(`音字对齐完成：已按人声停顿匹配 ${res.cues.length} 句时间轴（${res.speechSegmentsCount} 段有效语音）`);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : '音字对齐失败');
                } finally {
                  setAlignBusy(false);
                }
              }}
              title="根据音频实际人声停顿自动生成精确字幕时间轴"
              className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-2 text-center hover:border-emerald-400 disabled:opacity-40"
            >
              <div className="text-[11px] font-semibold text-emerald-200">{alignBusy ? '对齐中...' : '音字对齐'}</div>
              <div className="text-[9px] text-emerald-400/80">{activeEd.srtCues?.length ? `已对齐 ${activeEd.srtCues.length} 句` : '自动匹配人声'}</div>
            </button>
            <button
              type="button"
              onClick={() => setVideoAdjustModalOpen(true)}
              className="rounded-xl border border-zinc-700 bg-zinc-950 p-2 text-center hover:border-amber-500/60"
            >
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-100">
                <Sun className="h-3 w-3 text-amber-400" /> 调节视频
              </div>
              <div className="text-[9px] text-zinc-500">亮度 · 阴影 · 对比</div>
            </button>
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
                  onClick={() => handleConnectCloud(true, cloudUrlInput)}
                  className="rounded-xl bg-amber-600 px-5 py-2 font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                >
                  {cloudConnecting ? '连接中...' : cloudConnected ? '连接并合并' : '连接'}
                </button>
              </div>
              {cloudError && <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-300">{cloudError}</div>}
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 text-emerald-300 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" /> 已连接 {cloudLibraries.length} 个资源库（重启自动保留）：
                  </span>
                  {cloudLibraries.map((lib) => {
                    const isEnabled = lib.enabled !== false;
                    const isPinned = cloudPriorityUrl === lib.url;
                    return (
                      <span
                        key={lib.url}
                        title={`${lib.url}（点击库名可置顶该库素材）`}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[10px] transition ${
                          isPinned
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                            : isEnabled
                              ? 'border-emerald-500/40 bg-zinc-950/80 text-emerald-200'
                              : 'border-zinc-700 bg-zinc-900/60 text-zinc-500 opacity-75'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            try {
                              const cfg = await api.toggleCloudUrl(lib.url, !isEnabled);
                              setCloudLibraries(cfg.libraries || []);
                              setCloudCounts(cfg.categoryCounts || {});
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : '切换失败');
                            }
                          }}
                          title={isEnabled ? '点击关闭此库（暂停使用，不删除）' : '点击开启此库'}
                          className={`rounded-full px-1.5 py-0.2 text-[9px] font-bold ${
                            isEnabled ? 'bg-emerald-600 text-white' : 'bg-zinc-700 text-zinc-300'
                          }`}
                        >
                          {isEnabled ? '开' : '关'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nextPin = isPinned ? '' : lib.url;
                            setCloudPriorityUrl(nextPin);
                            showToast(nextPin ? `已置顶「${lib.label}」素材，优先显示在最前面` : '已取消置顶，恢复多库混排');
                          }}
                          className="cursor-pointer font-medium hover:text-amber-300"
                          title="点击置顶此库素材（再次点击取消置顶）"
                        >
                          {isPinned ? '★ 置顶 · ' : ''}
                          {lib.label} ({lib.total})
                        </button>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            try {
                              if (cloudLibraries.length <= 1) {
                                await api.disconnectCloud();
                                setCloudConnected(false);
                                setCloudSavedUrl('');
                                setCloudLibraries([]);
                                setCloudCounts({});
                                setCloudItems([]);
                                setCloudPriorityUrl('');
                                setCloudPanelOpen(true);
                                showToast('已移除资源库');
                                return;
                              }
                              const cfg = await api.removeCloudUrl(lib.url);
                              if (cloudPriorityUrl === lib.url) setCloudPriorityUrl('');
                              setCloudConnected(cfg.connected);
                              setCloudSavedUrl(cfg.url);
                              setCloudLibraries(cfg.libraries || []);
                              setCloudCounts(cfg.categoryCounts || {});
                              if (!cfg.connected) {
                                setCloudItems([]);
                                setCloudPanelOpen(true);
                              }
                              showToast(`已移除「${lib.label}」`);
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : '移除失败，请重启服务后再试');
                            }
                          }}
                          className="text-zinc-400 hover:text-rose-400"
                          title="移除此库"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAddCloudOpen((o) => !o)}
                    className="inline-flex items-center gap-0.5 rounded-lg bg-amber-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-amber-500"
                  >
                    <Plus className="h-3 w-3" /> 新增库
                  </button>
                  <button
                    type="button"
                    disabled={syncingClouds}
                    onClick={async () => {
                      setSyncingClouds(true);
                      try {
                        const synced = await api.syncCloudLibraries();
                        setCloudLibraries(synced.libraries || []);
                        setCloudCounts(synced.categoryCounts || {});
                        if (CLOUD_TABS.has(resTab)) {
                          await loadCloudTabItems(resTab as Exclude<ResourceTab, 'text_audio' | 'video'>, cloudQuery, cloudSort, 0, false);
                        }
                        showToast(`已同步最新素材（当前启用共 ${synced.total ?? 0} 款）`);
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : '同步失败');
                      } finally {
                        setSyncingClouds(false);
                      }
                    }}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-2 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-600/30 disabled:opacity-50"
                  >
                    <RotateCcw className={`h-3 w-3 ${syncingClouds ? 'animate-spin' : ''}`} /> {syncingClouds ? '同步中...' : '同步更新'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.disconnectCloud();
                      setCloudConnected(false);
                      setCloudLibraries([]);
                      setCloudItems([]);
                      setCloudCounts({});
                      setCloudPanelOpen(true);
                    }}
                    className="text-rose-400 hover:underline"
                  >
                    断开全部
                  </button>
                </div>
              </div>

              {addCloudOpen && (
                <div className="flex items-center gap-2 pt-1 border-t border-emerald-500/20">
                  <input
                    value={addCloudUrlInput}
                    onChange={(e) => setAddCloudUrlInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleConnectCloud(true, addCloudUrlInput)}
                    placeholder="粘贴新增资源库链接（如 https://vn-subtitle-cloud.fb-muse-dad32d.workers.dev/），连接后自动合并全部素材"
                    className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                  />
                  <button
                    type="button"
                    disabled={cloudConnecting || !addCloudUrlInput.trim()}
                    onClick={() => handleConnectCloud(true, addCloudUrlInput)}
                    className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40"
                  >
                    {cloudConnecting ? '连接中...' : '连接并合并'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddCloudOpen(false)}
                    className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
                  >
                    取消
                  </button>
                </div>
              )}
              {cloudError && <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[10px] text-rose-300">{cloudError}</div>}
            </div>
          )}

          {/* Dynamic Category Tabs matching whichever subtitle library is connected */}
          <div className="flex flex-wrap gap-1">
            {[
              { id: 'text_audio' as ResourceTab, label: t('tab_text_audio'), sub: `${texts.length}`, show: true },
              { id: 'video' as ResourceTab, label: t('tab_video'), sub: `${videos.length}`, show: true },
              { id: 'subtitle' as ResourceTab, label: t('tab_subtitle'), sub: cloudConnected ? `${cloudCounts['字幕'] ?? 0}` : '-', show: true },
              { id: 'scroll' as ResourceTab, label: t('tab_scroll'), sub: cloudConnected ? `${cloudCounts['覆层'] ?? 0}` : '-', show: true },
              { id: 'animation' as ResourceTab, label: t('tab_animation'), sub: cloudConnected ? `${cloudCounts['动画小元素'] ?? 0}` : '-', show: true },
              { id: 'particle' as ResourceTab, label: t('tab_particle'), sub: cloudConnected ? `${cloudCounts['粒子特效'] ?? 0}` : '-', show: true },
              { id: 'border' as ResourceTab, label: t('tab_border'), sub: cloudConnected ? `${cloudCounts['动态边框'] ?? 0}` : '-', show: true },
            ]
              .filter((t) => t.show)
              .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setResTab(t.id)}
                className={`min-w-[78px] flex-1 rounded-xl border px-2 py-1.5 text-center transition ${
                  resTab === t.id ? 'border-amber-500 bg-amber-600 text-white' : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="text-[11px] font-semibold">{t.label}</div>
                <div className={`text-[10px] ${resTab === t.id ? 'text-amber-100' : 'text-zinc-500'}`}>{t.sub}</div>
              </button>
            ))}
          </div>

          {/* Tab Content */}
          {resTab === 'text_audio' && (() => {
            const sortStarred = (list: TextDocumentItem[]) =>
              [...list].sort((a, b) => (b.is_starred ? 1 : 0) - (a.is_starred ? 1 : 0));
            const isLongDoc = (t: TextDocumentItem) => {
              const pa = audios.find((a) => a.id === t.paired_audio_id);
              const dur = pa ? Math.round(pa.duration) : 0;
              if (t.script_type === 'long') return true;
              if (t.script_type === 'short') return false;
              const wordCount = t.body.trim().split(/\s+/).filter(Boolean).length;
              return dur > 45 || t.body.length > 260 || wordCount > 65;
            };
            const shortTexts = sortStarred(texts.filter((t) => !isLongDoc(t)));
            const longTexts = sortStarred(texts.filter((t) => isLongDoc(t)));
            const pairedTexts = sortStarred(texts.filter((t) => Boolean(t.paired_audio_id)));

            const renderScriptCard = (t: TextDocumentItem, allowAudioPlayer = false) => {
              const pairedAudio = audios.find((a) => a.id === t.paired_audio_id);
              const isActive = activeEd.textDocId === t.id;
              const checked = selectedTextIds.has(t.id);
              const wordCount = t.body.trim().split(/\s+/).filter(Boolean).length;
              const durSec = pairedAudio ? Math.round(pairedAudio.duration) : 0;
              const longFlag = isLongDoc(t);

              return (
                <div
                  key={t.id}
                  onClick={() => {
                    const patch: Partial<StudioEdition> = { textDocId: t.id, scriptText: t.body };
                    if (pairedAudio) {
                      patch.audioId = pairedAudio.id;
                      patch.audioName = pairedAudio.original_name;
                      patch.audioUrl = pairedAudio.url;
                    }
                    updateActiveEd(patch);
                    setCurrentTime(0);
                    if (audioRef.current) audioRef.current.currentTime = 0;
                    if (videoRef.current) videoRef.current.currentTime = 0;
                  }}
                  className={`cursor-pointer rounded-xl border p-2.5 transition ${
                    isActive ? 'border-emerald-500/80 bg-emerald-500/5' : 'border-zinc-800 bg-zinc-950/80 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex items-start gap-1.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => {
                          setSelectedTextIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(t.id)) next.delete(t.id);
                            else next.add(t.id);
                            return next;
                          });
                        }}
                        className="mt-0.5 h-3 w-3 accent-rose-500 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-zinc-100 text-[11px] leading-snug truncate">{t.title || t.body.slice(0, 24)}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              await api.updateFactoryText(t.id, { script_type: longFlag ? 'short' : 'long' });
                              onReloadProject();
                            }}
                            title="点击切换长/短文案分类"
                            className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.2 text-[9px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                          >
                            {longFlag ? '长文案' : '短文案'}{durSec > 0 ? ` · ${durSec}秒` : ''}
                          </button>
                          {isActive && (
                            <span className="rounded-full border border-zinc-600 bg-zinc-800 px-1.5 py-0.2 text-[9px] text-zinc-200">
                              ✓ 当前
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await api.updateFactoryText(t.id, { is_starred: t.is_starred ? 0 : 1 });
                          onReloadProject();
                        }}
                        title={t.is_starred ? '已收藏置顶，再点取消收藏' : '点击星标置顶'}
                        className={`flex h-6 w-6 items-center justify-center rounded-full border transition ${
                          t.is_starred
                            ? 'border-amber-500/50 bg-amber-500/15 text-amber-400'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-amber-300'
                        }`}
                      >
                        <Star className="h-3 w-3" fill={t.is_starred ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await api.deleteFactoryText(t.id);
                          onReloadProject();
                          showToast('已删除该条文案');
                        }}
                        title="删除这一条"
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900 text-rose-400 hover:bg-rose-600/20"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-1.5 whitespace-pre-line text-[10px] text-zinc-400 line-clamp-3">
                    {t.body}
                  </div>
                  <div className="mt-1 text-[9px] text-zinc-500">
                    {wordCount} 词{pairedAudio ? ` · 音频：${pairedAudio.original_name}` : ''}
                  </div>

                  {allowAudioPlayer && pairedAudio && (
                    <audio
                      controls
                      src={pairedAudio.url}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1.5 h-7 w-full"
                    />
                  )}
                </div>
              );
            };

            return (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2">
                  <div className="text-[11px] text-zinc-300">
                    上传/粘贴文案自动区分<strong className="text-sky-300">短文案</strong>与<strong className="text-violet-300">长文案</strong>（支持分段、断行），右上角可点 ★ 收藏置顶或 × 删除。
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedTextIds.size > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.batchDeleteFactoryTexts([...selectedTextIds]);
                          setSelectedTextIds(new Set());
                          onReloadProject();
                          showToast('已批量删除选中文案');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-600/20 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-600/30"
                      >
                        <Trash2 className="h-3 w-3" /> 批量删除 ({selectedTextIds.size})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenTextImport}
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
                    >
                      {t('batch_import')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTextAudioDefaultType('auto');
                        setTextAudioModalOpen(true);
                      }}
                      className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
                    >
                      {t('add_text_audio')}
                    </button>
                  </div>
                </div>

                {/* 3 Columns: 短文案 | 长文案 | 文案音频 */}
                <div className="grid gap-3 md:grid-cols-3 2xl:grid-cols-4 min-[2100px]:grid-cols-5">
                  {/* Column 1: 短文案 */}
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-3 space-y-2 max-h-[540px] overflow-y-auto">
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-1.5">
                      <span className="text-xs font-bold text-sky-300">{t('short_scripts')} ({shortTexts.length})</span>
                      <button
                        type="button"
                        onClick={() => {
                          setTextAudioDefaultType('short');
                          setTextAudioModalOpen(true);
                        }}
                        className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25"
                      >
                        {t('add_short_script')}
                      </button>
                    </div>
                    {shortTexts.length === 0 ? (
                      <div className="py-8 text-center text-[11px] text-zinc-500">暂无短文案</div>
                    ) : (
                      shortTexts.map((t) => renderScriptCard(t, false))
                    )}
                  </div>

                  {/* Column 2: 长文案 */}
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-3 space-y-2 max-h-[540px] overflow-y-auto">
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-1.5">
                      <span className="text-xs font-bold text-violet-300">{t('long_scripts')} ({longTexts.length})</span>
                      <button
                        type="button"
                        onClick={() => {
                          setTextAudioDefaultType('long');
                          setTextAudioModalOpen(true);
                        }}
                        className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-200 hover:bg-violet-500/25"
                      >
                        {t('add_long_script')}
                      </button>
                    </div>
                    {longTexts.length === 0 ? (
                      <div className="py-8 text-center text-[11px] text-zinc-500">暂无长文案</div>
                    ) : (
                      longTexts.map((t) => renderScriptCard(t, false))
                    )}
                  </div>

                  {/* Column 3: 文案音频 (Paired + Audio Library) */}
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-3 space-y-2 max-h-[540px] overflow-y-auto">
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-1.5">
                      <span className="text-xs font-bold text-amber-300">文案音频 ({pairedTexts.length} 组 / {audios.length} 音)</span>
                      <button type="button" onClick={onTriggerAudioUpload} className="text-[10px] text-amber-400 hover:underline">
                        + 上传音频
                      </button>
                    </div>
                    {pairedTexts.map((t) => renderScriptCard(t, true))}

                    {audios.length > 0 && (
                      <div className="pt-1 space-y-1.5">
                        <div className="text-[10px] font-semibold text-zinc-400">音频库（点「配对」可绑定到当前选中文案）</div>
                        {audios.map((a) => (
                          <div
                            key={a.id}
                            className={`rounded-xl border p-2 ${
                              activeEd.audioId === a.id || activeEd.bgmUrl === a.url ? 'border-amber-500 bg-amber-500/10' : 'border-zinc-800 bg-zinc-950'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px] font-medium text-zinc-200">
                              <span className="truncate">{a.original_name}</span>
                              <span className="text-[10px] text-zinc-500">{a.duration.toFixed(1)}s</span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1.5 text-[10px]">
                              <button
                                type="button"
                                onClick={async () => {
                                  updateActiveEd({ audioId: a.id, audioName: a.original_name, audioUrl: a.url });
                                  if (activeEd.textDocId) {
                                    await api.updateFactoryText(activeEd.textDocId, { paired_audio_id: a.id }).catch(() => {});
                                    onReloadProject();
                                    showToast('已将该音频与当前文案配对');
                                  }
                                }}
                                className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-200 hover:bg-amber-600"
                              >
                                设为配音并配对
                              </button>
                              <button
                                type="button"
                                onClick={() => updateActiveEd({ bgmUrl: a.url, bgmName: a.original_name })}
                                className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-200 hover:bg-emerald-600"
                              >
                                设为 BGM
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {pairedTexts.length === 0 && audios.length === 0 && (
                      <div className="py-8 text-center text-[11px] text-zinc-500">暂无配对音频，点右上角「+ 新增文案音频」</div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {resTab === 'video' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-2.5">
                <div className="flex flex-1 min-w-[220px] items-center gap-2">
                  <input
                    value={videoUrlInput}
                    onChange={(e) => setVideoUrlInput(e.target.value)}
                    placeholder="粘贴 Google Drive 网盘链接 / Pexels 链接 / 直达 MP4 链接，无需手动下载上传..."
                    className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                  />
                  <button
                    type="button"
                    disabled={videoUrlBusy || !videoUrlInput.trim()}
                    onClick={async () => {
                      setVideoUrlBusy(true);
                      try {
                        const res = await api.importFactoryVideoUrl(projectId, videoUrlInput.trim());
                        setVideoUrlInput('');
                        onReloadProject();
                        if (res.item?.url) {
                          updateActiveEd({
                            videoId: String(res.item.id),
                            videoName: String(res.item.original_name),
                            videoUrl: String(res.item.url),
                          });
                        }
                        showToast('链接视频已拉取并直接应用到当前制作版！');
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : '链接导入失败');
                      } finally {
                        setVideoUrlBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-violet-500 disabled:opacity-40"
                  >
                    <CloudDownload className="h-3.5 w-3.5" /> {videoUrlBusy ? '拉取中...' : '链接导入'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBatchUrlModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-600/15 px-2.5 py-1.5 text-[11px] font-medium text-violet-200 hover:bg-violet-600/25"
                  >
                    <CloudDownload className="h-3.5 w-3.5" /> 批量网盘链接
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {videos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedVideoIds.size === videos.length) setSelectedVideoIds(new Set());
                        else setSelectedVideoIds(new Set(videos.map((v) => v.id)));
                      }}
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                    >
                      {selectedVideoIds.size === videos.length ? '取消全选' : '全选视频'}
                    </button>
                  )}
                  {selectedVideoIds.size > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.batchDeleteFactoryVideos([...selectedVideoIds]);
                        setSelectedVideoIds(new Set());
                        onReloadProject();
                        showToast('已批量删除选中视频');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600/20 border border-rose-500/40 px-2.5 py-1.5 text-[11px] text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" /> 批量删除 ({selectedVideoIds.size})
                    </button>
                  )}
                  <button type="button" onClick={onTriggerVideoUpload} className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white">
                    <Upload className="h-3.5 w-3.5" /> + 上传视频
                  </button>
                </div>
              </div>

              <div className="text-[10px] text-zinc-500">
                💡 支持按住 <kbd className="rounded bg-zinc-800 px-1 text-zinc-300">Shift</kbd> 点击连续多选，或在空白区域按住鼠标左键拖动框选多个视频后批量删除。
              </div>

              <div
                ref={videoGridRef}
                onMouseDown={(e) => {
                  if (e.button !== 0 || (e.target as HTMLElement).closest('[data-video-card="true"]')) return;
                  const rect = videoGridRef.current?.getBoundingClientRect();
                  if (!rect) return;
                  const startX = e.clientX - rect.left;
                  const startY = e.clientY - rect.top;
                  setMarqueeRect({ x1: startX, y1: startY, x2: startX, y2: startY });
                  const onMove = (ev: MouseEvent) => {
                    const r = videoGridRef.current?.getBoundingClientRect();
                    if (!r) return;
                    const curX = ev.clientX - r.left;
                    const curY = ev.clientY - r.top;
                    setMarqueeRect({ x1: startX, y1: startY, x2: curX, y2: curY });
                    const left = Math.min(e.clientX, ev.clientX);
                    const right = Math.max(e.clientX, ev.clientX);
                    const top = Math.min(e.clientY, ev.clientY);
                    const bottom = Math.max(e.clientY, ev.clientY);
                    const hit = new Set<string>();
                    videoGridRef.current?.querySelectorAll<HTMLElement>('[data-video-card="true"]').forEach((el) => {
                      const cr = el.getBoundingClientRect();
                      const vid = el.dataset.videoId;
                      if (vid && cr.right >= left && cr.left <= right && cr.bottom >= top && cr.top <= bottom) {
                        hit.add(vid);
                      }
                    });
                    setSelectedVideoIds(hit);
                  };
                  const onUp = () => {
                    setMarqueeRect(null);
                    window.removeEventListener('mousemove', onMove);
                    window.removeEventListener('mouseup', onUp);
                  };
                  window.addEventListener('mousemove', onMove);
                  window.addEventListener('mouseup', onUp);
                }}
                className="relative grid select-none gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 min-[2100px]:grid-cols-6 pb-8"
              >
                {marqueeRect && (
                  <div
                    style={{
                      left: Math.min(marqueeRect.x1, marqueeRect.x2),
                      top: Math.min(marqueeRect.y1, marqueeRect.y2),
                      width: Math.abs(marqueeRect.x2 - marqueeRect.x1),
                      height: Math.abs(marqueeRect.y2 - marqueeRect.y1),
                    }}
                    className="pointer-events-none absolute z-30 rounded border border-sky-400 bg-sky-500/20"
                  />
                )}
                {videos.map((v, vIdx) => {
                  const checked = selectedVideoIds.has(v.id);
                  return (
                    <div
                      key={v.id}
                      data-video-card="true"
                      data-video-id={v.id}
                      onClick={(e) => {
                        if (e.shiftKey && lastClickedVideoIdxRef.current !== null) {
                          const lo = Math.min(lastClickedVideoIdxRef.current, vIdx);
                          const hi = Math.max(lastClickedVideoIdxRef.current, vIdx);
                          setSelectedVideoIds((prev) => {
                            const next = new Set(prev);
                            for (let k = lo; k <= hi; k++) next.add(videos[k].id);
                            return next;
                          });
                          return;
                        }
                        lastClickedVideoIdxRef.current = vIdx;
                        updateActiveEd({ videoId: v.id, videoName: v.original_name, videoUrl: v.url });
                      }}
                      className={`cursor-pointer overflow-hidden rounded-2xl border transition ${
                        checked
                          ? 'border-rose-500 ring-2 ring-rose-500/40 bg-rose-950/20'
                          : activeEd.videoId === v.id
                            ? 'border-amber-500 ring-2 ring-amber-500/30'
                            : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-600'
                      }`}
                    >
                      <div className="relative h-36 bg-zinc-950">
                        {v.thumbnail_url ? <img src={v.thumbnail_url} alt={v.original_name} className="h-full w-full object-cover" /> : <video src={v.url} className="h-full w-full object-cover" muted />}
                        <input
                          type="checkbox"
                          checked={checked}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (e.shiftKey && lastClickedVideoIdxRef.current !== null) {
                              const lo = Math.min(lastClickedVideoIdxRef.current, vIdx);
                              const hi = Math.max(lastClickedVideoIdxRef.current, vIdx);
                              setSelectedVideoIds((prev) => {
                                const next = new Set(prev);
                                for (let k = lo; k <= hi; k++) next.add(videos[k].id);
                                return next;
                              });
                              return;
                            }
                            lastClickedVideoIdxRef.current = vIdx;
                          }}
                          onChange={() => {
                            setSelectedVideoIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(v.id)) next.delete(v.id);
                              else next.add(v.id);
                              return next;
                            });
                          }}
                          className="absolute top-2 left-2 h-4 w-4 accent-rose-500 cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await api.deleteFactoryVideo(v.id);
                            onReloadProject();
                            showToast('已删除视频');
                          }}
                          className="absolute top-2 right-2 rounded bg-black/75 p-1 text-zinc-300 hover:bg-rose-600 hover:text-white"
                          title="删除视频"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px]">{v.duration.toFixed(0)}s</span>
                      </div>
                      <div className="truncate p-2 text-[11px] font-medium text-zinc-200">{v.original_name}</div>
                    </div>
                  );
                })}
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
                      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 min-[2100px]:grid-cols-6">
                        {(showCustomAssets
                          ? pinCustomAssets
                            ? [...customAssets, ...cloudItems]
                            : [...cloudItems, ...customAssets]
                          : cloudItems
                        ).map((item, idx) => {
                          const id = String(item.id);
                          const uniqueKey = `${String(item._cloudBaseUrl || 'local')}:${id}:${idx}`;
                          const style = (item.style as Record<string, unknown>) || {};
                          const assets = (item.assets as Record<string, string>) || {};
                          const downloads = Number(item.downloads_total ?? 0);
                          const isHot = downloads >= 30 || Number(item.sort_weight ?? 0) >= 90;
                          const selected =
                            (['subtitle', 'scroll', 'combo', 'autopack', 'advent'].includes(resTab) && activeEd.subtitleCode === id) ||
                            (resTab === 'border' && activeEd.borderCode === id) ||
                            (resTab === 'particle' && activeEd.particleCode === id) ||
                            (resTab === 'animation' && activeEd.animationCode === id);

                          const isHovered = hoveredCloudId === uniqueKey;

                          return (
                            <button
                              key={uniqueKey}
                              type="button"
                              onMouseEnter={() => setHoveredCloudId(uniqueKey)}
                              onMouseLeave={() => setHoveredCloudId((cur) => (cur === uniqueKey ? null : cur))}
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

                                {assets.webm_alpha_url || assets.preview_webm_url ? (
                                  <CloudMediaPreview
                                    id={id}
                                    name={String(item.name || id)}
                                    webmAlphaUrl={assets.webm_alpha_url}
                                    previewWebmUrl={assets.preview_webm_url}
                                    posterUrl={assets.poster_url}
                                    active={isHovered || selected}
                                  />
                                ) : assets.poster_url ? (
                                  <CloudMediaPreview
                                    id={id}
                                    name={String(item.name || id)}
                                    posterUrl={assets.poster_url}
                                    active={isHovered || selected}
                                  />
                                ) : ['subtitle', 'scroll', 'autopack'].includes(resTab) && originKernelReady ? (
                                  <OriginSubtitleCanvas
                                    item={item}
                                    isStaticThumb
                                    animate={isHovered}
                                    width={220}
                                    height={390}
                                    className="h-full w-full object-contain pointer-events-none"
                                  />
                                ) : (
                                  <RichSubtitlePreview
                                    text={String(style.sample_text || style.sample_text_vi || style.sample_text_my || 'Ang Diyos ay laging gumagabay')}
                                    styleObj={style}
                                    assetsObj={assets}
                                    compact
                                    animate={isHovered}
                                  />
                                )}
                              </div>

                              <div className="p-2.5 space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-mono font-bold text-zinc-100">{id}</span>
                                  <span className="text-[10px] text-zinc-500">
                                    {cloudLibraries.length > 1 && item._cloudLabel ? `${String(item._cloudLabel)} · ` : ''}调用 {downloads}
                                  </span>
                                </div>
                                <div className="line-clamp-1 text-[11px] text-zinc-300">{String(item.name)}</div>
                                <div className="flex items-center justify-between pt-0.5">
                                  <span className="text-[10px] text-zinc-500">{String(item.font_family || item.category)}</span>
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
                                cloudOffset + 24,
                                true
                              )
                            }
                            className="rounded-xl bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-100 hover:bg-amber-600 disabled:opacity-50"
                          >
                            {cloudLoading ? '加载中...' : '加载更多 (+24 款)'}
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
          onLiveChange={(nextStyle) => {
            updateActiveEd({ subtitleStyle: nextStyle as unknown as Record<string, unknown> });
          }}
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

      {watermarkModalOpen && (
        <WatermarkModal
          value={watermark}
          onChange={setWatermark}
          onClose={() => setWatermarkModalOpen(false)}
        />
      )}

      {videoAdjustModalOpen && (
        <VideoAdjustModal
          editionName={activeEd.name}
          videoName={activeEd.videoName}
          value={activeEd.videoAdjust || DEFAULT_VIDEO_ADJUST}
          onChange={(next) => updateActiveEd({ videoAdjust: next })}
          onApplyAll={() => {
            const adj = activeEd.videoAdjust || DEFAULT_VIDEO_ADJUST;
            setEditions((prev) => prev.map((e) => ({ ...e, videoAdjust: { ...adj } })));
            showToast('已将当前调色应用到全部制作版');
          }}
          onClose={() => setVideoAdjustModalOpen(false)}
        />
      )}

      {textAudioModalOpen && (
        <TextAudioModal
          projectId={projectId}
          editionName={activeEd.name}
          audios={audios}
          defaultScriptType={textAudioDefaultType}
          onSaved={(created) => {
            updateActiveEd({
              textDocId: created.textId,
              scriptText: created.body,
              ...(created.audioId
                ? {
                    audioId: created.audioId,
                    audioName: created.audioName,
                    audioUrl: created.audioUrl,
                  }
                : {}),
            });
            onReloadProject();
            showToast('已保存文案音频并套用到当前版');
          }}
          onClose={() => setTextAudioModalOpen(false)}
        />
      )}
      {customAssetModalOpen && (
        <CustomAssetModal
          defaultCategory={(['subtitle', 'scroll', 'animation', 'particle', 'border'].includes(resTab) ? resTab : 'animation') as CustomAssetCategory}
          onUploaded={(cat) => {
            setResTab(cat);
            loadCustomAssetsForTab(cat);
          }}
          onClose={() => setCustomAssetModalOpen(false)}
        />
      )}
      {groupModalOpen && (
        <GroupTemplateModal
          editions={editions}
          activeEd={activeEd}
          groups={groups}
          templates={templates}
          onSaveGroups={(next) => {
            setGroups(next);
            try {
              localStorage.setItem('muse_studio_groups', JSON.stringify(next));
            } catch {}
          }}
          onSaveTemplates={(next) => {
            setTemplates(next);
            try {
              localStorage.setItem('muse_studio_templates', JSON.stringify(next));
            } catch {}
          }}
          onAssignGroup={(editionIds, groupId) => {
            const setIds = new Set(editionIds);
            setEditions((prev) => prev.map((e) => (setIds.has(e.id) ? { ...e, groupId } : e)));
            showToast(groupId ? `已将 ${editionIds.length} 个制作框加入分组` : '已移除分组');
          }}
          onDuplicateEdition={(editionId) => {
            const src = editions.find((e) => e.id === editionId);
            if (!src) return;
            const copyId = `ed-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`;
            const copyEd: StudioEdition = { ...src, id: copyId, name: `${src.name}-副本`, exportedUrl: undefined, exportedWebmUrl: undefined };
            setEditions((prev) => [...prev, copyEd]);
            setActiveEdId(copyId);
            showToast(`已复制制作框「${src.name}」`);
          }}
          onDuplicateGroup={(groupId) => {
            const targets = editions.filter((e) => e.groupId === groupId);
            if (targets.length === 0) return showToast('该分组内暂无制作框');
            const newGrpId = `grp-${Date.now()}`;
            const oldGrp = groups.find((g) => g.id === groupId);
            const nextGroups = [...groups, { id: newGrpId, name: `${oldGrp?.name || '分组'}-副本` }];
            setGroups(nextGroups);
            try {
              localStorage.setItem('muse_studio_groups', JSON.stringify(nextGroups));
            } catch {}
            const copies = targets.map((src, i) => ({
              ...src,
              id: `ed-${Date.now()}-${i}`,
              name: `${src.name}-组副本`,
              groupId: newGrpId,
              exportedUrl: undefined,
              exportedWebmUrl: undefined,
            }));
            setEditions((prev) => [...prev, ...copies]);
            showToast(`已整组复制 ${copies.length} 个制作框`);
          }}
          onApplyTemplate={(tpl, asNew) => {
            if (asNew) {
              const nid = `ed-${Date.now()}`;
              const newEd: StudioEdition = {
                ...activeEd,
                ...tpl.snapshot,
                id: nid,
                name: `${tpl.name}`,
                exportedUrl: undefined,
                exportedWebmUrl: undefined,
              };
              setEditions((prev) => [...prev, newEd]);
              setActiveEdId(nid);
              showToast(`已用模板「${tpl.name}」新建制作框`);
            } else {
              updateActiveEd({ ...tpl.snapshot });
              showToast(`已将模板「${tpl.name}」套用到当前版`);
            }
          }}
          onClose={() => setGroupModalOpen(false)}
        />
      )}
      {exportProgress && (
        <div className="fixed bottom-5 right-5 z-50 w-96 rounded-2xl border border-amber-500/40 bg-zinc-900/95 p-4 text-xs text-zinc-100 shadow-2xl backdrop-blur">
          <div className="mb-1.5 flex items-center justify-between">
            <span className={`font-semibold ${exportProgress.done ? 'text-emerald-400' : 'text-amber-300'}`}>
              {exportProgress.done
                ? `导出完成 (${exportProgress.current}/${exportProgress.total})`
                : `${t('exporting_title')} ${exportProgress.current}/${exportProgress.total}`}
            </span>
            <span className="font-mono text-[11px] text-zinc-300">
              {exportProgress.done
                ? `耗时 ${exportProgress.elapsedSec ?? 0}s · 100%`
                : `${t('elapsed')} ${exportElapsedSec}s · ${exportProgress.percent}%`}
            </span>
          </div>
          {!exportProgress.done ? (
            <>
              <div className="mb-2 text-[11px] text-zinc-400">
                正在合成：{exportProgress.currentName}（FFmpeg 渲染中，请勿关闭页面）
              </div>
              <div className="mb-3 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all duration-300"
                  style={{ width: `${exportProgress.percent}%` }}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  exportCancelRef.current = true;
                  showToast('正在取消剩余导出任务...');
                }}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 py-1.5 text-[11px] text-rose-300 hover:bg-zinc-800"
              >
                取消导出
              </button>
            </>
          ) : (
            <div className="space-y-2">
              <div className="max-h-32 space-y-1.5 overflow-y-auto">
                {(exportProgress.savedItems || []).map((si, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-zinc-100">{si.name}</div>
                      <div className="truncate text-[10px] text-zinc-500">{si.path}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => api.openFolder(si.path).catch(() => showToast('打开目录失败'))}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-600/20 px-2 py-1 text-[10px] text-sky-200 hover:bg-sky-600/30"
                      >
                        <FolderOpen className="h-3 w-3" /> 打开路径
                      </button>
                      <a
                        href={si.url}
                        download={si.name}
                        className="rounded-md bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-500"
                      >
                        下载
                      </a>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setExportProgress(null)}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                关闭提示
              </button>
            </div>
          )}
        </div>
      )}

      {/* Batch Video URL Import Modal */}
      {batchUrlModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-zinc-700 bg-zinc-900 p-5 text-xs text-zinc-100 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white">批量导入网盘 / Pexels 视频链接</span>
              <button type="button" onClick={() => !batchUrlBusy && setBatchUrlModalOpen(false)} className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-zinc-400">
              每行粘贴一条 Google Drive 公开分享链接、Pexels 视频链接或直达 MP4 链接，系统将逐条拉取并自动加入项目视频库（支持最长 2GB 视频）。
            </p>
            <textarea
              rows={7}
              value={batchUrlText}
              onChange={(e) => setBatchUrlText(e.target.value)}
              placeholder={"https://drive.google.com/file/d/...\nhttps://www.pexels.com/video/...\n..."}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={batchUrlBusy}
                onClick={() => setBatchUrlModalOpen(false)}
                className="rounded-xl border border-zinc-700 px-4 py-1.5 text-zinc-300 hover:bg-zinc-800"
              >
                取消
              </button>
              <button
                type="button"
                disabled={batchUrlBusy || !batchUrlText.trim()}
                onClick={async () => {
                  const urls = batchUrlText
                    .split(/\r?\n/)
                    .map((s) => s.trim())
                    .filter((s) => /^https?:\/\//i.test(s));
                  if (urls.length === 0) return showToast('请至少粘贴 1 条有效的 http/https 链接');
                  setBatchUrlBusy(true);
                  let ok = 0;
                  let fail = 0;
                  for (const u of urls) {
                    try {
                      await api.importFactoryVideoUrl(projectId, u);
                      ok++;
                    } catch {
                      fail++;
                    }
                  }
                  setBatchUrlBusy(false);
                  setBatchUrlText('');
                  setBatchUrlModalOpen(false);
                  onReloadProject();
                  showToast(`批量导入完成：成功 ${ok} 条${fail > 0 ? `，失败 ${fail} 条` : ''}`);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-1.5 font-semibold text-white hover:bg-violet-500 disabled:opacity-40"
              >
                <CloudDownload className="h-3.5 w-3.5" /> {batchUrlBusy ? '批量拉取中...' : '开始批量导入'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
