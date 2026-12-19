/**
 * @file src/ui/ProjectsModal.tsx
 * @role IndexedDB project manager (manual save, list, load, delete, new) and .minifl JSON file export/import.
 * @publicAPI ProjectsModal
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Download, FilePlus, FolderOpen, Save, Trash2, Upload, X } from 'lucide-react';
import {
  deleteProjectFromDB,
  exportProjectFile,
  importProjectFile,
  listSavedProjects,
  loadProjectFromDB,
  SavedProjectSummary,
  saveProjectToDB,
} from '../model/persistence';
import { useDawStore } from '../state/store';

export const ProjectsModal: React.FC = () => {
  const open = useDawStore((s) => s.projectsModalOpen);
  const setOpen = useDawStore((s) => s.setProjectsModalOpen);
  const project = useDawStore((s) => s.project);
  const renameProject = useDawStore((s) => s.renameProject);
  const loadProject = useDawStore((s) => s.loadProject);
  const newProject = useDawStore((s) => s.newProject);
  const markSaved = useDawStore((s) => s.markSaved);
  const setToast = useDawStore((s) => s.setToast);

  const [savedList, setSavedList] = useState<SavedProjectSummary[]>([]);
  const [nameInput, setNameInput] = useState(project.name);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listSavedProjects();
      setSavedList(list);
    } catch {
      setSavedList([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setNameInput(project.name);
      void refresh();
    }
  }, [open, project.name, refresh]);

  if (!open) return null;

  const handleSave = async () => {
    const cleanName = nameInput.trim() || 'Untitled Project';
    renameProject(cleanName);
    const id = project.id === '__autosave__' ? `proj_${Date.now().toString(36)}` : project.id;
    await saveProjectToDB({ ...project, id, name: cleanName }, id);
    markSaved();
    setToast(`Saved "${cleanName}" to IndexedDB`);
    await refresh();
  };

  const handleLoad = async (id: string) => {
    const loaded = await loadProjectFromDB(id);
    if (loaded) {
      loadProject(loaded, true);
      setToast(`Loaded "${loaded.name}"`);
      setOpen(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteProjectFromDB(id);
    await refresh();
    setToast('Deleted saved project');
  };

  const handleImport = async () => {
    try {
      const imported = await importProjectFile();
      if (imported) {
        loadProject(imported, false);
        setToast(`Imported "${imported.name}"`);
        setOpen(false);
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to import project file');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-[540px] bg-[#202026] border border-[#3b3b47] rounded-[6px] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 bg-[#25252d] border-b border-[#2a2a32]">
          <span className="text-sm font-semibold text-[#e6e6ec]">Projects & Storage</span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded text-[#8b8d9c] hover:text-white hover:bg-[#32323e]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Save Current Project */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Project name..."
              className="flex-1 bg-[#16161b] border border-[#2a2a32] rounded px-3 py-1.5 text-sm text-[#e6e6ec] focus:outline-none focus:border-[#e0913a]"
            />
            <button
              type="button"
              onClick={() => void handleSave()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#e0913a] hover:bg-[#ec9f4b] text-[#141417] text-xs font-semibold whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>
          </div>

          {/* Quick File Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                newProject('New Track');
                setOpen(false);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#25252d] hover:bg-[#31313d] border border-[#32323e] text-xs text-[#e6e6ec]"
            >
              <FilePlus className="w-3.5 h-3.5 text-[#9ece6a]" />
              New Project
            </button>
            <button
              type="button"
              onClick={() => void exportProjectFile(project)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#25252d] hover:bg-[#31313d] border border-[#32323e] text-xs text-[#e6e6ec]"
            >
              <Download className="w-3.5 h-3.5 text-[#7aa2f7]" />
              Export .minifl
            </button>
            <button
              type="button"
              onClick={() => void handleImport()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#25252d] hover:bg-[#31313d] border border-[#32323e] text-xs text-[#e6e6ec]"
            >
              <Upload className="w-3.5 h-3.5 text-[#bb9af7]" />
              Import .minifl
            </button>
          </div>

          {/* Saved IndexedDB List */}
          <div>
            <div className="text-[11px] font-medium text-[#8b8d9c] mb-2">
              Saved in Browser (IndexedDB · auto-saves every 10s)
            </div>
            <div className="max-h-60 overflow-y-auto border border-[#2a2a32] rounded-[4px] bg-[#18181d] divide-y divide-[#25252e]">
              {loading && (
                <div className="p-4 text-center text-xs text-[#757888]">Loading projects...</div>
              )}
              {!loading && savedList.length === 0 && (
                <div className="p-4 text-center text-xs text-[#757888]">
                  No saved projects yet. Click Save above to store your current track.
                </div>
              )}
              {!loading &&
                savedList.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-[#22222a]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#e6e6ec] truncate">
                        {item.name}
                        {item.isAutosave && (
                          <span className="ml-2 text-[10px] text-[#e0913a]">Autosave</span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#757888] font-mono tabular-nums">
                        {item.bpm} BPM · {item.channelCount} ch · {item.patternCount} pat ·{' '}
                        {new Date(item.updatedAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleLoad(item.id)}
                        className="flex items-center gap-1 px-2 py-1 rounded bg-[#2d2d37] hover:bg-[#3a3a46] text-[11px] text-[#e6e6ec]"
                      >
                        <FolderOpen className="w-3 h-3" />
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        className="p-1 rounded text-[#8b8d9c] hover:text-[#f7768e] hover:bg-[#f7768e]/10"
                        title="Delete saved project"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
