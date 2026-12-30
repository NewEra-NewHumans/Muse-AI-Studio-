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
          const revealProg = isStaticThumb && !animate ? 0.86 : Math.min(1, ((t % 3.0) / 2.2));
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
        return;
      }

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
