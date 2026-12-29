import { Copy, Download, Film, RotateCcw, Save, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useMuseStore } from '../store/useMuseStore';

export interface CustomSubtitleStyle {
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  highlightColor?: string;
  highlightBg?: string;
  scalePercent?: number;
  wrapWidthPercent?: number;
  offsetXPercent?: number;
  offsetYPercent?: number;
  lineHeightPercent?: number;
  letterSpacingPx?: number;
  outlineEnabled?: boolean;
  outlineColor?: string;
  outlineWidth?: number;
  bgBox?: boolean;
  keepOriginalSkin?: boolean;
  bgColor?: string;
  bgOpacity?: number;
  bgRadius?: number;
  animation?: string;
  customCode?: string;
  raw?: Record<string, unknown>;
}

const FONT_PRESETS = [
  { family: 'Playfair Display', desc: '时尚杂志大刊衬线 (Playfair)' },
  { family: 'Prata', desc: '精致高对比刀锋衬线 (Prata)' },
  { family: 'Oswald', desc: '硬核新闻窄体粗黑 (Oswald)' },
  { family: 'Liberation Sans', desc: '标准清晰通用黑体 (Liberation Sans)' },
  { family: 'Lora', desc: '温柔治愈书卷衬线 (Lora)' },
  { family: 'Asap', desc: '紧凑利落窄黑体 (Asap)' },
  { family: 'Montserrat', desc: '现代几何无衬线 (Montserrat)' },
  { family: 'Be Vietnam Pro', desc: '越语/拉丁高可读黑体 (Be Vietnam Pro)' },
  { family: 'Merriweather', desc: '经典稳重阅读衬线 (Merriweather)' },
  { family: 'Nunito', desc: '圆润亲和卡通体 (Nunito)' },
  { family: 'Plus Jakarta Sans', desc: '现代极简标题体 (Plus Jakarta Sans)' },
  { family: 'Cinzel', desc: '史诗感古典罗马体 (Cinzel)' },
  { family: 'Noto Sans', desc: '多语言通用黑体 (Noto Sans)' },
  { family: 'Noto Serif', desc: '多语言典雅宋体 (Noto Serif)' },
  { family: 'Pyidaungsu Bold', desc: '缅语标准粗体 (Pyidaungsu Bold)' },
];

const TEXT_SWATCHES = ['#FFFFFF', '#FEF08A', '#FDE047', '#1E293B', '#7C2D12', '#F472B6'];
const HIGHLIGHT_SWATCHES = ['#FACC15', '#FB923C', '#38BDF8', '#4ADE80', '#F43F5E', '#A855F7'];

function makeShortCode(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  let n = h >>> 0;
  for (let i = 0; i < 6; i++) {
    out += chars[n % chars.length];
    n = Math.floor(n / chars.length) + ((h >>> (i * 3)) & 31) + 7;
  }
  return `C-${out}`;
}

const SUBTITLE_BASIC_ANIMS = [
  '原片默认',
  'Q弹放大',
  '丝滑上浮',
  '侧滑推入',
  '迷雾聚焦',
  '打字机',
  '逐词高亮跟读',
  '波浪律动',
  '底框擦除',
  '呼吸脉动',
  '静态无动效',
];

const SUBTITLE_AE_ANIMS = [
  '原片默认',
  '圣光棱镜色散',
  '霓虹脉冲扫描',
  '流光粒子扫字',
  '3D弹性翻转',
  '电影胶片淡入',
];

const SCROLL_ANIMS = [
  '原版默认',
  '持续向上滚动',
  '滚动+逐字跟读',
  '静卡逐字打字',
  '静卡逐句高亮',
  '景深变焦卡拉OK滚屏',
  '逐词弹跳波浪滚屏',
  '3D透视翻页聚焦滚屏',
  '光刃火花手写滚屏',
  '流光丝带动态追踪滚屏',
  '左对齐歌词滚屏',
  '炽焰光刃滚屏',
  '胶囊跳词滚屏',
  '3D滚筒景深',
  '荧光笔涂抹',
  '错落侧滑滚屏',
  '激光底线弹跳',
  '撕纸丝带滚屏',
  '霓虹羽笔星火',
  '电影双焦滚屏',
  '静态完整显示',
];

type ModalKind = 'subtitle' | 'scroll' | 'animation' | 'particle' | 'border';

function detectModalKind(item: Record<string, unknown>): ModalKind {
  const cat = String(item.category || '');
  const id = String(item.id || '').toUpperCase();
  if (cat === '覆层' || id.startsWith('O-')) return 'scroll';
  if (cat === '动态边框') return 'border';
  if (cat === '粒子特效') return 'particle';
  if (cat === '动画小元素') return 'animation';
  const assets = (item.assets as Record<string, string>) || {};
  if (assets.webm_alpha_url && id.startsWith('E-')) return 'animation';
  return 'subtitle';
}

export function extractInitialSubtitleStyle(item: Record<string, unknown>): CustomSubtitleStyle {
  const style = (item.style as Record<string, unknown>) || {};
  const layers = Array.isArray(style.layers) ? (style.layers as Array<Record<string, unknown>>) : null;
  const scrollLayer = layers ? layers.find((l) => l.type === 'scroll') || layers[0] : null;
  const maskLayer = layers ? layers.find((l) => l.type === 'solid_mask') : null;

  if (scrollLayer) {
    const bgOn = Boolean(scrollLayer.bg_enabled || scrollLayer.scroll_body_bg_enabled || maskLayer);
    const bgCol = String(scrollLayer.bg_color || scrollLayer.scroll_body_bg_color || maskLayer?.card_color || '#0A1128');
    const bgOp = scrollLayer.bg_enabled
      ? Math.round((Number(scrollLayer.bg_opacity ?? 180) / 255) * 100)
      : maskLayer
        ? Number(maskLayer.card_opacity ?? 60)
        : 60;
    return {
      fontFamily: String(scrollLayer.font_family || item.font_family || 'Lora'),
      color: String(scrollLayer.color || '#FFFFFF'),
      highlightColor: String(scrollLayer.scroll_tw_active_color || scrollLayer.scroll_title_color || '#FACC15'),
      scalePercent: 100,
      offsetXPercent: 0,
      offsetYPercent: 0,
      lineHeightPercent: 100,
      letterSpacingPx: Number(scrollLayer.scroll_letter_spacing ?? 0),
      outlineEnabled: Boolean(scrollLayer.use_stroke && Number(scrollLayer.stroke_width ?? 0) > 0),
      outlineColor: String(scrollLayer.stroke_color || '#000000'),
      outlineWidth: Number(scrollLayer.stroke_width ?? 4),
      bgBox: bgOn,
      keepOriginalSkin: true,
      bgColor: bgCol,
      bgOpacity: bgOp,
      bgRadius: Number(scrollLayer.bg_radius ?? scrollLayer.scroll_body_bg_radius ?? 0),
      animation: '原版默认',
      raw: style,
    };
  }

  const rsp = (style.raw_style_params as Record<string, unknown>) || {};
  const colors = (style.colors as Record<string, unknown>) || {};
  const typo = (style.typography as Record<string, unknown>) || {};
  const rawColorStr = String(rsp.color_text || colors.text || '#FFFFFF');
  const firstColor = rawColorStr.includes(',') ? rawColorStr.split(',')[0].trim() : rawColorStr;
  return {
    fontFamily: String(rsp.font_family || typo.font_family || item.font_family || 'Microsoft YaHei'),
    color: firstColor,
    highlightColor: String(rsp.color_high || colors.highlight || '#FACC15'),
    highlightBg: rsp.color_high_bg ? String(rsp.color_high_bg) : colors.highlight_bg ? String(colors.highlight_bg) : undefined,
    scalePercent: 100,
    offsetXPercent: 0,
    offsetYPercent: 0,
    lineHeightPercent: 100,
    letterSpacingPx: Number(rsp.letter_spacing ?? typo.letter_spacing ?? 0),
    outlineEnabled: rsp.use_stroke !== undefined ? Boolean(rsp.use_stroke) : Boolean(colors.outline || Number(colors.outline_width_px ?? 0) > 0),
    outlineColor: String(rsp.color_outline || colors.outline || '#000000'),
    outlineWidth: Number(rsp.border_width ?? colors.outline_width_px ?? 3),
    bgBox: Boolean(rsp.use_box || colors.box_bg),
    keepOriginalSkin: true,
    bgColor: String(rsp.color_bg || colors.box_bg || '#1E3A8A'),
    bgOpacity:
      rsp.opacity_bg !== undefined
        ? Math.round((Number(rsp.opacity_bg) / 255) * 100)
        : colors.box_opacity_0_255 !== undefined
          ? Math.round((Number(colors.box_opacity_0_255) / 255) * 100)
          : 95,
    bgRadius: Number(rsp.box_radius ?? colors.box_radius_px ?? 10),
    animation: item.category === '覆层' || String(item.id || '').startsWith('O-') ? '原版默认' : '原片默认',
    raw: style,
  };
}

export function SubtitleEditorModal({
  item,
  initialStyle,
  onLiveChange,
  onClose,
  onSave,
}: {
  item: Record<string, unknown>;
  initialStyle?: CustomSubtitleStyle;
  onLiveChange?: (style: CustomSubtitleStyle) => void;
  onClose: () => void;
  onSave: (style: CustomSubtitleStyle) => void;
}) {
  const { showToast } = useMuseStore();
  const kind = detectModalKind(item);
  const code = String(item.id);
  const name = String(item.name || code);
  const assets = (item.assets as Record<string, string>) || {};
  const webmUrl = assets.webm_alpha_url || '';
  const posterUrl = assets.poster_url || '';
  const downloadUrl = assets.download_url || webmUrl || posterUrl;

  const rawStyleObj = (item.style as Record<string, unknown>) || {};
  const rawLayers = Array.isArray(rawStyleObj.layers) ? (rawStyleObj.layers as Array<Record<string, unknown>>) : null;
  const rawScrollLayer = rawLayers ? rawLayers.find((l) => l.type === 'scroll') || rawLayers[0] : null;
  const sampleText =
    kind === 'scroll'
      ? String(
          (rawScrollLayer?.content as string) ||
            (rawStyleObj.sample_text as string) ||
            'Panginoon, hinihiling ko\nngayon\nna alisin ang lahat ng\npangamba,\npagod at kalungkutan\nng bawat nanonood nito.\nBuksan ang pinto ng\nbiyaya\npara sa kanilang pamilya.\nAmen.'
        )
      : String((rawStyleObj.sample_text as string) || (rawStyleObj.sample_text_vi as string) || (rawStyleObj.sample_text_my as string) || 'Panatilihing payapa ang');

  const storageKey = `muse_custom_style_${code}`;
  const defaultStyle = extractInitialSubtitleStyle(item);
  const loadSavedStyle = (): CustomSubtitleStyle | null => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as CustomSubtitleStyle) : null;
    } catch {
      return null;
    }
  };
  const [savedSnapshot, setSavedSnapshot] = useState<CustomSubtitleStyle | null>(() => loadSavedStyle());
  const [st, setSt] = useState<CustomSubtitleStyle>(() => ({ ...defaultStyle, ...savedSnapshot, ...initialStyle }));
  const [stageBg, setStageBg] = useState<'neutral' | 'warm' | 'bright'>('neutral');
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null);
  const [customBgIsVideo, setCustomBgIsVideo] = useState(false);
  const [sample5s, setSample5s] = useState(false);
  const [animTab, setAnimTab] = useState<'basic' | 'ae'>('basic');
  const [uploadedFontName, setUploadedFontName] = useState<string>('');
  const [fontPickerOpen, setFontPickerOpen] = useState(false);
  const [fontSearch, setFontSearch] = useState('');
  const [tick, setTick] = useState(0);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const fontInputRef = useRef<HTMLInputElement>(null);
  const firstMountRef = useRef(true);

  useEffect(() => {
    if (firstMountRef.current) {
      firstMountRef.current = false;
      return;
    }
    onLiveChange?.(st);
  }, [st]);

  const normalizeForCompare = (s: CustomSubtitleStyle) => {
    const { raw: _r, customCode: _c, ...rest } = s;
    return JSON.stringify(rest);
  };
  const isModified = normalizeForCompare(st) !== normalizeForCompare(defaultStyle);
  const hasUnsavedChanges = isModified && normalizeForCompare(st) !== normalizeForCompare(savedSnapshot || defaultStyle);
  const effectiveCode = isModified ? st.customCode || makeShortCode(`${code}:${normalizeForCompare(st)}`) : code;

  const scrollLines = (() => {
    const rawLines = sampleText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (rawLines.length > 1) return rawLines;
    const allWords = sampleText.trim().split(/\s+/).filter(Boolean);
    const out: string[] = [];
    for (let i = 0; i < allWords.length; i += 4) {
      out.push(allWords.slice(i, i + 4).join(' '));
    }
    return out.length > 0 ? out : [sampleText];
  })();

  const words = sampleText.trim().split(/\s+/).filter(Boolean);
  useEffect(() => {
    if (st.animation === '静态无动效' || st.animation === '静态完整显示') return;
    const stepCount = kind === 'scroll' ? scrollLines.length : words.length;
    if (stepCount <= 1) return;
    const t = setInterval(() => setTick((x) => (x + 1) % stepCount), kind === 'scroll' ? (sample5s ? 650 : 950) : sample5s ? 300 : 450);
    return () => clearInterval(t);
  }, [kind, st.animation, scrollLines.length, words.length, sample5s]);

  useEffect(() => {
    if (!sample5s) return;
    const timer = setTimeout(() => setSample5s(false), 5000);
    return () => clearTimeout(timer);
  }, [sample5s]);

  const highIdx = st.animation === '静态无动效' || st.animation === '静态完整显示' ? -1 : tick % Math.max(1, words.length);
  const hexWithAlpha = (hex: string, pct: number) => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return hex;
    const a = Math.round((Math.max(0, Math.min(100, pct)) / 100) * 255)
      .toString(16)
      .padStart(2, '0');
    return `#${clean}${a}`;
  };

  const handleUploadBg = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomBgUrl(url);
    setCustomBgIsVideo(file.type.startsWith('video/'));
    showToast(`已载入预览背景：${file.name}`);
  };

  const handleUploadFont = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      showToast('字体文件不能超过 15MB');
      return;
    }
    try {
      const fontName = `MuseCustomFont_${Date.now()}`;
      const buf = await file.arrayBuffer();
      const face = new FontFace(fontName, buf);
      await face.load();
      document.fonts.add(face);
      setUploadedFontName(file.name);
      setSt((prev) => ({ ...prev, fontFamily: fontName }));
      showToast(`已应用本地字体：${file.name}`);
    } catch {
      showToast('字体加载失败，请确认文件为 TTF / OTF / WOFF');
    }
  };

  const showSaveReset = kind === 'subtitle' || kind === 'scroll' || kind === 'animation';

  return (
    <div className="pointer-events-none fixed inset-y-0 left-[355px] right-0 z-50 flex items-center justify-center bg-black/40 p-4 xl:left-[390px]">
      <div className="pointer-events-auto flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 text-xs shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900 px-5 py-3">
          <div className="font-semibold text-zinc-100">
            {code} · {name}
          </div>
          <div className="flex items-center gap-2">
            {showSaveReset ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const toSave: CustomSubtitleStyle = { ...st, customCode: isModified ? effectiveCode : undefined };
                    try {
                      if (isModified) {
                        localStorage.setItem(storageKey, JSON.stringify(toSave));
                      } else {
                        localStorage.removeItem(storageKey);
                      }
                    } catch {}
                    setSavedSnapshot(isModified ? toSave : null);
                    onSave(toSave);
                    onClose();
                    showToast(`已保存并应用 ${effectiveCode} 调整`);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3.5 py-1.5 font-semibold text-white hover:bg-amber-500"
                >
                  <Save className="h-3.5 w-3.5" /> 保存我的调整
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem(storageKey);
                    } catch {}
                    setSavedSnapshot(null);
                    setSt(defaultStyle);
                    showToast(`已恢复 ${code} 默认样式`);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> 恢复默认
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onSave(st);
                  onClose();
                  showToast(`已应用 ${code}`);
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3.5 py-1.5 font-semibold text-white hover:bg-amber-500"
              >
                <Save className="h-3.5 w-3.5" /> 应用到当前版
              </button>
            )}
            <button type="button" onClick={onClose} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800">
              <X className="inline h-3.5 w-3.5" /> 关闭
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-[290px_1fr]">
          {/* Left 9:16 Stage Preview */}
          <div className="space-y-2.5">
            <div
              className="relative flex aspect-[9/16] w-full items-center justify-center overflow-hidden rounded-2xl border border-zinc-800 px-3"
              style={{
                background:
                  stageBg === 'neutral'
                    ? 'radial-gradient(circle at 50% 35%, #5b6e52 0%, #2b3525 50%, #121512 100%)'
                    : stageBg === 'warm'
                      ? 'radial-gradient(circle at 50% 35%, #6b3d1e 0%, #26160c 55%, #0c0907 100%)'
                      : 'radial-gradient(circle at 50% 35%, #8a94a0 0%, #4b5563 55%, #1f2937 100%)',
              }}
            >
              {customBgUrl &&
                (customBgIsVideo ? (
                  <video src={customBgUrl} autoPlay loop muted playsInline className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <img src={customBgUrl} alt="custom-bg" className="absolute inset-0 h-full w-full object-cover" />
                ))}

              {kind === 'animation' || kind === 'particle' || kind === 'border' ? (
                <div
                  className="relative z-10 flex h-full w-full items-center justify-center"
                  style={
                    kind === 'animation'
                      ? {
                          transform: `translate(${st.offsetXPercent ?? 0}%, ${st.offsetYPercent ?? 0}%) scale(${(st.scalePercent ?? 100) / 100})`,
                        }
                      : undefined
                  }
                >
                  {webmUrl ? (
                    <video
                      src={webmUrl}
                      poster={posterUrl || undefined}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className={kind === 'animation' ? 'max-h-[75%] max-w-[75%] object-contain' : 'h-full w-full object-cover'}
                    />
                  ) : posterUrl ? (
                    <img src={posterUrl} alt={code} className="max-h-full max-w-full object-contain" />
                  ) : (
                    <div className="text-zinc-400">暂无透明媒体预览</div>
                  )}
                </div>
              ) : kind === 'scroll' ? (
                <div
                  className={`relative z-10 flex h-[86%] w-[92%] flex-col justify-center overflow-hidden border-x border-amber-400/50 px-3 py-4 transition-all ${
                    st.animation === '左对齐歌词滚屏' ? 'text-left' : 'text-center'
                  }`}
                  style={{
                    transform: `translateY(${st.offsetYPercent ?? 0}%) scale(${(st.scalePercent ?? 100) / 100})`,
                    fontFamily: st.fontFamily,
                    lineHeight: `${st.lineHeightPercent ?? 100}%`,
                    letterSpacing: `${st.letterSpacingPx ?? 0}px`,
                    backgroundColor: st.bgBox ? hexWithAlpha(st.bgColor || '#1E3A8A', st.bgOpacity ?? 60) : 'rgba(9,10,14,0.35)',
                    borderRadius: st.bgBox ? `${st.bgRadius ?? 8}px` : '4px',
                    maskImage:
                      st.animation === '静态完整显示'
                        ? undefined
                        : 'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
                    WebkitMaskImage:
                      st.animation === '静态完整显示'
                        ? undefined
                        : 'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
                    perspective: st.animation?.includes('3D') ? '500px' : undefined,
                  }}
                >
                  <div
                    className="space-y-1.5 transition-transform duration-500"
                    style={{
                      transform:
                        st.animation === '持续向上滚动' || st.animation === '滚动+逐字跟读' || st.animation?.includes('滚屏') || st.animation?.includes('滚筒')
                          ? `translateY(${Math.max(-35, Math.min(25, (3 - (tick % scrollLines.length)) * 10))}px)`
                          : undefined,
                    }}
                  >
                    {scrollLines.map((line, idx) => {
                      const activeIdx = st.animation === '静态完整显示' ? -1 : tick % scrollLines.length;
                      const dist = Math.abs(idx - activeIdx);
                      const isActive = idx === activeIdx;
                      const isNear = dist === 1;
                      const tiltDeg = st.animation?.includes('3D') ? (idx - activeIdx) * 14 : 0;
                      const slideX = st.animation === '错落侧滑滚屏' ? (isActive ? 0 : idx % 2 === 0 ? -12 : 12) : 0;
                      return (
                        <div
                          key={idx}
                          className={`transition-all duration-300 font-bold ${
                            isActive ? 'text-[15px] scale-105' : isNear ? 'text-[13px] opacity-85' : 'text-[12px] opacity-45'
                          }`}
                          style={{
                            color: isActive ? st.highlightColor || '#FACC15' : st.color || '#FFFFFF',
                            transform: `rotateX(${tiltDeg}deg) translateX(${slideX}px)`,
                            textShadow: st.outlineEnabled
                              ? `0 0 ${(st.outlineWidth ?? 4) * 1.2}px ${st.outlineColor}, 1px 1px 0 ${st.outlineColor}, -1px -1px 0 ${st.outlineColor}`
                              : isActive
                                ? '0 0 12px rgba(250,204,21,0.45), 0 2px 6px rgba(0,0,0,0.9)'
                                : '0 2px 5px rgba(0,0,0,0.85)',
                            backgroundColor:
                              isActive && (st.animation === '荧光笔涂抹' || st.animation === '胶囊跳词滚屏')
                                ? hexWithAlpha(st.bgColor || '#FACC15', 32)
                                : 'transparent',
                            borderRadius: st.animation === '胶囊跳词滚屏' ? '9999px' : '4px',
                            borderBottom: isActive && st.animation === '激光底线弹跳' ? `2px solid ${st.highlightColor || '#FACC15'}` : undefined,
                            padding: isActive ? '2px 6px' : '1px 4px',
                          }}
                        >
                          {line}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    transform: `translateY(${st.offsetYPercent ?? 0}%) scale(${((st.scalePercent ?? 100) / 100) * (st.animation === 'Q弹放大' && tick % 2 === 0 ? 1.08 : 1)}) translateX(${st.animation === '侧滑推入' ? (tick % 2 === 0 ? 0 : -6) : 0}px)`,
                    fontFamily: st.fontFamily,
                    lineHeight: `${st.lineHeightPercent ?? 100}%`,
                    letterSpacing: `${st.letterSpacingPx ?? 0}px`,
                    backgroundColor: st.bgBox ? hexWithAlpha(st.bgColor || '#1E3A8A', st.bgOpacity ?? 95) : 'transparent',
                    borderRadius: st.bgBox ? `${st.bgRadius ?? 10}px` : undefined,
                    padding: st.bgBox ? '8px 14px' : undefined,
                    textShadow: st.outlineEnabled
                      ? `0 0 ${(st.outlineWidth ?? 3) * 1.5}px ${st.outlineColor}, 1px 1px 0 ${st.outlineColor}, -1px -1px 0 ${st.outlineColor}`
                      : '0 2px 6px rgba(0,0,0,0.85)',
                  }}
                  className="relative z-10 max-w-[92%] text-center text-base font-extrabold transition-all duration-300"
                >
                  {words.map((w, i) =>
                    i === highIdx ? (
                      <span
                        key={i}
                        className="mx-0.5 inline-block rounded px-1 scale-105 transition-transform"
                        style={{ color: st.highlightColor, backgroundColor: st.highlightBg || 'transparent' }}
                      >
                        {w}
                      </span>
                    ) : (
                      <span key={i} style={{ color: st.color }}>
                        {w}{' '}
                      </span>
                    )
                  )}
                </div>
              )}

              {sample5s && (
                <span className="absolute right-2 top-2 z-20 rounded-full bg-amber-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                  5秒小样预览中
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'neutral', label: '中调实景' },
                { id: 'warm', label: '暖色夜景' },
                { id: 'bright', label: '亮景实拍' },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setCustomBgUrl(null);
                    setStageBg(b.id as typeof stageBg);
                  }}
                  className={`rounded-lg py-1.5 text-[11px] font-medium ${
                    !customBgUrl && stageBg === b.id ? 'bg-zinc-200 text-zinc-900' : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <input ref={bgInputRef} type="file" accept="image/*,video/*" onChange={handleUploadBg} className="hidden" />
              <button
                type="button"
                onClick={() => bgInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                <Upload className="h-3 w-3" /> 上传我的背景
              </button>
              <button
                type="button"
                onClick={() => setSample5s(true)}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                <Film className="h-3 w-3 text-purple-400" /> 出5秒小样
              </button>
            </div>
          </div>

          {/* Right Tuning Controls */}
          <div className="flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              {(kind === 'subtitle' || kind === 'scroll') && (
                <>
                  {/* Font Selector + Upload + Bold/Italic */}
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-200">字体选择</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSt({ ...st, bold: st.bold === false ? true : false })}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                            st.bold !== false ? 'border-amber-500 bg-amber-600 text-white' : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                          }`}
                        >
                          B 粗体
                        </button>
                        <button
                          type="button"
                          onClick={() => setSt({ ...st, italic: !st.italic })}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] italic ${
                            st.italic ? 'border-amber-500 bg-amber-600 text-white' : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                          }`}
                        >
                          I 斜体
                        </button>
                        <input ref={fontInputRef} type="file" accept=".ttf,.otf,.woff,.woff2" onChange={handleUploadFont} className="hidden" />
                        <button
                          type="button"
                          onClick={() => fontInputRef.current?.click()}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
                        >
                          <Upload className="h-3 w-3" /> 上传字体
                        </button>
                      </div>
                    </div>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setFontPickerOpen((v) => !v)}
                        className="flex w-full items-center justify-between rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-left hover:border-amber-500/60"
                      >
                        <div>
                          <div className="text-sm font-semibold text-zinc-100" style={{ fontFamily: st.fontFamily || 'Playfair Display' }}>
                            {uploadedFontName || st.fontFamily || 'Playfair Display'}
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            {FONT_PRESETS.find((f) => f.family === st.fontFamily)?.desc || `当前字体：${st.fontFamily || '默认'}`}
                          </div>
                        </div>
                        <span className="text-zinc-400">▾</span>
                      </button>

                      {fontPickerOpen && (
                        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 rounded-xl border border-zinc-700 bg-zinc-900 p-2 shadow-2xl">
                          <input
                            value={fontSearch}
                            onChange={(e) => setFontSearch(e.target.value)}
                            placeholder="搜索字体名或风格（如 衬线 / 手写 / Lora）..."
                            className="mb-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                          />
                          <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                            {FONT_PRESETS.filter(
                              (f) =>
                                !fontSearch.trim() ||
                                f.family.toLowerCase().includes(fontSearch.toLowerCase()) ||
                                f.desc.toLowerCase().includes(fontSearch.toLowerCase())
                            ).map((f) => (
                              <button
                                key={f.family}
                                type="button"
                                onClick={() => {
                                  setSt({ ...st, fontFamily: f.family });
                                  setFontPickerOpen(false);
                                }}
                                className={`w-full rounded-lg px-2.5 py-2 text-left transition ${
                                  st.fontFamily === f.family ? 'bg-amber-600/25 border border-amber-500/60' : 'hover:bg-zinc-800'
                                }`}
                              >
                                <div className="text-sm font-semibold text-zinc-100" style={{ fontFamily: f.family }}>
                                  Panatilihing payapa ang puso
                                </div>
                                <div className="text-[10px] text-zinc-400">{f.desc}</div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 主文字色 / 高亮词色 */}
                    <div className="grid gap-3 pt-1 sm:grid-cols-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-400">主文字色</span>
                          <span className="font-mono text-zinc-300">{st.color || '#FFFFFF'}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {TEXT_SWATCHES.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setSt({ ...st, color: c })}
                              style={{ backgroundColor: c }}
                              className={`h-5 w-5 rounded-full border-2 ${st.color?.toUpperCase() === c ? 'border-amber-400 scale-110' : 'border-zinc-700'}`}
                            />
                          ))}
                          <input type="color" value={st.color || '#FFFFFF'} onChange={(e) => setSt({ ...st, color: e.target.value })} className="h-5 w-6 cursor-pointer rounded bg-transparent" />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-400">高亮词色</span>
                          <span className="font-mono text-zinc-300">{st.highlightColor || '#FACC15'}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {HIGHLIGHT_SWATCHES.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setSt({ ...st, highlightColor: c })}
                              style={{ backgroundColor: c }}
                              className={`h-5 w-5 rounded-full border-2 ${st.highlightColor?.toUpperCase() === c ? 'border-amber-400 scale-110' : 'border-zinc-700'}`}
                            />
                          ))}
                          <input type="color" value={st.highlightColor || '#FACC15'} onChange={(e) => setSt({ ...st, highlightColor: e.target.value })} className="h-5 w-6 cursor-pointer rounded bg-transparent" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Size / Pos / Spacing */}
                  <div className="grid gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:grid-cols-2">
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">大小调整</span>
                        <span className="font-mono text-zinc-200">{st.scalePercent}%</span>
                      </div>
                      <input type="range" min={60} max={180} value={st.scalePercent ?? 100} onChange={(e) => setSt({ ...st, scalePercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">换行宽度</span>
                        <span className="font-mono text-zinc-200">{st.wrapWidthPercent ?? 82}%</span>
                      </div>
                      <input type="range" min={45} max={96} value={st.wrapWidthPercent ?? 82} onChange={(e) => setSt({ ...st, wrapWidthPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">左右位置</span>
                        <span className="font-mono text-zinc-200">{st.offsetXPercent ?? 0}%</span>
                      </div>
                      <input type="range" min={-35} max={35} value={st.offsetXPercent ?? 0} onChange={(e) => setSt({ ...st, offsetXPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">上下位置</span>
                        <span className="font-mono text-zinc-200">{st.offsetYPercent}%</span>
                      </div>
                      <input type="range" min={-40} max={40} value={st.offsetYPercent ?? 0} onChange={(e) => setSt({ ...st, offsetYPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">行间距</span>
                        <span className="font-mono text-zinc-200">{st.lineHeightPercent}%</span>
                      </div>
                      <input type="range" min={80} max={180} value={st.lineHeightPercent ?? 100} onChange={(e) => setSt({ ...st, lineHeightPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">字间距</span>
                        <span className="font-mono text-zinc-200">{st.letterSpacingPx}px</span>
                      </div>
                      <input type="range" min={-2} max={12} value={st.letterSpacingPx ?? 0} onChange={(e) => setSt({ ...st, letterSpacingPx: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                  </div>

                  {/* Text & Outline */}
                  <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="flex items-center gap-2 font-medium text-zinc-200">
                        <input type="checkbox" checked={Boolean(st.outlineEnabled)} onChange={(e) => setSt({ ...st, outlineEnabled: e.target.checked })} />
                        启用文字描边
                      </label>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-zinc-400">
                          文字色 <input type="color" value={st.color || '#FFFFFF'} onChange={(e) => setSt({ ...st, color: e.target.value })} className="h-6 w-8 rounded bg-transparent" />
                        </label>
                        <label className="flex items-center gap-1.5 text-zinc-400">
                          高亮色 <input type="color" value={st.highlightColor || '#FACC15'} onChange={(e) => setSt({ ...st, highlightColor: e.target.value })} className="h-6 w-8 rounded bg-transparent" />
                        </label>
                        <label className="flex items-center gap-1.5 text-zinc-400">
                          描边色 <input type="color" value={st.outlineColor || '#000000'} onChange={(e) => setSt({ ...st, outlineColor: e.target.value })} className="h-6 w-8 rounded bg-transparent" />
                        </label>
                      </div>
                    </div>
                    <label className="block space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">描边粗细</span>
                        <span className="font-mono text-zinc-200">{st.outlineWidth}px</span>
                      </div>
                      <input type="range" min={0} max={12} value={st.outlineWidth ?? 3} onChange={(e) => setSt({ ...st, outlineWidth: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                  </div>

                  {/* Box Background / Card Plate */}
                  <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 font-medium text-zinc-200">
                        <input type="checkbox" checked={Boolean(st.bgBox)} onChange={(e) => setSt({ ...st, bgBox: e.target.checked })} />
                        {kind === 'scroll' ? '启用卡片底板' : '启用字幕底框'}
                      </label>
                      <div className="flex items-center gap-2">
                        {kind === 'scroll' && (
                          <button
                            type="button"
                            onClick={() => setSt({ ...st, keepOriginalSkin: !st.keepOriginalSkin })}
                            className={`rounded-lg border px-2 py-0.5 text-[10px] ${
                              st.keepOriginalSkin ? 'border-amber-500/60 bg-amber-500/15 text-amber-300' : 'border-zinc-700 text-zinc-400'
                            }`}
                          >
                            保留原皮肤
                          </button>
                        )}
                        <label className="flex items-center gap-1.5 text-zinc-400">
                          {kind === 'scroll' ? '底板色' : '底框色'}{' '}
                          <input type="color" value={st.bgColor || '#1E3A8A'} onChange={(e) => setSt({ ...st, bgColor: e.target.value })} className="h-6 w-8 rounded bg-transparent" />
                        </label>
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-400">不透明度</span>
                          <span className="font-mono text-zinc-200">{st.bgOpacity}%</span>
                        </div>
                        <input type="range" min={0} max={100} value={st.bgOpacity ?? 95} onChange={(e) => setSt({ ...st, bgOpacity: Number(e.target.value) })} className="w-full accent-amber-500" />
                      </label>
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-400">圆角</span>
                          <span className="font-mono text-zinc-200">{st.bgRadius}px</span>
                        </div>
                        <input type="range" min={0} max={30} value={st.bgRadius ?? 10} onChange={(e) => setSt({ ...st, bgRadius: Number(e.target.value) })} className="w-full accent-amber-500" />
                      </label>
                    </div>
                  </div>

                  {/* Animation Style */}
                  <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-zinc-300">动画样式</span>
                      {kind === 'subtitle' && (
                        <div className="inline-flex rounded-lg border border-zinc-700 bg-zinc-950 p-0.5 text-[10px]">
                          <button
                            type="button"
                            onClick={() => setAnimTab('basic')}
                            className={`rounded px-2 py-0.5 ${animTab === 'basic' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'}`}
                          >
                            基础动效
                          </button>
                          <button
                            type="button"
                            onClick={() => setAnimTab('ae')}
                            className={`rounded px-2 py-0.5 ${animTab === 'ae' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'}`}
                          >
                            AE特效
                          </button>
                        </div>
                      )}
                    </div>
                    <div className={kind === 'scroll' ? 'grid grid-cols-3 gap-1.5' : 'flex flex-wrap gap-1.5'}>
                      {(kind === 'scroll' ? SCROLL_ANIMS : animTab === 'basic' ? SUBTITLE_BASIC_ANIMS : SUBTITLE_AE_ANIMS).map((anim) => (
                        <button
                          key={anim}
                          type="button"
                          onClick={() => setSt({ ...st, animation: anim })}
                          className={`rounded-lg border px-2.5 py-1.5 text-[11px] transition ${
                            st.animation === anim
                              ? 'border-amber-500 bg-amber-600 text-white'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {anim}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {(kind === 'animation' || kind === 'particle' || kind === 'border') && (
                <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-zinc-100">
                      {kind === 'animation'
                        ? '透明通道动态元素（支持位置与大小微调）'
                        : kind === 'particle'
                          ? '全屏透明粒子特效（直接复制编号调用）'
                          : '全屏动态边框（直接复制编号调用）'}
                    </div>
                    <span className="shrink-0 rounded bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-zinc-300">VP9 Alpha · .webm</span>
                  </div>

                  {kind === 'animation' ? (
                    <>
                      <p className="text-[11px] text-zinc-400">
                        调整下方大小、左右或上下位置后即可直接应用或复制到生成指令，按当前尺寸与坐标精准叠加到成片。
                      </p>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-400">大小调整</span>
                          <span className="font-mono text-zinc-200">{st.scalePercent ?? 100}%</span>
                        </div>
                        <input type="range" min={30} max={200} value={st.scalePercent ?? 100} onChange={(e) => setSt({ ...st, scalePercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                      </label>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-400">左右位置</span>
                            <span className="font-mono text-zinc-200">{st.offsetXPercent ?? 0}%</span>
                          </div>
                          <input type="range" min={-45} max={45} value={st.offsetXPercent ?? 0} onChange={(e) => setSt({ ...st, offsetXPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                        </label>
                        <label className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-400">上下位置</span>
                            <span className="font-mono text-zinc-200">{st.offsetYPercent ?? 0}%</span>
                          </div>
                          <input type="range" min={-45} max={45} value={st.offsetYPercent ?? 0} onChange={(e) => setSt({ ...st, offsetYPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                        </label>
                      </div>
                    </>
                  ) : (
                    <p className="text-[11px] text-zinc-400">
                      {kind === 'particle'
                        ? '全屏粒子特效默认全屏自适应叠加，无需微调大小与位置；直接复制下方编号或下载透明原片即可。'
                        : '动态边框默认全屏自适应贴合画面边缘，无需微调大小与位置；直接复制下方编号或下载透明原片即可。'}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5 text-[10px] text-zinc-400">
                    <span className="rounded bg-zinc-950 px-2 py-1 border border-zinc-800">纯透明通道 (yuva420p)</span>
                    <span className="rounded bg-zinc-950 px-2 py-1 border border-zinc-800">24 fps</span>
                    {kind === 'animation' && <span className="rounded bg-zinc-950 px-2 py-1 border border-zinc-800">3s 无缝循环</span>}
                    <span className="rounded bg-zinc-950 px-2 py-1 border border-zinc-800">AI 自由定位缩放</span>
                  </div>

                  {downloadUrl && (
                    <a
                      href={downloadUrl}
                      download={`${code}.webm`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800"
                    >
                      <Download className="h-3.5 w-3.5" /> 下载透明原文件 (.webm)
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(effectiveCode);
                  showToast(`已复制编号 ${effectiveCode}`);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 font-medium text-zinc-200 hover:bg-zinc-800"
              >
                <Copy className="h-3.5 w-3.5" /> 复制编号 {effectiveCode}
              </button>
              {hasUnsavedChanges && (
                <div className="text-center text-[11px] text-amber-400">
                  当前调整尚未保存，点「💾 保存我的调整」后，下次打开这一款会自动恢复。
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
