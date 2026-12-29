export interface VideoAdjust {
  temperature: number;
  tint: number;
  brightness: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  vibrance: number;
  saturation: number;
}

export const DEFAULT_VIDEO_ADJUST: VideoAdjust = {
  temperature: 0,
  tint: 0,
  brightness: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  vibrance: 0,
  saturation: 0,
};

export const BRIGHTEN_VIDEO_ADJUST: VideoAdjust = {
  ...DEFAULT_VIDEO_ADJUST,
  brightness: 35,
  shadows: 45,
  contrast: 10,
  saturation: 10,
};

export const VIDEO_ADJUST_SLIDERS: Array<{ key: keyof VideoAdjust; label: string }> = [
  { key: 'temperature', label: '色温' },
  { key: 'tint', label: '色调' },
  { key: 'brightness', label: '亮度' },
  { key: 'contrast', label: '对比度' },
  { key: 'highlights', label: '高光' },
  { key: 'shadows', label: '阴影' },
  { key: 'whites', label: '白色' },
  { key: 'blacks', label: '黑色' },
  { key: 'vibrance', label: '自然饱和度' },
  { key: 'saturation', label: '饱和度' },
];

export function videoAdjustHasChanges(adj?: Partial<VideoAdjust> | null): boolean {
  if (!adj) return false;
  return VIDEO_ADJUST_SLIDERS.some((s) => Math.round(adj[s.key] ?? 0) !== 0);
}

export function videoAdjustToCssFilter(adj?: Partial<VideoAdjust> | null): string {
  if (!adj || !videoAdjustHasChanges(adj)) return '';
  const br = 1 + ((adj.brightness || 0) * 0.45 + (adj.shadows || 0) * 0.15 + (adj.whites || 0) * 0.12 - (adj.blacks || 0) * 0.1) / 100;
  const ct = 1 + ((adj.contrast || 0) * 0.65 + (adj.highlights || 0) * 0.15) / 100;
  const sat = 1 + ((adj.saturation || 0) * 0.8 + (adj.vibrance || 0) * 0.45) / 100;
  const hue = ((adj.tint || 0) * 0.25 + (adj.temperature || 0) * -0.15);
  const sepia = adj.temperature && adj.temperature > 0 ? Math.min(0.45, (adj.temperature / 100) * 0.35) : 0;
  const parts = [
    `brightness(${Math.max(0.2, br).toFixed(3)})`,
    `contrast(${Math.max(0.2, ct).toFixed(3)})`,
    `saturate(${Math.max(0, sat).toFixed(3)})`,
  ];
  if (Math.abs(hue) > 0.5) parts.push(`hue-rotate(${hue.toFixed(1)}deg)`);
  if (sepia > 0.01) parts.push(`sepia(${sepia.toFixed(3)})`);
  return parts.join(' ');
}
