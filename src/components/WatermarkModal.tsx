import { X } from 'lucide-react';

export interface WatermarkSettings {
  text: string;
  fontFamily: string;
  scalePct: number;
  opacityPct: number;
  color: string;
  strokeEnabled: boolean;
  strokeColor: string;
  strokeWidth: number;
  xPct: number;
  yPct: number;
}

export const DEFAULT_WATERMARK: WatermarkSettings = {
  text: '',
  fontFamily: 'Microsoft YaHei, sans-serif',
  scalePct: 100,
  opacityPct: 100,
  color: '#FFFFFF',
  strokeEnabled: true,
  strokeColor: '#000000',
  strokeWidth: 3,
  xPct: 50,
  yPct: 11,
};

const SWATCHES = ['#FFFFFF', '#FEF08A', '#FACC15', '#FB923C', '#F43F5E', '#38BDF8', '#4ADE80', '#18181B'];

const PRESET_POS: Array<{ label: string; xPct: number; yPct: number }> = [
  { label: '左上', xPct: 18, yPct: 11 },
  { label: '顶部中间', xPct: 50, yPct: 11 },
  { label: '右上', xPct: 82, yPct: 11 },
  { label: '左下', xPct: 18, yPct: 88 },
  { label: '底部中间', xPct: 50, yPct: 88 },
  { label: '右下', xPct: 82, yPct: 88 },
];

export function WatermarkModal({
  value,
  onChange,
  onClose,
}: {
  value: WatermarkSettings;
  onChange: (next: WatermarkSettings) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-4xl rounded-2xl border border-zinc-700 bg-zinc-900 p-5 text-xs text-zinc-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <span className="text-sm font-bold">水印</span>
            <span className="ml-2 text-[11px] text-zinc-400">AI 视频/声音标注，全部版共用，导出 MP4 一起带上</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800 px-3 py-1 text-xs hover:bg-zinc-700"
          >
            <X className="h-3.5 w-3.5" /> 关
          </button>
        </div>

        <div className="mb-4 flex gap-2">
          <input
            value={value.text}
            onChange={(e) => onChange({ ...value, text: e.target.value })}
            placeholder="输入水印文字，如：AI 生成 / Ginawa ng AI"
            className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100"
          />
          <button
            type="button"
            onClick={() => onChange({ ...value, text: '' })}
            className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs hover:bg-zinc-700"
          >
            清空
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-12">
          {/* Left 9:16 Sample Preview */}
          <div className="md:col-span-3 flex flex-col items-center gap-2">
            <div className="relative aspect-[9/16] w-full max-w-[160px] overflow-hidden rounded-xl border border-zinc-700 bg-gradient-to-b from-slate-700 via-amber-800/40 to-amber-950">
              <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[9px] text-zinc-300">示例</span>
              {value.text.trim() && (
                <div
                  style={{
                    left: `${value.xPct}%`,
                    top: `${value.yPct}%`,
                    transform: `translate(-${value.xPct}%, -${value.yPct}%)`,
                    fontFamily: value.fontFamily,
                    fontSize: `${Math.round(11 * (value.scalePct / 100))}px`,
                    opacity: value.opacityPct / 100,
                    color: value.color,
                    textShadow: value.strokeEnabled
                      ? `0 0 ${value.strokeWidth}px ${value.strokeColor}, 1px 1px 0 ${value.strokeColor}, -1px -1px 0 ${value.strokeColor}`
                      : undefined,
                  }}
                  className="pointer-events-none absolute whitespace-nowrap font-bold"
                >
                  {value.text}
                </div>
              )}
            </div>
            {!value.text.trim() && (
              <p className="text-center text-[10px] text-amber-400">还没输入文字：先在上面输入，预览框才会显示</p>
            )}
          </div>

          {/* Middle Font, Size, Opacity, Color & Stroke */}
          <div className="md:col-span-5 space-y-3">
            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-400">字体</span>
              <select
                value={value.fontFamily}
                onChange={(e) => onChange({ ...value, fontFamily: e.target.value })}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs"
              >
                <option value="Microsoft YaHei, sans-serif">粗黑体</option>
                <option value="Arial, sans-serif">Arial 现代无衬线</option>
                <option value="Georgia, serif">Georgia 衬线体</option>
                <option value="Impact, sans-serif">Impact 粗标题</option>
              </select>
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">文字大小</span>
                <span className="font-mono text-amber-400">{value.scalePct}%</span>
              </div>
              <input
                type="range"
                min={50}
                max={200}
                value={value.scalePct}
                onChange={(e) => onChange({ ...value, scalePct: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">透明度</span>
                <span className="font-mono text-amber-400">{value.opacityPct}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={value.opacityPct}
                onChange={(e) => onChange({ ...value, opacityPct: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">文字颜色</span>
                <span className="font-mono text-zinc-400">{value.color}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onChange({ ...value, color: c })}
                    style={{ backgroundColor: c }}
                    className={`h-6 w-6 rounded-full border-2 ${value.color.toUpperCase() === c ? 'border-amber-400 scale-110' : 'border-zinc-700'}`}
                  />
                ))}
                <input
                  type="color"
                  value={value.color}
                  onChange={(e) => onChange({ ...value, color: e.target.value })}
                  className="h-6 w-6 cursor-pointer rounded-full border border-zinc-700 bg-zinc-950"
                />
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onChange({ ...value, strokeEnabled: !value.strokeEnabled })}
                  className={`rounded-full px-3 py-1 text-[11px] font-medium ${
                    value.strokeEnabled ? 'bg-amber-600 text-white' : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {value.strokeEnabled ? '描边开' : '描边关'}
                </button>
                <span className="font-mono text-[11px] text-zinc-400">{value.strokeColor} · {value.strokeWidth}px</span>
              </div>
              {value.strokeEnabled && (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onChange({ ...value, strokeColor: c })}
                        style={{ backgroundColor: c }}
                        className={`h-5 w-5 rounded-full border-2 ${value.strokeColor.toUpperCase() === c ? 'border-amber-400' : 'border-zinc-700'}`}
                      />
                    ))}
                    <input
                      type="color"
                      value={value.strokeColor}
                      onChange={(e) => onChange({ ...value, strokeColor: e.target.value })}
                      className="h-5 w-5 cursor-pointer rounded-full border border-zinc-700 bg-zinc-950"
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={8}
                    value={value.strokeWidth}
                    onChange={(e) => onChange({ ...value, strokeWidth: Number(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </>
              )}
            </div>
          </div>

          {/* Right Position Sliders + 6 Presets */}
          <div className="md:col-span-4 space-y-3">
            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">左右位置</span>
                <span className="font-mono text-amber-400">{value.xPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={value.xPct}
                onChange={(e) => onChange({ ...value, xPct: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">上下位置</span>
                <span className="font-mono text-amber-400">{value.yPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={value.yPct}
                onChange={(e) => onChange({ ...value, yPct: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {PRESET_POS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onChange({ ...value, xPct: p.xPct, yPct: p.yPct })}
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] hover:border-amber-500 hover:text-amber-300"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
