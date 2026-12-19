/**
 * @file src/model/persistence.ts
 * @role IndexedDB project storage (auto-save, manual save, list, load, delete), schema v1->v2 migration, and .minifl JSON file export/import.
 * @publicAPI SavedProjectSummary, normalizeProjectSchema, saveProjectToDB, loadProjectFromDB, loadLatestProjectFromDB, listSavedProjects, deleteProjectFromDB, exportProjectFile, importProjectFile, AUTOSAVE_ID
 */

import { DEFAULT_TIME_SIGNATURE } from './pattern';
import { Project, SCHEMA_VERSION } from './project';

const DB_NAME = 'minifl_daw_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
export const AUTOSAVE_ID = '__autosave__';

export interface SavedProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  bpm: number;
  channelCount: number;
  patternCount: number;
  isAutosave: boolean;
}

/**
 * Ensures any v1 or partially populated project has valid Phase-2 defaults
 * (automationClips, armedTargets, routes, sidechain, playMode, glide/mono, timeSignature).
 */
export function normalizeProjectSchema(raw: Project): Project {
  return {
    ...raw,
    schemaVersion: SCHEMA_VERSION,
    automationClips: Array.isArray(raw.automationClips) ? raw.automationClips : [],
    armedTargets: Array.isArray(raw.armedTargets) ? raw.armedTargets : [],
    automationRecordRate: typeof raw.automationRecordRate === 'number' ? raw.automationRecordRate : 4,
    channels: (raw.channels ?? []).map((c) => ({
      ...c,
      playMode: c.playMode ?? 'sequential',
      randomProbability: typeof c.randomProbability === 'number' ? c.randomProbability : 0.5,
      glideTimeMs: typeof c.glideTimeMs === 'number' ? c.glideTimeMs : 80,
      mono: Boolean(c.mono),
    })),
    patterns: (raw.patterns ?? []).map((p) => ({
      ...p,
      lengthBars: Math.max(1, Math.min(64, Math.round(p.lengthBars ?? 1))),
      timeSignature: p.timeSignature ?? { ...DEFAULT_TIME_SIGNATURE },
    })),
    playlistBlocks: (raw.playlistBlocks ?? []).map((b) => ({
      ...b,
      muted: Boolean(b.muted),
    })),
    mixerTracks: (raw.mixerTracks ?? []).map((t) => ({
      ...t,
      routeToMaster: t.routeToMaster !== false,
      routes: Array.isArray(t.routes) ? t.routes : [],
      sidechain: t.sidechain ?? {
        enabled: false,
        sourceTrackIndex: 0,
        depthDb: -6,
        attackMs: 4,
        releaseMs: 140,
      },
    })),
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        const store = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveProjectToDB(project: Project, idOverride?: string): Promise<void> {
  const db = await openDatabase();
  const payload: Project = {
    ...project,
    id: idOverride ?? project.id,
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Date.now(),
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(payload);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save project'));
    };
  });
}

export async function loadProjectFromDB(id: string): Promise<Project | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => {
      db.close();
      const result = req.result as Project | undefined;
      resolve(result ? normalizeProjectSchema(result) : null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to load project'));
    };
  });
}

export async function loadLatestProjectFromDB(): Promise<Project | null> {
  const autosave = await loadProjectFromDB(AUTOSAVE_ID);
  if (autosave) return autosave;
  const list = await listSavedProjects();
  if (list.length === 0) return null;
  return loadProjectFromDB(list[0].id);
}

export async function listSavedProjects(): Promise<SavedProjectSummary[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => {
      db.close();
      const all = (req.result as Project[]) ?? [];
      const summaries: SavedProjectSummary[] = all
        .map((p) => ({
          id: p.id,
          name: p.name,
          updatedAt: p.updatedAt ?? 0,
          bpm: p.bpm ?? 120,
          channelCount: p.channels?.length ?? 0,
          patternCount: p.patterns?.length ?? 0,
          isAutosave: p.id === AUTOSAVE_ID,
        }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(summaries);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to list projects'));
    };
  });
}

export async function deleteProjectFromDB(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete project'));
    };
  });
}

interface FileSystemWritableFileStreamLike {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

interface FileSystemFileHandleLike {
  createWritable: () => Promise<FileSystemWritableFileStreamLike>;
  getFile: () => Promise<File>;
}

interface WindowWithFS {
  showSaveFilePicker?: (opts: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandleLike>;
  showOpenFilePicker?: (opts: {
    multiple?: boolean;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandleLike[]>;
}

export async function exportProjectFile(project: Project): Promise<void> {
  const safeName = project.name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'minifl_project';
  const json = JSON.stringify(
    {
      ...project,
      schemaVersion: SCHEMA_VERSION,
      updatedAt: Date.now(),
    },
    null,
    2
  );

  const win = window as unknown as WindowWithFS;
  if (typeof win.showSaveFilePicker === 'function') {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: `${safeName}.minifl`,
        types: [{ description: 'MiniFL Project', accept: { 'application/json': ['.minifl', '.json'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(json);
      await writable.close();
      return;
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
    }
  }

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.minifl`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function validateProjectJson(raw: unknown): Project {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid .minifl file: expected JSON object');
  }
  const obj = raw as Partial<Project>;
  if (!Array.isArray(obj.channels) || !Array.isArray(obj.patterns) || !Array.isArray(obj.mixerTracks)) {
    throw new Error('Invalid .minifl file: missing channels, patterns, or mixer tracks');
  }
  return normalizeProjectSchema({
    ...(obj as Project),
    id: typeof obj.id === 'string' && obj.id !== AUTOSAVE_ID ? obj.id : `proj_${Date.now().toString(36)}`,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : 'Imported Project',
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Date.now(),
  });
}

export async function importProjectFile(file?: File): Promise<Project | null> {
  if (file) {
    const text = await file.text();
    return validateProjectJson(JSON.parse(text));
  }

  const win = window as unknown as WindowWithFS;
  if (typeof win.showOpenFilePicker === 'function') {
    try {
      const handles = await win.showOpenFilePicker({
        multiple: false,
        types: [{ description: 'MiniFL Project', accept: { 'application/json': ['.minifl', '.json'] } }],
      });
      if (!handles[0]) return null;
      const picked = await handles[0].getFile();
      const text = await picked.text();
      return validateProjectJson(JSON.parse(text));
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return null;
    }
  }

  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.minifl,.json,application/json';
    input.onchange = async () => {
      const selected = input.files?.[0];
      if (!selected) {
        resolve(null);
        return;
      }
      try {
        const text = await selected.text();
        resolve(validateProjectJson(JSON.parse(text)));
      } catch (e) {
        reject(e);
      }
    };
    input.click();
  });
}
