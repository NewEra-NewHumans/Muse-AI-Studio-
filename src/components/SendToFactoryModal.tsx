import { Factory, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useMuseStore } from '../store/useMuseStore';
import type { VideoProject } from '../types';

export function SendToFactoryModal() {
  const { sendToFactoryPayload, setSendToFactoryPayload, showToast, setActiveFactoryProjectId, setActiveTab } = useMuseStore();
  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!sendToFactoryPayload) return;
    api.listFactoryProjects().then((list) => {
      setProjects(list);
      if (list[0]) setSelectedId(list[0].id);
    });
  }, [sendToFactoryPayload]);

  if (!sendToFactoryPayload) return null;

  const handleConfirm = async () => {
    if (!selectedId) return;
    setSending(true);
    try {
      const res = await api.sendCanvasToFactory({
        projectId: selectedId,
        mediaUrl: sendToFactoryPayload.mediaUrl,
        textContent: sendToFactoryPayload.textContent,
        title: sendToFactoryPayload.title,
        kind: sendToFactoryPayload.kind,
      });
      showToast(res.message);
      setActiveFactoryProjectId(selectedId);
      setSendToFactoryPayload(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '发送失败');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Factory className="h-4 w-4 text-emerald-400" /> 发送到 AI 视频工厂
          </h3>
          <button type="button" onClick={() => setSendToFactoryPayload(null)} className="text-zinc-400 hover:text-zinc-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs text-zinc-400">
          内容：<span className="text-zinc-200">{sendToFactoryPayload.title || '未命名素材'}</span>
        </p>

        <div className="mt-4">
          <label className="block text-xs text-zinc-400">选择目标生产项目</label>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.category})
              </option>
            ))}
          </select>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setSendToFactoryPayload(null);
              setActiveTab('factory');
            }}
            className="rounded-xl border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            前往视频工厂
          </button>
          <button
            type="button"
            disabled={sending || !selectedId}
            onClick={handleConfirm}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {sending ? '发送中...' : '确认发送'}
          </button>
        </div>
      </div>
    </div>
  );
}
