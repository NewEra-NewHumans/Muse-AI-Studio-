import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

interface VnBridge {
  drawVkSubtitlePreviewFrame?: (
    canvas: HTMLCanvasElement,
    rawParams: Record<string, unknown>,
    adj: Record<string, unknown> | null,
    elapsedSec: number,
    isStaticThumb?: boolean
  ) => void;
  drawVkOverlayPreviewFrame?: (
    canvas: HTMLCanvasElement,
    styleObj: Record<string, unknown>,
    adj: Record<string, unknown> | null,
    elapsedSec: number,
    fontsMap?: Record<string, unknown> | null
  ) => void;
  ensureFontLoaded?: (family: string, fontsMap: Record<string, unknown>) => void;
  ensureOverlayFontsLoaded?: (styleObj: Record<string, unknown>, fontsMap: Record<string, unknown>) => void;
  onAnyFontLoaded?: (cb: () => void) => void;
}

declare global {
  interface Window {
    __vnBridge?: VnBridge;
    __vnKernelBase?: string;
    __vnFontsMap?: Record<string, unknown>;
    Advent?: {
      draw?: (
        canvas: HTMLCanvasElement,
        style: Record<string, unknown>,
        timeSec: number,
        lang: string,
        adj: Record<string, unknown> | null
      ) => void;
    };
  }
}

let bundlePromise: Promise<boolean> | null = null;
let loadedBaseUrl = '';

export function ensureOriginKernelLoaded(forceBaseUrl?: string): Promise<boolean> {
  if (bundlePromise && (!forceBaseUrl || forceBaseUrl === loadedBaseUrl)) return bundlePromise;
  bundlePromise = api
    .getCloudOriginBundle()
    .then((bundle) => {
      loadedBaseUrl = bundle.baseUrl;
      if (window.__vnKernelBase !== bundle.baseUrl) {
        const script = document.createElement('script');
        script.textContent = bundle.code;
        document.head.appendChild(script);
      }
      try {
        window.__vnFontsMap = JSON.parse(bundle.fontsJson || '{}') as Record<string, unknown>;
      } catch {
        window.__vnFontsMap = {};
      }
      return Boolean(window.__vnBridge);
    })
    .catch(() => false);
  return bundlePromise;
}

export function resetOriginKernelCache() {
  bundlePromise = null;
}

/**
 * Maps MuseAI Studio's CustomSubtitleStyle fields into the exact vn-style-merge.js
 * override keys (`font`, `tc`, `hc`, `sc`, `sw`, `stroke_on`, `scale`, `bold`, `italic`, `dx`, `dy`, `text`).
 */
export function normalizeAdjustForKernel(
  adjust: Record<string, unknown> | null | undefined,
  cleanCustom: string
): Record<string, unknown> | null {
  if (!adjust && !cleanCustom) return null;
  const out: Record<string, unknown> = { ...(adjust || {}) };
  if (adjust) {
    const keepSkin = adjust.keepOriginalSkin !== false;
    if (adjust.fontFamily) out.font = String(adjust.fontFamily);
    if (adjust.scalePercent !== undefined) out.scale = Number(adjust.scalePercent) / 100;
    if (adjust.offsetXPercent !== undefined) out.dx = Number(adjust.offsetXPercent);
    if (adjust.offsetYPercent !== undefined) out.dy = Number(adjust.offsetYPercent);
    if (adjust.bold !== undefined) out.bold = Boolean(adjust.bold);
    if (adjust.italic !== undefined) out.italic = Boolean(adjust.italic);
    if (!keepSkin) {
      if (adjust.color) out.tc = String(adjust.color);
      if (adjust.highlightColor) out.hc = String(adjust.highlightColor);
      if (adjust.outlineEnabled !== undefined) out.stroke_on = Boolean(adjust.outlineEnabled);
      if (adjust.outlineColor) out.sc = String(adjust.outlineColor);
      if (adjust.outlineWidth !== undefined) out.sw = Number(adjust.outlineWidth);
    }
    out.hasChanges = true;
  }
  if (cleanCustom) {
    out.customText = cleanCustom;
    out.previewText = cleanCustom;
    out.text = cleanCustom;
  }
  return out;
}

export function renderSubtitleFrameOnCanvas(
  canvas: HTMLCanvasElement,
  {
    item,
    styleObj,
    customText,
    timeSec = 1.2,
    isStaticThumb = false,
    adjust = null,
  }: {
    item?: Record<string, unknown> | null;
    styleObj?: Record<string, unknown> | null;
    customText?: string;
    timeSec?: number;
    isStaticThumb?: boolean;
    adjust?: Record<string, unknown> | null;
  }
): boolean {
  const bridge = window.__vnBridge;
  if (!canvas || !bridge) return false;

  const rawStyle = ((item?.style as Record<string, unknown>) || styleObj || {}) as Record<string, unknown>;
  const baseRawParams = ((rawStyle.raw_style_params as Record<string, unknown>) || rawStyle) as Record<string, unknown>;
  const cleanCustom = customText ? customText.trim() : '';
  const rawParams = cleanCustom
    ? {
        ...baseRawParams,
        text: cleanCustom,
        sample_text: cleanCustom,
        sample_text_tl: cleanCustom,
        sample_text_vi: cleanCustom,
        sample_text_my: cleanCustom,
      }
    : baseRawParams;
  const effectiveStyle = cleanCustom
    ? {
        ...rawStyle,
        text: cleanCustom,
        sample_text: cleanCustom,
        sample_text_tl: cleanCustom,
        sample_text_vi: cleanCustom,
        sample_text_my: cleanCustom,
      }
    : rawStyle;
  const fontsMap = window.__vnFontsMap || {};
  const t = timeSec;

  try {
    const cat = String(item?.category || '');
    const code = String(item?.id || '');
    const isLocalGlowFlow = code === 'S-1115' || effectiveStyle.localEffect === 'black_white_glow_flow';
    if (isLocalGlowFlow) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        if (isStaticThumb) {
          const bg = ctx.createLinearGradient(0, 0, 0, h);
          bg.addColorStop(0, '#1e2c48');
          bg.addColorStop(0.55, '#3b373a');
          bg.addColorStop(1, '#614a35');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, w, h);
        }
        const rawText = cleanCustom || String(effectiveStyle.sample_text || 'Panginoon,\nsalamat');
        const lines = rawText.includes('\n')
          ? rawText.split(/\r?\n/).filter(Boolean).slice(0, 3)
          : (() => {
              const words = rawText.split(/\s+/).filter(Boolean);
              if (words.length <= 2) return words.length === 2 ? [words[0], words[1]] : [rawText];
              const mid = Math.ceil(words.length / 2);
              return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
            })();
        const fam = String(adjust?.fontFamily || (effectiveStyle.typography as Record<string, unknown>)?.font_family || 'Liberation Serif');
        const fontSize = Math.round((w / 220) * (Number(adjust?.fontSize || 24) * 1.05));
        const lineHeight = fontSize * 1.24;
        const totalH = lines.length * lineHeight;
        const startY = h * 0.48 - totalH / 2 + fontSize * 0.8;
        const totalChars = lines.reduce((acc, s) => acc + s.length, 0) || 1;
        const revealProg = isStaticThumb ? 0.86 : Math.min(1, (t % 3.0) / 2.2);
        const visibleChars = Math.max(1, Math.ceil(totalChars * revealProg));

        ctx.save();
        ctx.font = `700 ${fontSize}px "${fam}", Georgia, serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';

        let charCursor = 0;
        lines.forEach((line, lineIdx) => {
          const fullW = ctx.measureText(line).width;
          let x = (w - fullW) / 2;
          const y = startY + lineIdx * lineHeight;
          const fillCol = lineIdx === 0 ? '#991B1B' : String(adjust?.color || '#111111');

          for (let ci = 0; ci < line.length; ci++) {
            const ch = line[ci];
            const cw = ctx.measureText(ch).width;
            const globalIdx = charCursor++;
            if (globalIdx <= visibleChars) {
              const isLead = globalIdx >= visibleChars - 2;
              if (isLead) {
                const orb = ctx.createRadialGradient(x + cw * 0.6, y - fontSize * 0.32, 1, x + cw * 0.6, y - fontSize * 0.32, fontSize * 1.25);
                orb.addColorStop(0, 'rgba(255,255,255,0.95)');
                orb.addColorStop(0.45, 'rgba(255,255,255,0.45)');
                orb.addColorStop(1, 'rgba(255,255,255,0)');
                ctx.fillStyle = orb;
                ctx.beginPath();
                ctx.arc(x + cw * 0.6, y - fontSize * 0.32, fontSize * 1.25, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.save();
              ctx.shadowColor = '#FFFFFF';
              ctx.shadowBlur = Math.max(10, fontSize * 0.65);
              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = Math.max(2.5, fontSize * 0.14);
              ctx.lineJoin = 'round';
              ctx.strokeText(ch, x, y);
              ctx.fillStyle = isLead && globalIdx === visibleChars ? '#52525B' : fillCol;
              ctx.fillText(ch, x, y);
              ctx.restore();
            }
            x += cw;
          }
        });
        ctx.restore();
      }
      return true;
    }

    const isAdvent = String(effectiveStyle.engine || '') === 'advent-1' && Boolean(effectiveStyle.selection);
    const isOverlay =
      cat === '覆层' ||
      cat === '滚动字幕' ||
      code.startsWith('O-') ||
      Array.isArray(effectiveStyle.layers);

    const mergedAdj = normalizeAdjustForKernel(adjust, cleanCustom);

    if (isAdvent && window.Advent?.draw) {
      window.Advent.draw(canvas, effectiveStyle, t, 'vi', mergedAdj);
      return true;
    }
    if (isOverlay && bridge.drawVkOverlayPreviewFrame) {
      bridge.ensureOverlayFontsLoaded?.(effectiveStyle, fontsMap);
      bridge.drawVkOverlayPreviewFrame(canvas, effectiveStyle, mergedAdj, t, fontsMap);
      return true;
    }
    if (bridge.drawVkSubtitlePreviewFrame) {
      const fam = String(mergedAdj?.font || rawParams.font_family || (effectiveStyle.typography as Record<string, unknown>)?.font_family || '');
      if (fam) bridge.ensureFontLoaded?.(fam, fontsMap);
      bridge.drawVkSubtitlePreviewFrame(canvas, rawParams, mergedAdj, t, isStaticThumb);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Splits scriptText into timed cues and renders each cue to a 1:1 transparent PNG
 * matching the preview canvas position & scale, for exact FFmpeg video export.
 */
export function renderSubtitleCuesToPngs({
  item,
  styleObj,
  scriptText,
  durationSec,
  adjust,
  posXPercent = 50,
  posYPercent = 68,
  scalePercent = 100,
  width = 540,
  height = 960,
}: {
  item?: Record<string, unknown> | null;
  styleObj?: Record<string, unknown> | null;
  scriptText: string;
  durationSec: number;
  adjust?: Record<string, unknown> | null;
  posXPercent?: number;
  posYPercent?: number;
  scalePercent?: number;
  width?: number;
  height?: number;
}): Array<{ dataUrl: string; durationSec: number }> {
  const clean = (scriptText || '').trim();
  if (!clean || !window.__vnBridge) return [];

  // Split into sentence/clause chunks (~10 words or 55 chars each)
  const rawLines = clean
    .split(/\r?\n+/)
    .flatMap((line) => {
      const words = line.trim().split(/\s+/).filter(Boolean);
      if (words.length <= 8) return [line.trim()];
      const out: string[] = [];
      for (let i = 0; i < words.length; i += 7) {
        out.push(words.slice(i, i + 7).join(' '));
      }
      return out;
    })
    .filter(Boolean);

  if (rawLines.length === 0) return [];
  const totalDur = Math.max(2, durationSec || 6);
  const totalChars = rawLines.reduce((acc, s) => acc + Math.max(4, s.length), 0);

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return [];

  const dx = ((posXPercent - 50) / 100) * width;
  const dy = ((posYPercent - 68) / 100) * height;
  const sc = Math.max(0.3, Math.min(2.5, scalePercent / 100));
  const originX = width * 0.5;
  const originY = height * 0.68;

  const results: Array<{ dataUrl: string; durationSec: number }> = [];
  for (const chunkText of rawLines) {
    const chunkDur = Math.max(0.8, (Math.max(4, chunkText.length) / totalChars) * totalDur);
    const ok = renderSubtitleFrameOnCanvas(srcCanvas, {
      item,
      styleObj,
      customText: chunkText,
      timeSec: 1.6,
      isStaticThumb: false,
      adjust,
    });
    if (!ok) return [];

    outCtx.clearRect(0, 0, width, height);
    outCtx.save();
    outCtx.translate(dx, dy);
    outCtx.translate(originX, originY);
    outCtx.scale(sc, sc);
    outCtx.translate(-originX, -originY);
    outCtx.drawImage(srcCanvas, 0, 0);
    outCtx.restore();

    results.push({
      dataUrl: outCanvas.toDataURL('image/png'),
      durationSec: chunkDur,
    });
  }
  return results;
}

export function OriginSubtitleCanvas({
  item,
  styleObj,
  customText,
  timeSec = 1.2,
  isStaticThumb = false,
  animate = false,
  adjust = null,
  width = 360,
  height = 640,
  className = 'w-full h-full pointer-events-none',
}: {
  item?: Record<string, unknown> | null;
  styleObj?: Record<string, unknown> | null;
  customText?: string;
  timeSec?: number;
  isStaticThumb?: boolean;
  animate?: boolean;
  adjust?: Record<string, unknown> | null;
  width?: number;
  height?: number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [kernelReady, setKernelReady] = useState(Boolean(window.__vnBridge));
  const [visible, setVisible] = useState(!isStaticThumb);
  const [fontTick, setFontTick] = useState(0);
  const [animTime, setAnimTime] = useState(timeSec);

  useEffect(() => {
    if (visible) return;
    const el = canvasRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '160px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!animate) {
      setAnimTime(timeSec);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      setAnimTime(0.4 + ((now - start) / 1000) % 6);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animate, timeSec]);

  useEffect(() => {
    let alive = true;
    const onAdventReady = () => {
      if (alive) setFontTick((n) => n + 1);
    };
    window.addEventListener('vn-advent-ready', onAdventReady);
    ensureOriginKernelLoaded().then((ok) => {
      if (alive && ok) {
        setKernelReady(true);
        window.__vnBridge?.onAnyFontLoaded?.(() => {
          if (alive) setFontTick((n) => n + 1);
        });
      }
    });
    return () => {
      alive = false;
      window.removeEventListener('vn-advent-ready', onAdventReady);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !visible || !kernelReady) return;
    renderSubtitleFrameOnCanvas(canvas, {
      item,
      styleObj,
      customText,
      timeSec: animate ? animTime : timeSec,
      isStaticThumb: isStaticThumb && !animate,
      adjust,
    });
  }, [visible, kernelReady, fontTick, item, styleObj, customText, timeSec, animTime, animate, isStaticThumb, adjust]);

  if (!kernelReady) return null;

  return <canvas ref={canvasRef} width={width} height={height} className={className} />;
}
