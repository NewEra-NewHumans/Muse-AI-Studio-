import {
  CheckCircle2,
  CloudDownload,
  Copy,
  Download,
  FileSpreadsheet,
  Film,
  FolderPlus,
  LayoutGrid,
  Link2,
  ListChecks,
  Lock,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useT } from '../i18n';
import { useMuseStore } from '../store/useMuseStore';
import { FactoryStudioTab } from './FactoryStudioTab';
import type {
  AudioAssetItem,
  BatchJob,
  BatchJobItem,
  MediaMatchItem,
  TextDocumentItem,
  VideoAssetItem,
  VideoProject,
} from '../types';

type FactorySubTab = 'studio' | 'batch' | 'matching' | 'audio' | 'videos' | 'settings';

export function VideoFactoryView() {
  const { activeFactoryProjectId, setActiveFactoryProjectId, showToast, openCanvas } = useMuseStore();
  const { t } = useT();

  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [subTab, setSubTab] = useState<FactorySubTab>('studio');
  const [texts, setTexts] = useState<TextDocumentItem[]>([]);
  const [audios, setAudios] = useState<AudioAssetItem[]>([]);
  const [videos, setVideos] = useState<VideoAssetItem[]>([]);
  const [matches, setMatches] = useState<MediaMatchItem[]>([]);
  const [jobs, setJobs] = useState<BatchJob[]>([]);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobItems, setJobItems] = useState<BatchJobItem[]>([]);

  // Templates & Voices
  const [subTemplates, setSubTemplates] = useState<Array<Record<string, unknown>>>([]);
  const [effTemplates, setEffTemplates] = useState<Array<Record<string, unknown>>>([]);
  const [systemVoices, setSystemVoices] = useState<Array<{ name: string; culture: string; gender: string }>>([]);
  const [voiceProfiles, setVoiceProfiles] = useState<Array<Record<string, unknown>>>([]);

  // Batch creation options
  const [concurrency, setConcurrency] = useState(2);
  const [selectedSubTpl, setSelectedSubTpl] = useState('sub-local-classic');
  const [selectedEffTpls, setSelectedEffTpls] = useState<string[]>([]);
  const [selectedVoice, setSelectedVoice] = useState('');
  const [watermarkText, setWatermarkText] = useState('');

  // Modals
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjCat, setNewProjCat] = useState('信仰短视频');

  const [textImportOpen, setTextImportOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [previewRows, setPreviewRows] = useState<Array<Record<string, string>>>([]);

  // Cloud Subtitle/Effect browser
  const [cloudCat, setCloudCat] = useState('all');
  const [cloudSort, setCloudSort] = useState('default');
  const [cloudQuery, setCloudQuery] = useState('');
  const [cloudItems, setCloudItems] = useState<Array<Record<string, unknown>>>([]);
  const [cloudTotal, setCloudTotal] = useState(0);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  // TTS & Voice Clone
  const [ttsTestText, setTtsTestText] = useState('');
  const [ttsLoading, setTtsLoading] = useState(false);
  const [cloneName, setCloneName] = useState('');
  const [cloneLang, setCloneLang] = useState('zh-CN');
  const [cloneAuth, setCloneAuth] = useState(false);
  const cloneFileRef = useRef<HTMLInputElement>(null);

  // Output config
  const [outRes, setOutRes] = useState('1080p');
  const [outAspect, setOutAspect] = useState('9:16');
  const [outFps, setOutFps] = useState(30);
  const [outBitrate, setOutBitrate] = useState('4000k');

  // ElevenLabs
  const [elConnected, setElConnected] = useState(false);
  const [elMaskedKey, setElMaskedKey] = useState('');
  const [elKeyInput, setElKeyInput] = useState('');
  const [elVoices, setElVoices] = useState<Array<{ voice_id: string; public_owner_id?: string; name: string; category?: string; labels?: Record<string, string>; preview_url?: string }>>([]);
  const [elSharedVoices, setElSharedVoices] = useState<Array<{ voice_id: string; public_owner_id?: string; name: string; category?: string; labels?: Record<string, string>; preview_url?: string }>>([]);
  const [elVoiceQuery, setElVoiceQuery] = useState('');
  const [elSearching, setElSearching] = useState(false);
  const [elSelectedVoice, setElSelectedVoice] = useState('');
  const [elText, setElText] = useState('');
  const [elBusy, setElBusy] = useState(false);

  // Videos URL import & batch delete
  const [videoLinkInput, setVideoLinkInput] = useState('');
  const [videoLinkLoading, setVideoLinkLoading] = useState(false);
  const [selectedVideoIds, setSelectedVideoIds] = useState<Set<string>>(new Set());

  const textFileRef = useRef<HTMLInputElement>(null);
  const audioFileRef = useRef<HTMLInputElement>(null);
  const videoFileRef = useRef<HTMLInputElement>(null);

  const activeProject = projects.find((p) => p.id === activeFactoryProjectId) ?? projects[0] ?? null;

  const loadProjects = async () => {
    const list = await api.listFactoryProjects();
    setProjects(list);
    if (!activeFactoryProjectId && list[0]) {
      setActiveFactoryProjectId(list[0].id);
    }
  };

  const loadProjectData = async (pid: string) => {
    const [t, a, v, m, j] = await Promise.all([
      api.listProjectTexts(pid),
      api.listProjectAudios(pid),
      api.listProjectVideos(pid),
      api.listMatches(pid),
      api.listBatchJobs(pid),
    ]);
    setTexts(t);
    setAudios(a);
    setVideos(v);
    setMatches(m);
    setJobs(j);
    if (j[0] && !activeJobId) {
      setActiveJobId(j[0].id);
    }
  };

  useEffect(() => {
    loadProjects().catch(() => {});
    api.listSubtitleTemplates().then(setSubTemplates).catch(() => {});
    api.listEffectTemplates().then(setEffTemplates).catch(() => {});
    api.listSystemVoices().then((r) => setSystemVoices(r.voices || [])).catch(() => {});
    api.listVoiceProfiles().then(setVoiceProfiles).catch(() => {});
    api.getElevenLabsConfig().then((cfg) => {
      setElConnected(cfg.connected);
      setElMaskedKey(cfg.maskedKey);
      if (cfg.connected) {
        api.listElevenLabsVoices().then((r) => {
          setElVoices(r.voices || []);
          if (r.voices?.[0]) setElSelectedVoice(r.voices[0].voice_id);
        }).catch(() => {});
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeProject) return;
    loadProjectData(activeProject.id).catch(() => {});
    try {
      const cfg = JSON.parse(activeProject.output_config_json || '{}');
      if (cfg.resolution) setOutRes(cfg.resolution);
      if (cfg.aspectRatio) setOutAspect(cfg.aspectRatio);
      if (cfg.fps) setOutFps(cfg.fps);
      if (cfg.bitrate) setOutBitrate(cfg.bitrate);
    } catch {
      // ignore
    }
  }, [activeProject?.id]);

  // Poll active batch job while running
  useEffect(() => {
    if (!activeJobId) {
      setJobItems([]);
      return;
    }
    let stopped = false;
    const fetchDetail = async () => {
      try {
        const d = await api.getBatchJobDetail(activeJobId);
        if (!stopped) {
          setJobItems(d.items);
          setJobs((prev) => prev.map((j) => (j.id === d.job.id ? d.job : j)));
        }
      } catch {
        // ignore
      }
    };
    fetchDetail();
    const timer = setInterval(fetchDetail, 2000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [activeJobId]);

  // Handlers
  const handleCreateProject = async () => {
    if (!newProjName.trim()) return;
    const created = await api.createFactoryProject({ name: newProjName.trim(), category: newProjCat });
    setNewProjOpen(false);
    setNewProjName('');
    await loadProjects();
    setActiveFactoryProjectId(created.id);
    showToast(`已创建生产项目「${created.name}」`);
  };

  const handleParseTextFile = async (file: File) => {
    if (!activeProject) return;
    try {
      const res = await api.parseTextFile(activeProject.id, file);
      setPreviewRows(res.previewRows);
      showToast(`已解析 ${res.previewRows.length} 条文案，请确认导入`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '解析文件失败');
    }
  };

  const handleConfirmImportTexts = async () => {
    if (!activeProject) return;
    let rowsToInsert = previewRows;
    if (rowsToInsert.length === 0 && pasteText.trim()) {
      rowsToInsert = pasteText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line, i) => ({ task_code: String(texts.length + i + 1).padStart(3, '0'), body: line }));
    }
    if (rowsToInsert.length === 0) return;
    const res = await api.bulkInsertTexts(activeProject.id, rowsToInsert);
    setPreviewRows([]);
    setPasteText('');
    setTextImportOpen(false);
    await loadProjectData(activeProject.id);
    showToast(`成功导入 ${res.insertedCount} 条文案`);
  };

  const handleRunSmartMatch = async () => {
    if (!activeProject) return;
    const res = await api.runSmartMatch(activeProject.id);
    await loadProjectData(activeProject.id);
    setSubTab('matching');
    showToast(`已完成 ${res.count} 条文案的 7 层智能匹配`);
  };

  const handleCreateAndRunBatch = async (autoStart: boolean) => {
    if (!activeProject) return;
    try {
      const job = await api.createBatchJob(activeProject.id, {
        concurrency,
        subtitleTemplateId: selectedSubTpl,
        effectTemplateIds: selectedEffTpls,
        ttsVoiceName: selectedVoice || undefined,
        watermarkText: watermarkText || undefined,
        autoStart,
      });
      await loadProjectData(activeProject.id);
      setActiveJobId(job.id);
      setSubTab('batch');
      showToast(autoStart ? `已启动批量生产 (${job.total_items} 条)` : `已创建批量任务 (${job.total_items} 条)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '创建批量任务失败');
    }
  };

  const handleExportZip = async () => {
    if (!activeJobId) return;
    try {
      const res = await api.exportBatchZip(activeJobId);
      const a = document.createElement('a');
      a.href = res.url;
      a.download = res.filename;
      a.click();
      showToast(`已打包导出 ${res.count} 条成片`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败');
    }
  };

  const handleSendJobItemsToCanvas = async () => {
    if (texts.length === 0) return;
    const res = await api.sendFactoryToCanvas({
      newCanvasName: `${activeProject?.name || '视频工厂'} · 画布分支`,
      items: texts.slice(0, 20).map((t) => {
        const m = matches.find((x) => x.text_doc_id === t.id);
        return { title: t.title, scriptText: t.body, videoUrl: m?.video_url || undefined };
      }),
    });
    await useMuseStore.getState().loadCanvases();
    openCanvas(res.canvasId);
    showToast('已将批量任务转换为无限画布分支');
  };

  const activeJob = jobs.find((j) => j.id === activeJobId);
  const stats = {
    total: jobItems.length || texts.length,
    pending: jobItems.filter((i) => i.status === 'queued' || i.status === 'paused').length,
    review: matches.filter((m) => m.status === 'pending_review' || m.status === 'missing_audio' || m.status === 'missing_video').length,
    processing: jobItems.filter((i) => i.status === 'processing').length,
    composing: jobItems.filter((i) => i.status === 'composing').length,
    done: jobItems.filter((i) => i.status === 'done').length,
    failed: jobItems.filter((i) => i.status === 'failed').length,
  };

  return (
    <div className="flex h-full flex-col bg-zinc-950 text-zinc-100">
      {/* Top Toolbar (hidden on studio tab so 制作框工作台 moves up to the top) */}
      {subTab !== 'studio' && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-900/70 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeProject?.id || ''}
            onChange={(e) => setActiveFactoryProjectId(e.target.value)}
            className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-zinc-100"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.category})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setNewProjOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs hover:bg-zinc-800"
          >
            <FolderPlus className="h-3.5 w-3.5 text-emerald-400" /> 新建项目
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!activeProject) return;
              const dup = await api.duplicateFactoryProject(activeProject.id);
              await loadProjects();
              setActiveFactoryProjectId(dup.id);
              showToast('已复制项目模板');
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs hover:bg-zinc-800"
          >
            <Copy className="h-3.5 w-3.5 text-zinc-400" /> 复制模板
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTextImportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs hover:bg-zinc-800"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-sky-400" /> 导入文案
          </button>
          <button
            type="button"
            onClick={() => audioFileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs hover:bg-zinc-800"
          >
            <Mic className="h-3.5 w-3.5 text-amber-400" /> 导入音频
          </button>
          <button
            type="button"
            onClick={() => videoFileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs hover:bg-zinc-800"
          >
            <Film className="h-3.5 w-3.5 text-violet-400" /> 导入视频/ZIP
          </button>
          <button
            type="button"
            onClick={handleRunSmartMatch}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
          >
            <Link2 className="h-3.5 w-3.5" /> 自动匹配
          </button>
          <button
            type="button"
            onClick={() => handleCreateAndRunBatch(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <Play className="h-3.5 w-3.5" /> 批量合成
          </button>
          <button
            type="button"
            onClick={handleExportZip}
            disabled={!activeJobId}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs hover:bg-zinc-800 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> 批量导出 ZIP
          </button>
        </div>
        </div>
      )}

      {/* Hidden multi-file inputs */}
      <input
        ref={audioFileRef}
        type="file"
        multiple
        accept=".mp3,.wav,.m4a,.aac,.ogg"
        className="hidden"
        onChange={async (e) => {
          if (!activeProject || !e.target.files?.length) return;
          const res = await api.uploadProjectAudios(activeProject.id, e.target.files);
          await loadProjectData(activeProject.id);
          showToast(`已导入 ${res.items.length} 个音频素材`);
          e.target.value = '';
        }}
      />
      <input
        ref={videoFileRef}
        type="file"
        multiple
        accept=".mp4,.mov,.mkv,.avi,.webm,.zip"
        className="hidden"
        onChange={async (e) => {
          if (!activeProject || !e.target.files?.length) return;
          const res = await api.uploadProjectVideos(activeProject.id, e.target.files);
          await loadProjectData(activeProject.id);
          showToast(`已导入 ${res.items.length} 个视频素材`);
          e.target.value = '';
        }}
      />

      {/* Stats Row (shown outside studio tab to maximize workspace height) */}
      {subTab !== 'studio' && (
        <div className="grid grid-cols-4 gap-2.5 border-b border-zinc-800/80 bg-zinc-950 px-5 py-3 sm:grid-cols-7">
          {[
            { label: '总任务数', val: stats.total, cls: 'text-zinc-100' },
            { label: '待处理', val: stats.pending, cls: 'text-zinc-300' },
            { label: '待审核匹配', val: stats.review, cls: 'text-amber-400' },
            { label: '配音/处理中', val: stats.processing, cls: 'text-sky-400' },
            { label: 'FFmpeg合成中', val: stats.composing, cls: 'text-violet-400' },
            { label: '已完成', val: stats.done, cls: 'text-emerald-400' },
            { label: '失败任务', val: stats.failed, cls: 'text-rose-400' },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-zinc-800/90 bg-zinc-900/50 px-3 py-2">
              <div className={`text-lg font-bold ${s.cls}`}>{s.val}</div>
              <div className="text-[11px] text-zinc-500">{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Sub-navigation tabs (Compact) */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/40 px-3">
        <div className="flex items-center gap-0.5 overflow-x-auto">
          {[
            { id: 'studio', label: t('factory_studio'), icon: Sparkles },
            { id: 'batch', label: t('factory_batch'), icon: ListChecks },
            { id: 'matching', label: `${t('factory_matching')} (${texts.length})`, icon: Link2 },
            { id: 'audio', label: `${t('factory_audio')} (${audios.length})`, icon: Mic },
            { id: 'videos', label: `${t('tab_video')} (${videos.length})`, icon: Film },
            { id: 'settings', label: t('factory_videos'), icon: Sparkles },
          ].map((tabItem) => {
            const Icon = tabItem.icon;
            const active = subTab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setSubTab(tabItem.id as FactorySubTab)}
                className={`flex shrink-0 items-center gap-1 border-b-2 px-2.5 py-1.5 text-[11px] font-medium transition ${
                  active ? 'border-emerald-500 text-emerald-300' : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-3 w-3" /> {tabItem.label}
              </button>
            );
          })}
        </div>
        {subTab === 'studio' && activeProject && (
          <div className="hidden items-center gap-1.5 sm:flex shrink-0">
            <select
              value={activeProject.id}
              onChange={(e) => setActiveFactoryProjectId(e.target.value)}
              className="rounded-lg border border-zinc-700/80 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-200"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setNewProjOpen(true)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
              title="新建项目"
            >
              + 项目
            </button>
          </div>
        )}
      </div>

      {/* Main Workspace Area */}
      <div className={`flex-1 overflow-y-auto ${subTab === 'studio' ? 'p-2.5' : 'p-5'}`}>
        {subTab === 'studio' && activeProject && (
          <FactoryStudioTab
            projectId={activeProject.id}
            texts={texts}
            audios={audios}
            videos={videos}
            onReloadProject={() => loadProjectData(activeProject.id)}
            onOpenTextImport={() => setTextImportOpen(true)}
            onTriggerAudioUpload={() => audioFileRef.current?.click()}
            onTriggerVideoUpload={() => videoFileRef.current?.click()}
          />
        )}
        {subTab === 'batch' && (
          <div className="space-y-4">
            {/* Batch Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={activeJobId || ''}
                  onChange={(e) => setActiveJobId(e.target.value)}
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100"
                >
                  <option value="">选择批量批次...</option>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.name} ({j.completed_items}/{j.total_items} · {j.status})
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1.5 text-xs text-zinc-400">
                  并发数
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={concurrency}
                    onChange={(e) => setConcurrency(Number(e.target.value))}
                    className="w-14 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100"
                  />
                </label>
                <select
                  value={selectedSubTpl}
                  onChange={(e) => setSelectedSubTpl(e.target.value)}
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
                >
                  {subTemplates.map((s) => (
                    <option key={String(s.id)} value={String(s.id)}>
                      字幕：{String(s.name)}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedVoice}
                  onChange={(e) => setSelectedVoice(e.target.value)}
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
                >
                  <option value="">TTS 默认音色</option>
                  {systemVoices.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.culture})
                    </option>
                  ))}
                </select>
              </div>

              {activeJob && (
                <div className="flex items-center gap-2">
                  {activeJob.status !== 'running' ? (
                    <button
                      type="button"
                      onClick={() => api.batchJobAction(activeJob.id, activeJob.status === 'paused' ? 'resume' : 'start')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                    >
                      <Play className="h-3.5 w-3.5" /> {activeJob.status === 'paused' ? '恢复批次' : '启动批次'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => api.batchJobAction(activeJob.id, 'pause')}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500"
                    >
                      <Pause className="h-3.5 w-3.5" /> 暂停批次
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => api.batchJobAction(activeJob.id, 'retry_failed')}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> 重试失败项
                  </button>
                </div>
              )}
            </div>

            {/* Batch Items Table */}
            <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/50">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-900 text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">编号</th>
                    <th className="px-4 py-3">文案</th>
                    <th className="px-4 py-3">音频</th>
                    <th className="px-4 py-3">视频</th>
                    <th className="px-4 py-3">进度 / 状态</th>
                    <th className="px-4 py-3">成片输出</th>
                    <th className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {jobItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-zinc-500">
                        暂无批量任务明细。请先导入文案与素材，然后点击右上角「批量合成」。
                      </td>
                    </tr>
                  ) : (
                    jobItems.map((it) => (
                      <tr key={it.id} className="hover:bg-zinc-900/60">
                        <td className="px-4 py-3 font-mono text-zinc-300">{it.task_code}</td>
                        <td className="max-w-xs truncate px-4 py-3 text-zinc-200" title={it.script_text}>
                          {it.script_text}
                        </td>
                        <td className="px-4 py-3 text-zinc-400">{it.audio_name || '自动 TTS 配音'}</td>
                        <td className="px-4 py-3 text-zinc-400">{it.video_name || <span className="text-rose-400">未匹配</span>}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              it.status === 'done'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : it.status === 'failed'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : it.status === 'composing' || it.status === 'processing'
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-zinc-800 text-zinc-400'
                            }`}
                          >
                            {it.status} ({it.progress}%)
                          </span>
                          {it.error_message && <div className="mt-1 max-w-xs truncate text-[10px] text-rose-400">{it.error_message}</div>}
                        </td>
                        <td className="px-4 py-3">
                          {it.output_url ? (
                            <a href={it.output_url} target="_blank" rel="noreferrer" className="text-emerald-400 underline">
                              预览/下载 MP4
                            </a>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => api.batchItemAction(it.job_id, it.id, { action: 'retry' })}
                              className="rounded border border-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-800"
                            >
                              重跑
                            </button>
                            <button
                              type="button"
                              onClick={() => api.batchItemAction(it.job_id, it.id, { action: 'cancel' })}
                              className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800"
                            >
                              取消
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {subTab === 'matching' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-zinc-400">
                7 层智能匹配：文件编号 → 文件名 → 文案关键词 → 音频转写 → 画面主题 → 时长适配 → 人工审核锁定（锁定后不会被自动匹配覆盖）。
              </p>
              <button
                type="button"
                onClick={handleRunSmartMatch}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
              >
                <RefreshCw className="h-3.5 w-3.5" /> 重新执行智能匹配
              </button>
            </div>

            <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/50">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-900 text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">编号</th>
                    <th className="px-4 py-3">文案正文</th>
                    <th className="px-4 py-3">匹配音频</th>
                    <th className="px-4 py-3">匹配视频</th>
                    <th className="px-4 py-3">依据与置信度</th>
                    <th className="px-4 py-3">状态</th>
                    <th className="px-4 py-3 text-right">审核锁定</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {matches.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                        请导入文案后点击「自动匹配」
                      </td>
                    </tr>
                  ) : (
                    matches.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-3 font-mono">{m.task_code}</td>
                        <td className="max-w-xs truncate px-4 py-3 text-zinc-200">{m.doc_body}</td>
                        <td className="px-4 py-3">
                          <select
                            value={m.audio_asset_id || ''}
                            onChange={async (e) => {
                              await api.updateMatch(m.id, { audio_asset_id: e.target.value || undefined });
                              if (activeProject) loadProjectData(activeProject.id);
                            }}
                            className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px]"
                          >
                            <option value="">自动 TTS / 无</option>
                            {audios.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.original_name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={m.video_asset_id || ''}
                            onChange={async (e) => {
                              await api.updateMatch(m.id, { video_asset_id: e.target.value || undefined });
                              if (activeProject) loadProjectData(activeProject.id);
                            }}
                            className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px]"
                          >
                            <option value="">未选择视频</option>
                            {videos.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.original_name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-zinc-400">
                          <div>{m.match_reason}</div>
                          <div className="text-zinc-500">置信度：{Math.round(m.confidence * 100)}%</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px]">{m.status}</span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await api.updateMatch(m.id, { locked: !m.locked, status: !m.locked ? 'confirmed' : 'pending_review' });
                              if (activeProject) loadProjectData(activeProject.id);
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] ${
                              m.locked ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40' : 'border border-zinc-700 text-zinc-300'
                            }`}
                          >
                            <Lock className="h-3 w-3" /> {m.locked ? '已锁定' : '确认锁定'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {subTab === 'audio' && (
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Uploaded Audios */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">已导入音频素材 ({audios.length})</h3>
                <button
                  type="button"
                  onClick={() => audioFileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1 text-xs hover:bg-zinc-700"
                >
                  <Upload className="h-3.5 w-3.5" /> 批量上传音频
                </button>
              </div>
              <div className="space-y-2.5">
                {audios.map((a) => {
                  let peaks: number[] = [];
                  try { peaks = JSON.parse(a.waveform_json || '[]'); } catch { peaks = []; }
                  return (
                    <div key={a.id} className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-zinc-200">{a.original_name}</span>
                        <span className="text-zinc-500">{a.duration.toFixed(1)}s</span>
                      </div>
                      {peaks.length > 0 && (
                        <div className="my-2 flex h-7 items-end gap-0.5">
                          {peaks.map((p, idx) => (
                            <div key={idx} className="flex-1 rounded-sm bg-amber-400/70" style={{ height: `${Math.max(10, p * 100)}%` }} />
                          ))}
                        </div>
                      )}
                      <audio controls src={a.url} className="mt-1 h-8 w-full" />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* TTS, ElevenLabs & Voice Cloning */}
            <div className="space-y-5">
              {/* ElevenLabs Connect & Read Aloud */}
              <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/15 p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-indigo-200">连接 ElevenLabs (elevenlabs.io) · AI 音色朗读</h3>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      连接后可直接使用 ElevenLabs 音色朗读任意文案，生成的配音会自动导入视频音频库。
                    </p>
                  </div>
                  {elConnected && (
                    <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300">
                      已连接 ({elMaskedKey})
                    </span>
                  )}
                </div>

                <div className="mt-3 flex gap-2">
                  <input
                    type="password"
                    value={elKeyInput}
                    onChange={(e) => setElKeyInput(e.target.value)}
                    placeholder={elConnected ? '已保存 Key（如需更换请重新粘贴 xi-...）' : '粘贴 ElevenLabs API Key (xi-...)'}
                    className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      setElBusy(true);
                      try {
                        const cfg = await api.saveElevenLabsConfig(elKeyInput);
                        setElConnected(cfg.connected);
                        setElMaskedKey(cfg.maskedKey);
                        setElKeyInput('');
                        if (cfg.connected) {
                          const r = await api.listElevenLabsVoices();
                          setElVoices(r.voices || []);
                          if (r.voices?.[0]) setElSelectedVoice(r.voices[0].voice_id);
                          showToast(`已连接 ElevenLabs，加载了 ${(r.voices || []).length} 个音色`);
                        } else {
                          setElVoices([]);
                          showToast('已断开 ElevenLabs');
                        }
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : '连接失败');
                      } finally {
                        setElBusy(false);
                      }
                    }}
                    disabled={elBusy}
                    className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {elBusy ? '连接中...' : elKeyInput.trim() ? '保存并连接' : elConnected ? '刷新音色' : '连接'}
                  </button>
                </div>

                {elConnected && (() => {
                  const qLower = elVoiceQuery.trim().toLowerCase();
                  const combined = [
                    ...elVoices,
                    ...elSharedVoices.filter((sv) => !elVoices.some((lv) => lv.voice_id === sv.voice_id)),
                  ];
                  const filteredVoices = qLower
                    ? combined.filter((v) =>
                        `${v.name} ${v.voice_id} ${v.labels?.accent || ''} ${v.labels?.language || ''} ${v.labels?.gender || ''}`
                          .toLowerCase()
                          .includes(qLower)
                      )
                    : combined;
                  const activeVoiceObj = combined.find((v) => v.voice_id === elSelectedVoice);
                  const runSearchShared = async () => {
                    setElSearching(true);
                    try {
                      const r = await api.searchElevenLabsSharedVoices(elVoiceQuery.trim());
                      setElSharedVoices(r.voices || []);
                      if (r.voices?.[0]) setElSelectedVoice(r.voices[0].voice_id);
                      showToast(`从 ElevenLabs 共享音色库搜到 ${(r.voices || []).length} 个音色`);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : '搜索共享音色失败');
                    } finally {
                      setElSearching(false);
                    }
                  };
                  return (
                  <div className="mt-3 space-y-2.5">
                    {/* Voice Search Bar */}
                    <div className="flex items-center gap-2">
                      <input
                        value={elVoiceQuery}
                        onChange={(e) => setElVoiceQuery(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && runSearchShared()}
                        placeholder="搜索音色（如 filipino / tagalog / warm / female / 名字），不局限于 21 个默认音色..."
                        className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100"
                      />
                      <button
                        type="button"
                        disabled={elSearching}
                        onClick={runSearchShared}
                        className="inline-flex items-center gap-1 rounded-xl border border-indigo-500/40 bg-indigo-600/20 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-600/30 disabled:opacity-40"
                      >
                        <Search className="h-3.5 w-3.5" /> {elSearching ? '搜索中...' : '搜全库共享音色'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={elSelectedVoice}
                        onChange={(e) => setElSelectedVoice(e.target.value)}
                        className="flex-1 min-w-[200px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100"
                      >
                        {filteredVoices.map((v) => (
                          <option key={v.voice_id} value={v.voice_id}>
                            {v.category === 'shared' ? '[共享库] ' : ''}
                            {v.name}{' '}
                            {v.labels?.language || v.labels?.accent
                              ? `(${[v.labels?.language, v.labels?.accent, v.labels?.gender].filter(Boolean).join(' · ')})`
                              : v.category
                                ? `(${v.category})`
                                : ''}
                          </option>
                        ))}
                      </select>
                      {activeVoiceObj?.preview_url && (
                        <audio controls src={activeVoiceObj.preview_url} className="h-8 w-44" title="试听该音色样音" />
                      )}
                      {texts.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => {
                            const found = texts.find((t) => t.id === e.target.value);
                            if (found) setElText(found.body);
                          }}
                          className="rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-300"
                        >
                          <option value="">从项目文案填入...</option>
                          {texts.map((t) => (
                            <option key={t.id} value={t.id}>
                              [{t.task_code}] {t.body.slice(0, 24)}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <textarea
                      value={elText}
                      onChange={(e) => setElText(e.target.value)}
                      placeholder="输入或从上方选择文案，使用 ElevenLabs 音色朗读并导入视频音频库..."
                      rows={3}
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-2.5 text-xs text-zinc-100"
                    />
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-zinc-400">
                        当前列表：{filteredVoices.length} 个音色（账号默认 {elVoices.length} + 共享库 {elSharedVoices.length}，点「搜全库共享音色」可搜上千音色）
                      </span>
                      <button
                        type="button"
                        disabled={elBusy || !elText.trim() || !elSelectedVoice}
                        onClick={async () => {
                          if (!activeProject) return;
                          setElBusy(true);
                          try {
                            await api.synthesizeElevenLabs({
                              text: elText,
                              voiceId: elSelectedVoice,
                              publicOwnerId: activeVoiceObj?.public_owner_id,
                              voiceName: activeVoiceObj?.name,
                              projectId: activeProject.id,
                            });
                            await loadProjectData(activeProject.id);
                            showToast('ElevenLabs 配音已生成并导入音频库！');
                          } catch (err) {
                            showToast(err instanceof Error ? err.message : 'ElevenLabs 配音失败');
                          } finally {
                            setElBusy(false);
                          }
                        }}
                        className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                      >
                        {elBusy ? '合成中...' : '生成朗读并导入视频音频'}
                      </button>
                    </div>
                  </div>
                  );
                })()}
              </div>

              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
                <h3 className="text-sm font-semibold">AI 配音试听（本地免费 Windows SAPI / 可配置接口）</h3>
                <p className="mt-1 text-[11px] text-zinc-400">检测到本机可用系统音色：{systemVoices.length} 个</p>
                <textarea
                  value={ttsTestText}
                  onChange={(e) => setTtsTestText(e.target.value)}
                  placeholder="输入配音文案测试本地免费 TTS 合成..."
                  rows={3}
                  className="mt-3 w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-xs text-zinc-100"
                />
                <div className="mt-3 flex items-center justify-between gap-2">
                  <select
                    value={selectedVoice}
                    onChange={(e) => setSelectedVoice(e.target.value)}
                    className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs"
                  >
                    <option value="">系统默认音色</option>
                    {systemVoices.map((v) => (
                      <option key={v.name} value={v.name}>
                        {v.name} ({v.culture})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={ttsLoading || !ttsTestText.trim()}
                    onClick={async () => {
                      setTtsLoading(true);
                      try {
                        const res = await api.synthesizeVoice({ text: ttsTestText, voiceName: selectedVoice || undefined });
                        showToast(`配音生成成功 (${res.providerUsed}): ${res.url}`);
                        if (activeProject) loadProjectData(activeProject.id);
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : '配音失败');
                      } finally {
                        setTtsLoading(false);
                      }
                    }}
                    className="rounded-xl bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                  >
                    {ttsLoading ? '合成中...' : '生成配音'}
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
                <h3 className="text-sm font-semibold">声音克隆档案（需本地 GPT-SoVITS/CosyVoice 或授权服务）</h3>
                <div className="mt-3 space-y-2.5 text-xs">
                  <input
                    value={cloneName}
                    onChange={(e) => setCloneName(e.target.value)}
                    placeholder="声音名称（如：牧师男声）"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5"
                  />
                  <div className="flex gap-2">
                    <input
                      value={cloneLang}
                      onChange={(e) => setCloneLang(e.target.value)}
                      placeholder="语言（如 zh-CN / tl-PH / en-US）"
                      className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5"
                    />
                    <input ref={cloneFileRef} type="file" accept=".wav,.mp3,.m4a" className="text-[11px]" />
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-amber-300">
                    <input type="checkbox" checked={cloneAuth} onChange={(e) => setCloneAuth(e.target.checked)} />
                    我确认已获得该声音样本的合法使用与克隆授权
                  </label>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!cloneAuth) return showToast('请先勾选声音授权确认');
                      const fd = new FormData();
                      fd.append('name', cloneName || '授权声音档案');
                      fd.append('language', cloneLang);
                      fd.append('authorized', 'true');
                      if (cloneFileRef.current?.files?.[0]) fd.append('sample', cloneFileRef.current.files[0]);
                      await api.createVoiceProfile(fd);
                      setVoiceProfiles(await api.listVoiceProfiles());
                      setCloneName('');
                      showToast('已创建声音档案');
                    }}
                    className="rounded-xl bg-zinc-800 px-3 py-1.5 text-xs hover:bg-zinc-700"
                  >
                    保存声音档案
                  </button>
                </div>
                <div className="mt-3 space-y-1.5">
                  {voiceProfiles.map((vp) => (
                    <div key={String(vp.id)} className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs">
                      <span>{String(vp.name)} ({String(vp.language)})</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteVoiceProfile(String(vp.id));
                          setVoiceProfiles(await api.listVoiceProfiles());
                        }}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {subTab === 'videos' && (
          <div className="space-y-4">
            {/* Link Import + Batch Delete Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5">
              <div className="flex flex-1 min-w-[260px] items-center gap-2">
                <input
                  value={videoLinkInput}
                  onChange={(e) => setVideoLinkInput(e.target.value)}
                  placeholder="粘贴 Google Drive 网盘链接 / Pexels 免费素材链接 / 直达 MP4 链接，无需手动下载上传..."
                  className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  disabled={videoLinkLoading || !videoLinkInput.trim()}
                  onClick={async () => {
                    if (!activeProject || !videoLinkInput.trim()) return;
                    setVideoLinkLoading(true);
                    try {
                      await api.importFactoryVideoUrl(activeProject.id, videoLinkInput.trim());
                      setVideoLinkInput('');
                      await loadProjectData(activeProject.id);
                      showToast('已从链接直接导入视频，可直接在预览与导出中使用！');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : '链接导入失败');
                    } finally {
                      setVideoLinkLoading(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-40"
                >
                  <CloudDownload className="h-3.5 w-3.5" /> {videoLinkLoading ? '解析拉取中...' : '链接直接导入'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => videoFileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs hover:bg-zinc-800"
                >
                  <Upload className="h-3.5 w-3.5" /> 上传本地视频
                </button>
                {selectedVideoIds.size > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.batchDeleteFactoryVideos([...selectedVideoIds]);
                      setSelectedVideoIds(new Set());
                      if (activeProject) await loadProjectData(activeProject.id);
                      showToast('已批量删除选中视频');
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-600/20 border border-rose-500/40 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-600/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> 批量删除 ({selectedVideoIds.size})
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {videos.map((v) => {
                const checked = selectedVideoIds.has(v.id);
                return (
                  <div key={v.id} className={`overflow-hidden rounded-2xl border ${checked ? 'border-rose-500/70' : 'border-zinc-800'} bg-zinc-900/60`}>
                    <div className="relative h-40 bg-zinc-950">
                      {v.thumbnail_url ? (
                        <img src={v.thumbnail_url} alt={v.original_name} className="h-full w-full object-cover" />
                      ) : (
                        <video src={v.url} className="h-full w-full object-cover" muted />
                      )}
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setSelectedVideoIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(v.id)) next.delete(v.id);
                            else next.add(v.id);
                            return next;
                          });
                        }}
                        className="absolute top-2 left-2 h-4 w-4 accent-rose-500 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteFactoryVideo(v.id);
                          if (activeProject) await loadProjectData(activeProject.id);
                          showToast('已删除视频');
                        }}
                        className="absolute top-2 right-2 rounded-lg bg-black/70 p-1 text-zinc-300 hover:bg-rose-600 hover:text-white"
                        title="删除视频"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-zinc-200">
                        {v.duration.toFixed(1)}s · {v.width}x{v.height}
                      </span>
                    </div>
                    <div className="p-3 text-xs">
                      <div className="truncate font-medium text-zinc-100">{v.original_name}</div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-500">
                    <span>{v.aspect_ratio || '未知比例'} · {v.fps || 30}fps</span>
                  </div>
                </div>
              </div>
              );
            })}
            </div>
          </div>
        )}

        {subTab === 'settings' && activeProject && (
          <div className="max-w-xl space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 text-xs">
            <h3 className="text-sm font-semibold">项目输出参数与模板</h3>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-zinc-400">输出分辨率</span>
                <select value={outRes} onChange={(e) => setOutRes(e.target.value)} className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2">
                  <option value="720p">720P</option>
                  <option value="1080p">1080P</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">画面比例</span>
                <select value={outAspect} onChange={(e) => setOutAspect(e.target.value)} className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2">
                  <option value="9:16">9:16 竖屏</option>
                  <option value="16:9">16:9 横屏</option>
                  <option value="1:1">1:1 方形</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">帧率 (FPS)</span>
                <input type="number" value={outFps} onChange={(e) => setOutFps(Number(e.target.value))} className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">视频码率</span>
                <input value={outBitrate} onChange={(e) => setOutBitrate(e.target.value)} className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-zinc-400">批量水印文字（可选）</span>
              <input value={watermarkText} onChange={(e) => setWatermarkText(e.target.value)} placeholder="留空不加水印" className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2" />
            </label>
            <button
              type="button"
              onClick={async () => {
                await api.updateFactoryProject(activeProject.id, {
                  outputConfig: { resolution: outRes, aspectRatio: outAspect, fps: outFps, bitrate: outBitrate },
                });
                showToast('已保存项目输出模板');
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500"
            >
              保存输出配置
            </button>
          </div>
        )}
      </div>

      {/* New Project Modal */}
      {newProjOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-xs">
            <h3 className="text-sm font-semibold">新建视频生产项目</h3>
            <input
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="例如：TikTok 商品广告批量项目"
              className="mt-3 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2"
            />
            <input
              value={newProjCat}
              onChange={(e) => setNewProjCat(e.target.value)}
              placeholder="项目分类"
              className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setNewProjOpen(false)} className="rounded-xl border border-zinc-700 px-3 py-1.5">
                取消
              </button>
              <button type="button" onClick={handleCreateProject} className="rounded-xl bg-emerald-600 px-4 py-1.5 font-semibold text-white">
                创建
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Text / Excel Import Modal */}
      {textImportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">批量导入文案（Excel / CSV / TXT / DOCX / JSON / 粘贴）</h3>
              <button type="button" onClick={() => setTextImportOpen(false)}>
                <X className="h-4 w-4 text-zinc-400" />
              </button>
            </div>

            <div className="mt-3 flex items-center gap-3">
              <input
                ref={textFileRef}
                type="file"
                accept=".xlsx,.xls,.csv,.txt,.docx,.json"
                onChange={(e) => e.target.files?.[0] && handleParseTextFile(e.target.files[0])}
                className="text-xs text-zinc-300"
              />
            </div>

            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="或者直接在此粘贴多行文案（每行自动拆分为 1 条任务）..."
              rows={5}
              className="mt-3 w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-xs"
            />

            {previewRows.length > 0 && (
              <div className="mt-3 max-h-48 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 p-2">
                <div className="mb-1 text-[11px] text-emerald-400">已预览 {previewRows.length} 条记录：</div>
                {previewRows.slice(0, 10).map((r, i) => (
                  <div key={i} className="truncate border-b border-zinc-800/60 py-1 text-[11px] text-zinc-300">
                    {JSON.stringify(r)}
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setTextImportOpen(false)} className="rounded-xl border border-zinc-700 px-3 py-1.5">
                取消
              </button>
              <button type="button" onClick={handleConfirmImportTexts} className="rounded-xl bg-emerald-600 px-4 py-1.5 font-semibold text-white">
                确认导入
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
