import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { MEDIA_DIR, ROOT_DIR } from './db.ts';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

function getBundledBinary(name: 'ffmpeg' | 'ffprobe'): string {
  try {
    if (name === 'ffmpeg') {
      const p = require('ffmpeg-static') as string | null;
      if (typeof p === 'string' && p && fs.existsSync(p)) return p;
    } else {
      const mod = require('ffprobe-static') as { path?: string } | null;
      if (mod?.path && fs.existsSync(mod.path)) return mod.path;
    }
  } catch {
    // fallback if bundled package is unavailable
  }
  return '';
}

function resolveBinary(name: 'ffmpeg' | 'ffprobe'): string {
  const ext = process.platform === 'win32' ? '.exe' : '';
  const binName = `${name}${ext}`;
  const candidates = [
    process.env.MUSE_STUDIO_TOOLS_DIR ? path.join(process.env.MUSE_STUDIO_TOOLS_DIR, binName) : '',
    process.env.MUSEFLOW_TOOLS_DIR ? path.join(process.env.MUSEFLOW_TOOLS_DIR, binName) : '',
    path.join(ROOT_DIR, 'tools', binName),
    getBundledBinary(name),
    process.platform === 'win32' ? `C:\\ffmpeg-7.1.1-essentials_build\\bin\\${binName}` : '',
    name,
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate === name || fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return name;
}

export const FFMPEG_BIN = resolveBinary('ffmpeg');
export const FFPROBE_BIN = resolveBinary('ffprobe');

export async function checkFfmpegHealth(): Promise<{ available: boolean; ffmpegPath: string; ffprobePath: string; version?: string }> {
  try {
    const { stdout } = await execFileAsync(FFMPEG_BIN, ['-version'], { timeout: 5000 });
    const firstLine = stdout.split(/\r?\n/)[0] ?? '';
    return { available: true, ffmpegPath: FFMPEG_BIN, ffprobePath: FFPROBE_BIN, version: firstLine };
  } catch {
    return { available: false, ffmpegPath: FFMPEG_BIN, ffprobePath: FFPROBE_BIN };
  }
}

export interface MediaProbeResult {
  duration: number;
  width?: number;
  height?: number;
  fps?: number;
  aspectRatio?: string;
  hasAudio: boolean;
  videoCodec?: string;
  pixFmt?: string;
}

function calcAspectRatio(w?: number, h?: number): string | undefined {
  if (!w || !h) return undefined;
  const ratio = w / h;
  if (Math.abs(ratio - 9 / 16) < 0.08) return '9:16';
  if (Math.abs(ratio - 16 / 9) < 0.08) return '16:9';
  if (Math.abs(ratio - 1) < 0.08) return '1:1';
  if (Math.abs(ratio - 3 / 4) < 0.08) return '3:4';
  if (Math.abs(ratio - 4 / 3) < 0.08) return '4:3';
  return `${w}:${h}`;
}

export async function probeMedia(filePath: string): Promise<MediaProbeResult> {
  try {
    const { stdout } = await execFileAsync(
      FFPROBE_BIN,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 12000 }
    );
    const info = JSON.parse(stdout);
    const duration = Number(info?.format?.duration ?? 0);
    const videoStream = (info?.streams ?? []).find((s: { codec_type?: string }) => s.codec_type === 'video');
    const audioStream = (info?.streams ?? []).find((s: { codec_type?: string }) => s.codec_type === 'audio');
    let fps: number | undefined;
    if (videoStream?.r_frame_rate && typeof videoStream.r_frame_rate === 'string') {
      const [num, den] = videoStream.r_frame_rate.split('/').map(Number);
      if (num && den) fps = Math.round((num / den) * 100) / 100;
    }
    const width = videoStream?.width ? Number(videoStream.width) : undefined;
    const height = videoStream?.height ? Number(videoStream.height) : undefined;
    return {
      duration: Number.isFinite(duration) ? duration : 0,
      width,
      height,
      fps,
      aspectRatio: calcAspectRatio(width, height),
      hasAudio: Boolean(audioStream),
      videoCodec: typeof videoStream?.codec_name === 'string' ? videoStream.codec_name.toLowerCase() : undefined,
      pixFmt: typeof videoStream?.pix_fmt === 'string' ? videoStream.pix_fmt.toLowerCase() : undefined,
    };
  } catch {
    return { duration: 0, hasAudio: false };
  }
}

/**
 * Ensures an imported video is H.264 yuv420p MP4 so Chromium/Electron never plays it as a black screen.
 */
export async function ensureBrowserCompatibleMp4(inputPath: string): Promise<string> {
  const probe = await probeMedia(inputPath);
  const ext = path.extname(inputPath).toLowerCase();
  const codecOk = probe.videoCodec === 'h264';
  const pixOk = !probe.pixFmt || probe.pixFmt === 'yuv420p' || probe.pixFmt === 'yuvj420p';
  if (codecOk && pixOk && ext === '.mp4') {
    return inputPath;
  }
  const dir = path.dirname(inputPath);
  const base = path.basename(inputPath, ext);
  const compatPath = path.join(dir, `${base}-h264.mp4`);
  await execFileAsync(
    FFMPEG_BIN,
    [
      '-y',
      '-i', inputPath,
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-crf', '20',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      compatPath,
    ],
    { timeout: 180000, maxBuffer: 20 * 1024 * 1024 }
  );
  try { fs.unlinkSync(inputPath); } catch { /* ignore */ }
  return compatPath;
}

export async function extractThumbnail(videoPath: string, outputFilename: string): Promise<string> {
  const outPath = path.join(MEDIA_DIR, outputFilename);
  await execFileAsync(
    FFMPEG_BIN,
    ['-y', '-ss', '0.5', '-i', videoPath, '-frames:v', '1', '-q:v', '3', '-vf', 'scale=480:-2', outPath],
    { timeout: 15000 }
  );
  return `/media/${outputFilename}`;
}

export async function extractLastFrame(videoPath: string, outputFilename: string): Promise<string> {
  const outPath = path.join(MEDIA_DIR, outputFilename);
  await execFileAsync(
    FFMPEG_BIN,
    ['-y', '-sseof', '-0.2', '-i', videoPath, '-frames:v', '1', '-q:v', '2', outPath],
    { timeout: 20000 }
  );
  return `/media/${outputFilename}`;
}

export async function extractAudioWaveform(audioPath: string, buckets = 48): Promise<number[]> {
  try {
    const { stdout } = await execFileAsync(
      FFMPEG_BIN,
      ['-i', audioPath, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'],
      { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024, timeout: 15000 }
    );
    const buf = stdout as unknown as Buffer;
    const totalSamples = Math.floor(buf.length / 2);
    if (totalSamples === 0) return Array(buckets).fill(0.1);
    const step = Math.max(1, Math.floor(totalSamples / buckets));
    const peaks: number[] = [];
    for (let i = 0; i < buckets; i++) {
      let maxVal = 0;
      const start = i * step;
      const end = Math.min(totalSamples, start + step);
      for (let j = start; j < end; j += Math.max(1, Math.floor((end - start) / 40))) {
        const sample = Math.abs(buf.readInt16LE(j * 2)) / 32768;
        if (sample > maxVal) maxVal = sample;
      }
      peaks.push(Math.round(Math.max(0.05, Math.min(1, maxVal)) * 100) / 100);
    }
    return peaks;
  } catch {
    return Array(buckets).fill(0.2);
  }
}

export async function processAudioFile(options: {
  inputPath: string;
  outputFilename: string;
  trimStart?: number;
  trimEnd?: number;
  volumeDb?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  denoise?: boolean;
}): Promise<string> {
  const outPath = path.join(MEDIA_DIR, options.outputFilename);
  const filters: string[] = [];
  if (options.denoise) {
    filters.push('afftdn=nf=-25');
  }
  if (typeof options.volumeDb === 'number' && options.volumeDb !== 0) {
    filters.push(`volume=${options.volumeDb}dB`);
  }
  if (options.fadeInSec && options.fadeInSec > 0) {
    filters.push(`afade=t=in:st=0:d=${options.fadeInSec}`);
  }
  if (options.fadeOutSec && options.fadeOutSec > 0) {
    const probe = await probeMedia(options.inputPath);
    const dur = (options.trimEnd ?? probe.duration) - (options.trimStart ?? 0);
    if (dur > options.fadeOutSec) {
      filters.push(`afade=t=out:st=${Math.max(0, dur - options.fadeOutSec)}:d=${options.fadeOutSec}`);
    }
  }
  const args = ['-y'];
  if (typeof options.trimStart === 'number' && options.trimStart > 0) {
    args.push('-ss', String(options.trimStart));
  }
  if (typeof options.trimEnd === 'number' && options.trimEnd > 0) {
    args.push('-to', String(options.trimEnd));
  }
  args.push('-i', options.inputPath);
  if (filters.length > 0) {
    args.push('-af', filters.join(','));
  }
  args.push('-c:a', 'libmp3lame', '-b:a', '192k', outPath);
  await execFileAsync(FFMPEG_BIN, args, { timeout: 60000 });
  return `/media/${options.outputFilename}`;
}

export interface MergeClipInput {
  filePath: string;
  trimStart?: number;
  trimEnd?: number;
}

export async function mergeVideoClips(
  clips: MergeClipInput[],
  outputFilename: string,
  size = '1280x720',
  transitionSec = 0
): Promise<string> {
  if (clips.length === 0) throw new Error('至少需要一个视频片段才能合成');
  const outPath = path.join(MEDIA_DIR, outputFilename);
  const [w, h] = size.split('x').map(Number);

  const normalizedFiles: string[] = [];
  try {
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const normFile = path.join(MEDIA_DIR, `.tmp-norm-${Date.now()}-${i}.mp4`);
      const probe = await probeMedia(clip.filePath);
      const args: string[] = ['-y'];
      if (typeof clip.trimStart === 'number' && clip.trimStart > 0) args.push('-ss', String(clip.trimStart));
      if (typeof clip.trimEnd === 'number' && clip.trimEnd > 0) args.push('-to', String(clip.trimEnd));
      args.push('-i', clip.filePath);

      const vf = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30`;
      if (!probe.hasAudio) {
        const dur = Math.max(1, (clip.trimEnd ?? probe.duration) - (clip.trimStart ?? 0) || 4);
        args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100', '-t', String(dur));
        args.push('-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', normFile);
      } else {
        args.push('-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', '-ac', '2', normFile);
      }
      await execFileAsync(FFMPEG_BIN, args, { timeout: 90000 });
      normalizedFiles.push(normFile);
    }

    if (normalizedFiles.length === 1) {
      fs.renameSync(normalizedFiles[0], outPath);
      return `/media/${outputFilename}`;
    }

    const listPath = path.join(MEDIA_DIR, `.tmp-concat-${Date.now()}.txt`);
    const listContent = normalizedFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n');
    fs.writeFileSync(listPath, listContent, 'utf8');
    try {
      await execFileAsync(FFMPEG_BIN, ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', outPath], { timeout: 120000 });
    } finally {
      if (fs.existsSync(listPath)) fs.unlinkSync(listPath);
    }
    return `/media/${outputFilename}`;
  } finally {
    for (const f of normalizedFiles) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // ignore
        }
      }
    }
  }
}

export async function dubVideoAudio(
  videoPath: string,
  audioPath: string,
  outputFilename: string,
  keepAmbience = true
): Promise<string> {
  const outPath = path.join(MEDIA_DIR, outputFilename);
  const videoProbe = await probeMedia(videoPath);

  if (keepAmbience && videoProbe.hasAudio) {
    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y',
        '-i', videoPath,
        '-i', audioPath,
        '-filter_complex', '[0:a]volume=0.22[a0];[1:a]volume=1.0[a1];[a0][a1]amix=inputs=2:duration=shortest:dropout_transition=2[aout]',
        '-map', '0:v',
        '-map', '[aout]',
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-shortest',
        outPath,
      ],
      { timeout: 60000 }
    );
  } else {
    await execFileAsync(
      FFMPEG_BIN,
      ['-y', '-i', videoPath, '-i', audioPath, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-shortest', outPath],
      { timeout: 60000 }
    );
  }
  return `/media/${outputFilename}`;
}

function hexToAssColor(hex: string, alpha0to255 = 0): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return '&H00FFFFFF';
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  const a = Math.max(0, Math.min(255, alpha0to255)).toString(16).padStart(2, '0').toUpperCase();
  return `&H${a}${b}${g}${r}`.toUpperCase();
}

function formatAssTime(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const cs = Math.floor((rem - whole) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export interface SubtitleStyleConfig {
  fontFamily?: string;
  fontsize?: number;
  color?: string;
  highlightColor?: string;
  outlineColor?: string;
  outlineWidth?: number;
  outlineEnabled?: boolean;
  shadow?: number;
  position?: 'bottom' | 'center' | 'top' | 'center-bottom';
  marginV?: number;
  bgBox?: boolean;
  bgColor?: string;
  animation?: string;
  bold?: boolean;
  posXPercent?: number; // 0..100
  posYPercent?: number; // 0..100
  scalePercent?: number; // 50..200
  colors?: Record<string, unknown>;
  typography?: Record<string, unknown>;
  raw?: Record<string, unknown>;
}

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export function buildSubtitleCuesFromText(text: string, totalDuration: number): SubtitleCue[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  // Split into sentence/phrase chunks <= 42 chars
  const rawLines = clean
    .split(/[\n。！？!?;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  for (const line of rawLines) {
    if (line.length <= 36) {
      chunks.push(line);
    } else {
      const words = line.split(/\s+/);
      if (words.length > 3) {
        let cur = '';
        for (const w of words) {
          if ((cur + ' ' + w).trim().length > 36) {
            if (cur) chunks.push(cur.trim());
            cur = w;
          } else {
            cur = (cur + ' ' + w).trim();
          }
        }
        if (cur) chunks.push(cur.trim());
      } else {
        for (let i = 0; i < line.length; i += 24) {
          chunks.push(line.slice(i, i + 24));
        }
      }
    }
  }
  if (chunks.length === 0) return [];
  const dur = Math.max(2, totalDuration || chunks.length * 2.5);
  const totalChars = chunks.reduce((acc, c) => acc + c.length, 0) || 1;
  let cursor = 0;
  return chunks.map((chunk) => {
    const segDur = Math.max(0.8, (chunk.length / totalChars) * dur);
    const cue = { start: cursor, end: Math.min(dur, cursor + segDur), text: chunk };
    cursor = cue.end;
    return cue;
  });
}

export function writeAssFile(
  outPath: string,
  cues: SubtitleCue[],
  width: number,
  height: number,
  style: SubtitleStyleConfig = {}
): void {
  const raw = style.raw || {};
  const colors = (style.colors || (raw.colors as Record<string, unknown>) || {}) as Record<string, unknown>;
  const typo = (style.typography || (raw.typography as Record<string, unknown>) || {}) as Record<string, unknown>;

  const font = String(style.fontFamily || typo.font_family || 'Microsoft YaHei');
  const scaleFactor = Math.max(0.4, Math.min(2.5, (style.scalePercent ?? 100) / 100));
  const fontsize = Math.round((style.fontsize || Math.round(width * 0.052)) * scaleFactor);
  const baseTextHex = String(style.color || colors.text || '#FFFFFF');
  const highTextHex = String(style.highlightColor || colors.highlight || '#FACC15');
  const primary = hexToAssColor(baseTextHex, 0);
  const secondary = hexToAssColor(highTextHex, 0);
  const outline = hexToAssColor(String(style.outlineColor || colors.outline || '#000000'), 0);
  const useBgBox = style.bgBox !== undefined ? style.bgBox : Boolean(colors.box_bg);
  const back = hexToAssColor(String(style.bgColor || colors.box_bg || '#000000'), useBgBox ? 80 : 180);
  const borderStyle = useBgBox ? 3 : 1;
  const outlineEnabled = style.outlineEnabled !== undefined ? style.outlineEnabled : true;
  const outlineW = outlineEnabled ? Number(style.outlineWidth ?? colors.outline_width_px ?? 3) : 0;
  const shadow = style.shadow ?? 2;
  const hasCustomPos = typeof style.posXPercent === 'number' && typeof style.posYPercent === 'number';
  const alignment = hasCustomPos ? 5 : style.position === 'top' ? 8 : style.position === 'center' ? 5 : 2;
  const marginV = style.marginV ?? (style.position === 'center-bottom' ? Math.round(height * 0.18) : Math.round(height * 0.08));
  const bold = style.bold === false || typo.bold === false ? 0 : -1;
  const cx = Math.round(((style.posXPercent ?? 50) / 100) * width);
  const cy = Math.round(((style.posYPercent ?? 68) / 100) * height);
  const animName = String(style.animation || '原片默认');
  const isStatic = animName === '静态无动效' || animName === '静态完整显示';

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${font},${fontsize},${primary},${secondary},${outline},${back},${bold},0,0,0,100,100,0,0,${borderStyle},${outlineW},${shadow},${alignment},40,40,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const lines = cues.map((c) => {
    const posPrefix = hasCustomPos
      ? animName === '丝滑上浮'
        ? `\\move(${cx},${cy + 26},${cx},${cy},0,180)`
        : `\\pos(${cx},${cy})`
      : '';
    const enterAnim = isStatic
      ? ''
      : animName === '呼吸脉动'
        ? `\\fad(160,100)\\t(0,500,\\fscx106\\fscy106)\\t(500,1000,\\fscx100\\fscy100)`
        : `\\fad(120,80)\\fscx88\\fscy88\\t(0,130,\\fscx106\\fscy106)\\t(130,220,\\fscx100\\fscy100)`;
    const prefix = posPrefix || enterAnim ? `{${posPrefix}${enterAnim}}` : '';

    const cleanText = c.text.replace(/\r?\n/g, ' ').trim();
    const words = cleanText.split(/\s+/).filter(Boolean);
    if (isStatic || words.length <= 1) {
      return `Dialogue: 0,${formatAssTime(c.start)},${formatAssTime(c.end)},Default,,0,0,0,,${prefix}${c.text.replace(/\r?\n/g, '\\N')}`;
    }

    const durMs = Math.max(300, Math.round((c.end - c.start) * 1000));
    const stepMs = Math.max(120, Math.floor(durMs / words.length));
    const animatedWords = words
      .map((w, idx) => {
        const t0 = idx * stepMs;
        const t1 = Math.min(durMs, t0 + stepMs);
        return `{\\1c${primary}\\t(${t0},${Math.min(durMs, t0 + 40)},\\1c${secondary}\\fscx112\\fscy112)\\t(${t1},${Math.min(durMs, t1 + 50)},\\1c${primary}\\fscx100\\fscy100)}${w}`;
      })
      .join(' ');
    return `Dialogue: 0,${formatAssTime(c.start)},${formatAssTime(c.end)},Default,,0,0,0,,${prefix}${animatedWords}`;
  });
  fs.writeFileSync(outPath, header + lines.join('\n') + '\n', 'utf8');
}

export interface OverlayMotionConfig {
  kind: 'none' | 'from-left' | 'from-right' | 'from-top' | 'from-bottom' | 'fade' | 'zoom' | 'drop-bounce' | 'path';
  durationSec?: number;
  delaySec?: number;
  points?: Array<{ dx: number; dy: number }>;
}

export interface FactoryEffectOverlay {
  filePath: string;
  opacity?: number; // 0..1
  x?: number; // px or 0..1 normalized
  y?: number;
  scale?: number; // 1 = full frame fit
  scaleRelativeToWidth?: boolean;
  startTime?: number;
  endTime?: number;
  motion?: OverlayMotionConfig;
}

export interface VideoAdjustConfig {
  temperature?: number;
  tint?: number;
  brightness?: number;
  contrast?: number;
  highlights?: number;
  shadows?: number;
  whites?: number;
  blacks?: number;
  vibrance?: number;
  saturation?: number;
}

export interface WatermarkConfig {
  text: string;
  position?: 'top-left' | 'top-center' | 'top-right' | 'center' | 'bottom-left' | 'bottom-center' | 'bottom-right';
  opacity?: number; // 0..1
  opacityPct?: number;
  fontSize?: number;
  scalePct?: number;
  color?: string;
  strokeEnabled?: boolean;
  strokeColor?: string;
  strokeWidth?: number;
  xPct?: number;
  yPct?: number;
}

export interface VideoLayoutConfig {
  x?: number; // 0..100 center %
  y?: number; // 0..100 center %
  wPct?: number; // 20..250 %
  hPct?: number; // 20..250 %
}

export interface VideoCropConfig {
  xPct?: number; // 0..100 horizontal crop center
  zoom?: number; // 1..2.5
}

export interface FactoryComposeOptions {
  videoPath?: string;
  imagePath?: string; // fallback if only image provided
  audioPath?: string;
  bgmPath?: string;
  bgmVolume?: number; // 0..1
  voiceVolume?: number; // 0..2
  subtitles?: SubtitleCue[];
  subtitleStyle?: SubtitleStyleConfig;
  subtitleOverlayCues?: Array<{ filePath: string; durationSec: number }>;
  overlayAboveSubtitle?: boolean;
  overlays?: FactoryEffectOverlay[];
  watermarkText?: string;
  watermark?: WatermarkConfig;
  videoAdjust?: VideoAdjustConfig;
  videoLayout?: VideoLayoutConfig;
  videoCrop?: VideoCropConfig;
  transparentWebm?: boolean;
  resolution?: '720p' | '1080p' | 'custom';
  aspectRatio?: '9:16' | '16:9' | '1:1';
  customWidth?: number;
  customHeight?: number;
  fps?: number;
  bitrate?: string;
  outputPath: string;
}

export async function composeFactoryVideo(opts: FactoryComposeOptions): Promise<{ outputPath: string; duration: number }> {
  const aspect = opts.aspectRatio || '9:16';
  const res = opts.resolution || '1080p';
  const audioProbe = opts.audioPath ? await probeMedia(opts.audioPath) : null;
  const videoProbe = opts.videoPath ? await probeMedia(opts.videoPath) : null;

  const toEven = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  let w = 1080;
  let h = 1920;
  if (res === 'custom' && opts.customWidth && opts.customHeight) {
    w = opts.customWidth;
    h = opts.customHeight;
  } else if (res === '720p') {
    if (aspect === '9:16') { w = 720; h = 1280; }
    else if (aspect === '1:1') { w = 720; h = 720; }
    else { w = 1280; h = 720; }
  } else {
    if (aspect === '9:16') {
      const srcW = videoProbe?.width || 1080;
      const srcH = videoProbe?.height || 1920;
      if (srcH >= srcW) {
        w = Math.min(2160, Math.max(1080, toEven(srcW)));
        h = toEven(Math.round((w * 16) / 9));
      } else {
        h = Math.min(3840, Math.max(1920, toEven(srcH)));
        w = toEven(Math.round((h * 9) / 16));
      }
    } else if (aspect === '1:1') {
      const base = Math.min(2160, Math.max(1080, toEven(Math.min(videoProbe?.width || 1080, videoProbe?.height || 1080))));
      w = base;
      h = base;
    } else {
      w = Math.min(3840, Math.max(1920, toEven(videoProbe?.width || 1920)));
      h = toEven(Math.round((w * 9) / 16));
    }
  }
  const fps = opts.fps || 30;
  const bitrate = opts.bitrate || (w >= 1920 ? '8000k' : '4000k');

  const targetDuration = Math.max(
    2,
    audioProbe?.duration && audioProbe.duration > 0 ? audioProbe.duration : videoProbe?.duration || 6
  );

  const args: string[] = ['-y'];
  let inputIdx = 0;

  // Input 0: base video, looped image, or transparent canvas for WebM
  if (opts.transparentWebm) {
    args.push('-f', 'lavfi', '-i', `color=c=black@0.0:s=${w}x${h}:r=${fps}:d=${targetDuration},format=yuva420p`);
  } else if (opts.videoPath) {
    // Loop video if shorter than audio
    args.push('-stream_loop', '-1', '-i', opts.videoPath);
  } else if (opts.imagePath) {
    args.push('-loop', '1', '-i', opts.imagePath);
  } else {
    throw new Error('合成失败：缺少视频或图片基础画面');
  }
  const baseVideoIdx = inputIdx++;

  // Input 1..N: overlays
  const overlayInputs: Array<{ idx: number; overlay: FactoryEffectOverlay }> = [];
  for (const ov of opts.overlays || []) {
    if (ov.filePath && fs.existsSync(ov.filePath)) {
      const ext = path.extname(ov.filePath).toLowerCase();
      if (ext === '.webm') {
        // libvpx-vp9 is required to preserve VP9 alpha channel (yuva420p) on .webm overlays
        args.push('-c:v', 'libvpx-vp9', '-stream_loop', '-1', '-i', ov.filePath);
      } else if (['.mp4', '.mov'].includes(ext)) {
        args.push('-stream_loop', '-1', '-i', ov.filePath);
      } else {
        args.push('-loop', '1', '-i', ov.filePath);
      }
      overlayInputs.push({ idx: inputIdx++, overlay: ov });
    }
  }

  // Audio inputs
  let voiceIdx: number | null = null;
  if (opts.audioPath && fs.existsSync(opts.audioPath)) {
    args.push('-i', opts.audioPath);
    voiceIdx = inputIdx++;
  }
  let bgmIdx: number | null = null;
  if (opts.bgmPath && fs.existsSync(opts.bgmPath)) {
    args.push('-stream_loop', '-1', '-i', opts.bgmPath);
    bgmIdx = inputIdx++;
  }

  let subConcatIdx: number | null = null;
  let subConcatTmpPath: string | null = null;
  if (opts.subtitleOverlayCues && opts.subtitleOverlayCues.length > 0) {
    subConcatTmpPath = path.join(MEDIA_DIR, `.tmp-subconcat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.txt`);
    const lines: string[] = [];
    for (const cue of opts.subtitleOverlayCues) {
      const safePath = cue.filePath.replace(/\\/g, '/').replace(/'/g, "'\\''");
      lines.push(`file '${safePath}'`);
      lines.push(`duration ${Math.max(0.1, cue.durationSec).toFixed(3)}`);
    }
    const lastSafe = opts.subtitleOverlayCues[opts.subtitleOverlayCues.length - 1].filePath.replace(/\\/g, '/').replace(/'/g, "'\\''");
    lines.push(`file '${lastSafe}'`);
    fs.writeFileSync(subConcatTmpPath, lines.join('\n') + '\n', 'utf8');
    args.push('-f', 'concat', '-safe', '0', '-i', subConcatTmpPath);
    subConcatIdx = inputIdx++;
  }

  // Build filter_complex
  const filters: string[] = [];
  const vLabel = `[${baseVideoIdx}:v]`;
  if (opts.transparentWebm) {
    filters.push(`${vLabel}format=yuva420p[vbase]`);
  } else {
    const adjParts: string[] = [];
    const va = opts.videoAdjust;
    if (va) {
      const br = Math.max(-0.5, Math.min(0.5, ((va.brightness || 0) * 0.25 + (va.shadows || 0) * 0.08 + (va.blacks || 0) * 0.06) / 100));
      const ct = Math.max(0.2, Math.min(2.5, 1 + ((va.contrast || 0) * 0.65) / 100));
      const sat = Math.max(0, Math.min(2.8, 1 + ((va.saturation || 0) * 0.8 + (va.vibrance || 0) * 0.45) / 100));
      const gamma = Math.max(0.4, Math.min(2.2, 1 + ((va.highlights || 0) * 0.2 + (va.whites || 0) * 0.15) / 100));
      if (Math.abs(br) > 0.005 || Math.abs(ct - 1) > 0.01 || Math.abs(sat - 1) > 0.01 || Math.abs(gamma - 1) > 0.01) {
        adjParts.push(`eq=brightness=${br.toFixed(3)}:contrast=${ct.toFixed(3)}:saturation=${sat.toFixed(3)}:gamma=${gamma.toFixed(3)}`);
      }
      const temp = (va.temperature || 0) / 100;
      const tint = (va.tint || 0) / 100;
      if (Math.abs(temp) > 0.01 || Math.abs(tint) > 0.01) {
        const rs = Math.max(-0.5, Math.min(0.5, temp * 0.22 + tint * 0.06));
        const gs = Math.max(-0.5, Math.min(0.5, -tint * 0.18));
        const bs = Math.max(-0.5, Math.min(0.5, -temp * 0.22 + tint * 0.06));
        adjParts.push(`colorbalance=rs=${rs.toFixed(3)}:gs=${gs.toFixed(3)}:bs=${bs.toFixed(3)}`);
      }
    }
    const adjChain = adjParts.length ? `,${adjParts.join(',')}` : '';
    const vc = opts.videoCrop;
    const vl = opts.videoLayout;
    const cropFilter =
      vc && (vc.xPct !== undefined || vc.zoom !== undefined)
        ? (() => {
            const z = Math.max(1, Math.min(2.5, vc.zoom ?? 1));
            const xp = Math.max(0, Math.min(100, vc.xPct ?? 50)) / 100;
            const cw = `min(iw\\,ih*${(w / h / z).toFixed(4)})`;
            const ch = `ih/${z.toFixed(4)}`;
            return `crop=${cw}:${ch}:(iw-${cw})*${xp.toFixed(4)}:(ih-${ch})/2,scale=${w}:${h}:flags=lanczos,setsar=1,fps=${fps}`;
          })()
        : `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1,fps=${fps}`;

    if (vl && (vl.wPct !== 100 || vl.hPct !== 100 || vl.x !== 50 || vl.y !== 50)) {
      const vw = Math.max(64, Math.round(w * ((vl.wPct ?? 100) / 100)));
      const vh = Math.max(64, Math.round(h * ((vl.hPct ?? 100) / 100)));
      const vx = Math.round(((vl.x ?? 50) / 100) * w - vw / 2);
      const vy = Math.round(((vl.y ?? 50) / 100) * h - vh / 2);
      filters.push(`color=c=black:s=${w}x${h}:r=${fps}[vbg]`);
      filters.push(`${vLabel}${cropFilter}${adjChain},scale=${vw}:${vh}:flags=lanczos,format=rgba[vscaled]`);
      filters.push(`[vbg][vscaled]overlay=x=${vx}:y=${vy}:shortest=1,format=rgba[vbase]`);
    } else {
      filters.push(`${vLabel}${cropFilter}${adjChain},format=rgba[vbase]`);
    }
  }
  let curV = '[vbase]';

  let assTmpPath: string | null = null;
  const applyOverlays = () => {
    for (let i = 0; i < overlayInputs.length; i++) {
      const { idx, overlay } = overlayInputs[i];
      const ovW = Math.round(w * (overlay.scale ?? 1));
      const ovH = Math.round((overlay.scaleRelativeToWidth ? w : h) * (overlay.scale ?? 1));
      const alpha = Math.max(0.05, Math.min(1, overlay.opacity ?? 0.9));
      const ovTag = `[ov${i}]`;
      const nextV = `[vov${i}]`;
      filters.push(`[${idx}:v]scale=${ovW}:${ovH}:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,colorchannelmixer=aa=${alpha}${ovTag}`);
      const baseX =
        overlay.x !== undefined
          ? overlay.x > 0 && overlay.x < 1
            ? `W*${overlay.x.toFixed(4)}-w/2`
            : String(overlay.x)
          : '(W-w)/2';
      const baseY =
        overlay.y !== undefined
          ? overlay.y > 0 && overlay.y < 1
            ? `H*${overlay.y.toFixed(4)}-h/2`
            : String(overlay.y)
          : '(H-h)/2';

      let xExpr = baseX;
      let yExpr = baseY;
      let enableClause =
        overlay.startTime !== undefined && overlay.endTime !== undefined
          ? `:enable='between(t,${overlay.startTime},${overlay.endTime})'`
          : '';

      const m = overlay.motion;
      if (m && m.kind !== 'none') {
        const dur = Math.max(0.2, Math.min(5, m.durationSec ?? 0.8));
        const delay = Math.max(0, Math.min(30, m.delaySec ?? 0));
        const pExpr = `min(1,max(0,(t-${delay.toFixed(2)})/${dur.toFixed(2)}))`;
        const easeOut = `(1-pow(1-${pExpr},3))`;
        if (delay > 0 && !enableClause) {
          enableClause = `:enable='gte(t,${delay.toFixed(2)})'`;
        }
        if (m.kind === 'from-left') {
          xExpr = `(${baseX})+(-W)*(1-${easeOut})`;
        } else if (m.kind === 'from-right') {
          xExpr = `(${baseX})+(W)*(1-${easeOut})`;
        } else if (m.kind === 'from-top') {
          yExpr = `(${baseY})+(-H)*(1-${easeOut})`;
        } else if (m.kind === 'from-bottom' || m.kind === 'drop-bounce') {
          const dir = m.kind === 'drop-bounce' ? '-H' : 'H';
          yExpr = `(${baseY})+(${dir})*(1-${easeOut})`;
        } else if (m.kind === 'path' && m.points && m.points.length >= 2) {
          const startPt = m.points[0];
          const midPt = m.points[Math.floor(m.points.length / 2)];
          const dx0 = ((startPt.dx || 0) / 100) * w;
          const dy0 = ((startPt.dy || 0) / 100) * h;
          const dxM = ((midPt.dx || 0) / 100) * w;
          const dyM = ((midPt.dy || 0) / 100) * h;
          xExpr = `(${baseX})+if(lt(${pExpr},0.5),(${dx0.toFixed(1)})*(1-${pExpr}*2)+(${dxM.toFixed(1)})*(${pExpr}*2),(${dxM.toFixed(1)})*(1-(${pExpr}-0.5)*2))`;
          yExpr = `(${baseY})+if(lt(${pExpr},0.5),(${dy0.toFixed(1)})*(1-${pExpr}*2)+(${dyM.toFixed(1)})*(${pExpr}*2),(${dyM.toFixed(1)})*(1-(${pExpr}-0.5)*2))`;
        }
      }

      filters.push(`${curV}${ovTag}overlay=x='${xExpr}':y='${yExpr}':shortest=1${enableClause}${nextV}`);
      curV = nextV;
    }
  };
  const applySubtitles = () => {
    if (subConcatIdx !== null) {
      filters.push(`[${subConcatIdx}:v]scale=${w}:${h}:flags=lanczos,format=rgba[subov]`);
      filters.push(`${curV}[subov]overlay=0:0:shortest=1[vsub]`);
      curV = '[vsub]';
    } else if (opts.subtitles && opts.subtitles.length > 0) {
      assTmpPath = path.join(MEDIA_DIR, `.tmp-sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.ass`);
      writeAssFile(assTmpPath, opts.subtitles, w, h, opts.subtitleStyle);
      const escapedAss = assTmpPath.replace(/\\/g, '/').replace(/:/g, '\\:');
      const nextV = '[vsub]';
      filters.push(`${curV}ass='${escapedAss}'${nextV}`);
      curV = nextV;
    }
  };

  if (opts.overlayAboveSubtitle) {
    applySubtitles();
    applyOverlays();
  } else {
    applyOverlays();
    applySubtitles();
  }

  const wmText = opts.watermark?.text || opts.watermarkText || '';
  if (wmText.trim()) {
    const safeWm = wmText.trim().replace(/[:'\\;=\[\],%]/g, '').slice(0, 64);
    if (safeWm) {
      const nextV = '[vwm]';
      const wm = opts.watermark;
      const op = Math.max(0.1, Math.min(1, wm?.opacityPct !== undefined ? wm.opacityPct / 100 : (wm?.opacity ?? 0.65)));
      const fSize = Math.round(
        wm?.scalePct !== undefined
          ? (w * 0.032) * (wm.scalePct / 100)
          : wm?.fontSize
            ? wm.fontSize * (w / 360)
            : w * 0.028
      );
      const wmColor = (wm?.color || 'white').replace(/[^#a-zA-Z0-9]/g, '');
      const borderClause =
        wm?.strokeEnabled && (wm.strokeWidth ?? 0) > 0
          ? `:borderw=${Math.round((wm.strokeWidth ?? 2) * (w / 360))}:bordercolor=${(wm.strokeColor || '#000000').replace(/[^#a-zA-Z0-9]/g, '')}`
          : '';
      let xExpr = 'w-tw-28';
      let yExpr = '28';
      if (wm?.xPct !== undefined && wm?.yPct !== undefined) {
        xExpr = `(W-tw)*${(wm.xPct / 100).toFixed(3)}`;
        yExpr = `(H-th)*${(wm.yPct / 100).toFixed(3)}`;
      } else {
        const pos = wm?.position || 'top-right';
        const posMap: Record<string, { x: string; y: string }> = {
          'top-left': { x: '28', y: '28' },
          'top-center': { x: '(w-tw)/2', y: '28' },
          'top-right': { x: 'w-tw-28', y: '28' },
          center: { x: '(w-tw)/2', y: '(h-th)/2' },
          'bottom-left': { x: '28', y: 'h-th-36' },
          'bottom-center': { x: '(w-tw)/2', y: 'h-th-36' },
          'bottom-right': { x: 'w-tw-28', y: 'h-th-36' },
        };
        const xy = posMap[pos] || posMap['top-right'];
        xExpr = xy.x;
        yExpr = xy.y;
      }
      filters.push(`${curV}drawtext=text='${safeWm}':x=${xExpr}:y=${yExpr}:fontsize=${fSize}:fontcolor=${wmColor}@${op.toFixed(2)}${borderClause}${nextV}`);
      curV = nextV;
    }
  }

  filters.push(`${curV}format=${opts.transparentWebm ? 'yuva420p' : 'yuv420p'}[vout]`);

  // Audio mixing
  let audioMap = '';
  if (!opts.transparentWebm) {
    if (voiceIdx !== null && bgmIdx !== null) {
      const vVol = opts.voiceVolume ?? 1.0;
      const bVol = opts.bgmVolume ?? 0.2;
      filters.push(`[${voiceIdx}:a]volume=${vVol}[va]`);
      filters.push(`[${bgmIdx}:a]volume=${bVol}[ba]`);
      filters.push(`[va][ba]amix=inputs=2:duration=first:dropout_transition=2[aout]`);
      audioMap = '[aout]';
    } else if (voiceIdx !== null) {
      const vVol = opts.voiceVolume ?? 1.0;
      filters.push(`[${voiceIdx}:a]volume=${vVol}[aout]`);
      audioMap = '[aout]';
    } else if (bgmIdx !== null) {
      const bVol = opts.bgmVolume ?? 0.35;
      filters.push(`[${bgmIdx}:a]volume=${bVol}[aout]`);
      audioMap = '[aout]';
    } else if (videoProbe?.hasAudio) {
      audioMap = `${baseVideoIdx}:a`;
    }
  }

  args.push('-filter_complex', filters.join(';'));
  args.push('-map', '[vout]');

  if (opts.transparentWebm) {
    args.push(
      '-an',
      '-t', String(targetDuration),
      '-c:v', 'libvpx-vp9',
      '-pix_fmt', 'yuva420p',
      '-auto-alt-ref', '0',
      '-b:v', '2M',
      opts.outputPath
    );
  } else {
    if (audioMap) {
      args.push('-map', audioMap);
    } else {
      args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100', '-map', `${inputIdx}:a`);
    }

    const is4k = Math.max(w, h) >= 2160;
    const videoQualityArgs = opts.bitrate
      ? ['-b:v', opts.bitrate]
      : ['-crf', '18', '-maxrate', is4k ? '24M' : '16M', '-bufsize', is4k ? '48M' : '32M'];

    args.push(
      '-t', String(targetDuration),
      '-threads', '0',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-pix_fmt', 'yuv420p',
      ...videoQualityArgs,
      '-c:a', 'aac',
      '-b:a', '192k',
      '-movflags', '+faststart',
      opts.outputPath
    );
  }

  try {
    await execFileAsync(FFMPEG_BIN, args, { timeout: 600000, maxBuffer: 20 * 1024 * 1024 });
    return { outputPath: opts.outputPath, duration: targetDuration };
  } finally {
    if (assTmpPath && fs.existsSync(assTmpPath)) {
      try {
        fs.unlinkSync(assTmpPath);
      } catch {
        // ignore
      }
    }
    if (subConcatTmpPath && fs.existsSync(subConcatTmpPath)) {
      try {
        fs.unlinkSync(subConcatTmpPath);
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Detects spoken (non-silent) intervals in an audio file using FFmpeg silencedetect,
 * allowing subtitle lines to align accurately to real voice timing instead of flat character ratios.
 */
export async function detectAudioSpeechSegments(
  audioPath: string,
  totalDuration: number
): Promise<Array<{ startSec: number; endSec: number }>> {
  const dur = Math.max(1, totalDuration || 6);
  try {
    const { stderr } = await execFileAsync(
      FFMPEG_BIN,
      ['-i', audioPath, '-af', 'silencedetect=noise=-32dB:d=0.22', '-f', 'null', '-'],
      { timeout: 30000, maxBuffer: 4 * 1024 * 1024 }
    );
    const silences: Array<{ start: number; end: number }> = [];
    let curStart: number | null = null;
    for (const line of (stderr || '').split(/\r?\n/)) {
      const mStart = line.match(/silence_start:\s*([0-9.]+)/);
      if (mStart) curStart = Number(mStart[1]);
      const mEnd = line.match(/silence_end:\s*([0-9.]+)/);
      if (mEnd) {
        const end = Number(mEnd[1]);
        silences.push({ start: curStart ?? 0, end });
        curStart = null;
      }
    }
    if (curStart !== null && curStart < dur) {
      silences.push({ start: curStart, end: dur });
    }
    const speech: Array<{ startSec: number; endSec: number }> = [];
    let cursor = 0;
    for (const s of silences) {
      if (s.start > cursor + 0.12) {
        speech.push({ startSec: cursor, endSec: Math.min(dur, s.start) });
      }
      cursor = Math.max(cursor, s.end);
    }
    if (dur > cursor + 0.12) {
      speech.push({ startSec: cursor, endSec: dur });
    }
    return speech.length > 0 ? speech : [{ startSec: 0, endSec: dur }];
  } catch {
    return [{ startSec: 0, endSec: dur }];
  }
}
