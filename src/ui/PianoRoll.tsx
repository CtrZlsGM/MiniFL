/**
 * @file src/ui/PianoRoll.tsx
 * @role FL-style Piano Roll with slide notes (triangle + glide connector curve), 3 collapsible attribute lanes (Pan/Fine Pitch/Mod X), marquee multi-select, copy/paste/transpose/humanize, right-click context menu, ghost notes (Alt+V), scale highlighting, chord stamp, and time-sig ruler.
 * @publicAPI PianoRoll
 */

import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Ghost, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { audioEngine } from '../audio/engine';
import {
  getSnapBeats,
  isBlackKey,
  midiToNoteName,
  NOTE_NAMES,
  PIANO_MAX_MIDI,
  PIANO_MIN_MIDI,
  PianoNote,
  snapBeatValue,
  SnapDivision,
} from '../model/notes';
import { getBeatsPerBar, getPatternLengthBeats } from '../model/pattern';
import { selectActivePattern, selectSelectedChannel } from '../state/selectors';
import { useDawStore } from '../state/store';
import { ContextMenu, ContextMenuItem } from './ContextMenu';
import { NoteAttributeMode, VelocityLane } from './VelocityLane';

const ROW_HEIGHT = 16;
const KEY_WIDTH = 52;
const SNAP_OPTIONS: SnapDivision[] = ['1/4', '1/8', '1/16', '1/32', 'off'];

type ScaleType = 'off' | 'minor' | 'major' | 'dorian' | 'pentatonic' | 'harmonicMin';
const SCALE_INTERVALS: Record<ScaleType, number[]> = {
  off: [],
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  pentatonic: [0, 3, 5, 7, 10],
  harmonicMin: [0, 2, 3, 5, 7, 8, 11],
};

type ChordStamp = 'single' | 'maj' | 'min' | 'maj7' | 'min7' | 'sus4' | 'fifth';
const CHORD_INTERVALS: Record<ChordStamp, number[]> = {
  single: [0],
  maj: [0, 4, 7],
  min: [0, 3, 7],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  sus4: [0, 5, 7],
  fifth: [0, 7],
};

export const PianoRoll: React.FC = () => {
  const project = useDawStore((s) => s.project);
  const activePattern = useDawStore(selectActivePattern);
  const selectedChannel = useDawStore(selectSelectedChannel);
  const snap = useDawStore((s) => s.snap);
  const setSnap = useDawStore((s) => s.setSnap);
  const pianoRollZoom = useDawStore((s) => s.pianoRollZoom);
  const setPianoRollZoom = useDawStore((s) => s.setPianoRollZoom);
  const currentBeat = useDawStore((s) => s.currentBeat);
  const ghostNotesEnabled = useDawStore((s) => s.ghostNotesEnabled);
  const toggleGhostNotes = useDawStore((s) => s.toggleGhostNotes);
  const selectedNoteIds = useDawStore((s) => s.selectedNoteIds);
  const setSelectedNoteIds = useDawStore((s) => s.setSelectedNoteIds);

  const selectChannel = useDawStore((s) => s.selectChannel);
  const addNote = useDawStore((s) => s.addNote);
  const updateNote = useDawStore((s) => s.updateNote);
  const deleteNote = useDawStore((s) => s.deleteNote);
  const duplicateNote = useDawStore((s) => s.duplicateNote);
  const moveSelectedNotes = useDawStore((s) => s.moveSelectedNotes);
  const transposeSelectedNotes = useDawStore((s) => s.transposeSelectedNotes);
  const humanizeSelectedNotes = useDawStore((s) => s.humanizeSelectedNotes);
  const deleteSelectedNotes = useDawStore((s) => s.deleteSelectedNotes);
  const copySelectedNotes = useDawStore((s) => s.copySelectedNotes);
  const pasteNotesAtPlayhead = useDawStore((s) => s.pasteNotesAtPlayhead);
  const duplicateSelectedNotes = useDawStore((s) => s.duplicateSelectedNotes);
  const selectAllNotes = useDawStore((s) => s.selectAllNotes);
  const clearChannelNotes = useDawStore((s) => s.clearChannelNotes);
  const seek = useDawStore((s) => s.seek);
  const focusPanel = useDawStore((s) => s.focusPanel);

  const [lastDurationBeats, setLastDurationBeats] = useState(0.5);
  const [scaleRoot, setScaleRoot] = useState<number>(0); // C
  const [scaleType, setScaleType] = useState<ScaleType>('minor');
  const [chordStamp, setChordStamp] = useState<ChordStamp>('single');
  const [attrOpen, setAttrOpen] = useState(false);
  const [extraLanes, setExtraLanes] = useState<Record<Exclude<NoteAttributeMode, 'velocity'>, boolean>>({
    pan: true,
    finePitch: false,
    modX: false,
  });
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [noteMenu, setNoteMenu] = useState<{ x: number; y: number; note: PianoNote } | null>(null);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const pitches = useMemo(() => {
    const arr: number[] = [];
    for (let m = PIANO_MAX_MIDI; m >= PIANO_MIN_MIDI; m--) {
      arr.push(m);
    }
    return arr;
  }, []);

  const inScaleSet = useMemo(() => {
    if (scaleType === 'off') return null;
    const s = new Set<number>();
    for (const iv of SCALE_INTERVALS[scaleType]) {
      s.add((scaleRoot + iv) % 12);
    }
    return s;
  }, [scaleRoot, scaleType]);

  const notes = useMemo(
    () => activePattern.notes[selectedChannel.id] ?? [],
    [activePattern.notes, selectedChannel.id]
  );

  // Build slide connector curves from previous chronological note
  const slideConnectors = useMemo(() => {
    const sorted = [...notes].sort((a, b) => a.startBeat - b.startBeat);
    const conns: Array<{ key: string; d: string }> = [];
    for (let i = 1; i < sorted.length; i++) {
      const curr = sorted[i];
      if (!curr.slide) continue;
      const prev = sorted[i - 1];
      const x1 = (prev.startBeat + Math.min(prev.durationBeats, curr.startBeat - prev.startBeat + 0.1)) * pianoRollZoom;
      const y1 = (PIANO_MAX_MIDI - prev.midi) * ROW_HEIGHT + ROW_HEIGHT / 2;
      const x2 = curr.startBeat * pianoRollZoom + 6;
      const y2 = (PIANO_MAX_MIDI - curr.midi) * ROW_HEIGHT + ROW_HEIGHT / 2;
      const mx = (x1 + x2) / 2;
      conns.push({
        key: `${prev.id}_${curr.id}`,
        d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${mx.toFixed(1)} ${y1.toFixed(1)}, ${mx.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      });
    }
    return conns;
  }, [notes, pianoRollZoom]);

  const ghostNotes = useMemo(() => {
    if (!ghostNotesEnabled) return [];
    const list: Array<{ note: PianoNote; key: string }> = [];
    for (const ch of project.channels) {
      if (ch.id === selectedChannel.id) continue;
      const chNotes = activePattern.notes[ch.id] ?? [];
      for (const n of chNotes) {
        list.push({ note: n, key: `${ch.id}_${n.id}` });
      }
    }
    return list;
  }, [ghostNotesEnabled, project.channels, activePattern.notes, selectedChannel.id]);

  const beatsPerBar = getBeatsPerBar(activePattern.timeSignature);
  const patLenBeats = Math.max(1, getPatternLengthBeats(activePattern));
  const totalBeats = Math.max(8, Math.ceil((patLenBeats + 4) / beatsPerBar) * beatsPerBar);
  const gridWidth = totalBeats * pianoRollZoom;
  const gridHeight = pitches.length * ROW_HEIGHT;
  const playheadBeat = currentBeat % patLenBeats;
  const selectedSet = useMemo(() => new Set(selectedNoteIds), [selectedNoteIds]);

  const handleGridMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    focusPanel('pianoRoll');
    if (e.button !== 0 || !gridRef.current) return;
    const rect = gridRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Shift+drag starts a marquee multi-select box
    if (e.shiftKey) {
      e.preventDefault();
      const startX = x;
      const startY = y;
      setMarquee({ x1: startX, y1: startY, x2: startX, y2: startY });

      const onMove = (ev: MouseEvent) => {
        const cx = Math.max(0, Math.min(gridWidth, ev.clientX - rect.left));
        const cy = Math.max(0, Math.min(gridHeight, ev.clientY - rect.top));
        setMarquee({ x1: startX, y1: startY, x2: cx, y2: cy });
      };

      const onUp = (ev: MouseEvent) => {
        const cx = Math.max(0, Math.min(gridWidth, ev.clientX - rect.left));
        const cy = Math.max(0, Math.min(gridHeight, ev.clientY - rect.top));
        const minX = Math.min(startX, cx);
        const maxX = Math.max(startX, cx);
        const minY = Math.min(startY, cy);
        const maxY = Math.max(startY, cy);
        const hits: string[] = [];
        for (const n of notes) {
          const nLeft = n.startBeat * pianoRollZoom;
          const nRight = nLeft + n.durationBeats * pianoRollZoom;
          const nTop = (PIANO_MAX_MIDI - n.midi) * ROW_HEIGHT;
          const nBot = nTop + ROW_HEIGHT;
          if (nRight >= minX && nLeft <= maxX && nBot >= minY && nTop <= maxY) {
            hits.push(n.id);
          }
        }
        setSelectedNoteIds(hits);
        setMarquee(null);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    // Normal click: add note / chord stamp
    const beat = snapBeatValue(x / pianoRollZoom, snap);
    const rowIdx = Math.floor(y / ROW_HEIGHT);
    const rootMidi = PIANO_MAX_MIDI - Math.max(0, Math.min(pitches.length - 1, rowIdx));
    const intervals = CHORD_INTERVALS[chordStamp];
    for (const iv of intervals) {
      const midi = Math.max(PIANO_MIN_MIDI, Math.min(PIANO_MAX_MIDI, rootMidi + iv));
      addNote(selectedChannel.id, {
        midi,
        startBeat: beat,
        durationBeats: chordStamp === 'single' ? lastDurationBeats : Math.max(lastDurationBeats, 1),
        velocity: 100,
      });
    }
  };

  const handleNoteMouseDown = (
    e: React.MouseEvent<HTMLDivElement>,
    note: PianoNote,
    mode: 'move' | 'resize'
  ) => {
    focusPanel('pianoRoll');
    e.stopPropagation();
    if (e.button === 2) {
      e.preventDefault();
      if (!selectedSet.has(note.id)) {
        setSelectedNoteIds([note.id]);
      }
      setNoteMenu({ x: e.clientX, y: e.clientY, note });
      return;
    }
    if (e.button !== 0) return;

    const isMultiMove = selectedSet.has(note.id) && selectedNoteIds.length > 1 && mode === 'move';
    if (!selectedSet.has(note.id)) {
      if (e.shiftKey) setSelectedNoteIds([...selectedNoteIds, note.id]);
      else setSelectedNoteIds([note.id]);
    }

    const startX = e.clientX;
    const startY = e.clientY;
    let targetId = note.id;
    const origStart = note.startBeat;
    const origMidi = note.midi;
    const origDur = note.durationBeats;
    let lastDeltaBeat = 0;
    let lastDeltaMidi = 0;

    if (mode === 'move' && (e.ctrlKey || e.metaKey)) {
      const dupId = duplicateNote(selectedChannel.id, note.id, 0, 0);
      if (dupId) targetId = dupId;
    }

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (mode === 'move') {
        if (isMultiMove) {
          const rawBeatDelta = dx / pianoRollZoom;
          const stepGrid = snap === 'off' ? 0.0625 : getSnapBeats(snap);
          const snappedDelta = Math.round(rawBeatDelta / stepGrid) * stepGrid;
          const midiDelta = Math.round(-dy / ROW_HEIGHT);
          const dBeat = snappedDelta - lastDeltaBeat;
          const dMidi = midiDelta - lastDeltaMidi;
          if (Math.abs(dBeat) > 0.001 || dMidi !== 0) {
            moveSelectedNotes(selectedChannel.id, dBeat, dMidi);
            lastDeltaBeat = snappedDelta;
            lastDeltaMidi = midiDelta;
          }
        } else {
          const nextBeat = snapBeatValue(origStart + dx / pianoRollZoom, snap);
          const midiDelta = Math.round(-dy / ROW_HEIGHT);
          const nextMidi = Math.max(PIANO_MIN_MIDI, Math.min(PIANO_MAX_MIDI, origMidi + midiDelta));
          updateNote(selectedChannel.id, targetId, { startBeat: nextBeat, midi: nextMidi });
        }
      } else {
        const minGrid = snap === 'off' ? 0.0625 : getSnapBeats(snap);
        const rawDur = origDur + dx / pianoRollZoom;
        const snappedDur =
          snap === 'off'
            ? Math.max(0.0625, rawDur)
            : Math.max(minGrid, Math.round(rawDur / minGrid) * minGrid);
        updateNote(selectedChannel.id, targetId, { durationBeats: snappedDur });
        setLastDurationBeats(snappedDur);
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const snapDivisionsPerBeat = snap === 'off' ? 4 : Math.round(1 / getSnapBeats(snap));
  const numBars = Math.ceil(totalBeats / beatsPerBar);

  const noteMenuItems: ContextMenuItem[] = noteMenu
    ? [
        {
          id: 'toggle-slide',
          label: 'Slide (Portamento Glide)',
          checked: Boolean(noteMenu.note.slide),
          onSelect: () =>
            updateNote(selectedChannel.id, noteMenu.note.id, { slide: !noteMenu.note.slide }),
        },
        { id: 'd1', divider: true },
        {
          id: 'copy',
          label: 'Copy Selected',
          shortcut: 'Ctrl+C',
          onSelect: () => copySelectedNotes(selectedChannel.id),
        },
        {
          id: 'paste',
          label: 'Paste at Playhead',
          shortcut: 'Ctrl+V',
          onSelect: () => pasteNotesAtPlayhead(selectedChannel.id),
        },
        {
          id: 'dup',
          label: 'Duplicate',
          shortcut: 'Ctrl+D',
          onSelect: () => duplicateSelectedNotes(selectedChannel.id),
        },
        {
          id: 'sel-all',
          label: 'Select All Notes',
          shortcut: 'Ctrl+A',
          onSelect: () => selectAllNotes(selectedChannel.id),
        },
        { id: 'd2', divider: true },
        {
          id: 'tp-up',
          label: 'Transpose +1 st',
          shortcut: '↑',
          onSelect: () => transposeSelectedNotes(selectedChannel.id, 1),
        },
        {
          id: 'tp-dn',
          label: 'Transpose -1 st',
          shortcut: '↓',
          onSelect: () => transposeSelectedNotes(selectedChannel.id, -1),
        },
        {
          id: 'tp-oct-up',
          label: 'Transpose +1 Oct',
          shortcut: 'Shift+↑',
          onSelect: () => transposeSelectedNotes(selectedChannel.id, 12),
        },
        {
          id: 'tp-oct-dn',
          label: 'Transpose -1 Oct',
          shortcut: 'Shift+↓',
          onSelect: () => transposeSelectedNotes(selectedChannel.id, -12),
        },
        {
          id: 'humanize',
          label: 'Humanize Velocity',
          onSelect: () => humanizeSelectedNotes(selectedChannel.id, 16),
        },
        { id: 'd3', divider: true },
        {
          id: 'del',
          label: selectedNoteIds.length > 1 ? `Delete ${selectedNoteIds.length} Notes` : 'Delete Note',
          shortcut: 'Del',
          danger: true,
          onSelect: () => {
            if (selectedNoteIds.length > 1) deleteSelectedNotes(selectedChannel.id);
            else deleteNote(selectedChannel.id, noteMenu.note.id);
          },
        },
      ]
    : [];

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#18181d]">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#202026] border-b border-[#2a2a32] shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0 text-xs">
          <span
            className="w-2.5 h-2.5 rounded-[2px] shrink-0"
            style={{ backgroundColor: selectedChannel.color }}
          />
          <select
            value={selectedChannel.id}
            onChange={(e) => selectChannel(e.target.value)}
            aria-label="Piano roll channel"
            className="bg-[#151519] border border-[#2a2a32] rounded px-2 py-0.5 text-xs text-[#e6e6ec] focus:outline-none focus:border-[#e0913a]"
          >
            {project.channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={toggleGhostNotes}
            title="Toggle Ghost Notes from other channels (Alt+V)"
            className={`flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border text-[10px] font-medium transition-colors ${
              ghostNotesEnabled
                ? 'bg-[#7aa2f7]/20 border-[#7aa2f7]/60 text-[#7aa2f7]'
                : 'bg-[#151519] border-[#2a2a32] text-[#757888] hover:text-[#e6e6ec]'
            }`}
          >
            <Ghost className="w-3 h-3" />
            <span className="hidden xl:inline">Ghost</span>
          </button>

          <div className="flex items-center gap-1 text-[10px] text-[#8b8d9c]">
            <select
              value={scaleRoot}
              onChange={(e) => setScaleRoot(Number(e.target.value))}
              aria-label="Scale root"
              className="bg-[#151519] border border-[#2a2a32] rounded px-1 py-0.5 font-mono text-[#e6e6ec]"
            >
              {NOTE_NAMES.map((nm, i) => (
                <option key={nm} value={i}>
                  {nm}
                </option>
              ))}
            </select>
            <select
              value={scaleType}
              onChange={(e) => setScaleType(e.target.value as ScaleType)}
              aria-label="Scale highlight"
              className="bg-[#151519] border border-[#2a2a32] rounded px-1.5 py-0.5 text-[10px] text-[#e6e6ec]"
            >
              <option value="off">No Scale</option>
              <option value="minor">Minor</option>
              <option value="major">Major</option>
              <option value="dorian">Dorian</option>
              <option value="pentatonic">Pent</option>
              <option value="harmonicMin">Harm Min</option>
            </select>
          </div>

          <select
            value={chordStamp}
            onChange={(e) => setChordStamp(e.target.value as ChordStamp)}
            title="Stamp a note or chord on click"
            aria-label="Chord stamp tool"
            className="bg-[#151519] border border-[#2a2a32] rounded px-1.5 py-0.5 text-[10px] text-[#e0913a]"
          >
            <option value="single">Note</option>
            <option value="maj">Maj</option>
            <option value="min">Min</option>
            <option value="maj7">Maj7</option>
            <option value="min7">Min7</option>
            <option value="sus4">Sus4</option>
            <option value="fifth">5th</option>
          </select>

          {selectedNoteIds.length > 0 && (
            <span className="text-[10px] font-mono text-[#9ece6a] px-1.5 py-0.5 bg-[#9ece6a]/10 border border-[#9ece6a]/30 rounded">
              {selectedNoteIds.length} sel
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 text-[10px] text-[#8b8d9c]">
            <span>Snap</span>
            <select
              value={snap}
              onChange={(e) => setSnap(e.target.value as SnapDivision)}
              className="bg-[#151519] border border-[#2a2a32] rounded px-1.5 py-0.5 text-[10px] font-mono text-[#e6e6ec]"
            >
              {SNAP_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-0.5 bg-[#151519] border border-[#2a2a32] rounded p-0.5">
            <button
              type="button"
              onClick={() => setPianoRollZoom(pianoRollZoom - 20)}
              title="Zoom out"
              className="p-0.5 text-[#8b8d9c] hover:text-white"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPianoRollZoom(pianoRollZoom + 20)}
              title="Zoom in"
              className="p-0.5 text-[#8b8d9c] hover:text-white"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => clearChannelNotes(selectedChannel.id)}
            title="Clear channel notes in this pattern"
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#25252d] hover:bg-[#f7768e]/20 text-[10px] text-[#a5a8b8] hover:text-[#f7768e]"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Main Scrollable Grid */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-auto relative">
        <div className="flex flex-col min-w-max">
          {/* Timeline Ruler */}
          <div className="flex sticky top-0 z-20 bg-[#222229] border-b border-[#2a2a32] h-5">
            <div
              className="sticky left-0 z-30 bg-[#222229] border-r border-[#2a2a32] shrink-0"
              style={{ width: KEY_WIDTH }}
            />
            <div
              className="relative cursor-ew-resize select-none"
              style={{ width: gridWidth }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                const rulerEl = e.currentTarget;
                const scrub = (clientX: number, snapGrid: boolean) => {
                  const rect = rulerEl.getBoundingClientRect();
                  const rawBeat = Math.max(0, Math.min(patLenBeats, (clientX - rect.left) / pianoRollZoom));
                  seek(snapGrid ? snapBeatValue(rawBeat, snap) : rawBeat);
                };
                scrub(e.clientX, e.shiftKey);
                const onMove = (ev: PointerEvent) => scrub(ev.clientX, ev.shiftKey);
                const onUp = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              }}
            >
              {Array.from({ length: numBars }, (_, bar) => (
                <div
                  key={bar}
                  className="absolute top-0 bottom-0 border-l border-[#3a3a46] pl-1 text-[9px] font-mono text-[#a5a8b8] flex items-center pointer-events-none"
                  style={{ left: bar * beatsPerBar * pianoRollZoom }}
                >
                  {bar + 1}
                </div>
              ))}

              <div
                className="absolute bottom-0 -ml-[5px] w-2.5 h-3 z-30 flex flex-col items-center pointer-events-none"
                style={{ left: playheadBeat * pianoRollZoom }}
              >
                <div className="w-2.5 h-1.5 bg-[#9ece6a] rounded-t-[2px]" />
                <div className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[4px] border-t-[#9ece6a]" />
              </div>
            </div>
          </div>

          {/* Keys + Note Grid */}
          <div className="flex">
            <div
              className="sticky left-0 z-10 shrink-0 border-r border-[#2a2a32] bg-[#141418]"
              style={{ width: KEY_WIDTH, height: gridHeight }}
            >
              {pitches.map((midi) => {
                const black = isBlackKey(midi);
                const isC = midi % 12 === 0;
                const isRoot = inScaleSet !== null && midi % 12 === scaleRoot;
                return (
                  <button
                    key={midi}
                    type="button"
                    onMouseDown={() => void audioEngine.auditionNote(selectedChannel.id, midi, 108, 0.3)}
                    style={{ height: ROW_HEIGHT }}
                    className={`w-full flex items-center justify-end pr-1.5 text-[9px] font-mono border-b border-[#22222a] transition-colors ${
                      isRoot
                        ? 'bg-[#e0913a]/30 text-[#e6e6ec] font-semibold hover:bg-[#e0913a]'
                        : black
                          ? 'bg-[#1f1f26] text-[#8b8d9c] hover:bg-[#32323e]'
                          : 'bg-[#d8dae4] text-[#222229] hover:bg-[#e0913a] hover:text-[#141417]'
                    }`}
                  >
                    {isC || isRoot ? midiToNoteName(midi) : ''}
                  </button>
                );
              })}
            </div>

            <div
              ref={gridRef}
              onMouseDown={handleGridMouseDown}
              onContextMenu={(e) => e.preventDefault()}
              className="relative cursor-crosshair select-none"
              style={{ width: gridWidth, height: gridHeight }}
            >
              {pitches.map((midi, idx) => {
                const black = isBlackKey(midi);
                const inScale = inScaleSet ? inScaleSet.has(midi % 12) : false;
                const isRoot = inScaleSet ? midi % 12 === scaleRoot : false;
                return (
                  <div
                    key={midi}
                    className={`absolute inset-x-0 border-b border-[#23232c] ${
                      isRoot
                        ? 'bg-[#e0913a]/[0.08]'
                        : inScale
                          ? 'bg-[#252530]'
                          : black
                            ? 'bg-[#15151a]'
                            : 'bg-[#1b1b22]'
                    }`}
                    style={{ top: idx * ROW_HEIGHT, height: ROW_HEIGHT }}
                  />
                );
              })}

              {Array.from({ length: Math.ceil(totalBeats) }, (_, beatIdx) => (
                <React.Fragment key={beatIdx}>
                  <div
                    className={`absolute inset-y-0 border-l pointer-events-none ${
                      beatIdx % Math.max(1, Math.round(beatsPerBar)) === 0
                        ? 'border-[#3a3a46]'
                        : 'border-[#282832]'
                    }`}
                    style={{ left: beatIdx * pianoRollZoom }}
                  />
                  {snapDivisionsPerBeat > 1 &&
                    Array.from({ length: snapDivisionsPerBeat - 1 }, (_, s) => (
                      <div
                        key={s}
                        className="absolute inset-y-0 border-l border-[#202027] pointer-events-none"
                        style={{
                          left: (beatIdx + (s + 1) / snapDivisionsPerBeat) * pianoRollZoom,
                        }}
                      />
                    ))}
                </React.Fragment>
              ))}

              {/* Ghost notes */}
              {ghostNotes.map(({ note: gn, key }) => {
                const rowIdx = PIANO_MAX_MIDI - gn.midi;
                if (rowIdx < 0 || rowIdx >= pitches.length) return null;
                return (
                  <div
                    key={key}
                    className="absolute rounded-[2px] bg-[#9aa0b8]/[0.16] border border-[#9aa0b8]/20 pointer-events-none"
                    style={{
                      left: gn.startBeat * pianoRollZoom,
                      top: rowIdx * ROW_HEIGHT + 2,
                      width: Math.max(6, gn.durationBeats * pianoRollZoom - 1),
                      height: ROW_HEIGHT - 4,
                    }}
                  />
                );
              })}

              {/* Slide glide connector curves */}
              {slideConnectors.length > 0 && (
                <svg
                  className="absolute inset-0 pointer-events-none"
                  width={gridWidth}
                  height={gridHeight}
                >
                  {slideConnectors.map((c) => (
                    <path
                      key={c.key}
                      d={c.d}
                      fill="none"
                      stroke="#f5b841"
                      strokeWidth={1.6}
                      strokeDasharray="3 2"
                    />
                  ))}
                </svg>
              )}

              {/* Active pattern end marker */}
              <div
                className="absolute inset-y-0 w-px bg-[#e0913a]/40 pointer-events-none"
                style={{ left: patLenBeats * pianoRollZoom }}
              />

              {/* Active channel notes */}
              {notes.map((n) => {
                const rowIdx = PIANO_MAX_MIDI - n.midi;
                if (rowIdx < 0 || rowIdx >= pitches.length) return null;
                const left = n.startBeat * pianoRollZoom;
                const width = Math.max(8, n.durationBeats * pianoRollZoom - 1);
                const top = rowIdx * ROW_HEIGHT + 1;
                const velAlpha = 0.48 + (n.velocity / 127) * 0.52;
                const isSelected = selectedSet.has(n.id);

                return (
                  <div
                    key={n.id}
                    onMouseDown={(e) => handleNoteMouseDown(e, n, 'move')}
                    onContextMenu={(e) => e.preventDefault()}
                    title={`${midiToNoteName(n.midi)} · Vel ${n.velocity}${n.slide ? ' · SLIDE' : ''} (Shift+drag marquee, Right-click menu)`}
                    style={{
                      left,
                      top,
                      width,
                      height: ROW_HEIGHT - 2,
                      backgroundColor: n.slide ? '#f5b841' : selectedChannel.color,
                      opacity: velAlpha,
                    }}
                    className={`absolute rounded-[2px] border flex items-center justify-between px-1 cursor-grab active:cursor-grabbing group ${
                      isSelected ? 'border-white ring-1 ring-white/80' : 'border-black/40'
                    }`}
                  >
                    <span className="flex items-center gap-0.5 text-[8px] font-mono font-bold text-[#141417] truncate pointer-events-none">
                      {n.slide && <span title="Slide note">▲</span>}
                      {width > 24 ? midiToNoteName(n.midi) : ''}
                    </span>
                    <div
                      onMouseDown={(e) => handleNoteMouseDown(e, n, 'resize')}
                      className="w-1.5 h-full cursor-ew-resize hover:bg-white/60 -mr-1 rounded-r-[2px]"
                    />
                  </div>
                );
              })}

              {/* Marquee Selection Box */}
              {marquee && (
                <div
                  className="absolute pointer-events-none border border-[#9ece6a] bg-[#9ece6a]/15 z-20"
                  style={{
                    left: Math.min(marquee.x1, marquee.x2),
                    top: Math.min(marquee.y1, marquee.y2),
                    width: Math.abs(marquee.x2 - marquee.x1),
                    height: Math.abs(marquee.y2 - marquee.y1),
                  }}
                />
              )}

              {/* Draggable Playhead Line */}
              <div
                title="Drag playhead to scrub (Shift to snap)"
                onMouseDown={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const gridEl = gridRef.current;
                  if (!gridEl) return;
                  const scrub = (clientX: number, snapGrid: boolean) => {
                    const rect = gridEl.getBoundingClientRect();
                    const rawBeat = Math.max(0, Math.min(patLenBeats, (clientX - rect.left) / pianoRollZoom));
                    seek(snapGrid ? snapBeatValue(rawBeat, snap) : rawBeat);
                  };
                  scrub(e.clientX, e.shiftKey);
                  const onMove = (ev: PointerEvent) => scrub(ev.clientX, ev.shiftKey);
                  const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                  };
                  window.addEventListener('pointermove', onMove);
                  window.addEventListener('pointerup', onUp);
                }}
                className="absolute inset-y-0 w-3 -ml-[5px] cursor-ew-resize z-10 flex justify-center group"
                style={{ left: playheadBeat * pianoRollZoom }}
              >
                <div className="w-[2px] h-full bg-[#9ece6a] group-hover:bg-[#b8e685] group-hover:shadow-[0_0_6px_rgba(158,206,106,0.75)] transition-all" />
              </div>
            </div>
          </div>

          {/* Velocity Lane + Collapsible Pan / Fine Pitch / Mod X Lanes */}
          <div className="sticky bottom-0 z-20 bg-[#16161b]">
            <div className="flex">
              <button
                type="button"
                onClick={() => setAttrOpen((v) => !v)}
                className="sticky left-0 z-30 flex items-center justify-end gap-0.5 pr-1 bg-[#1b1b21] border-t border-r border-[#2a2a32] text-[9px] text-[#a5a8b8] hover:text-white shrink-0"
                style={{ width: KEY_WIDTH, height: 50 }}
                title="Click to expand/collapse Pan, Fine Pitch & Mod X lanes"
              >
                {attrOpen ? <ChevronDown className="w-2.5 h-2.5" /> : <ChevronRight className="w-2.5 h-2.5" />}
                <span>Vel</span>
              </button>
              <VelocityLane
                mode="velocity"
                notes={notes}
                pxPerBeat={pianoRollZoom}
                totalBeats={totalBeats}
                beatsPerBar={beatsPerBar}
                color={selectedChannel.color}
                height={50}
                onChangeValue={(noteId, velocity) =>
                  updateNote(selectedChannel.id, noteId, { velocity })
                }
                onResetValue={(noteId) =>
                  updateNote(selectedChannel.id, noteId, { velocity: 100 })
                }
              />
            </div>

            {attrOpen && (
              <>
                <div className="flex border-t border-[#2a2a32] bg-[#1a1a20] text-[9px]">
                  <div
                    className="sticky left-0 z-30 flex items-center justify-end pr-1.5 bg-[#1b1b21] border-r border-[#2a2a32] text-[#757888] shrink-0"
                    style={{ width: KEY_WIDTH }}
                  >
                    Lanes
                  </div>
                  <div className="flex items-center gap-1 px-2 py-0.5">
                    {(['pan', 'finePitch', 'modX'] as const).map((lane) => (
                      <button
                        key={lane}
                        type="button"
                        onClick={() => setExtraLanes((prev) => ({ ...prev, [lane]: !prev[lane] }))}
                        className={`px-1.5 py-0.5 rounded border ${
                          extraLanes[lane]
                            ? 'bg-[#e0913a]/20 border-[#e0913a]/60 text-[#e0913a]'
                            : 'bg-[#15151a] border-[#2a2a32] text-[#757888]'
                        }`}
                      >
                        {lane === 'pan' ? 'Pan' : lane === 'finePitch' ? 'Fine Pitch' : 'Mod X'}
                      </button>
                    ))}
                  </div>
                </div>

                {extraLanes.pan && (
                  <div className="flex">
                    <div
                      className="sticky left-0 z-30 flex items-center justify-end pr-1.5 bg-[#1b1b21] border-t border-r border-[#2a2a32] text-[9px] text-[#7aa2f7] shrink-0"
                      style={{ width: KEY_WIDTH, height: 42 }}
                    >
                      Pan
                    </div>
                    <VelocityLane
                      mode="pan"
                      notes={notes}
                      pxPerBeat={pianoRollZoom}
                      totalBeats={totalBeats}
                      beatsPerBar={beatsPerBar}
                      color="#7aa2f7"
                      height={42}
                      onChangeValue={(noteId, pan) => updateNote(selectedChannel.id, noteId, { pan })}
                      onResetValue={(noteId) => updateNote(selectedChannel.id, noteId, { pan: 0 })}
                    />
                  </div>
                )}

                {extraLanes.finePitch && (
                  <div className="flex">
                    <div
                      className="sticky left-0 z-30 flex items-center justify-end pr-1.5 bg-[#1b1b21] border-t border-r border-[#2a2a32] text-[9px] text-[#bb9af7] shrink-0"
                      style={{ width: KEY_WIDTH, height: 42 }}
                    >
                      Pitch
                    </div>
                    <VelocityLane
                      mode="finePitch"
                      notes={notes}
                      pxPerBeat={pianoRollZoom}
                      totalBeats={totalBeats}
                      beatsPerBar={beatsPerBar}
                      color="#bb9af7"
                      height={42}
                      onChangeValue={(noteId, finePitch) =>
                        updateNote(selectedChannel.id, noteId, { finePitch })
                      }
                      onResetValue={(noteId) =>
                        updateNote(selectedChannel.id, noteId, { finePitch: 0 })
                      }
                    />
                  </div>
                )}

                {extraLanes.modX && (
                  <div className="flex">
                    <div
                      className="sticky left-0 z-30 flex items-center justify-end pr-1.5 bg-[#1b1b21] border-t border-r border-[#2a2a32] text-[9px] text-[#9ece6a] shrink-0"
                      style={{ width: KEY_WIDTH, height: 42 }}
                    >
                      Mod X
                    </div>
                    <VelocityLane
                      mode="modX"
                      notes={notes}
                      pxPerBeat={pianoRollZoom}
                      totalBeats={totalBeats}
                      beatsPerBar={beatsPerBar}
                      color="#9ece6a"
                      height={42}
                      onChangeValue={(noteId, modX) => updateNote(selectedChannel.id, noteId, { modX })}
                      onResetValue={(noteId) => updateNote(selectedChannel.id, noteId, { modX: 64 })}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {noteMenu && (
        <ContextMenu
          x={noteMenu.x}
          y={noteMenu.y}
          title={`${midiToNoteName(noteMenu.note.midi)} · ${selectedChannel.name}`}
          items={noteMenuItems}
          onClose={() => setNoteMenu(null)}
        />
      )}
    </div>
  );
};
