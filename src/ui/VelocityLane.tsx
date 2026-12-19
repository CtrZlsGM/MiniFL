/**
 * @file src/ui/VelocityLane.tsx
 * @role Vertical bar editor for per-note attributes (Velocity, Pan, Fine Pitch, Mod X) with drag, double-click exact value type-in, and right-click reset.
 * @publicAPI VelocityLane, NoteAttributeMode
 */

import React, { useState } from 'react';
import { PianoNote } from '../model/notes';

export type NoteAttributeMode = 'velocity' | 'pan' | 'finePitch' | 'modX';

interface VelocityLaneProps {
  mode?: NoteAttributeMode;
  notes: PianoNote[];
  pxPerBeat: number;
  totalBeats: number;
  beatsPerBar?: number;
  color: string;
  height?: number;
  onChangeValue: (noteId: string, value: number) => void;
  onResetValue?: (noteId: string) => void;
}

const CONFIG: Record<
  NoteAttributeMode,
  { min: number; max: number; def: number; bipolar: boolean; unit: string }
> = {
  velocity: { min: 1, max: 127, def: 100, bipolar: false, unit: '' },
  pan: { min: -1, max: 1, def: 0, bipolar: true, unit: '' },
  finePitch: { min: -100, max: 100, def: 0, bipolar: true, unit: '¢' },
  modX: { min: 0, max: 127, def: 64, bipolar: false, unit: '' },
};

function readNoteValue(n: PianoNote, mode: NoteAttributeMode): number {
  switch (mode) {
    case 'velocity':
      return n.velocity;
    case 'pan':
      return n.pan ?? 0;
    case 'finePitch':
      return n.finePitch ?? 0;
    case 'modX':
      return n.modX ?? 64;
  }
}

function formatVal(v: number, mode: NoteAttributeMode): string {
  if (mode === 'pan') {
    if (Math.abs(v) < 0.03) return 'C';
    return v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`;
  }
  if (mode === 'finePitch') return `${v > 0 ? '+' : ''}${Math.round(v)}¢`;
  return String(Math.round(v));
}

export const VelocityLane: React.FC<VelocityLaneProps> = ({
  mode = 'velocity',
  notes,
  pxPerBeat,
  totalBeats,
  beatsPerBar = 4,
  color,
  height = 54,
  onChangeValue,
  onResetValue,
}) => {
  const cfg = CONFIG[mode];
  const width = totalBeats * pxPerBeat;
  const [editing, setEditing] = useState<{ noteId: string; draft: string; x: number; y: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>, note: PianoNote) => {
    if (e.button === 2) {
      e.preventDefault();
      e.stopPropagation();
      if (onResetValue) onResetValue(note.id);
      else onChangeValue(note.id, cfg.def);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const container = e.currentTarget.parentElement;
    if (!container) return;
    const rect = container.getBoundingClientRect();

    const applyY = (clientY: number) => {
      const ratio = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
      const raw = cfg.min + ratio * (cfg.max - cfg.min);
      const val = mode === 'pan' ? Math.round(raw * 100) / 100 : Math.round(raw);
      onChangeValue(note.id, Math.max(cfg.min, Math.min(cfg.max, val)));
    };
    applyY(e.clientY);

    const onMove = (ev: PointerEvent) => applyY(ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>, note: PianoNote) => {
    e.stopPropagation();
    const val = readNoteValue(note, mode);
    setEditing({
      noteId: note.id,
      draft: mode === 'pan' ? val.toFixed(2) : String(Math.round(val)),
      x: e.clientX,
      y: e.clientY,
    });
  };

  return (
    <div
      className="relative bg-[#16161b] border-t border-[#2a2a32] shrink-0"
      style={{ width, height }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Reference lines */}
      <div className="absolute inset-x-0 top-1/4 border-t border-[#23232c] pointer-events-none" />
      <div
        className={`absolute inset-x-0 top-1/2 border-t pointer-events-none ${
          cfg.bipolar ? 'border-[#3a3a48]' : 'border-[#23232c]'
        }`}
      />
      <div className="absolute inset-x-0 top-3/4 border-t border-[#23232c] pointer-events-none" />

      {/* Vertical ticks */}
      {Array.from({ length: totalBeats }, (_, i) => (
        <div
          key={i}
          className={`absolute inset-y-0 border-l pointer-events-none ${
            i % Math.max(1, Math.round(beatsPerBar)) === 0 ? 'border-[#2f2f3b]' : 'border-[#202028]'
          }`}
          style={{ left: i * pxPerBeat }}
        />
      ))}

      {notes.map((n) => {
        const val = readNoteValue(n, mode);
        const norm = (val - cfg.min) / Math.max(0.0001, cfg.max - cfg.min);
        const left = n.startBeat * pxPerBeat;

        if (cfg.bipolar) {
          const mid = height / 2;
          const rel = (norm - 0.5) * 2; // -1..+1
          const barH = Math.max(2, Math.abs(rel) * (mid - 3));
          const isPos = rel >= 0;
          return (
            <div
              key={n.id}
              onPointerDown={(e) => handlePointerDown(e, n)}
              onDoubleClick={(e) => handleDoubleClick(e, n)}
              title={`${mode}: ${formatVal(val, mode)} (Drag, double-click to type, right-click reset)`}
              className="absolute inset-y-0 w-2.5 -ml-[1px] cursor-ns-resize group"
              style={{ left, height }}
            >
              <div
                className="absolute left-0.5 right-0.5 rounded-[1px] group-hover:brightness-125"
                style={{
                  height: barH,
                  top: isPos ? mid - barH : mid,
                  backgroundColor: Math.abs(rel) < 0.02 ? '#606270' : color,
                }}
              />
            </div>
          );
        }

        const barH = Math.max(4, Math.round(norm * (height - 4)));
        return (
          <div
            key={n.id}
            onPointerDown={(e) => handlePointerDown(e, n)}
            onDoubleClick={(e) => handleDoubleClick(e, n)}
            title={`${mode}: ${formatVal(val, mode)} (Drag, double-click to type, right-click reset)`}
            className="absolute bottom-0 w-2.5 -ml-[1px] flex items-end cursor-ns-resize group"
            style={{ left, height }}
          >
            <div
              className="w-1.5 mx-auto rounded-t-[2px] transition-opacity group-hover:brightness-125"
              style={{
                height: barH,
                backgroundColor: color,
                opacity: 0.45 + norm * 0.55,
              }}
            />
          </div>
        );
      })}

      {editing && (
        <div
          style={{ left: Math.max(8, editing.x - 36), top: Math.max(8, editing.y - 28) }}
          className="fixed z-[9999] flex items-center gap-1 rounded border border-[#e0913a] bg-[#1a1a20] p-1 shadow-xl"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <input
            autoFocus
            type="text"
            value={editing.draft}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const parsed = Number.parseFloat(editing.draft);
                if (Number.isFinite(parsed)) {
                  onChangeValue(editing.noteId, Math.max(cfg.min, Math.min(cfg.max, parsed)));
                }
                setEditing(null);
              } else if (e.key === 'Escape') {
                setEditing(null);
              }
            }}
            onBlur={() => setEditing(null)}
            className="w-14 rounded bg-[#111115] px-1.5 py-0.5 font-mono text-[10px] text-white outline-none"
          />
          {cfg.unit && <span className="font-mono text-[9px] text-[#9a9aa6]">{cfg.unit}</span>}
        </div>
      )}
    </div>
  );
};
