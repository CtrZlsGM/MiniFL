/**
 * @file src/state/store.ts
 * @role Central Zustand store managing project state, automation clips & recording, mixer routing matrix & sidechain ducking, multi-select clipboards, undo/redo, and audio/IndexedDB sync.
 * @publicAPI useDawStore, PanelId, PanelVisibility, initDawRuntime
 */

import { create } from 'zustand';
import { audioEngine } from '../audio/engine';
import { midiManager } from '../audio/midi';
import { getPackSampleBase64, SoundPackItem } from '../audio/soundPacks';
import { CHANNEL_COLORS, PATTERN_COLORS } from '../app/theme';
import {
  AutomationClipData,
  AutomationCurve,
  AutomationPoint,
  AutomationTarget,
  createAutomationClipId,
  createAutomationPointId,
  getAutomationTargetKey,
  normalizeAutomationValue,
  sortAutomationPoints,
} from '../model/automation';
import {
  Channel,
  ChannelMode,
  createDefaultSynthParams,
  createEmptySteps,
  InstrumentType,
  StepCell,
  SynthParams,
} from '../model/channel';
import { createNoteId, PianoNote, SnapDivision } from '../model/notes';
import {
  clonePattern,
  createEmptyPattern,
  getPatternLengthBeats,
  TimeSignature,
} from '../model/pattern';
import {
  AUTOSAVE_ID,
  loadLatestProjectFromDB,
  normalizeProjectSchema,
  saveProjectToDB,
} from '../model/persistence';
import { createBlockId, LoopRegion, PlaylistBlock } from '../model/playlist';
import {
  createBlankProject,
  createDefaultInsertEffect,
  createDefaultProject,
  InsertEffect,
  InsertEffectType,
  MasterState,
  MixerRouteDestination,
  MixerSendRoute,
  MixerTrackState,
  Project,
  SendBusState,
  SidechainConfig,
  wouldCreateRoutingCycle,
} from '../model/project';
import { INSTRUMENT_REGISTRY } from '../instruments/registry';

export type PanelId = 'channelRack' | 'playlist' | 'pianoRoll' | 'mixer';

export interface PanelVisibility {
  channelRack: boolean;
  playlist: boolean;
  pianoRoll: boolean;
  mixer: boolean;
}

export interface DawStore {
  project: Project;
  isPlaying: boolean;
  isRecording: boolean;
  currentBeat: number;
  currentStep: number;
  snap: SnapDivision;
  playlistZoom: number;
  pianoRollZoom: number;
  panels: PanelVisibility;
  activePanel: PanelId;
  browserOpen: boolean;
  typingKeyboardEnabled: boolean;
  typingOctave: number;
  ghostNotesEnabled: boolean;
  settingsChannelId: string | null;
  projectsModalOpen: boolean;
  exportModalOpen: boolean;
  midiPanelOpen: boolean;
  lastSavedAt: number | null;
  toastMessage: string | null;
  canUndo: boolean;
  canRedo: boolean;

  // Multi-select state & clipboards
  selectedNoteIds: string[];
  selectedBlockIds: string[];
  copiedNotes: PianoNote[];
  copiedBlocks: PlaylistBlock[];

  // UI & transport
  setToast(msg: string | null): void;
  togglePanel(id: PanelId): void;
  focusPanel(id: PanelId): void;
  toggleBrowser(): void;
  toggleTypingKeyboard(): void;
  setTypingOctave(octave: number): void;
  toggleGhostNotes(): void;
  setSettingsChannelId(id: string | null): void;
  setProjectsModalOpen(open: boolean): void;
  setExportModalOpen(open: boolean): void;
  setMidiPanelOpen(open: boolean): void;
  setSnap(snap: SnapDivision): void;
  setPlaylistZoom(pxPerBeat: number): void;
  setPianoRollZoom(pxPerBeat: number): void;
  undo(): void;
  redo(): void;

  // Playback & Recording
  togglePlay(): Promise<void>;
  toggleRecord(): void;
  pause(): void;
  stop(): void;
  seek(beat: number): void;
  setBpm(bpm: number): void;
  setSwing(swing: number): void;
  setPlaybackMode(mode: 'pattern' | 'song'): void;
  toggleMetronome(): void;
  updateLoop(patch: Partial<LoopRegion>): void;

  // Project lifecycle
  loadProject(project: Project, markSaved?: boolean): void;
  newProject(name?: string): void;
  renameProject(name: string): void;
  markSaved(): void;

  // Pattern actions
  selectPattern(patternId: string): void;
  addPattern(name?: string): void;
  duplicatePattern(patternId: string): void;
  renamePattern(patternId: string, name: string): void;
  setPatternLength(patternId: string, bars: number): void;
  setPatternTimeSignature(patternId: string, ts: TimeSignature): void;

  // Channel actions
  selectChannel(channelId: string): void;
  addChannel(type: InstrumentType, name?: string): void;
  cloneChannel(channelId: string): void;
  removeChannel(channelId: string): void;
  updateChannel(channelId: string, patch: Partial<Channel>): void;
  updateChannelParams(channelId: string, patch: Partial<SynthParams>): void;
  setChannelMode(channelId: string, mode: ChannelMode): void;
  loadSampleForChannel(channelId: string, file: File): Promise<void>;
  loadPackSampleIntoChannel(channelId: string, item: SoundPackItem): Promise<void>;
  addChannelFromSoundPack(item: SoundPackItem): Promise<void>;

  // Step sequencer actions
  toggleStep(channelId: string, stepIndex: number): void;
  setStep(channelId: string, stepIndex: number, active: boolean, velocity?: number): void;
  setStepVelocity(channelId: string, stepIndex: number, velocity: number): void;
  setStepMeta(channelId: string, stepIndex: number, patch: Partial<StepCell>): void;
  clearChannelSteps(channelId: string): void;
  fillEveryNSteps(channelId: string, interval: number): void;

  // Piano roll actions & multi-select
  addNote(channelId: string, note: Omit<PianoNote, 'id'>): string;
  updateNote(channelId: string, noteId: string, patch: Partial<PianoNote>): void;
  deleteNote(channelId: string, noteId: string): void;
  duplicateNote(channelId: string, noteId: string, offsetBeats: number, midiOffset: number): string | null;
  clearChannelNotes(channelId: string): void;
  setSelectedNoteIds(ids: string[]): void;
  selectAllNotes(channelId: string): void;
  moveSelectedNotes(channelId: string, deltaBeats: number, deltaMidi: number): void;
  transposeSelectedNotes(channelId: string, semitones: number): void;
  humanizeSelectedNotes(channelId: string, amount?: number): void;
  deleteSelectedNotes(channelId: string): void;
  copySelectedNotes(channelId: string): void;
  pasteNotesAtPlayhead(channelId: string): void;
  duplicateSelectedNotes(channelId: string): void;

  // Playlist actions & multi-select
  addPlaylistBlock(block: Omit<PlaylistBlock, 'id'>): string;
  updatePlaylistBlock(blockId: string, patch: Partial<PlaylistBlock>): void;
  deletePlaylistBlock(blockId: string): void;
  duplicatePlaylistBlock(blockId: string, startBeat: number, trackIndex: number): string | null;
  setSelectedBlockIds(ids: string[]): void;
  selectAllBlocks(): void;
  moveSelectedBlocks(deltaBeats: number, deltaTrack: number): void;
  deleteSelectedBlocks(): void;
  copySelectedBlocks(): void;
  pasteBlocksAtPlayhead(): void;
  duplicateSelectedBlocks(): void;
  togglePlaylistTrackMute(trackIndex: number): void;
  togglePlaylistTrackSolo(trackIndex: number): void;
  renamePlaylistTrack(trackIndex: number, name: string): void;

  // Automation Clips & Live Recording
  createAutomationClip(target: AutomationTarget, initialRawValue: number): string;
  updateAutomationClip(clipId: string, patch: Partial<AutomationClipData>): void;
  deleteAutomationClip(clipId: string): void;
  addAutomationPoint(clipId: string, beat: number, value: number, curve?: AutomationCurve): string;
  updateAutomationPoint(clipId: string, pointId: string, patch: Partial<AutomationPoint>): void;
  deleteAutomationPoint(clipId: string, pointId: string): void;
  toggleArmTarget(target: AutomationTarget): void;
  isTargetArmed(target: AutomationTarget): boolean;
  setAutomationRecordRate(stepsPerBeat: number): void;
  recordAutomationSample(target: AutomationTarget, rawValue: number): void;

  // Mixer actions, Routing Matrix, Sidechain Ducking
  updateMixerTrack(index: number, patch: Partial<MixerTrackState>): void;
  resetMixerTrackFx(index: number): void;
  setRouteToMaster(index: number, routeToMaster: boolean): void;
  addMixerRoute(sourceIndex: number, destination: MixerRouteDestination, preFader?: boolean): boolean;
  updateMixerRoute(sourceIndex: number, routeId: string, patch: Partial<MixerSendRoute>): void;
  removeMixerRoute(sourceIndex: number, routeId: string): void;
  updateSidechain(index: number, patch: Partial<SidechainConfig>): void;
  updateInsertEffect(trackIndex: number, slotIndex: 0 | 1, patch: Partial<InsertEffect>): void;
  setInsertEffectType(trackIndex: number, slotIndex: 0 | 1, type: InsertEffectType): void;
  updateSends(patch: { reverb?: Partial<SendBusState['reverb']>; delay?: Partial<SendBusState['delay']> }): void;
  updateMaster(patch: Partial<MasterState>): void;
}

const initialProject = normalizeProjectSchema(createDefaultProject('Demo — 808 Bass'));
audioEngine.setProject(initialProject, true);

let toastTimer: number | null = null;
const MAX_HISTORY = 50;
let undoStack: Project[] = [];
let redoStack: Project[] = [];
let lastHistoryPushAt = 0;

function recordUndoSnapshot(prev: Project): void {
  const now = performance.now();
  if (now - lastHistoryPushAt < 350 && undoStack.length > 0) {
    lastHistoryPushAt = now;
    return;
  }
  undoStack.push(prev);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack = [];
  lastHistoryPushAt = now;
  queueMicrotask(() => {
    useDawStore.setState({ canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 });
  });
}

function commitProject(project: Project, rebuildAudio = false, trackHistory = true): Project {
  const prev = useDawStore.getState?.()?.project;
  if (trackHistory && prev && prev !== project) {
    recordUndoSnapshot(prev);
  }
  const next: Project = { ...project, updatedAt: Date.now() };
  audioEngine.setProject(next, rebuildAudio);
  return next;
}

export const useDawStore = create<DawStore>((set, get) => ({
  project: initialProject,
  isPlaying: false,
  isRecording: false,
  currentBeat: 0,
  currentStep: 0,
  snap: '1/16',
  playlistZoom: 36,
  pianoRollZoom: 92,
  panels: {
    channelRack: true,
    playlist: true,
    pianoRoll: true,
    mixer: true,
  },
  activePanel: 'channelRack',
  browserOpen: true,
  typingKeyboardEnabled: true,
  typingOctave: 4,
  ghostNotesEnabled: true,
  settingsChannelId: null,
  projectsModalOpen: false,
  exportModalOpen: false,
  midiPanelOpen: false,
  lastSavedAt: null,
  toastMessage: null,
  canUndo: false,
  canRedo: false,

  selectedNoteIds: [],
  selectedBlockIds: [],
  copiedNotes: [],
  copiedBlocks: [],

  setToast(msg) {
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    set({ toastMessage: msg });
    if (msg) {
      toastTimer = window.setTimeout(() => {
        set({ toastMessage: null });
      }, 2800);
    }
  },

  togglePanel(id) {
    set((s) => ({
      panels: { ...s.panels, [id]: !s.panels[id] },
      activePanel: !s.panels[id] ? id : s.activePanel,
    }));
  },

  focusPanel(id) {
    set((s) => ({
      panels: { ...s.panels, [id]: true },
      activePanel: id,
    }));
  },

  toggleBrowser() {
    set((s) => ({ browserOpen: !s.browserOpen }));
  },

  toggleTypingKeyboard() {
    set((s) => {
      const next = !s.typingKeyboardEnabled;
      s.setToast(next ? 'Typing keyboard to piano ON' : 'Typing keyboard to piano OFF');
      return { typingKeyboardEnabled: next };
    });
  },

  setTypingOctave(octave) {
    set({ typingOctave: Math.max(1, Math.min(6, octave)) });
  },

  toggleGhostNotes() {
    set((s) => ({ ghostNotesEnabled: !s.ghostNotesEnabled }));
  },

  undo() {
    if (undoStack.length === 0) return;
    const prev = undoStack.pop()!;
    const current = get().project;
    redoStack.push(current);
    audioEngine.setProject(prev, false);
    set({
      project: prev,
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
    });
    get().setToast('Undid last change');
  },

  redo() {
    if (redoStack.length === 0) return;
    const next = redoStack.pop()!;
    const current = get().project;
    undoStack.push(current);
    audioEngine.setProject(next, false);
    set({
      project: next,
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
    });
    get().setToast('Redid change');
  },

  setSettingsChannelId(id) {
    set({ settingsChannelId: id });
  },

  setProjectsModalOpen(open) {
    set({ projectsModalOpen: open });
  },

  setExportModalOpen(open) {
    set({ exportModalOpen: open });
  },

  setMidiPanelOpen(open) {
    set({ midiPanelOpen: open });
  },

  setSnap(snap) {
    set({ snap });
  },

  setPlaylistZoom(pxPerBeat) {
    set({ playlistZoom: Math.max(16, Math.min(96, pxPerBeat)) });
  },

  setPianoRollZoom(pxPerBeat) {
    set({ pianoRollZoom: Math.max(40, Math.min(200, pxPerBeat)) });
  },

  async togglePlay() {
    if (audioEngine.getIsPlaying()) {
      audioEngine.pause();
      set({ isPlaying: false });
    } else {
      await audioEngine.play();
      set({ isPlaying: true });
    }
  },

  toggleRecord() {
    const next = !get().isRecording;
    set({ isRecording: next });
    get().setToast(
      next
        ? 'Automation recording ARMED — move armed knobs while playing'
        : 'Recording stopped'
    );
  },

  pause() {
    audioEngine.pause();
    set({ isPlaying: false });
  },

  stop() {
    audioEngine.stop();
    set({ isPlaying: false, isRecording: false, currentBeat: 0, currentStep: 0 });
  },

  seek(beat) {
    audioEngine.seek(beat);
    set({ currentBeat: Math.max(0, beat), currentStep: Math.floor(Math.max(0, beat) * 4) });
  },

  setBpm(bpm) {
    const clamped = Math.max(40, Math.min(240, Math.round(bpm)));
    set((s) => ({ project: commitProject({ ...s.project, bpm: clamped }) }));
  },

  setSwing(swing) {
    const clamped = Math.max(0, Math.min(0.5, swing));
    set((s) => ({ project: commitProject({ ...s.project, swing: clamped }) }));
  },

  setPlaybackMode(mode) {
    const wasPlaying = audioEngine.getIsPlaying();
    audioEngine.clearAutomationOverrides();
    set((s) => ({ project: commitProject({ ...s.project, playbackMode: mode }) }));
    if (wasPlaying) {
      audioEngine.seek(0);
      set({ currentBeat: 0, currentStep: 0 });
    }
    get().setToast(mode === 'pattern' ? 'Pattern mode (PAT)' : 'Song / Playlist mode (SONG)');
  },

  toggleMetronome() {
    set((s) => ({
      project: commitProject({ ...s.project, metronomeEnabled: !s.project.metronomeEnabled }),
    }));
  },

  updateLoop(patch) {
    set((s) => ({
      project: commitProject({ ...s.project, loop: { ...s.project.loop, ...patch } }),
    }));
  },

  loadProject(project, markSaved = true) {
    const normalized = normalizeProjectSchema(project);
    audioEngine.stop();
    audioEngine.clearAutomationOverrides();
    undoStack = [];
    redoStack = [];
    const committed = commitProject(normalized, true, false);
    set({
      project: committed,
      isPlaying: false,
      isRecording: false,
      currentBeat: 0,
      currentStep: 0,
      selectedNoteIds: [],
      selectedBlockIds: [],
      settingsChannelId: null,
      canUndo: false,
      canRedo: false,
      lastSavedAt: markSaved ? Date.now() : get().lastSavedAt,
    });
  },

  newProject(name = 'Untitled Project') {
    const proj = createBlankProject(name);
    get().loadProject(proj, false);
    get().setToast(`Created blank project "${name}"`);
  },

  renameProject(name) {
    set((s) => ({ project: commitProject({ ...s.project, name }) }));
  },

  markSaved() {
    set({ lastSavedAt: Date.now() });
  },

  selectPattern(patternId) {
    set((s) => ({
      selectedNoteIds: [],
      project: commitProject({ ...s.project, activePatternId: patternId }, false, false),
    }));
  },

  addPattern(name) {
    set((s) => {
      const idx = s.project.patterns.length;
      const letter = idx < 26 ? String.fromCharCode(65 + idx) : String(idx + 1);
      const id = `pat_${Date.now().toString(36)}`;
      const pat = createEmptyPattern(
        id,
        name ?? `Pattern ${letter}`,
        PATTERN_COLORS[idx % PATTERN_COLORS.length],
        s.project.channels.map((c) => c.id),
        2
      );
      return {
        selectedNoteIds: [],
        project: commitProject({
          ...s.project,
          patterns: [...s.project.patterns, pat],
          activePatternId: id,
        }),
      };
    });
  },

  duplicatePattern(patternId) {
    set((s) => {
      const src = s.project.patterns.find((p) => p.id === patternId);
      if (!src) return s;
      const id = `pat_${Date.now().toString(36)}`;
      const copy = clonePattern(src, id, `${src.name} Copy`);
      return {
        selectedNoteIds: [],
        project: commitProject({
          ...s.project,
          patterns: [...s.project.patterns, copy],
          activePatternId: id,
        }),
      };
    });
  },

  renamePattern(patternId, name) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) => (p.id === patternId ? { ...p, name } : p)),
        playlistBlocks: s.project.playlistBlocks.map((b) =>
          b.patternId === patternId ? { ...b, label: name } : b
        ),
      }),
    }));
  },

  setPatternLength(patternId, bars) {
    const safeBars = Math.max(1, Math.min(64, Math.round(bars)));
    set((s) => ({
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) =>
          p.id === patternId ? { ...p, lengthBars: safeBars } : p
        ),
      }),
    }));
  },

  setPatternTimeSignature(patternId, ts) {
    const safeNum = Math.max(1, Math.min(16, Math.round(ts.numerator)));
    const safeTs: TimeSignature = { numerator: safeNum, denominator: ts.denominator };
    set((s) => ({
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) =>
          p.id === patternId ? { ...p, timeSignature: safeTs } : p
        ),
      }),
    }));
  },

  selectChannel(channelId) {
    set((s) => ({
      selectedNoteIds: [],
      project: { ...s.project, selectedChannelId: channelId },
    }));
  },

  addChannel(type, customName) {
    set((s) => {
      if (s.project.channels.length >= 32) {
        s.setToast('Maximum of 32 channels reached');
        return s;
      }
      const meta = INSTRUMENT_REGISTRY[type];
      const idx = s.project.channels.length;
      const id = `ch_${Date.now().toString(36)}_${idx}`;
      const newCh: Channel = {
        id,
        name: customName ?? meta.label,
        type,
        color: CHANNEL_COLORS[idx % CHANNEL_COLORS.length],
        mode: meta.defaultMode,
        playMode: 'sequential',
        randomProbability: 0.5,
        glideTimeMs: 80,
        mono: type === 'bass',
        muted: false,
        solo: false,
        volume: 0.82,
        pan: 0,
        mixerTrackIndex: meta.defaultMixerTrack,
        stepCount: 16,
        params: createDefaultSynthParams(type),
      };
      const patterns = s.project.patterns.map((p) => ({
        ...p,
        steps: { ...p.steps, [id]: createEmptySteps(64) },
        notes: { ...p.notes, [id]: [] },
      }));
      return {
        project: commitProject({
          ...s.project,
          channels: [...s.project.channels, newCh],
          patterns,
          selectedChannelId: id,
        }),
      };
    });
  },

  cloneChannel(channelId) {
    set((s) => {
      const src = s.project.channels.find((c) => c.id === channelId);
      if (!src || s.project.channels.length >= 32) return s;
      const id = `ch_${Date.now().toString(36)}_c`;
      const clone: Channel = {
        ...src,
        id,
        name: `${src.name} Copy`,
        params: { ...src.params },
      };
      const patterns = s.project.patterns.map((p) => ({
        ...p,
        steps: {
          ...p.steps,
          [id]: (p.steps[src.id] ?? createEmptySteps(64)).map((st) => ({ ...st })),
        },
        notes: {
          ...p.notes,
          [id]: (p.notes[src.id] ?? []).map((n) => ({ ...n, id: createNoteId() })),
        },
      }));
      return {
        project: commitProject({
          ...s.project,
          channels: [...s.project.channels, clone],
          patterns,
          selectedChannelId: id,
        }),
      };
    });
    get().setToast('Cloned channel');
  },

  removeChannel(channelId) {
    set((s) => {
      if (s.project.channels.length <= 1) return s;
      const remaining = s.project.channels.filter((c) => c.id !== channelId);
      const selectedChannelId =
        s.project.selectedChannelId === channelId ? remaining[0].id : s.project.selectedChannelId;
      return {
        settingsChannelId: s.settingsChannelId === channelId ? null : s.settingsChannelId,
        project: commitProject({
          ...s.project,
          channels: remaining,
          selectedChannelId,
        }),
      };
    });
  },

  updateChannel(channelId, patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        channels: s.project.channels.map((c) => (c.id === channelId ? { ...c, ...patch } : c)),
      }),
    }));
  },

  updateChannelParams(channelId, patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        channels: s.project.channels.map((c) =>
          c.id === channelId ? { ...c, params: { ...c.params, ...patch } } : c
        ),
      }),
    }));
  },

  setChannelMode(channelId, mode) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        channels: s.project.channels.map((c) => (c.id === channelId ? { ...c, mode } : c)),
      }),
    }));
  },

  async loadSampleForChannel(channelId, file) {
    try {
      const result = await audioEngine.loadSampleFile(channelId, file);
      set((s) => ({
        project: commitProject({
          ...s.project,
          channels: s.project.channels.map((c) =>
            c.id === channelId
              ? {
                  ...c,
                  type: 'sampler',
                  sampleName: result.name,
                  sampleDataBase64: result.base64,
                  sampleDuration: result.duration,
                  name: c.name === 'Sampler' ? file.name.replace(/\.[^.]+$/, '').slice(0, 18) : c.name,
                }
              : c
          ),
        }),
      }));
      get().setToast(`Loaded sample: ${result.name}`);
      void audioEngine.auditionNote(channelId, 60, 110, Math.min(2, result.duration));
    } catch {
      get().setToast(`Could not decode audio file: ${file.name}`);
    }
  },

  async loadPackSampleIntoChannel(channelId, item) {
    try {
      if (item.kind === 'preset' && item.presetInstrument) {
        const defaults = createDefaultSynthParams(item.presetInstrument);
        set((s) => ({
          project: commitProject({
            ...s.project,
            channels: s.project.channels.map((c) =>
              c.id === channelId
                ? {
                    ...c,
                    type: item.presetInstrument!,
                    name: item.name,
                    color: item.color,
                    params: {
                      ...defaults,
                      ...(item.presetParams ?? {}),
                      rootPitch: item.presetRootPitch ?? defaults.rootPitch,
                    },
                  }
                : c
            ),
          }),
        }));
        get().setToast(`Loaded preset: ${item.name}`);
        void audioEngine.auditionNote(channelId, item.presetRootPitch ?? 60, 110, 0.35);
        return;
      }

      const { base64, duration, fileName } = await getPackSampleBase64(item);
      await audioEngine.loadSampleBase64(channelId, base64, fileName);
      set((s) => ({
        project: commitProject({
          ...s.project,
          channels: s.project.channels.map((c) =>
            c.id === channelId
              ? {
                  ...c,
                  type: 'sampler',
                  name: item.name,
                  color: item.color,
                  sampleName: fileName,
                  sampleDataBase64: base64,
                  sampleDuration: duration,
                }
              : c
          ),
        }),
      }));
      get().setToast(`Loaded "${item.name}" into channel`);
      void audioEngine.auditionNote(channelId, 60, 112, Math.min(2, duration));
    } catch {
      get().setToast(`Failed to load "${item.name}"`);
    }
  },

  async addChannelFromSoundPack(item) {
    const s = get();
    if (s.project.channels.length >= 32) {
      s.setToast('Maximum of 32 channels reached');
      return;
    }

    if (item.kind === 'preset' && item.presetInstrument) {
      const idx = s.project.channels.length;
      const id = `ch_${Date.now().toString(36)}_${idx}`;
      const meta = INSTRUMENT_REGISTRY[item.presetInstrument];
      const defaults = createDefaultSynthParams(item.presetInstrument);
      const newCh: Channel = {
        id,
        name: item.name,
        type: item.presetInstrument,
        color: item.color,
        mode: meta.defaultMode,
        playMode: 'sequential',
        randomProbability: 0.5,
        glideTimeMs: 80,
        mono: item.presetInstrument === 'bass',
        muted: false,
        solo: false,
        volume: 0.84,
        pan: 0,
        mixerTrackIndex: meta.defaultMixerTrack,
        stepCount: 16,
        params: {
          ...defaults,
          ...(item.presetParams ?? {}),
          rootPitch: item.presetRootPitch ?? defaults.rootPitch,
        },
      };
      const patterns = s.project.patterns.map((p) => ({
        ...p,
        steps: { ...p.steps, [id]: createEmptySteps(64) },
        notes: { ...p.notes, [id]: [] },
      }));
      set({
        project: commitProject({
          ...s.project,
          channels: [...s.project.channels, newCh],
          patterns,
          selectedChannelId: id,
        }),
      });
      get().setToast(`Added preset channel: ${item.name}`);
      void audioEngine.auditionNote(id, newCh.params.rootPitch, 110, 0.35);
      return;
    }

    try {
      const { base64, duration, fileName } = await getPackSampleBase64(item);
      const idx = s.project.channels.length;
      const id = `ch_${Date.now().toString(36)}_${idx}`;
      await audioEngine.loadSampleBase64(id, base64, fileName);
      const newCh: Channel = {
        id,
        name: item.name,
        type: 'sampler',
        color: item.color,
        mode: item.category === '808 / Bass' || item.category === 'Keys / Plucks' ? 'piano' : 'step',
        playMode: 'sequential',
        randomProbability: 0.5,
        glideTimeMs: 80,
        mono: false,
        muted: false,
        solo: false,
        volume: 0.88,
        pan: 0,
        mixerTrackIndex:
          item.category === 'Kicks'
            ? 0
            : item.category === 'Snares' || item.category === 'Claps'
            ? 1
            : item.category === 'Hats'
            ? 2
            : 6,
        stepCount: 16,
        params: createDefaultSynthParams('sampler'),
        sampleName: fileName,
        sampleDataBase64: base64,
        sampleDuration: duration,
      };
      const latest = get().project;
      const patterns = latest.patterns.map((p) => ({
        ...p,
        steps: { ...p.steps, [id]: createEmptySteps(64) },
        notes: { ...p.notes, [id]: [] },
      }));
      set({
        project: commitProject({
          ...latest,
          channels: [...latest.channels, newCh],
          patterns,
          selectedChannelId: id,
        }),
      });
      get().setToast(`Added "${item.name}" to Channel Rack`);
      void audioEngine.auditionNote(id, 60, 112, Math.min(2, duration));
    } catch {
      get().setToast(`Could not load "${item.name}"`);
    }
  },

  toggleStep(channelId, stepIndex) {
    const s = get();
    const pat = s.project.patterns.find((p) => p.id === s.project.activePatternId);
    if (!pat) return;
    const arr = pat.steps[channelId] ?? createEmptySteps(64);
    const cell = arr[stepIndex];
    const nextActive = !cell?.active;
    s.setStep(channelId, stepIndex, nextActive, cell?.velocity ?? 104);
    if (nextActive) {
      const ch = s.project.channels.find((c) => c.id === channelId);
      if (ch) void audioEngine.auditionNote(channelId, ch.params.rootPitch, cell?.velocity ?? 104, 0.22);
    }
  },

  setStep(channelId, stepIndex, active, velocity) {
    if (stepIndex < 0 || stepIndex >= 64) return;
    set((s) => ({
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) => {
          if (p.id !== s.project.activePatternId) return p;
          const prev = p.steps[channelId] ?? createEmptySteps(64);
          const nextSteps = [...prev];
          nextSteps[stepIndex] = {
            ...nextSteps[stepIndex],
            active,
            velocity: velocity ?? nextSteps[stepIndex]?.velocity ?? 104,
          };
          return { ...p, steps: { ...p.steps, [channelId]: nextSteps } };
        }),
      }),
    }));
  },

  setStepVelocity(channelId, stepIndex, velocity) {
    const clamped = Math.max(0, Math.min(127, Math.round(velocity)));
    set((s) => ({
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) => {
          if (p.id !== s.project.activePatternId) return p;
          const prev = p.steps[channelId] ?? createEmptySteps(64);
          const nextSteps = [...prev];
          nextSteps[stepIndex] = {
            ...nextSteps[stepIndex],
            active: clamped > 0,
            velocity: clamped,
          };
          return { ...p, steps: { ...p.steps, [channelId]: nextSteps } };
        }),
      }),
    }));
  },

  setStepMeta(channelId, stepIndex, patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) => {
          if (p.id !== s.project.activePatternId) return p;
          const prev = p.steps[channelId] ?? createEmptySteps(64);
          const nextSteps = [...prev];
          const cur = nextSteps[stepIndex] ?? { active: false, velocity: 100 };
          nextSteps[stepIndex] = { ...cur, ...patch };
          return { ...p, steps: { ...p.steps, [channelId]: nextSteps } };
        }),
      }),
    }));
  },

  clearChannelSteps(channelId) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) =>
          p.id === s.project.activePatternId
            ? { ...p, steps: { ...p.steps, [channelId]: createEmptySteps(64) } }
            : p
        ),
      }),
    }));
  },

  fillEveryNSteps(channelId, interval) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) => {
          if (p.id !== s.project.activePatternId) return p;
          const nextSteps = createEmptySteps(64);
          for (let i = 0; i < 64; i++) {
            if (i % interval === 0) {
              nextSteps[i] = { active: true, velocity: 108 };
            }
          }
          return { ...p, steps: { ...p.steps, [channelId]: nextSteps } };
        }),
      }),
    }));
  },

  addNote(channelId, note) {
    const id = createNoteId();
    const newNote: PianoNote = { ...note, id };
    set((s) => ({
      selectedNoteIds: [id],
      project: commitProject({
        ...s.project,
        channels: s.project.channels.map((c) =>
          c.id === channelId && c.mode !== 'piano' ? { ...c, mode: 'piano' } : c
        ),
        patterns: s.project.patterns.map((p) => {
          if (p.id !== s.project.activePatternId) return p;
          const list = p.notes[channelId] ?? [];
          return { ...p, notes: { ...p.notes, [channelId]: [...list, newNote] } };
        }),
      }),
    }));
    void audioEngine.auditionNote(channelId, newNote.midi, newNote.velocity, 0.25, {
      pan: newNote.pan,
      finePitch: newNote.finePitch,
      modX: newNote.modX,
      slide: newNote.slide,
    });
    return id;
  },

  updateNote(channelId, noteId, patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) => {
          if (p.id !== s.project.activePatternId) return p;
          const list = p.notes[channelId] ?? [];
          return {
            ...p,
            notes: {
              ...p.notes,
              [channelId]: list.map((n) => (n.id === noteId ? { ...n, ...patch } : n)),
            },
          };
        }),
      }),
    }));
  },

  deleteNote(channelId, noteId) {
    set((s) => ({
      selectedNoteIds: s.selectedNoteIds.filter((id) => id !== noteId),
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) => {
          if (p.id !== s.project.activePatternId) return p;
          const list = p.notes[channelId] ?? [];
          return {
            ...p,
            notes: {
              ...p.notes,
              [channelId]: list.filter((n) => n.id !== noteId),
            },
          };
        }),
      }),
    }));
  },

  duplicateNote(channelId, noteId, offsetBeats, midiOffset) {
    const s = get();
    const pat = s.project.patterns.find((p) => p.id === s.project.activePatternId);
    const src = pat?.notes[channelId]?.find((n) => n.id === noteId);
    if (!src) return null;
    const { id: _id, ...rest } = src;
    return s.addNote(channelId, {
      ...rest,
      midi: Math.max(0, Math.min(127, src.midi + midiOffset)),
      startBeat: Math.max(0, src.startBeat + offsetBeats),
    });
  },

  clearChannelNotes(channelId) {
    set((s) => ({
      selectedNoteIds: [],
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) =>
          p.id === s.project.activePatternId
            ? { ...p, notes: { ...p.notes, [channelId]: [] } }
            : p
        ),
      }),
    }));
  },

  setSelectedNoteIds(ids) {
    set({ selectedNoteIds: ids });
  },

  selectAllNotes(channelId) {
    const s = get();
    const pat = s.project.patterns.find((p) => p.id === s.project.activePatternId);
    const notes = pat?.notes[channelId] ?? [];
    set({ selectedNoteIds: notes.map((n) => n.id) });
  },

  moveSelectedNotes(channelId, deltaBeats, deltaMidi) {
    const selected = new Set(get().selectedNoteIds);
    if (selected.size === 0) return;
    set((s) => ({
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) => {
          if (p.id !== s.project.activePatternId) return p;
          const list = p.notes[channelId] ?? [];
          return {
            ...p,
            notes: {
              ...p.notes,
              [channelId]: list.map((n) =>
                selected.has(n.id)
                  ? {
                      ...n,
                      startBeat: Math.max(0, n.startBeat + deltaBeats),
                      midi: Math.max(24, Math.min(84, n.midi + deltaMidi)),
                    }
                  : n
              ),
            },
          };
        }),
      }),
    }));
  },

  transposeSelectedNotes(channelId, semitones) {
    get().moveSelectedNotes(channelId, 0, semitones);
  },

  humanizeSelectedNotes(channelId, amount = 14) {
    const selected = new Set(get().selectedNoteIds);
    set((s) => ({
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) => {
          if (p.id !== s.project.activePatternId) return p;
          const list = p.notes[channelId] ?? [];
          return {
            ...p,
            notes: {
              ...p.notes,
              [channelId]: list.map((n) => {
                if (selected.size > 0 && !selected.has(n.id)) return n;
                const jitter = Math.round((Math.random() * 2 - 1) * amount);
                return { ...n, velocity: Math.max(15, Math.min(127, n.velocity + jitter)) };
              }),
            },
          };
        }),
      }),
    }));
    get().setToast('Humanized note velocities');
  },

  deleteSelectedNotes(channelId) {
    const selected = new Set(get().selectedNoteIds);
    if (selected.size === 0) return;
    set((s) => ({
      selectedNoteIds: [],
      project: commitProject({
        ...s.project,
        patterns: s.project.patterns.map((p) => {
          if (p.id !== s.project.activePatternId) return p;
          const list = p.notes[channelId] ?? [];
          return {
            ...p,
            notes: { ...p.notes, [channelId]: list.filter((n) => !selected.has(n.id)) },
          };
        }),
      }),
    }));
  },

  copySelectedNotes(channelId) {
    const s = get();
    const selected = new Set(s.selectedNoteIds);
    if (selected.size === 0) return;
    const pat = s.project.patterns.find((p) => p.id === s.project.activePatternId);
    const notes = (pat?.notes[channelId] ?? []).filter((n) => selected.has(n.id));
    if (notes.length === 0) return;
    set({ copiedNotes: notes.map((n) => ({ ...n })) });
    get().setToast(`Copied ${notes.length} note${notes.length > 1 ? 's' : ''}`);
  },

  pasteNotesAtPlayhead(channelId) {
    const s = get();
    if (s.copiedNotes.length === 0) return;
    const minBeat = Math.min(...s.copiedNotes.map((n) => n.startBeat));
    const pat = s.project.patterns.find((p) => p.id === s.project.activePatternId);
    const patLen = pat ? getPatternLengthBeats(pat) : 4;
    const targetBeat = s.project.playbackMode === 'pattern' ? s.currentBeat % patLen : 0;
    const newNotes: PianoNote[] = s.copiedNotes.map((n) => ({
      ...n,
      id: createNoteId(),
      startBeat: Math.max(0, targetBeat + (n.startBeat - minBeat)),
    }));
    set((st) => ({
      selectedNoteIds: newNotes.map((n) => n.id),
      project: commitProject({
        ...st.project,
        patterns: st.project.patterns.map((p) => {
          if (p.id !== st.project.activePatternId) return p;
          const list = p.notes[channelId] ?? [];
          return { ...p, notes: { ...p.notes, [channelId]: [...list, ...newNotes] } };
        }),
      }),
    }));
    get().setToast(`Pasted ${newNotes.length} note${newNotes.length > 1 ? 's' : ''}`);
  },

  duplicateSelectedNotes(channelId) {
    const s = get();
    const selected = new Set(s.selectedNoteIds);
    if (selected.size === 0) return;
    const pat = s.project.patterns.find((p) => p.id === s.project.activePatternId);
    const src = (pat?.notes[channelId] ?? []).filter((n) => selected.has(n.id));
    if (src.length === 0) return;
    const minStart = Math.min(...src.map((n) => n.startBeat));
    const maxEnd = Math.max(...src.map((n) => n.startBeat + n.durationBeats));
    const shift = Math.max(0.25, maxEnd - minStart);
    const clones = src.map((n) => ({
      ...n,
      id: createNoteId(),
      startBeat: n.startBeat + shift,
    }));
    set((st) => ({
      selectedNoteIds: clones.map((n) => n.id),
      project: commitProject({
        ...st.project,
        patterns: st.project.patterns.map((p) => {
          if (p.id !== st.project.activePatternId) return p;
          const list = p.notes[channelId] ?? [];
          return { ...p, notes: { ...p.notes, [channelId]: [...list, ...clones] } };
        }),
      }),
    }));
  },

  addPlaylistBlock(block) {
    const id = createBlockId();
    set((s) => ({
      selectedBlockIds: [id],
      project: commitProject({
        ...s.project,
        playlistBlocks: [...s.project.playlistBlocks, { ...block, id }],
      }),
    }));
    return id;
  },

  updatePlaylistBlock(blockId, patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        playlistBlocks: s.project.playlistBlocks.map((b) =>
          b.id === blockId ? { ...b, ...patch } : b
        ),
      }),
    }));
  },

  deletePlaylistBlock(blockId) {
    set((s) => ({
      selectedBlockIds: s.selectedBlockIds.filter((id) => id !== blockId),
      project: commitProject({
        ...s.project,
        playlistBlocks: s.project.playlistBlocks.filter((b) => b.id !== blockId),
      }),
    }));
  },

  duplicatePlaylistBlock(blockId, startBeat, trackIndex) {
    const src = get().project.playlistBlocks.find((b) => b.id === blockId);
    if (!src) return null;
    const { id: _id, ...rest } = src;
    return get().addPlaylistBlock({
      ...rest,
      startBeat: Math.max(0, startBeat),
      trackIndex: Math.max(0, Math.min(get().project.playlistTracks.length - 1, trackIndex)),
    });
  },

  setSelectedBlockIds(ids) {
    set({ selectedBlockIds: ids });
  },

  selectAllBlocks() {
    set((s) => ({ selectedBlockIds: s.project.playlistBlocks.map((b) => b.id) }));
  },

  moveSelectedBlocks(deltaBeats, deltaTrack) {
    const selected = new Set(get().selectedBlockIds);
    if (selected.size === 0) return;
    set((s) => {
      const maxTrack = s.project.playlistTracks.length - 1;
      return {
        project: commitProject({
          ...s.project,
          playlistBlocks: s.project.playlistBlocks.map((b) =>
            selected.has(b.id)
              ? {
                  ...b,
                  startBeat: Math.max(0, b.startBeat + deltaBeats),
                  trackIndex: Math.max(0, Math.min(maxTrack, b.trackIndex + deltaTrack)),
                }
              : b
          ),
        }),
      };
    });
  },

  deleteSelectedBlocks() {
    const selected = new Set(get().selectedBlockIds);
    if (selected.size === 0) return;
    set((s) => ({
      selectedBlockIds: [],
      project: commitProject({
        ...s.project,
        playlistBlocks: s.project.playlistBlocks.filter((b) => !selected.has(b.id)),
      }),
    }));
  },

  copySelectedBlocks() {
    const s = get();
    const selected = new Set(s.selectedBlockIds);
    const list = s.project.playlistBlocks.filter((b) => selected.has(b.id));
    if (list.length === 0) return;
    set({ copiedBlocks: list.map((b) => ({ ...b })) });
    get().setToast(`Copied ${list.length} clip${list.length > 1 ? 's' : ''}`);
  },

  pasteBlocksAtPlayhead() {
    const s = get();
    if (s.copiedBlocks.length === 0) return;
    const minBeat = Math.min(...s.copiedBlocks.map((b) => b.startBeat));
    const clones: PlaylistBlock[] = s.copiedBlocks.map((b) => ({
      ...b,
      id: createBlockId(),
      startBeat: Math.max(0, s.currentBeat + (b.startBeat - minBeat)),
    }));
    set((st) => ({
      selectedBlockIds: clones.map((b) => b.id),
      project: commitProject({
        ...st.project,
        playlistBlocks: [...st.project.playlistBlocks, ...clones],
      }),
    }));
    get().setToast(`Pasted ${clones.length} clip${clones.length > 1 ? 's' : ''}`);
  },

  duplicateSelectedBlocks() {
    const s = get();
    const selected = new Set(s.selectedBlockIds);
    const src = s.project.playlistBlocks.filter((b) => selected.has(b.id));
    if (src.length === 0) return;
    const minStart = Math.min(...src.map((b) => b.startBeat));
    const maxEnd = Math.max(...src.map((b) => b.startBeat + b.durationBeats));
    const shift = Math.max(1, maxEnd - minStart);
    const clones = src.map((b) => ({
      ...b,
      id: createBlockId(),
      startBeat: b.startBeat + shift,
    }));
    set((st) => ({
      selectedBlockIds: clones.map((b) => b.id),
      project: commitProject({
        ...st.project,
        playlistBlocks: [...st.project.playlistBlocks, ...clones],
      }),
    }));
  },

  togglePlaylistTrackMute(trackIndex) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        playlistTracks: s.project.playlistTracks.map((t, i) =>
          i === trackIndex ? { ...t, muted: !t.muted } : t
        ),
      }),
    }));
  },

  togglePlaylistTrackSolo(trackIndex) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        playlistTracks: s.project.playlistTracks.map((t, i) =>
          i === trackIndex ? { ...t, solo: !t.solo } : t
        ),
      }),
    }));
  },

  renamePlaylistTrack(trackIndex, name) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        playlistTracks: s.project.playlistTracks.map((t, i) =>
          i === trackIndex ? { ...t, name } : t
        ),
      }),
    }));
  },

  // Automation Clips & Recording
  createAutomationClip(target, initialRawValue) {
    const s = get();
    const clipId = createAutomationClipId();
    const norm = normalizeAutomationValue(initialRawValue, target);
    const clipDuration = s.project.loop.enabled && s.project.loop.endBeat > s.project.loop.startBeat
      ? Math.max(4, s.project.loop.endBeat - s.project.loop.startBeat)
      : 8;

    const newClip: AutomationClipData = {
      id: clipId,
      name: target.label,
      color: '#f5b841',
      target,
      points: [
        { id: createAutomationPointId(), beat: 0, value: norm, curve: 'linear' },
        { id: createAutomationPointId(), beat: clipDuration, value: norm, curve: 'linear' },
      ],
    };

    // Place on an existing Automation track if available, otherwise track 2 or add a new track
    let autoTrackIdx = s.project.playlistTracks.findIndex((t) =>
      t.name.toLowerCase().includes('auto')
    );
    const playlistTracks = [...s.project.playlistTracks];
    if (autoTrackIdx < 0) {
      if (playlistTracks.length < 16) {
        autoTrackIdx = playlistTracks.length;
        playlistTracks.push({
          id: `pt_auto_${Date.now().toString(36)}`,
          name: `Auto: ${target.label}`,
          muted: false,
          solo: false,
        });
      } else {
        autoTrackIdx = playlistTracks.length - 1;
      }
    }

    const block: PlaylistBlock = {
      id: createBlockId(),
      kind: 'automation',
      trackIndex: autoTrackIdx,
      startBeat: s.project.loop.enabled ? s.project.loop.startBeat : 0,
      durationBeats: clipDuration,
      automationClipId: clipId,
      label: target.label,
      color: newClip.color,
    };

    set((st) => ({
      panels: { ...st.panels, playlist: true },
      activePanel: 'playlist',
      selectedBlockIds: [block.id],
      project: commitProject({
        ...st.project,
        playlistTracks,
        playlistBlocks: [...st.project.playlistBlocks, block],
        automationClips: [...(st.project.automationClips ?? []), newClip],
      }),
    }));
    get().setToast(`Created automation clip: ${target.label}`);
    return clipId;
  },

  updateAutomationClip(clipId, patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        automationClips: (s.project.automationClips ?? []).map((c) =>
          c.id === clipId ? { ...c, ...patch } : c
        ),
      }),
    }));
  },

  deleteAutomationClip(clipId) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        automationClips: (s.project.automationClips ?? []).filter((c) => c.id !== clipId),
        playlistBlocks: s.project.playlistBlocks.filter((b) => b.automationClipId !== clipId),
      }),
    }));
  },

  addAutomationPoint(clipId, beat, value, curve = 'linear') {
    const id = createAutomationPointId();
    set((s) => ({
      project: commitProject({
        ...s.project,
        automationClips: (s.project.automationClips ?? []).map((c) => {
          if (c.id !== clipId) return c;
          const pt: AutomationPoint = {
            id,
            beat: Math.max(0, beat),
            value: Math.max(0, Math.min(1, value)),
            curve,
          };
          return { ...c, points: sortAutomationPoints([...c.points, pt]) };
        }),
      }),
    }));
    return id;
  },

  updateAutomationPoint(clipId, pointId, patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        automationClips: (s.project.automationClips ?? []).map((c) => {
          if (c.id !== clipId) return c;
          const updated = c.points.map((pt) => (pt.id === pointId ? { ...pt, ...patch } : pt));
          return { ...c, points: sortAutomationPoints(updated) };
        }),
      }),
    }));
  },

  deleteAutomationPoint(clipId, pointId) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        automationClips: (s.project.automationClips ?? []).map((c) => {
          if (c.id !== clipId) return c;
          if (c.points.length <= 2) return c; // Keep minimum 2 endpoints
          return { ...c, points: c.points.filter((pt) => pt.id !== pointId) };
        }),
      }),
    }));
  },

  toggleArmTarget(target) {
    const key = getAutomationTargetKey(target);
    set((s) => {
      const prev = s.project.armedTargets ?? [];
      const exists = prev.some((t) => getAutomationTargetKey(t) === key);
      const next = exists
        ? prev.filter((t) => getAutomationTargetKey(t) !== key)
        : [...prev, target];
      s.setToast(exists ? `Unarmed ${target.label}` : `Armed ${target.label} for automation recording`);
      return { project: commitProject({ ...s.project, armedTargets: next }, false, false) };
    });
  },

  isTargetArmed(target) {
    const key = getAutomationTargetKey(target);
    return (get().project.armedTargets ?? []).some((t) => getAutomationTargetKey(t) === key);
  },

  setAutomationRecordRate(stepsPerBeat) {
    set((s) => ({
      project: commitProject({ ...s.project, automationRecordRate: Math.max(1, Math.min(16, stepsPerBeat)) }, false, false),
    }));
  },

  recordAutomationSample(target, rawValue) {
    const s = get();
    if (!s.isRecording || !s.isPlaying) return;
    if (!s.isTargetArmed(target)) return;

    const key = getAutomationTargetKey(target);
    const clips = s.project.automationClips ?? [];
    let clip = clips.find((c) => getAutomationTargetKey(c.target) === key);
    if (!clip) {
      const newId = s.createAutomationClip(target, rawValue);
      clip = get().project.automationClips?.find((c) => c.id === newId);
      if (!clip) return;
    }

    const block = get().project.playlistBlocks.find((b) => b.automationClipId === clip!.id);
    if (!block) return;

    const rate = Math.max(1, s.project.automationRecordRate ?? 4);
    const relBeat = Math.max(0, Math.min(block.durationBeats, s.currentBeat - block.startBeat));
    const qBeat = Math.round(relBeat * rate) / rate;
    const norm = normalizeAutomationValue(rawValue, target);

    const existing = clip.points.find((pt) => Math.abs(pt.beat - qBeat) < 0.01);
    if (existing) {
      s.updateAutomationPoint(clip.id, existing.id, { value: norm });
    } else {
      s.addAutomationPoint(clip.id, qBeat, norm, 'linear');
    }
    audioEngine.applyLiveAutomationNormalized(target, norm);
  },

  // Mixer & Routing Matrix
  updateMixerTrack(index, patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        mixerTracks: s.project.mixerTracks.map((t, i) => (i === index ? { ...t, ...patch } : t)),
      }),
    }));
  },

  resetMixerTrackFx(index) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        mixerTracks: s.project.mixerTracks.map((t, i) =>
          i === index
            ? {
                ...t,
                inserts: [createDefaultInsertEffect('none'), createDefaultInsertEffect('none')],
              }
            : t
        ),
      }),
    }));
    get().setToast(`Cleared FX on Insert ${index + 1}`);
  },

  setRouteToMaster(index, routeToMaster) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        mixerTracks: s.project.mixerTracks.map((t, i) =>
          i === index ? { ...t, routeToMaster } : t
        ),
      }),
    }));
  },

  addMixerRoute(sourceIndex, destination, preFader = false) {
    const s = get();
    if (destination.kind === 'track') {
      if (wouldCreateRoutingCycle(s.project.mixerTracks, sourceIndex, destination.trackIndex)) {
        s.setToast('Routing blocked: would create a feedback cycle');
        return false;
      }
    }
    const route: MixerSendRoute = {
      id: `rt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      destination,
      level: 0.75,
      preFader,
    };
    set((st) => ({
      project: commitProject({
        ...st.project,
        mixerTracks: st.project.mixerTracks.map((t, i) =>
          i === sourceIndex ? { ...t, routes: [...(t.routes ?? []), route] } : t
        ),
      }),
    }));
    return true;
  },

  updateMixerRoute(sourceIndex, routeId, patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        mixerTracks: s.project.mixerTracks.map((t, i) => {
          if (i !== sourceIndex) return t;
          return {
            ...t,
            routes: (t.routes ?? []).map((r) => (r.id === routeId ? { ...r, ...patch } : r)),
          };
        }),
      }),
    }));
  },

  removeMixerRoute(sourceIndex, routeId) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        mixerTracks: s.project.mixerTracks.map((t, i) => {
          if (i !== sourceIndex) return t;
          return {
            ...t,
            routes: (t.routes ?? []).filter((r) => r.id !== routeId),
          };
        }),
      }),
    }));
  },

  updateSidechain(index, patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        mixerTracks: s.project.mixerTracks.map((t, i) => {
          if (i !== index) return t;
          const prev = t.sidechain ?? {
            enabled: false,
            sourceTrackIndex: 0,
            depthDb: -6,
            attackMs: 4,
            releaseMs: 140,
          };
          const nextSource = patch.sourceTrackIndex ?? prev.sourceTrackIndex;
          if (nextSource === index && (patch.enabled ?? prev.enabled)) {
            s.setToast('A mixer track cannot duck to itself');
            return t;
          }
          return { ...t, sidechain: { ...prev, ...patch } };
        }),
      }),
    }));
  },

  updateInsertEffect(trackIndex, slotIndex, patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        mixerTracks: s.project.mixerTracks.map((t, i) => {
          if (i !== trackIndex) return t;
          const nextInserts: [InsertEffect, InsertEffect] = [
            { ...t.inserts[0] },
            { ...t.inserts[1] },
          ];
          nextInserts[slotIndex] = { ...nextInserts[slotIndex], ...patch };
          return { ...t, inserts: nextInserts };
        }),
      }),
    }));
  },

  setInsertEffectType(trackIndex, slotIndex, type) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        mixerTracks: s.project.mixerTracks.map((t, i) => {
          if (i !== trackIndex) return t;
          const nextInserts: [InsertEffect, InsertEffect] = [
            { ...t.inserts[0] },
            { ...t.inserts[1] },
          ];
          nextInserts[slotIndex] = createDefaultInsertEffect(type);
          return { ...t, inserts: nextInserts };
        }),
      }),
    }));
  },

  updateSends(patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        sends: {
          reverb: { ...s.project.sends.reverb, ...(patch.reverb ?? {}) },
          delay: { ...s.project.sends.delay, ...(patch.delay ?? {}) },
        },
      }),
    }));
  },

  updateMaster(patch) {
    set((s) => ({
      project: commitProject({
        ...s.project,
        master: { ...s.project.master, ...patch },
      }),
    }));
  },
}));

let runtimeInitialized = false;
export function initDawRuntime(): () => void {
  if (runtimeInitialized) return () => {};
  runtimeInitialized = true;

  midiManager.setChannelResolver(() => useDawStore.getState().project.selectedChannelId);

  const unsubEngine = audioEngine.subscribe((evt) => {
    if (evt.type === 'playhead') {
      useDawStore.setState({
        currentBeat: evt.snapshot.beat,
        currentStep: evt.snapshot.stepInPattern,
        isPlaying: evt.snapshot.isPlaying,
      });
    }
  });

  void loadLatestProjectFromDB()
    .then((saved) => {
      if (saved) {
        useDawStore.getState().loadProject(saved, true);
      }
    })
    .catch(() => {
      // Keep Demo — 808 Bass project
    });

  const autosaveTimer = window.setInterval(() => {
    const state = useDawStore.getState();
    void saveProjectToDB(state.project, AUTOSAVE_ID)
      .then(() => {
        useDawStore.getState().markSaved();
      })
      .catch(() => {
        // Ignore quota errors silently
      });
  }, 10000);

  return () => {
    unsubEngine();
    window.clearInterval(autosaveTimer);
    runtimeInitialized = false;
  };
}
