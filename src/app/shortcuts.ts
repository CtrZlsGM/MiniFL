/**
 * @file src/app/shortcuts.ts
 * @role Global FL Studio keyboard shortcuts (Space, F5–F9, Ctrl+S/O/Z/Y/A/C/V/D, Arrow transpose, Delete, Alt+V) and QWERTY typing-to-piano note auditioning.
 * @publicAPI installKeyboardShortcuts
 */

import { audioEngine } from '../audio/engine';
import { saveProjectToDB } from '../model/persistence';
import { useDawStore } from '../state/store';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

const KEY_TO_SEMITONE: Record<string, number> = {
  z: 0,
  s: 1,
  x: 2,
  d: 3,
  c: 4,
  v: 5,
  g: 6,
  b: 7,
  h: 8,
  n: 9,
  j: 10,
  m: 11,
  ',': 12,
  q: 12,
  '2': 13,
  w: 14,
  '3': 15,
  e: 16,
  r: 17,
  '5': 18,
  t: 19,
  '6': 20,
  y: 21,
  '7': 22,
  u: 23,
  i: 24,
  '9': 25,
  o: 26,
  '0': 27,
  p: 28,
};

export function installKeyboardShortcuts(): () => void {
  const heldKeys = new Set<string>();

  const onKeyDown = (e: KeyboardEvent) => {
    const store = useDawStore.getState();
    const lower = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;

    if (mod && lower === 's') {
      e.preventDefault();
      void saveProjectToDB(store.project)
        .then(() => {
          store.markSaved();
          store.setToast(`Saved "${store.project.name}" to IndexedDB`);
        })
        .catch(() => {
          store.setToast('Failed to save project');
        });
      return;
    }

    if (mod && lower === 'o') {
      e.preventDefault();
      store.setProjectsModalOpen(true);
      return;
    }

    if (mod && lower === 'z') {
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      if (e.shiftKey) store.redo();
      else store.undo();
      return;
    }
    if (mod && lower === 'y') {
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      store.redo();
      return;
    }

    if (e.altKey && lower === 'v') {
      e.preventDefault();
      store.toggleGhostNotes();
      return;
    }

    if (isTypingTarget(e.target)) return;

    // Multi-select clipboard & editing shortcuts
    if (mod && lower === 'a') {
      e.preventDefault();
      if (store.activePanel === 'playlist') {
        store.selectAllBlocks();
      } else {
        store.selectAllNotes(store.project.selectedChannelId);
      }
      return;
    }
    if (mod && lower === 'c') {
      if (store.activePanel === 'playlist' && store.selectedBlockIds.length > 0) {
        e.preventDefault();
        store.copySelectedBlocks();
        return;
      }
      if (store.selectedNoteIds.length > 0) {
        e.preventDefault();
        store.copySelectedNotes(store.project.selectedChannelId);
        return;
      }
    }
    if (mod && lower === 'v') {
      if (store.activePanel === 'playlist' && store.copiedBlocks.length > 0) {
        e.preventDefault();
        store.pasteBlocksAtPlayhead();
        return;
      }
      if (store.copiedNotes.length > 0) {
        e.preventDefault();
        store.pasteNotesAtPlayhead(store.project.selectedChannelId);
        return;
      }
    }
    if (mod && lower === 'd') {
      if (store.activePanel === 'playlist' && store.selectedBlockIds.length > 0) {
        e.preventDefault();
        store.duplicateSelectedBlocks();
        return;
      }
      if (store.selectedNoteIds.length > 0) {
        e.preventDefault();
        store.duplicateSelectedNotes(store.project.selectedChannelId);
        return;
      }
    }

    switch (e.key) {
      case ' ':
        e.preventDefault();
        void store.togglePlay();
        return;
      case 'Delete':
      case 'Backspace':
        if (store.activePanel === 'playlist' && store.selectedBlockIds.length > 0) {
          e.preventDefault();
          store.deleteSelectedBlocks();
          return;
        }
        if (store.activePanel === 'pianoRoll' && store.selectedNoteIds.length > 0) {
          e.preventDefault();
          store.deleteSelectedNotes(store.project.selectedChannelId);
          return;
        }
        return;
      case 'ArrowUp':
        if (store.activePanel === 'pianoRoll' && store.selectedNoteIds.length > 0) {
          e.preventDefault();
          store.transposeSelectedNotes(store.project.selectedChannelId, e.shiftKey ? 12 : 1);
          return;
        }
        return;
      case 'ArrowDown':
        if (store.activePanel === 'pianoRoll' && store.selectedNoteIds.length > 0) {
          e.preventDefault();
          store.transposeSelectedNotes(store.project.selectedChannelId, e.shiftKey ? -12 : -1);
          return;
        }
        return;
      case 'F5':
        e.preventDefault();
        store.togglePanel('playlist');
        return;
      case 'F6':
        e.preventDefault();
        store.togglePanel('channelRack');
        return;
      case 'F7':
        e.preventDefault();
        store.togglePanel('pianoRoll');
        return;
      case 'F8':
        e.preventDefault();
        store.toggleBrowser();
        return;
      case 'F9':
        e.preventDefault();
        store.togglePanel('mixer');
        return;
      case 'Escape':
        store.setSettingsChannelId(null);
        store.setProjectsModalOpen(false);
        store.setExportModalOpen(false);
        store.setMidiPanelOpen(false);
        store.setSelectedNoteIds([]);
        store.setSelectedBlockIds([]);
        return;
      case '[':
        store.setTypingOctave(store.typingOctave - 1);
        store.setToast(`Typing keyboard octave: C${Math.max(1, store.typingOctave - 1)}`);
        return;
      case ']':
        store.setTypingOctave(store.typingOctave + 1);
        store.setToast(`Typing keyboard octave: C${Math.min(6, store.typingOctave + 1)}`);
        return;
    }

    if (
      store.typingKeyboardEnabled &&
      !mod &&
      !e.altKey &&
      lower in KEY_TO_SEMITONE &&
      !heldKeys.has(lower)
    ) {
      heldKeys.add(lower);
      const baseMidi = (store.typingOctave + 1) * 12;
      const midi = Math.max(12, Math.min(108, baseMidi + KEY_TO_SEMITONE[lower]));
      void audioEngine.auditionNote(store.project.selectedChannelId, midi, 108, 0.36);
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    heldKeys.delete(e.key.toLowerCase());
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}
