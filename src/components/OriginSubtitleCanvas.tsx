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
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const bridge = window.__vnBridge;
    if (!canvas || !visible || !kernelReady || !bridge) return;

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
    const t = animate ? animTime : timeSec;

    try {
      const cat = String(item?.category || '');
      const code = String(item?.id || '');
      const isAdvent = String(effectiveStyle.engine || '') === 'advent-1' && Boolean(effectiveStyle.selection);
      const isOverlay =
        cat === '覆层' ||
        cat === '滚动字幕' ||
        code.startsWith('O-') ||
        Array.isArray(effectiveStyle.layers);

      const mergedAdj: Record<string, unknown> | null = adjust || cleanCustom
        ? {
            ...(adjust || {}),
            ...(cleanCustom ? { customText: cleanCustom, previewText: cleanCustom, text: cleanCustom } : {}),
          }
        : null;

      if (isAdvent && window.Advent?.draw) {
        window.Advent.draw(canvas, effectiveStyle, t, 'vi', mergedAdj);
      } else if (isOverlay && bridge.drawVkOverlayPreviewFrame) {
        bridge.ensureOverlayFontsLoaded?.(effectiveStyle, fontsMap);
        bridge.drawVkOverlayPreviewFrame(canvas, effectiveStyle, mergedAdj, t, fontsMap);
      } else if (bridge.drawVkSubtitlePreviewFrame) {
        const fam = String(rawParams.font_family || (effectiveStyle.typography as Record<string, unknown>)?.font_family || '');
        if (fam) bridge.ensureFontLoaded?.(fam, fontsMap);
        bridge.drawVkSubtitlePreviewFrame(canvas, rawParams, mergedAdj, t, isStaticThumb && !animate);
      }
    } catch {
      // Fallback handled by parent CSS preview if kernel throws on partial item
    }
  }, [visible, kernelReady, fontTick, item, styleObj, customText, timeSec, animTime, animate, isStaticThumb, adjust]);

  if (!kernelReady) return null;

  return <canvas ref={canvasRef} width={width} height={height} className={className} />;
}
