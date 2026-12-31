import { Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '../api';
import { useMuseStore } from '../store/useMuseStore';

export type CustomAssetCategory = 'subtitle' | 'scroll' | 'animation' | 'particle' | 'border';

const CAT_LABELS: Array<{ id: CustomAssetCategory; label: string }> = [
  { id: 'subtitle', label: '动态字幕' },
  { id: 'scroll', label: '滚动字幕' },
  { id: 'animation', label: '动画元素' },
  { id: 'particle', label: '粒子特效' },
  { id: 'border', label: '动态边框' },
];

export function CustomAssetModal({
  defaultCategory = 'animation',
  onUploaded,
  onClose,
}: {
  defaultCategory?: CustomAssetCategory;
  onUploaded: (cat: CustomAssetCategory) => void;
  onClose: () => void;
}) {
  const { showToast } = useMuseStore();
  const [cat, setCat] = useState<CustomAssetCategory>(defaultCategory);
  const [customName, setCustomName] = useState('');
  const [files, setFiles] = useState<FileList | null>(null);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async () => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const res = await api.uploadAssets(files, `custom-${cat}`, 'custom-studio');
      if (customName.trim() && res.items?.[0]?.asset?.id && files.length === 1) {
        await api.updateAsset(res.items[0].asset.id, { name: customName.trim() }).catch(() => {});
      }
      showToast(`已上传 ${res.items?.length ?? files.length} 个自定义素材到本地库`);
      onUploaded(cat);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '上传自定义素材失败');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-5 text-xs shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
          <h3 className="text-sm font-bold text-zinc-100">+ 上传自定义素材到本地数据库</h3>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] text-zinc-400">选择素材分类</div>
          <div className="flex flex-wrap gap-1.5">
            {CAT_LABELS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCat(c.id)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                  cat === c.id ? 'border-amber-500 bg-amber-600 text-white' : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] text-zinc-400">自定义名称（可选，单文件上传时生效）</span>
          <input
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="例如：圣母光环 / 节日边框"
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
          />
        </label>

        <div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".webm,.png,.webp,.gif,.mp4,.mov,.jpg,.jpeg"
            onChange={(e) => setFiles(e.target.files)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-700 bg-zinc-900/70 py-5 text-zinc-300 hover:border-amber-500/60"
          >
            <Upload className="h-4 w-4 text-amber-400" />
            <span>
              {files && files.length > 0
                ? `已选择 ${files.length} 个文件（${Array.from(files).map((f) => f.name).join(', ').slice(0, 40)}）`
                : '点击选择透明 WebM / PNG / GIF / MP4 文件（可多选）'}
            </span>
          </button>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-zinc-700 px-4 py-1.5 text-zinc-300 hover:bg-zinc-800">
            取消
          </button>
          <button
            type="button"
            disabled={uploading || !files || files.length === 0}
            onClick={handleUpload}
            className="rounded-xl bg-amber-600 px-4 py-1.5 font-semibold text-white hover:bg-amber-500 disabled:opacity-40"
          >
            {uploading ? '上传中...' : '存入本地素材库'}
          </button>
        </div>
      </div>
    </div>
  );
}
