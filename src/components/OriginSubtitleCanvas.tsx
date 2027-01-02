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
      prepare?: (style: Record<string, unknown>, lang: string, adj?: Record<string, unknown> | null) => Promise<unknown>;
      prewarmCore?: (lang?: string) => Promise<unknown>;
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
      if (window.Advent?.prewarmCore) {
        window.Advent.prewarmCore('vi')
          .then(() => window.dispatchEvent(new Event('vn-advent-ready')))
          .catch(() => {});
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
  const out: Record<string, unknown> = {};
  let hasStyleOverride = false;
  if (adjust) {
    const keepSkin = adjust.keepOriginalSkin !== false;
    if (adjust.fontFamily) {
      out.font = String(adjust.fontFamily);
      hasStyleOverride = true;
    }
    if (adjust.scalePercent !== undefined) {
      out.scale = Number(adjust.scalePercent) / 100;
      hasStyleOverride = true;
    }
    if (adjust.offsetXPercent !== undefined) {
      out.dx = Number(adjust.offsetXPercent);
      hasStyleOverride = true;
    }
    if (adjust.offsetYPercent !== undefined) {
      out.dy = Number(adjust.offsetYPercent);
      hasStyleOverride = true;
    }
    if (adjust.bold !== undefined) {
      out.bold = Boolean(adjust.bold);
      hasStyleOverride = true;
    }
    if (adjust.italic !== undefined) {
      out.italic = Boolean(adjust.italic);
      hasStyleOverride = true;
    }
    if (adjust.wrapWidthPercent !== undefined) {
      out.wrap_w = Number(adjust.wrapWidthPercent);
      hasStyleOverride = true;
    }
    if (adjust.textAlign) {
      out.align = String(adjust.textAlign);
      hasStyleOverride = true;
    }
    if (adjust.maxWordsPerLine !== undefined && Number(adjust.maxWordsPerLine) > 0) {
      out.max_words = Number(adjust.maxWordsPerLine);
      hasStyleOverride = true;
    }
    if (adjust.maxWordsPerScreen !== undefined && Number(adjust.maxWordsPerScreen) > 0) {
      out.max_words_per_segment = Number(adjust.maxWordsPerScreen);
      hasStyleOverride = true;
    }
    if (adjust.balancedTwoLine !== undefined) {
      out.balanced_two_line_wrap = Boolean(adjust.balancedTwoLine);
      hasStyleOverride = true;
    }
    if (!keepSkin) {
      if (adjust.color) out.tc = String(adjust.color);
      if (adjust.highlightColor) out.hc = String(adjust.highlightColor);
      if (adjust.outlineEnabled !== undefined) out.stroke_on = Boolean(adjust.outlineEnabled);
      if (adjust.outlineColor) out.sc = String(adjust.outlineColor);
      if (adjust.outlineWidth !== undefined) out.sw = Number(adjust.outlineWidth);
      hasStyleOverride = true;
    }
    if (hasStyleOverride) {
      out.hasChanges = true;
    }
  }
  if (cleanCustom) {
    out.customText = cleanCustom;
    out.previewText = cleanCustom;
    out.text = cleanCustom;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function renderSubtitleFrameOnCanvas(
  canvas: HTMLCanvasElement,
  {
    item,
    styleObj,
    customText,
    timeSec = 1.2,
    durationSec = 15,
    isStaticThumb = false,
    adjust = null,
  }: {
    item?: Record<string, unknown> | null;
    styleObj?: Record<string, unknown> | null;
    customText?: string;
    timeSec?: number;
    durationSec?: number;
    isStaticThumb?: boolean;
    adjust?: Record<string, unknown> | null;
  }
): boolean {
  const bridge = window.__vnBridge;
  if (!canvas || !bridge) return false;

  const itemStyle = (item?.style as Record<string, unknown>) || {};
  const propStyle = styleObj || {};
  const mergedStyle = (Object.keys(propStyle).length > 0 ? { ...itemStyle, ...propStyle } : itemStyle) as Record<string, unknown>;
  const rawStyle = (
    mergedStyle.raw && typeof mergedStyle.raw === 'object'
      ? { ...(mergedStyle.raw as Record<string, unknown>), ...mergedStyle }
      : mergedStyle
  ) as Record<string, unknown>;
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
    const isTiledPrayer =
      code === 'LOCAL-02' ||
      code === 'LOCAL-03' ||
      effectiveStyle.localEffect === 'reels_tiled_prayer' ||
      Boolean(effectiveStyle.tiledFullScreen) ||
      Boolean(adjust?.tiledFullScreen);

    if (isTiledPrayer) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        const titleStyleKind = String(adjust?.tiledTitleStyle ?? effectiveStyle.tiledTitleStyle ?? (code === 'S-1117' ? 'gold3d' : 'pill'));
        if (isStaticThumb) {
          const bg = ctx.createLinearGradient(0, 0, 0, h);
          if (titleStyleKind === 'gold3d') {
            bg.addColorStop(0, '#0a1f5c');
            bg.addColorStop(0.5, '#12388c');
            bg.addColorStop(1, '#081742');
          } else {
            bg.addColorStop(0, '#1f1d28');
            bg.addColorStop(0.5, '#3b2928');
            bg.addColorStop(1, '#1a1a22');
          }
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, w, h);
        }

        const fam = String(
          adjust?.fontFamily || (effectiveStyle.typography as Record<string, unknown>)?.font_family || effectiveStyle.font_family || 'Be Vietnam Pro'
        );
        const titleRaw = String(adjust?.tiledTitle !== undefined ? adjust.tiledTitle : effectiveStyle.tiledTitle ?? '').trim();
        let bodyTopY = h * 0.14;

        // 1. Optional Top Title Banner
        if (titleRaw) {
          const titleLines = titleRaw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 2);
          const titleFsBase = Math.round(w * (titleLines.length > 1 ? 0.068 : 0.066));
          ctx.save();
          ctx.font = `800 ${titleFsBase}px "${fam}", "Arial Black", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          if (titleStyleKind === 'gold3d') {
            const lineGap = titleFsBase * 1.15;
            const startTy = h * 0.105;
            titleLines.forEach((tl, idx) => {
              const ty = startTy + idx * lineGap;
              ctx.lineJoin = 'round';
              ctx.strokeStyle = '#09090b';
              ctx.lineWidth = Math.max(4, titleFsBase * 0.22);
              ctx.strokeText(tl, w * 0.5, ty);
              const grad = ctx.createLinearGradient(0, ty - titleFsBase * 0.5, 0, ty + titleFsBase * 0.5);
              grad.addColorStop(0, '#FEF08A');
              grad.addColorStop(0.55, '#FACC15');
              grad.addColorStop(1, '#D97706');
              ctx.fillStyle = grad;
              ctx.fillText(tl, w * 0.5, ty);
            });
            bodyTopY = startTy + titleLines.length * lineGap + h * 0.025;
          } else {
            const tl = titleLines.join(' ');
            const padX = w * 0.055;
            const pillW = Math.min(w * 0.9, ctx.measureText(tl).width + padX * 2);
            const pillH = Math.max(titleFsBase * 1.75, h * 0.068);
            const pillX = (w - pillW) / 2;
            const pillY = h * 0.095;
            const rad = pillH * 0.42;
            const pillFill = String(adjust?.tiledTitleBgColor || effectiveStyle.tiledTitleBgColor || '#165B25');
            const pillBorder = String(adjust?.tiledTitleBorderColor || effectiveStyle.tiledTitleBorderColor || '#FACC15');
            ctx.beginPath();
            ctx.roundRect(pillX, pillY, pillW, pillH, rad);
            ctx.fillStyle = pillFill;
            ctx.fill();
            ctx.lineWidth = Math.max(2, w * 0.008);
            ctx.strokeStyle = pillBorder;
            ctx.stroke();

            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(tl, w * 0.5, pillY + pillH * 0.52, pillW - padX * 0.8);
            bodyTopY = pillY + pillH + h * 0.03;
          }
          ctx.restore();
        }

        // 2. Full-Screen Tiled Body Text (Auto-fit font size for 10-22 lines)
        const rawBody =
          cleanCustom ||
          String(
            effectiveStyle.sample_text ||
              'Panginoon Ama sa Langit, hipuin Mo po ang bawat bahagi ng aking katawan at pagalingin ang anumang bahaging may iniindang sakit.'
          );
        const bodyBottomY = h * 0.86;
        const availH = Math.max(h * 0.35, bodyBottomY - bodyTopY);
        const maxWrapW = w * (Math.max(52, Math.min(92, Number(adjust?.wrapWidthPercent ?? 86))) / 100);
        const userScale = Math.max(0.55, Math.min(1.8, Number(adjust?.scalePercent ?? 100) / 100));
        const lhMul = Math.max(0.85, Math.min(1.6, Number(adjust?.lineHeightPercent ?? 100) / 100));
        const isBold = adjust?.bold !== false;
        const isItalic = Boolean(adjust?.italic);
        const align = (adjust?.textAlign as CanvasTextAlign) || 'center';

        const wrapBody = (fs: number): string[] => {
          ctx.font = `${isItalic ? 'italic ' : ''}${isBold ? '700' : '500'} ${fs}px "${fam}", sans-serif`;
          const out: string[] = [];
          for (const para of rawBody.split(/\r?\n/)) {
            const words = para.trim().split(/\s+/).filter(Boolean);
            if (words.length === 0) continue;
            let cur = '';
            for (const word of words) {
              const next = cur ? `${cur} ${word}` : word;
              if (ctx.measureText(next).width <= maxWrapW || !cur) {
                cur = next;
              } else {
                out.push(cur);
                cur = word;
              }
            }
            if (cur) out.push(cur);
          }
          return out;
        };

        let fs = Math.round(w * 0.044 * userScale);
        let lines = wrapBody(fs);
        const minFs = Math.max(9, Math.round(w * 0.023));
        while (fs > minFs && lines.length * fs * 1.28 * lhMul > availH) {
          fs -= 1;
          lines = wrapBody(fs);
        }

        const lineH = fs * 1.28 * lhMul;
        const totalBlockH = lines.length * lineH;
        const offX = ((Number(adjust?.offsetXPercent ?? 0)) / 100) * w;
        const offY = ((Number(adjust?.offsetYPercent ?? 0)) / 100) * h;
        const startY = bodyTopY + Math.max(0, (availH - totalBlockH) * 0.42) + offY;

        const useLineBg =
          adjust?.tiledLineBg !== undefined
            ? Boolean(adjust.tiledLineBg)
            : adjust?.bgBox !== undefined
              ? Boolean(adjust.bgBox)
              : Boolean(effectiveStyle.tiledLineBg);
        const boxColor = String(adjust?.bgColor || effectiveStyle.bgColor || '#4A192C');
        const boxOpacity = Math.max(0.1, Math.min(1, Number(adjust?.bgOpacity ?? effectiveStyle.bgOpacity ?? 88) / 100));
        const boxRadius = Math.max(2, Number(adjust?.bgRadius ?? effectiveStyle.bgRadius ?? 8) * (w / 360));
        const textCol = String(adjust?.color || (effectiveStyle.colors as Record<string, unknown>)?.text || '#FFFFFF');
        const hiCol = String(adjust?.highlightColor || (effectiveStyle.colors as Record<string, unknown>)?.highlight || '#FDE047');
        const strokeOn = adjust?.outlineEnabled !== false;
        const strokeCol = String(adjust?.outlineColor || (effectiveStyle.colors as Record<string, unknown>)?.outline || '#000000');
        const strokeW = Math.max(1.5, Number(adjust?.outlineWidth ?? (effectiveStyle.colors as Record<string, unknown>)?.outline_width_px ?? 3) * (w / 360));

        const useKaraoke = Boolean(adjust?.tiledKaraoke ?? effectiveStyle.tiledKaraoke);
        const activeLineIdx =
          useKaraoke && lines.length > 0 && durationSec > 0
            ? Math.min(lines.length - 1, Math.max(0, Math.floor((Math.max(0, t) / durationSec) * lines.length)))
            : -1;

        ctx.save();
        ctx.font = `${isItalic ? 'italic ' : ''}${isBold ? '700' : '500'} ${fs}px "${fam}", sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = align;
        const anchorX =
          align === 'left'
            ? (w - maxWrapW) / 2 + offX
            : align === 'right'
              ? (w + maxWrapW) / 2 + offX
              : w * 0.5 + offX;

        if (useLineBg) {
          ctx.save();
          ctx.globalAlpha = boxOpacity;
          ctx.fillStyle = boxColor;
          lines.forEach((lineStr, idx) => {
            const tw = ctx.measureText(lineStr).width;
            const padX = fs * 0.65;
            const rectW = Math.min(w * 0.94, tw + padX * 2);
            const rectH = lineH * 1.06;
            const rx =
              align === 'left'
                ? anchorX - padX
                : align === 'right'
                  ? anchorX - rectW + padX
                  : anchorX - rectW / 2;
            const ry = startY + idx * lineH + (lineH - rectH) / 2;
            ctx.beginPath();
            ctx.roundRect(rx, ry, rectW, rectH, boxRadius);
            ctx.fill();
          });
          ctx.restore();
        }

        lines.forEach((lineStr, idx) => {
          const ly = startY + idx * lineH + lineH * 0.5;
          ctx.lineJoin = 'round';
          if (strokeOn) {
            ctx.strokeStyle = strokeCol;
            ctx.lineWidth = strokeW;
            ctx.strokeText(lineStr, anchorX, ly);
          }
          ctx.fillStyle = idx === activeLineIdx ? hiCol : textCol;
          ctx.fillText(lineStr, anchorX, ly);
        });
        ctx.restore();
      }
      return true;
    }

    const isLocalGlowFlow = code === 'LOCAL-01' || effectiveStyle.localEffect === 'black_white_glow_flow';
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
        const fam = String(adjust?.fontFamily || (effectiveStyle.typography as Record<string, unknown>)?.font_family || 'Liberation Serif');
        const scaleMul = Math.max(0.4, Math.min(2.2, Number(adjust?.scalePercent ?? 100) / 100));
        const fontSize = Math.round((w / 220) * 20 * scaleMul);
        const lhMul = Math.max(0.7, Math.min(2.0, Number(adjust?.lineHeightPercent ?? 100) / 100));
        const lineHeight = fontSize * 1.24 * lhMul;
        const maxWrapW = w * (Math.max(40, Math.min(94, Number(adjust?.wrapWidthPercent ?? 84))) / 100);
        const isBold = adjust?.bold !== false;
        const isItalic = Boolean(adjust?.italic);

        ctx.save();
        ctx.font = `${isItalic ? 'italic ' : ''}${isBold ? '700' : '500'} ${fontSize}px "${fam}", Georgia, serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';

        const wrapLine = (textStr: string): string[] => {
          const words = textStr.trim().split(/\s+/).filter(Boolean);
          if (words.length === 0) return [];
          const out: string[] = [];
          let cur = '';
          for (const word of words) {
            const next = cur ? `${cur} ${word}` : word;
            if (ctx.measureText(next).width <= maxWrapW || !cur) {
              cur = next;
            } else {
              out.push(cur);
              cur = word;
            }
          }
          if (cur) out.push(cur);
          return out;
        };

        const lines = rawText.includes('\n')
          ? rawText.split(/\r?\n/).flatMap(wrapLine).slice(0, 3)
          : wrapLine(rawText).slice(0, 3);
        if (lines.length === 0) lines.push('Panginoon,', 'salamat');

        const offX = ((Number(adjust?.offsetXPercent ?? 0)) / 100) * w;
        const offY = ((Number(adjust?.offsetYPercent ?? 0)) / 100) * h;
        const anchorY = isStaticThumb ? h * 0.48 : h * 0.65;
        const totalH = lines.length * lineHeight;
        const startY = anchorY + offY - totalH / 2 + fontSize * 0.8;
        const totalChars = lines.reduce((acc, s) => acc + s.length, 0) || 1;
        const revealProg = isStaticThumb
          ? 0.86
          : Math.min(1, Math.max(0.05, t) / Math.max(1.2, Math.min(2.4, durationSec * 0.78)));
        const visibleChars = Math.max(1, Math.ceil(totalChars * revealProg));
        const strokeOn = adjust?.outlineEnabled !== false;
        const strokeCol = String(adjust?.outlineColor || '#FFFFFF');
        const strokeW = Math.max(1.5, (Number(adjust?.outlineWidth ?? 5) / 5) * Math.max(2.2, fontSize * 0.14));

        let charCursor = 0;
        lines.forEach((line, lineIdx) => {
          const fullW = ctx.measureText(line).width;
          let x = (w - fullW) / 2 + offX;
          const y = startY + lineIdx * lineHeight;
          const fillCol = lineIdx === 0 && !cleanCustom ? '#991B1B' : String(adjust?.color || (lineIdx === 0 ? '#991B1B' : '#111111'));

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
              ctx.shadowColor = strokeCol;
              ctx.shadowBlur = Math.max(8, fontSize * 0.55);
              if (strokeOn) {
                ctx.strokeStyle = strokeCol;
                ctx.lineWidth = strokeW;
                ctx.lineJoin = 'round';
                ctx.strokeText(ch, x, y);
              }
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

    if (String(effectiveStyle.engine || '') === 'maria19') {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        if (isStaticThumb) {
          const bg = ctx.createLinearGradient(0, 0, 0, h);
          bg.addColorStop(0, '#0f172a');
          bg.addColorStop(0.55, '#1e1b2e');
          bg.addColorStop(1, '#09090b');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, w, h);
        }

        const fontAlias: Record<string, { fam: string; heavy?: boolean }> = {
          Be: { fam: 'Be Vietnam Pro' },
          BeBlack: { fam: 'Be Vietnam Pro', heavy: true },
          MontBlack: { fam: 'Montserrat', heavy: true },
          Lora: { fam: 'Lora' },
          Anton: { fam: 'Anton', heavy: true },
        };
        const rawFontKey = String(effectiveStyle.font || effectiveStyle.font_family || 'Be');
        const mappedFont = fontAlias[rawFontKey] || { fam: rawFontKey };
        const fam = String(adjust?.fontFamily || mappedFont.fam || 'Be Vietnam Pro');
        const infoStr = String(effectiveStyle.info || '');
        const groupStr = String(effectiveStyle.group || '');

        const sampleLines = Array.isArray(effectiveStyle.lines) ? (effectiveStyle.lines as string[]).slice(0, 2).join('\n') : '';
        const rawText = cleanCustom || sampleLines || 'Mừng Chúa Giáng Sinh\nBình an cho mọi nhà';

        const scaleMul = Math.max(0.4, Math.min(2.2, Number(adjust?.scalePercent ?? 100) / 100));
        const fontSize = Math.round((w / 220) * 18.5 * scaleMul);
        const lhMul = Math.max(0.7, Math.min(2.0, Number(adjust?.lineHeightPercent ?? 100) / 100));
        const lineHeight = fontSize * 1.28 * lhMul;
        const maxWrapW = w * (Math.max(40, Math.min(94, Number(adjust?.wrapWidthPercent ?? 84))) / 100);
        const isBold = adjust?.bold !== false;
        const isItalic = Boolean(adjust?.italic);
        const weight = mappedFont.heavy ? '900' : isBold ? '700' : '500';

        // Pick theme palette matching maria19 item description
        let textCol = '#FFFFFF';
        let hiCol = '#FACC15';
        let strokeCol = '#09090B';
        let glowCol = 'rgba(250, 204, 21, 0.55)';
        let beamCol: string | null = null;
        let plateCol: string | null = null;

        if (code === 'S-1119' || infoStr.includes('冰蓝光')) {
          textCol = '#F8FAFC';
          hiCol = '#67E8F9';
          strokeCol = '#4C1D95';
          glowCol = 'rgba(139, 92, 246, 0.85)';
          beamCol = '#38BDF8';
        } else if (code === 'S-1120' || infoStr.includes('朱红边')) {
          textCol = '#FFFBEB';
          hiCol = '#FDE047';
          strokeCol = '#B91C1C';
          glowCol = 'rgba(245, 158, 11, 0.65)';
        } else if (code === 'S-1118' || infoStr.includes('薄金光线')) {
          textCol = '#FEF08A';
          hiCol = '#FFFFFF';
          strokeCol = '#9A3412';
          glowCol = 'rgba(251, 191, 36, 0.8)';
          beamCol = '#FDE047';
        } else if (code === 'S-1116' || infoStr.includes('一次一个词')) {
          textCol = '#FDE047';
          hiCol = '#FEF08A';
          strokeCol = '#7C2D12';
          glowCol = 'rgba(249, 115, 22, 0.85)';
        } else if (code === 'S-1115' || infoStr.includes('低位短句')) {
          textCol = '#FACC15';
          hiCol = '#FEF08A';
          strokeCol = '#451A03';
          glowCol = 'rgba(234, 179, 8, 0.75)';
        } else if (infoStr.includes('蓝色底板')) {
          plateCol = '#1D4ED8';
        } else if (infoStr.includes('红底')) {
          plateCol = '#B91C1C';
        } else if (infoStr.includes('青光')) {
          strokeCol = '#0891B2';
          glowCol = 'rgba(34, 211, 238, 0.75)';
        }

        const keepSkin = adjust?.keepOriginalSkin !== false;
        if (!keepSkin) {
          if (adjust?.color) textCol = String(adjust.color);
          if (adjust?.highlightColor) hiCol = String(adjust.highlightColor);
          if (adjust?.outlineColor) strokeCol = String(adjust.outlineColor);
        }
        const strokeOn = adjust?.outlineEnabled !== false;
        const strokeW = Math.max(2, Number(adjust?.outlineWidth ?? 4) * (w / 360));

        ctx.save();
        ctx.font = `${isItalic ? 'italic ' : ''}${weight} ${fontSize}px "${fam}", sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        const wrapLine = (textStr: string): string[] => {
          const words = textStr.trim().split(/\s+/).filter(Boolean);
          if (words.length === 0) return [];
          const out: string[] = [];
          let cur = '';
          for (const word of words) {
            const next = cur ? `${cur} ${word}` : word;
            if (ctx.measureText(next).width <= maxWrapW || !cur) {
              cur = next;
            } else {
              out.push(cur);
              cur = word;
            }
          }
          if (cur) out.push(cur);
          return out;
        };

        const lines = rawText.includes('\n')
          ? rawText.split(/\r?\n/).flatMap(wrapLine).slice(0, 4)
          : wrapLine(rawText).slice(0, 4);
        if (lines.length === 0) lines.push('Mừng Chúa Giáng Sinh');

        const offX = ((Number(adjust?.offsetXPercent ?? 0)) / 100) * w;
        const offY = ((Number(adjust?.offsetYPercent ?? 0)) / 100) * h;
        const isLowPhrase = code === 'S-1115' || infoStr.includes('低位短句');
        const isSingleWordBeat = code === 'S-1116' || infoStr.includes('一次一个词');
        const isWordUnderline = code === 'S-1117' || infoStr.includes('一字一跃');
        const anchorY = isStaticThumb ? h * 0.5 : isLowPhrase ? h * 0.74 : h * 0.65;
        const totalH = lines.length * lineHeight;
        const startY = anchorY + offY - totalH / 2 + lineHeight * 0.5;

        const allWords = lines.flatMap((ln) => ln.split(/\s+/).filter(Boolean));
        const wordProg = isStaticThumb ? 0.45 : Math.min(1, Math.max(0, t) / Math.max(1.2, Math.min(2.6, durationSec * 0.85)));
        const activeWordIdx = Math.min(Math.max(0, allWords.length - 1), Math.floor(wordProg * Math.max(1, allWords.length)));

        // S-1116: Single-word heavy beat mode (one zoomed gold-red word at a time + flanking star dots)
        if (isSingleWordBeat && allWords.length > 0) {
          const singleWord = allWords[activeWordIdx] || allWords[0];
          const bigFs = Math.round(fontSize * 1.48);
          ctx.font = `${isItalic ? 'italic ' : ''}900 ${bigFs}px "${fam}", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const cx = w * 0.5 + offX;
          const cy = anchorY + offY;
          const ww = ctx.measureText(singleWord).width;
          ctx.save();
          ctx.shadowColor = glowCol;
          ctx.shadowBlur = Math.max(10, bigFs * 0.45);
          ctx.lineJoin = 'round';
          if (strokeOn) {
            ctx.strokeStyle = strokeCol;
            ctx.lineWidth = Math.max(3, strokeW * 1.4);
            ctx.strokeText(singleWord, cx, cy);
          }
          const wg = ctx.createLinearGradient(0, cy - bigFs * 0.5, 0, cy + bigFs * 0.5);
          wg.addColorStop(0, '#FEF08A');
          wg.addColorStop(0.5, '#F59E0B');
          wg.addColorStop(1, '#EF4444');
          ctx.fillStyle = keepSkin ? wg : textCol;
          ctx.fillText(singleWord, cx, cy);
          // Flanking glowing star dots
          const dotOffset = ww * 0.5 + bigFs * 0.42;
          for (const side of [-1, 1]) {
            const dx = cx + side * dotOffset;
            const sg = ctx.createRadialGradient(dx, cy, 0.5, dx, cy, bigFs * 0.28);
            sg.addColorStop(0, '#FFFFFF');
            sg.addColorStop(0.4, '#FACC15');
            sg.addColorStop(1, 'rgba(250, 204, 21, 0)');
            ctx.fillStyle = sg;
            ctx.beginPath();
            ctx.arc(dx, cy, bigFs * 0.28, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
          ctx.restore();
          return true;
        }

        // Optional plate background
        if (plateCol || adjust?.bgBox) {
          const bgC = String(adjust?.bgColor || plateCol || '#1E3A8A');
          const op = Math.max(0.1, Math.min(1, Number(adjust?.bgOpacity ?? 85) / 100));
          const rad = Math.max(2, Number(adjust?.bgRadius ?? 10) * (w / 360));
          const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
          const pw = Math.min(w * 0.92, maxLineW + fontSize * 1.2);
          const ph = totalH + fontSize * 0.5;
          ctx.save();
          ctx.globalAlpha = op;
          ctx.fillStyle = bgC;
          ctx.beginPath();
          ctx.roundRect(w * 0.5 + offX - pw / 2, anchorY + offY - ph / 2, pw, ph, rad);
          ctx.fill();
          ctx.restore();
        }

        // Draw animated beams (S-1119 dual cyan beams / S-1118 gold streak)
        if (beamCol) {
          const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
          const cx = w * 0.5 + offX;
          const beamPulse = 0.65 + 0.35 * Math.sin((t || 1) * 3.2);
          for (const side of [-1, 1]) {
            const bx = cx + side * Math.min(w * 0.42, maxLineW * 0.52);
            const by = anchorY + offY;
            const beamH = totalH * 1.35;
            const grad = ctx.createLinearGradient(bx, by - beamH / 2, bx, by + beamH / 2);
            grad.addColorStop(0, 'rgba(255,255,255,0)');
            grad.addColorStop(0.5, beamCol);
            grad.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.save();
            ctx.globalAlpha = 0.85 * beamPulse;
            ctx.strokeStyle = grad;
            ctx.lineWidth = Math.max(2, w * 0.008);
            ctx.beginPath();
            ctx.moveTo(bx, by - beamH / 2);
            ctx.lineTo(bx, by + beamH / 2);
            ctx.stroke();

            const star = ctx.createRadialGradient(bx, by + side * beamH * 0.22, 0.5, bx, by + side * beamH * 0.22, fontSize * 0.85);
            star.addColorStop(0, '#FFFFFF');
            star.addColorStop(0.4, beamCol);
            star.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = star;
            ctx.beginPath();
            ctx.arc(bx, by + side * beamH * 0.22, fontSize * 0.85, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        // Draw floating gold sparkles for particle-scan items
        if (groupStr === '粒子扫描' || infoStr.includes('金箔') || infoStr.includes('星')) {
          ctx.save();
          for (let k = 0; k < 8; k++) {
            const sx = w * (0.2 + ((k * 0.13 + (t || 1) * 0.07) % 0.6));
            const sy = anchorY + offY + Math.sin(k * 2.1 + (t || 1) * 2.5) * (totalH * 0.55);
            const sr = Math.max(1.5, w * 0.006);
            ctx.fillStyle = k % 2 === 0 ? '#FDE047' : '#FFFFFF';
            ctx.globalAlpha = 0.55 + 0.45 * Math.sin(k + (t || 1) * 4);
            ctx.beginPath();
            ctx.arc(sx, sy, sr, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        let wordCounter = 0;
        lines.forEach((lineStr, li) => {
          const lineW = ctx.measureText(lineStr).width;
          let x = w * 0.5 + offX - lineW / 2;
          const y = startY + li * lineHeight;
          const words = lineStr.split(/\s+/).filter(Boolean);
          const spaceW = ctx.measureText(' ').width;
          words.forEach((wd, wi) => {
            const gIdx = wordCounter++;
            const isActive = gIdx === activeWordIdx;
            const bounceY = isActive ? -fontSize * 0.1 : 0;
            const wdW = ctx.measureText(wd).width;
            ctx.save();
            ctx.shadowColor = glowCol;
            ctx.shadowBlur = Math.max(6, fontSize * 0.45);
            ctx.lineJoin = 'round';
            if (strokeOn) {
              ctx.strokeStyle = strokeCol;
              ctx.lineWidth = strokeW;
              ctx.strokeText(wd, x, y + bounceY);
            }
            ctx.fillStyle = isActive ? hiCol : textCol;
            ctx.fillText(wd, x, y + bounceY);
            if (isWordUnderline && isActive) {
              ctx.shadowBlur = 4;
              ctx.fillStyle = hiCol;
              ctx.fillRect(x, y + fontSize * 0.56, wdW, Math.max(2, fontSize * 0.1));
            }
            ctx.restore();
            x += wdW + (wi < words.length - 1 ? spaceW : 0);
          });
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

    let rendered = false;
    if (isAdvent && window.Advent?.draw) {
      const adventT = 0.8 + (Math.max(0, t) % 6.5);
      if (window.Advent.prepare) {
        window.Advent.prepare(effectiveStyle, 'vi', mergedAdj)
          .then(() => window.dispatchEvent(new Event('vn-advent-ready')))
          .catch(() => {});
      }
      window.Advent.draw(canvas, effectiveStyle, adventT, 'vi', mergedAdj);
      rendered = true;
    } else if (isOverlay && bridge.drawVkOverlayPreviewFrame) {
      bridge.ensureOverlayFontsLoaded?.(effectiveStyle, fontsMap);
      bridge.drawVkOverlayPreviewFrame(canvas, effectiveStyle, mergedAdj, t, fontsMap);
      rendered = true;
    } else if (bridge.drawVkSubtitlePreviewFrame) {
      const fam = String(mergedAdj?.font || rawParams.font_family || (effectiveStyle.typography as Record<string, unknown>)?.font_family || '');
      if (fam) bridge.ensureFontLoaded?.(fam, fontsMap);
      bridge.drawVkSubtitlePreviewFrame(canvas, rawParams, mergedAdj, t, isStaticThumb);
      rendered = true;
    }

    // Apply translucent glow / multi-layer outer glow / shadow / black mask / word particle post-pass when enabled
    if (rendered && adjust) {
      const hasPostFx =
        Boolean(adjust.multiStrokeEnabled) ||
        Number(adjust.blackMaskOpacity ?? 0) > 0 ||
        (adjust.wordParticleEffect && adjust.wordParticleEffect !== 'none') ||
        (adjust.shadowEnabled && (Number(adjust.shadowBlur ?? 0) > 6 || Number(adjust.shadowOffsetX ?? 0) !== 0));
      if (hasPostFx) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const snap = document.createElement('canvas');
          snap.width = w;
          snap.height = h;
          const sctx = snap.getContext('2d');
          if (sctx) {
            sctx.drawImage(canvas, 0, 0);
            ctx.clearRect(0, 0, w, h);

            // 1. Optional black gradient mask behind subtitle
            const maskOp = Math.max(0, Math.min(100, Number(adjust.blackMaskOpacity ?? 0))) / 100;
            if (maskOp > 0) {
              const mg = ctx.createLinearGradient(0, h * 0.48, 0, h * 0.92);
              mg.addColorStop(0, 'rgba(0,0,0,0)');
              mg.addColorStop(0.35, `rgba(0,0,0,${(maskOp * 0.85).toFixed(2)})`);
              mg.addColorStop(0.75, `rgba(0,0,0,${(maskOp * 0.92).toFixed(2)})`);
              mg.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = mg;
              ctx.fillRect(0, h * 0.48, w, h * 0.44);
            }

            // 2. Multi-layer translucent outer glow (independent glow spread, blur, edge transparency, 3 colors)
            if (adjust.multiStrokeEnabled) {
              const cols = (Array.isArray(adjust.multiStrokeColors) && adjust.multiStrokeColors.length >= 3
                ? adjust.multiStrokeColors
                : ['#EF4444', '#22C55E', '#3B82F6']) as string[];
              const layers = Math.max(1, Math.min(5, Number(adjust.multiStrokeLayers ?? 3)));
              const spread = Math.max(2, Number(adjust.glowSpread ?? 22)) * (w / 360);
              const blur = Math.max(2, Number(adjust.glowBlur ?? 18)) * (w / 360);
              const feather = Math.max(0, Number(adjust.multiStrokeFeather ?? 8)) * (w / 360);
              const edgeAlpha = Math.max(0.08, Math.min(1, Number(adjust.glowEdgeAlpha ?? 70) / 100));
              const blackEdge = Math.max(0, Number(adjust.glowBlackEdge ?? 5)) * (w / 360);

              // Outer translucent glow passes (using colors[2] & colors[1])
              for (let l = layers; l >= 1; l--) {
                const col = l >= 3 ? cols[2] : l === 2 ? cols[1] : cols[0];
                ctx.save();
                ctx.globalAlpha = Math.min(1, edgeAlpha * (0.45 + 0.18 * (layers - l + 1)));
                ctx.shadowColor = col;
                ctx.shadowBlur = blur + feather + (l * spread) / layers;
                ctx.drawImage(snap, 0, 0);
                ctx.restore();
              }
              if (blackEdge > 0) {
                ctx.save();
                ctx.shadowColor = '#000000';
                ctx.shadowBlur = blackEdge * 1.4;
                ctx.drawImage(snap, 0, 0);
                ctx.restore();
              }
            }

            // 3. Directional drop shadow
            if (adjust.shadowEnabled) {
              ctx.save();
              ctx.shadowColor = String(adjust.shadowColor || '#000000');
              ctx.shadowBlur = Math.max(0, Number(adjust.shadowBlur ?? 4)) * (w / 360);
              ctx.shadowOffsetX = Number(adjust.shadowOffsetX ?? 0) * (w / 360);
              ctx.shadowOffsetY = Number(adjust.shadowOffsetY ?? 2) * (w / 360);
              ctx.drawImage(snap, 0, 0);
              ctx.restore();
            } else {
              ctx.drawImage(snap, 0, 0);
            }

            // 4. Optional active-word particle sparkles
            const wp = String(adjust.wordParticleEffect || 'none');
            if (wp !== 'none') {
              ctx.save();
              const pCol = wp === 'gold-spark' ? '#FDE047' : wp === 'holy-star' ? '#FFFFFF' : wp === 'snow-dot' ? '#E0F2FE' : '#38BDF8';
              for (let k = 0; k < 10; k++) {
                const px = w * (0.18 + ((k * 0.11 + (t || 1) * 0.09) % 0.64));
                const py = h * (0.58 + Math.sin(k * 1.9 + (t || 1) * 2.8) * 0.12);
                const pr = (wp === 'neon-orb' ? 4.2 : 2.6) * (w / 360);
                const rg = ctx.createRadialGradient(px, py, 0.2, px, py, pr * 2.6);
                rg.addColorStop(0, '#FFFFFF');
                rg.addColorStop(0.45, pCol);
                rg.addColorStop(1, 'rgba(255,255,255,0)');
                ctx.fillStyle = rg;
                ctx.globalAlpha = 0.55 + 0.45 * Math.sin(k * 1.3 + (t || 1) * 4.2);
                ctx.beginPath();
                ctx.arc(px, py, pr * 2.6, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.restore();
            }
          }
        }
      }
    }
    return rendered;
  } catch {
    return false;
  }
  return false;
}

/**
 * Splits scriptText into timed cues distributed proportionally across durationSec,
 * respecting wrap/line-break preferences so preview & export stay 1:1 synced to audio.
 */
export function splitScriptToTimedCues(
  scriptText: string,
  durationSec: number,
  style?: Record<string, unknown> | null
): Array<{ startSec: number; endSec: number; text: string }> {
  const clean = (scriptText || '').trim();
  if (!clean) return [];

  if (style?.tiledFullScreen || style?.localEffect === 'reels_tiled_prayer') {
    const totalDur = Math.max(2, durationSec || 6);
    if (style?.tiledKaraoke) {
      const sliceCount = Math.min(24, Math.max(4, Math.round(totalDur / 2)));
      const sliceDur = totalDur / sliceCount;
      return Array.from({ length: sliceCount }, (_, i) => ({
        startSec: i * sliceDur,
        endSec: (i + 1) * sliceDur,
        text: clean,
      }));
    }
    return [{ startSec: 0, endSec: totalDur, text: clean }];
  }

  const autoWrap = style?.autoWrapLong !== false;
  const maxPerScreen = Number(style?.maxWordsPerScreen || 0) > 0 ? Number(style?.maxWordsPerScreen) : 7;
  const maxPerLine = Number(style?.maxWordsPerLine || 0);
  const balancedTwo = Boolean(style?.balancedTwoLine);

  const rawLines = clean
    .split(/\r?\n+/)
    .flatMap((line) => {
      const trimmed = line.trim();
      if (!trimmed) return [];
      const words = trimmed.split(/\s+/).filter(Boolean);
      if (!autoWrap || words.length <= maxPerScreen) {
        if (balancedTwo && words.length >= 4) {
          const mid = Math.ceil(words.length / 2);
          return [`${words.slice(0, mid).join(' ')}\n${words.slice(mid).join(' ')}`];
        }
        return [trimmed];
      }
      const out: string[] = [];
      for (let i = 0; i < words.length; i += maxPerScreen) {
        const chunk = words.slice(i, i + maxPerScreen);
        if (balancedTwo && chunk.length >= 4) {
          const mid = Math.ceil(chunk.length / 2);
          out.push(`${chunk.slice(0, mid).join(' ')}\n${chunk.slice(mid).join(' ')}`);
        } else if (maxPerLine > 0 && chunk.length > maxPerLine) {
          const subLines: string[] = [];
          for (let j = 0; j < chunk.length; j += maxPerLine) {
            subLines.push(chunk.slice(j, j + maxPerLine).join(' '));
          }
          out.push(subLines.join('\n'));
        } else {
          out.push(chunk.join(' '));
        }
      }
      return out;
    })
    .filter(Boolean);

  if (rawLines.length === 0) return [];
  const totalDur = Math.max(2, durationSec || 6);
  const totalChars = rawLines.reduce((acc, s) => acc + Math.max(4, s.length), 0);
  let cursor = 0;
  return rawLines.map((chunkText) => {
    const chunkDur = Math.max(0.6, (Math.max(4, chunkText.length) / totalChars) * totalDur);
    const startSec = cursor;
    cursor += chunkDur;
    return { startSec, endSec: cursor, text: chunkText };
  });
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
  explicitCues,
  posXPercent = 50,
  posYPercent = 68,
  scalePercent = 100,
  width = 720,
  height = 1280,
}: {
  item?: Record<string, unknown> | null;
  styleObj?: Record<string, unknown> | null;
  scriptText: string;
  durationSec: number;
  adjust?: Record<string, unknown> | null;
  explicitCues?: Array<{ startSec: number; endSec: number; text: string }>;
  posXPercent?: number;
  posYPercent?: number;
  scalePercent?: number;
  width?: number;
  height?: number;
}): Array<{ dataUrl: string; durationSec: number }> {
  if (!window.__vnBridge) return [];
  const cues =
    explicitCues && explicitCues.length > 0
      ? explicitCues
      : splitScriptToTimedCues(scriptText, durationSec, adjust);
  if (cues.length === 0) return [];

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return [];

  const isTiled = Boolean(
    styleObj?.tiledFullScreen ||
      (item?.style as Record<string, unknown> | undefined)?.tiledFullScreen ||
      (item?.style as Record<string, unknown> | undefined)?.localEffect === 'reels_tiled_prayer' ||
      adjust?.tiledFullScreen
  );
  const tiledKaraoke = Boolean(
    styleObj?.tiledKaraoke ||
      (item?.style as Record<string, unknown> | undefined)?.tiledKaraoke ||
      adjust?.tiledKaraoke
  );
  const dx = ((posXPercent - 50) / 100) * width;
  const dy = ((posYPercent - 68) / 100) * height;
  const sc = Math.max(0.3, Math.min(2.5, scalePercent / 100));
  const originX = width * 0.5;
  const originY = isTiled ? height * 0.5 : height * 0.68;

  const targetFps = durationSec > 60 ? 3 : durationSec > 20 ? 4 : 5;
  const results: Array<{ dataUrl: string; durationSec: number }> = [];
  for (const cue of cues) {
    const chunkDur = Math.max(0.6, cue.endSec - cue.startSec);
    // For static tiled mode (without karaoke), 1 PNG per cue is sufficient;
    // For dynamic/karaoke subtitles, sample adaptive animated frames so word highlight & bounce animate 1:1 with audio without oversized payloads.
    const isStaticSingleFrame = isTiled && !tiledKaraoke;
    const frameCount = isStaticSingleFrame ? 1 : Math.min(24, Math.max(5, Math.round(chunkDur * targetFps)));
    const sliceDur = chunkDur / frameCount;

    for (let f = 0; f < frameCount; f++) {
      const progress = frameCount === 1 ? 0.5 : (f + 0.5) / frameCount;
      const sampleTimeSec = isTiled
        ? cue.startSec + progress * chunkDur
        : 0.15 + progress * Math.max(2.6, chunkDur * 0.95);
      const ok = renderSubtitleFrameOnCanvas(srcCanvas, {
        item,
        styleObj,
        customText: cue.text,
        timeSec: sampleTimeSec,
        durationSec: isTiled ? durationSec : chunkDur,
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
        durationSec: sliceDur,
      });
    }
  }
  return results;
}

export function OriginSubtitleCanvas({
  item,
  styleObj,
  customText,
  timeSec = 1.2,
  durationSec = 15,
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
  durationSec?: number;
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
      durationSec,
      isStaticThumb: isStaticThumb && !animate,
      adjust,
    });
  }, [visible, kernelReady, fontTick, item, styleObj, customText, timeSec, durationSec, animTime, animate, isStaticThumb, adjust]);

  if (!kernelReady) return null;

  return <canvas ref={canvasRef} width={width} height={height} className={className} />;
}
