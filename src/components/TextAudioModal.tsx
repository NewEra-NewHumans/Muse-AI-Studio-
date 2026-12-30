import { Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '../api';
import type { AudioAssetItem } from '../types';

export function TextAudioModal({
  projectId,
  editionName,
  audios,
  defaultScriptType = 'auto',
  onSaved,
  onClose,
}: {
  projectId: string;
  editionName: string;
  audios: AudioAssetItem[];
  defaultScriptType?: 'auto' | 'short' | 'long';
  onSaved: (created: { textId?: string; body: string; audioId?: string; audioName?: string; audioUrl?: string }) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [typeMode, setTypeMode] = useState<'auto' | 'short' | 'long'>(defaultScriptType);
  const [splitParagraphs, setSplitParagraphs] = useState(false);
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const txtRef = useRef<HTMLInputElement>(null);
  const audRef = useRef<HTMLInputElement>(null);

  const detectedIsLong = body.trim().length > 120 || body.trim().split(/\s+/).filter(Boolean).length > 25;
  const effectiveType: 'short' | 'long' = typeMode === 'auto' ? (detectedIsLong ? 'long' : 'short') : typeMode;

  const handleSave = async () => {
    if (!body.trim()) return;
    setSaving(true);
    try {
      let audioId = selectedAudioId || undefined;
      let audioName: string | undefined;
      let audioUrl: string | undefined;
      let durationSec = 0;

      if (audioFile) {
        const dt = new DataTransfer();
        dt.items.add(audioFile);
        const up = (await api.uploadProjectAudios(projectId, dt.files)) as {
          items?: Array<{ id: string; name: string; url: string; duration?: number }>;
        };
        if (up.items?.[0]) {
          audioId = up.items[0].id;
          audioName = up.items[0].name;
          audioUrl = up.items[0].url;
          durationSec = up.items[0].duration || 0;
        }
      } else if (selectedAudioId) {
        const found = audios.find((a) => a.id === selectedAudioId);
        if (found) {
          audioName = found.original_name;
          audioUrl = found.url;
          durationSec = found.duration || 0;
        }
      }

      const chunks = splitParagraphs
        ? body
            .split(/\r?\n\s*\r?\n+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [body.trim()];

      await api.bulkInsertTexts(
        projectId,
        chunks.map((c, idx) => ({
          title: chunks.length === 1 && title.trim() ? title.trim() : c.split(/\r?\n/)[0].slice(0, 28) || `文案${idx + 1}`,
          body: c,
          language: 'tl',
        }))
      );

      const latestTexts = await api.listProjectTexts(projectId);
      const inserted = latestTexts.slice(-chunks.length);
      for (const item of inserted) {
        const itemLong =
          typeMode === 'auto'
            ? durationSec > 60 || item.body.length > 120 || item.body.trim().split(/\s+/).filter(Boolean).length > 25
            : typeMode === 'long';
        await api.updateFactoryText(item.id, {
          script_type: itemLong ? 'long' : 'short',
          paired_audio_id: inserted.length === 1 ? audioId || '' : '',
        });
      }
      const first = inserted[0];
      onSaved({ textId: first?.id, body: first?.body || body.trim(), audioId, audioName, audioUrl });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-2xl border border-zinc-700 bg-zinc-900 p-5 text-xs text-zinc-100 shadow-2xl space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">新增文案音频（用在 {editionName}）</h3>
          <button type="button" onClick={onClose} className="rounded-lg border border-zinc-700 px-3 py-1 text-xs hover:bg-zinc-800">
            <X className="h-3.5 w-3.5 inline mr-1" />关闭
          </button>
        </div>
        <p className="text-[11px] text-zinc-400">
          标题、正文、配套音频一个弹窗填完，保存即配成一条并立刻用上，按音频时长自动分长/短文案；音频留空就只存文案。
        </p>

        <label className="block space-y-1">
          <span className="text-[11px] text-zinc-300">文案标题（可不填，自动取正文第一行）</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：睡前三句话 Bago matulog"
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-[11px] text-zinc-300">文案正文（可带断行）</span>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            placeholder="Panginoon, salamat sa pag-iingat Mo sa amin..."
            className="w-full rounded-xl border border-amber-500/50 bg-zinc-950 p-3 text-xs"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <input
              ref={txtRef}
              type="file"
              accept=".txt"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setBody(await f.text());
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => txtRef.current?.click()}
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-[11px] hover:bg-zinc-800"
            >
              或导入 .txt 填正文
            </button>
            <label className="flex items-center gap-1 text-[11px] text-zinc-300 cursor-pointer">
              <input type="checkbox" checked={splitParagraphs} onChange={(e) => setSplitParagraphs(e.target.checked)} className="accent-amber-500" />
              按空行拆分成多条
            </label>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 p-0.5 text-[10px]">
            {[
              { id: 'auto', label: `自动(${effectiveType === 'long' ? '长文案' : '短文案'})` },
              { id: 'short', label: '短文案' },
              { id: 'long', label: '长文案' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setTypeMode(m.id as typeof typeMode)}
                className={`rounded px-2 py-0.5 ${typeMode === m.id ? 'bg-amber-600 text-white' : 'text-zinc-400'}`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 space-y-2">
          <div className="font-semibold text-amber-300">配套音频（和文案配成一条，不拆）</div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={audRef}
              type="file"
              accept=".mp3,.wav,.m4a,.aac,.mp4,.mov"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setAudioFile(f);
                  setSelectedAudioId('');
                }
              }}
            />
            <button
              type="button"
              onClick={() => audRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-[11px] hover:bg-zinc-800"
            >
              <Upload className="h-3.5 w-3.5" /> {audioFile ? audioFile.name : '选音频文件上传'}
            </button>
            {audios.length > 0 && (
              <select
                value={selectedAudioId}
                onChange={(e) => {
                  setSelectedAudioId(e.target.value);
                  if (e.target.value) setAudioFile(null);
                }}
                className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px]"
              >
                <option value="">或选择已有音频...</option>
                {audios.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.original_name} ({a.duration.toFixed(1)}s)
                  </option>
                ))}
              </select>
            )}
          </div>
          <p className="text-[10px] text-zinc-400">
            选文件上传 (mp4 / mov / m4a / mp3 / wav 都行) 或选已有音频，一起配成一条；留空就只存文案。
          </p>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-zinc-700 px-4 py-2 text-xs hover:bg-zinc-800">
            取消
          </button>
          <button
            type="button"
            disabled={saving || !body.trim()}
            onClick={handleSave}
            className="rounded-xl bg-amber-600 px-5 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40"
          >
            {saving ? '保存中...' : audioFile || selectedAudioId ? '保存文案音频并用上' : '只保存文案并用上'}
          </button>
        </div>
      </div>
    </div>
  );
}
