export type LayerMotionKind =
  | 'none'
  | 'from-left'
  | 'from-right'
  | 'from-top'
  | 'from-bottom'
  | 'fade'
  | 'zoom'
  | 'drop-bounce'
  | 'path';

export interface LayerMotion {
  kind: LayerMotionKind;
  durationSec: number;
  delaySec: number;
  points?: Array<{ dx: number; dy: number }>;
}

export const MOTION_OPTIONS: Array<{ kind: LayerMotionKind; label: string }> = [
  { kind: 'none', label: '无动画' },
  { kind: 'from-left', label: '从左往右飞入' },
  { kind: 'from-right', label: '从右往左飞入' },
  { kind: 'from-top', label: '从天而降' },
  { kind: 'from-bottom', label: '从下往上飞入' },
  { kind: 'fade', label: '淡入出现' },
  { kind: 'zoom', label: '放大出现' },
  { kind: 'drop-bounce', label: '弹跳落下' },
  { kind: 'path', label: '自定义路径 (Shift+拖动)' },
];

export const DEFAULT_MOTION: LayerMotion = {
  kind: 'none',
  durationSec: 0.8,
  delaySec: 0,
};

const easeOutCubic = (p: number) => 1 - Math.pow(1 - p, 3);
const easeOutBack = (p: number) => {
  const c = 1.70158;
  const q = p - 1;
  return 1 + (c + 1) * q * q * q + c * q * q;
};
const easeOutBounce = (p: number) => {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (p < 1 / d1) return n1 * p * p;
  if (p < 2 / d1) return n1 * (p -= 1.5 / d1) * p + 0.75;
  if (p < 2.5 / d1) return n1 * (p -= 2.25 / d1) * p + 0.9375;
  return n1 * (p -= 2.625 / d1) * p + 0.984375;
};

export interface MotionState {
  dxPct: number;
  dyPct: number;
  scaleMul: number;
  opacity: number;
}

export const MOTION_REST: MotionState = {
  dxPct: 0,
  dyPct: 0,
  scaleMul: 1,
  opacity: 1,
};

export function motionAt(
  motion: LayerMotion | null | undefined,
  timeSec: number,
  layout: { x: number; y: number },
  widthPct = 28,
  heightPct = 28
): MotionState {
  if (!motion || motion.kind === 'none') return MOTION_REST;
  const dur = Math.max(0.1, motion.durationSec || 0.8);
  const delay = Math.max(0, motion.delaySec || 0);
  const p = (timeSec - delay) / dur;
  if (p <= 0) return { dxPct: 0, dyPct: 0, scaleMul: 1, opacity: 0 };
  if (p >= 1) return MOTION_REST;

  switch (motion.kind) {
    case 'from-left': {
      const start = -(layout.x + widthPct / 2 + 4);
      return { ...MOTION_REST, dxPct: start * (1 - easeOutCubic(p)) };
    }
    case 'from-right': {
      const start = 100 - layout.x + widthPct / 2 + 4;
      return { ...MOTION_REST, dxPct: start * (1 - easeOutCubic(p)) };
    }
    case 'from-top': {
      const start = -(layout.y + heightPct / 2 + 4);
      return { ...MOTION_REST, dyPct: start * (1 - easeOutCubic(p)) };
    }
    case 'from-bottom': {
      const start = 100 - layout.y + heightPct / 2 + 4;
      return { ...MOTION_REST, dyPct: start * (1 - easeOutCubic(p)) };
    }
    case 'fade':
      return { ...MOTION_REST, opacity: easeOutCubic(p) };
    case 'zoom':
      return { ...MOTION_REST, scaleMul: 0.2 + 0.8 * easeOutBack(p), opacity: Math.min(1, p * 2.5) };
    case 'drop-bounce': {
      const start = -(layout.y + heightPct / 2 + 4);
      return { ...MOTION_REST, dyPct: start * (1 - easeOutBounce(p)) };
    }
    case 'path': {
      const pts = motion.points;
      if (!pts || pts.length < 2) return MOTION_REST;
      const idxF = p * (pts.length - 1);
      const i0 = Math.min(pts.length - 2, Math.floor(idxF));
      const t = idxF - i0;
      const a = pts[i0];
      const b = pts[i0 + 1];
      return {
        ...MOTION_REST,
        dxPct: a.dx + (b.dx - a.dx) * t,
        dyPct: a.dy + (b.dy - a.dy) * t,
        opacity: Math.min(1, p * 4),
      };
    }
    default:
      return MOTION_REST;
  }
}
