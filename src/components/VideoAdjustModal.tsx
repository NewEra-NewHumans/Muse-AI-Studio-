import { Sparkles, X } from 'lucide-react';
import {
  BRIGHTEN_VIDEO_ADJUST,
  DEFAULT_VIDEO_ADJUST,
  VIDEO_ADJUST_SLIDERS,
  type VideoAdjust,
} from '../utils/videoAdjust';

const HINTS: Record<keyof VideoAdjust, string> = {
  brightness: '整体明暗',
  shadows: '暗部，暗视频先拉',
  contrast: '明暗差距',
  saturation: '颜色鲜艳程度',
  temperature: '冷蓝 ↔ 暖橙',
  tint: '偏绿 ↔ 偏品红',
  highlights: '只动亮部',
  whites: '最亮处',
  blacks: '最暗处',
  vibrance: '只补淡色',
};

const ORDER: Array<keyof VideoAdjust> = [
  'brightness',
  'shadows',
  'contrast',
  'saturation',
  'temperature',
  'tint',
  'highlights',
  'whites',
  'blacks',
  'vibrance',
];

export function VideoAdjustModal({
  editionName,
  videoName,
  value,
  onChange,
  onApplyAll,
  onClose,
}: {
  editionName: string;
  videoName?: string;
  value: VideoAdjust;
  onChange: (next: VideoAdjust) => void;
  onApplyAll: () => void;
  onClose: () => void;
}) {
  return (
    <div className="pointer-events-none fixed inset-y-0 left-[355px] right-0 z-50 flex items-center justify-center bg-black/35 p-4 xl:left-[390px]">
      <div className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-zinc-700 bg-zinc-900 p-5 text-xs text-zinc-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="truncate font-semibold text-sm">
            ☀ 调节视频 <span className="text-zinc-400 text-xs">{editionName} · {videoName || '当前视频'}</span>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onChange({ ...BRIGHTEN_VIDEO_ADJUST })}
          className="mb-4 flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2 text-xs font-semibold text-white hover:bg-amber-500"
        >
          <Sparkles className="h-3.5 w-3.5" /> 一键提亮（视频暗先点这个）
        </button>

        <div className="grid gap-3 sm:grid-cols-2">
          {ORDER.map((k) => {
            const meta = VIDEO_ADJUST_SLIDERS.find((s) => s.key === k)!;
            const val = value[k] ?? 0;
            return (
              <div key={k} className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
                <div className="mb-1 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-zinc-200">{meta.label}</span>
                    <span className="ml-1.5 text-[10px] text-zinc-500">{HINTS[k]}</span>
                  </div>
                  <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-amber-400">
                    {val}
                  </span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={val}
                  onDoubleClick={() => onChange({ ...value, [k]: 0 })}
                  onChange={(e) => onChange({ ...value, [k]: Number(e.target.value) })}
                  className="w-full accent-amber-500"
                />
              </div>
            );
          })}
        </div>

        <p className="mt-3 text-[11px] text-zinc-400">
          拖滑杆实时看左侧预览；双击滑杆可恢复单项为 0。只动背景视频，字幕和元素不变。
        </p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_VIDEO_ADJUST })}
            className="rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs hover:bg-zinc-800"
          >
            重置
          </button>
          <button
            type="button"
            onClick={onApplyAll}
            className="rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs hover:bg-zinc-800"
          >
            应用到全部版
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-amber-600 px-6 py-2 text-xs font-semibold text-white hover:bg-amber-500"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
