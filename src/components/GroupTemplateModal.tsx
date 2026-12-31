import { Copy, FolderPlus, Layers, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { StudioEdition } from './FactoryStudioTab';

export interface StudioGroup {
  id: string;
  name: string;
}

export interface StudioPresetTemplate {
  id: string;
  name: string;
  createdAt: string;
  snapshot: Partial<StudioEdition>;
}

export function GroupTemplateModal({
  editions,
  activeEd,
  groups,
  templates,
  onSaveGroups,
  onSaveTemplates,
  onAssignGroup,
  onDuplicateEdition,
  onDuplicateGroup,
  onApplyTemplate,
  onClose,
}: {
  editions: StudioEdition[];
  activeEd: StudioEdition;
  groups: StudioGroup[];
  templates: StudioPresetTemplate[];
  onSaveGroups: (next: StudioGroup[]) => void;
  onSaveTemplates: (next: StudioPresetTemplate[]) => void;
  onAssignGroup: (editionIds: string[], groupId: string | undefined) => void;
  onDuplicateEdition: (editionId: string) => void;
  onDuplicateGroup: (groupId: string) => void;
  onApplyTemplate: (tpl: StudioPresetTemplate, asNewEdition: boolean) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'groups' | 'templates'>('groups');
  const [selectedGroupId, setSelectedGroupId] = useState<string>(groups[0]?.id || 'all');
  const [newGroupName, setNewGroupName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set([activeEd.id]));
  const [tplName, setTplName] = useState('');
  const [savedEdId, setSavedEdId] = useState<string | null>(null);

  const filteredEditions =
    selectedGroupId === 'all'
      ? editions
      : selectedGroupId === 'ungrouped'
        ? editions.filter((e) => !e.groupId)
        : editions.filter((e) => e.groupId === selectedGroupId);

  const handleCreateGroup = () => {
    const name = newGroupName.trim();
    if (!name) return;
    const next: StudioGroup = { id: `grp-${Date.now()}`, name };
    onSaveGroups([...groups, next]);
    setSelectedGroupId(next.id);
    setNewGroupName('');
  };

  const saveEditionAsTemplate = (ed: StudioEdition, customName?: string) => {
    const name = (customName || `${ed.name} 模板`).trim();
    const tpl: StudioPresetTemplate = {
      id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      createdAt: new Date().toLocaleString(),
      snapshot: {
        subtitleCode: ed.subtitleCode,
        subtitleName: ed.subtitleName,
        subtitleItem: ed.subtitleItem,
        subtitleStyle: ed.subtitleStyle,
        subtitlePos: ed.subtitlePos,
        borderCode: ed.borderCode,
        borderName: ed.borderName,
        borderUrl: ed.borderUrl,
        borderPos: ed.borderPos,
        particleCode: ed.particleCode,
        particleName: ed.particleName,
        particleUrl: ed.particleUrl,
        animationLayers: ed.animationLayers,
        overlayAboveSubtitle: ed.overlayAboveSubtitle,
        videoAdjust: ed.videoAdjust,
        videoLayout: ed.videoLayout,
      },
    };
    onSaveTemplates([tpl, ...templates]);
  };

  const handleSaveCurrentAsTemplate = () => {
    saveEditionAsTemplate(activeEd, tplName);
    setTplName('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 text-xs shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-5 py-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">分组管理与本地模板库</span>
            <div className="ml-3 flex gap-1 rounded-lg bg-zinc-950 p-0.5 border border-zinc-800">
              <button
                type="button"
                onClick={() => setTab('groups')}
                className={`rounded-md px-3 py-1 text-[11px] font-semibold ${tab === 'groups' ? 'bg-amber-600 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                分组管理 ({groups.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('templates')}
                className={`rounded-md px-3 py-1 text-[11px] font-semibold ${tab === 'templates' ? 'bg-amber-600 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                本地模板库 ({templates.length})
              </button>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg border border-zinc-700 px-2.5 py-1 text-zinc-300 hover:bg-zinc-800">
            <X className="inline h-3.5 w-3.5" /> 关闭
          </button>
        </div>

        {tab === 'groups' ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Group Pills Bar */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
              <button
                type="button"
                onClick={() => setSelectedGroupId('all')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${selectedGroupId === 'all' ? 'bg-amber-600 text-white' : 'bg-zinc-950 text-zinc-300 border border-zinc-800'}`}
              >
                全部制作框 ({editions.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedGroupId('ungrouped')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${selectedGroupId === 'ungrouped' ? 'bg-amber-600 text-white' : 'bg-zinc-950 text-zinc-300 border border-zinc-800'}`}
              >
                未分组 ({editions.filter((e) => !e.groupId).length})
              </button>
              {groups.map((g) => (
                <div
                  key={g.id}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] ${
                    selectedGroupId === g.id ? 'border-amber-500 bg-amber-600/20 text-amber-200' : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                  }`}
                >
                  {renamingId === g.id ? (
                    <input
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      onBlur={() => {
                        if (renameText.trim()) {
                          onSaveGroups(groups.map((x) => (x.id === g.id ? { ...x, name: renameText.trim() } : x)));
                        }
                        setRenamingId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      }}
                      autoFocus
                      className="w-24 rounded bg-zinc-900 px-1 text-zinc-100 outline-none"
                    />
                  ) : (
                    <button type="button" onClick={() => setSelectedGroupId(g.id)} className="font-medium">
                      {g.name} ({editions.filter((e) => e.groupId === g.id).length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(g.id);
                      setRenameText(g.name);
                    }}
                    title="重命名分组"
                    className="text-zinc-400 hover:text-amber-300"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateGroup(g.id)}
                    title="整组复制（复制该组所有制作框设置）"
                    className="text-zinc-400 hover:text-emerald-300"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onAssignGroup(
                        editions.filter((e) => e.groupId === g.id).map((e) => e.id),
                        undefined
                      );
                      onSaveGroups(groups.filter((x) => x.id !== g.id));
                      if (selectedGroupId === g.id) setSelectedGroupId('all');
                    }}
                    title="删除分组"
                    className="text-zinc-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}

              <div className="ml-auto flex items-center gap-1.5">
                <input
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateGroup()}
                  placeholder="输入新分组名..."
                  className="w-36 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-100"
                />
                <button
                  type="button"
                  onClick={handleCreateGroup}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                >
                  <FolderPlus className="h-3 w-3" /> 新建分组
                </button>
              </div>
            </div>

            {/* Batch Assign Bar */}
            {groups.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/40 px-3 py-2">
                <div className="text-[11px] text-zinc-300">
                  已勾选 <strong className="text-amber-300">{checkedIds.size}</strong> 个制作框，可批量添加到指定分组：
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {groups.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      disabled={checkedIds.size === 0}
                      onClick={() => onAssignGroup([...checkedIds], g.id)}
                      className="rounded-lg border border-amber-500/40 bg-amber-600/15 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-600/30 disabled:opacity-40"
                    >
                      + 加入「{g.name}」
                    </button>
                  ))}
                  {selectedGroupId !== 'all' && selectedGroupId !== 'ungrouped' && (
                    <button
                      type="button"
                      onClick={() => onDuplicateGroup(selectedGroupId)}
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                    >
                      <Copy className="h-3 w-3" /> 一键复制当前整组作为新模板
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Editions Table */}
            <div className="overflow-hidden rounded-xl border border-zinc-800">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-zinc-900 text-zinc-400">
                  <tr>
                    <th className="w-8 px-3 py-2">
                      <input
                        type="checkbox"
                        checked={filteredEditions.length > 0 && filteredEditions.every((e) => checkedIds.has(e.id))}
                        onChange={(e) => {
                          if (e.target.checked) setCheckedIds(new Set(filteredEditions.map((x) => x.id)));
                          else setCheckedIds(new Set());
                        }}
                      />
                    </th>
                    <th className="px-3 py-2">制作框名称</th>
                    <th className="px-3 py-2">所属分组</th>
                    <th className="px-3 py-2">字幕款式</th>
                    <th className="px-3 py-2">边框 / 粒子 / 元素</th>
                    <th className="px-3 py-2">配音 / 视频</th>
                    <th className="px-3 py-2 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80 bg-zinc-950">
                  {filteredEditions.map((ed) => {
                    const grp = groups.find((g) => g.id === ed.groupId);
                    return (
                      <tr key={ed.id} className="hover:bg-zinc-900/50">
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={checkedIds.has(ed.id)}
                            onChange={() => {
                              setCheckedIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(ed.id)) next.delete(ed.id);
                                else next.add(ed.id);
                                return next;
                              });
                            }}
                          />
                        </td>
                        <td className="px-3 py-2 font-semibold text-zinc-100">{ed.name}</td>
                        <td className="px-3 py-2">
                          <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
                            {grp ? grp.name : '未分组'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-amber-300">{ed.subtitleCode || '默认'}</td>
                        <td className="px-3 py-2 text-zinc-400">
                          {[
                            ed.borderCode || '',
                            ed.particleCode || '',
                            (ed.animationLayers?.length ?? 0) > 0 ? `${ed.animationLayers?.length}元素` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ') || '无'}
                        </td>
                        <td className="px-3 py-2 text-zinc-400 truncate max-w-[180px]">
                          {ed.audioName || '无音频'} / {ed.videoName || '无视频'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                saveEditionAsTemplate(ed, `${ed.name}${ed.subtitleCode ? ` · ${ed.subtitleCode}` : ''} 模板`);
                                setSavedEdId(ed.id);
                                window.setTimeout(() => setSavedEdId((prev) => (prev === ed.id ? null : prev)), 2000);
                              }}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] transition ${
                                savedEdId === ed.id
                                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                                  : 'border-amber-500/50 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                              }`}
                            >
                              <Plus className="h-3 w-3" /> {savedEdId === ed.id ? '已存入 ✓' : '存入本地模板'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateEdition(ed.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-200 hover:border-amber-500/60"
                            >
                              <Copy className="h-3 w-3" /> 复制此版
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
              <span className="text-zinc-300">将当前版（<strong>{activeEd.name}</strong>）的字幕、配色、边框、粒子与元素排版保存为本地模板：</span>
              <input
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="输入模板名称（如：圣诞红金竖版模板）"
                className="flex-1 min-w-[200px] rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-zinc-100"
              />
              <button
                type="button"
                onClick={handleSaveCurrentAsTemplate}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3.5 py-1.5 font-semibold text-white hover:bg-amber-500"
              >
                <Plus className="h-3.5 w-3.5" /> 存入本地模板库
              </button>
            </div>

            {templates.length === 0 ? (
              <div className="py-12 text-center text-zinc-500">暂无本地模板，可在上方把当前调好的版面存为模板。</div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {templates.map((tpl) => (
                  <div key={tpl.id} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-zinc-100">{tpl.name}</div>
                        <div className="text-[10px] text-zinc-500">{tpl.createdAt}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSaveTemplates(templates.filter((x) => x.id !== tpl.id))}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="text-[10px] text-zinc-400 space-y-0.5">
                      <div>字幕：{tpl.snapshot.subtitleCode || '默认'} · 边框：{tpl.snapshot.borderCode || '无'}</div>
                      <div>粒子：{tpl.snapshot.particleCode || '无'} · 元素：{tpl.snapshot.animationLayers?.length ?? 0} 个</div>
                    </div>
                    <div className="flex gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onApplyTemplate(tpl, false);
                          onClose();
                        }}
                        title="将当前做的版式换成这个模板的元素、字幕、粒子等设置"
                        className="flex-1 rounded-lg bg-amber-600 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-500"
                      >
                        设置当前版
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyTemplate(tpl, true);
                          onClose();
                        }}
                        className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 py-1.5 text-[11px] text-zinc-200 hover:bg-zinc-800"
                      >
                        新建一版套用
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
