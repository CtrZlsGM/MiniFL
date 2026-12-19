/**
 * @file src/ui/StepSequencerGrid.tsx
 * @role 16/32/64 step sequencer button grid with click toggle, shift/drag painting, right-click ContextMenu + Velocity/Pitch/Probability popover, and live playhead highlight.
 * @publicAPI StepSequencerGrid
 */

import React, { useRef, useState } from 'react';
import { Channel, StepCell } from '../model/channel';
import { useDawStore } from '../state/store';
import { ContextMenu, ContextMenuItem } from './ContextMenu';

interface StepSequencerGridProps {
  channel: Channel;
  steps: StepCell[];
  stepCount: 16 | 32 | 64;
  playheadStep: number;
  isPlaying: boolean;
}

export const StepSequencerGrid: React.FC<StepSequencerGridProps> = ({
  channel,
  steps,
  stepCount,
  playheadStep,
  isPlaying,
}) => {
  const toggleStep = useDawStore((s) => s.toggleStep);
  const setStep = useDawStore((s) => s.setStep);
  const setStepVelocity = useDawStore((s) => s.setStepVelocity);
  const setStepMeta = useDawStore((s) => s.setStepMeta);
  const clearChannelSteps = useDawStore((s) => s.clearChannelSteps);
  const fillEveryNSteps = useDawStore((s) => s.fillEveryNSteps);

  const paintState = useRef<{ active: boolean; mode: boolean } | null>(null);
  const copiedCell = useRef<StepCell | null>(null);
  const [velEditor, setVelEditor] = useState<{ index: number; x: number; y: number } | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ index: number; x: number; y: number } | null>(null);

  const activeStepMod = isPlaying ? playheadStep % stepCount : -1;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>, idx: number) => {
    if (e.button === 2) {
      e.preventDefault();
      e.stopPropagation();
      setCtxMenu({ index: idx, x: e.clientX, y: e.clientY });
      return;
    }
    if (e.button !== 0) return;
    e.preventDefault();

    const cell = steps[idx];
    const targetVal = e.shiftKey ? true : !cell?.active;
    paintState.current = { active: true, mode: targetVal };
    if (e.shiftKey) {
      setStep(channel.id, idx, true, cell?.velocity ?? 104);
    } else {
      toggleStep(channel.id, idx);
    }

    const onUp = () => {
      paintState.current = null;
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointerup', onUp);
  };

  const handlePointerEnter = (idx: number) => {
    if (!paintState.current?.active) return;
    setStep(channel.id, idx, paintState.current.mode, steps[idx]?.velocity ?? 104);
  };

  const editedCell = velEditor ? steps[velEditor.index] ?? { active: false, velocity: 100 } : null;

  const menuItems: ContextMenuItem[] = ctxMenu
    ? [
        {
          id: 'edit-meta',
          label: 'Velocity / Pitch / Probability…',
          onSelect: () => setVelEditor({ index: ctxMenu.index, x: ctxMenu.x, y: ctxMenu.y }),
        },
        {
          id: 'toggle',
          label: steps[ctxMenu.index]?.active ? 'Clear Step' : 'Activate Step',
          onSelect: () => toggleStep(channel.id, ctxMenu.index),
        },
        { id: 'd1', divider: true },
        {
          id: 'copy-step',
          label: 'Copy Step',
          onSelect: () => {
            const c = steps[ctxMenu.index];
            copiedCell.current = c ? { ...c } : { active: false, velocity: 100 };
          },
        },
        {
          id: 'paste-step',
          label: 'Paste Step',
          disabled: !copiedCell.current,
          onSelect: () => {
            if (!copiedCell.current) return;
            setStepMeta(channel.id, ctxMenu.index, { ...copiedCell.current });
          },
        },
        { id: 'd2', divider: true },
        {
          id: 'fill4',
          label: 'Fill Each 4 Steps',
          onSelect: () => fillEveryNSteps(channel.id, 4),
        },
        {
          id: 'fill2',
          label: 'Fill Each 2 Steps',
          onSelect: () => fillEveryNSteps(channel.id, 2),
        },
        {
          id: 'clear-all',
          label: 'Clear Channel Steps',
          danger: true,
          onSelect: () => clearChannelSteps(channel.id),
        },
      ]
    : [];

  return (
    <div className="relative flex items-center gap-[3px] shrink-0">
      {Array.from({ length: stepCount }, (_, idx) => {
        const cell = steps[idx] ?? { active: false, velocity: 100 };
        const isPlayhead = idx === activeStepMod;
        const beatGroup = Math.floor(idx / 4);
        const isAltBeat = beatGroup % 2 === 1;
        const velNorm = Math.max(0.15, Math.min(1, cell.velocity / 127));
        const isBeatStart = idx % 4 === 0 && idx > 0;
        const hasPitch = (cell.pitchOffset ?? 0) !== 0;
        const hasProb = (cell.probability ?? 1) < 0.99;

        return (
          <button
            key={idx}
            type="button"
            onPointerDown={(e) => handlePointerDown(e, idx)}
            onPointerEnter={() => handlePointerEnter(idx)}
            onContextMenu={(e) => e.preventDefault()}
            title={`Step ${idx + 1} · Vel ${cell.velocity}${hasPitch ? ` · Pitch ${cell.pitchOffset! > 0 ? '+' : ''}${cell.pitchOffset}st` : ''}${hasProb ? ` · Prob ${Math.round((cell.probability ?? 1) * 100)}%` : ''} (Right-click for menu)`}
            className={`relative w-[22px] h-7 rounded-[3px] border overflow-hidden transition-colors shrink-0 ${
              isBeatStart ? 'ml-[3px]' : ''
            } ${
              isPlayhead
                ? 'border-[#9ece6a] ring-1 ring-[#9ece6a]/60'
                : cell.active
                  ? 'border-[#e0913a]/70'
                  : 'border-[#16161b] hover:border-[#4b4b5a]'
            } ${isAltBeat ? 'bg-[#2a2a33]' : 'bg-[#222229]'}`}
          >
            {cell.active && (
              <span
                className="absolute inset-x-0 bottom-0 rounded-[2px] transition-opacity"
                style={{
                  height: `${Math.max(24, Math.round(velNorm * 100))}%`,
                  backgroundColor: channel.color,
                  opacity: (0.35 + velNorm * 0.65) * (hasProb ? 0.65 : 1),
                }}
              />
            )}
            {cell.active && (hasPitch || hasProb) && (
              <span className="absolute top-[2px] right-[2px] w-1 h-1 rounded-full bg-white/85 pointer-events-none" />
            )}
            {isPlayhead && (
              <span className="absolute inset-0 bg-[#9ece6a]/20 pointer-events-none" />
            )}
          </button>
        );
      })}

      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          title={`${channel.name} · Step ${ctxMenu.index + 1}`}
          items={menuItems}
          onClose={() => setCtxMenu(null)}
        />
      )}

      {velEditor && editedCell && (
        <div
          className="fixed z-50 bg-[#202026] border border-[#3b3b47] rounded-[5px] shadow-2xl p-3 w-52 space-y-2.5"
          style={{
            left: Math.min(window.innerWidth - 220, Math.max(8, velEditor.x - 40)),
            top: Math.min(window.innerHeight - 190, Math.max(8, velEditor.y + 8)),
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#e6e6ec]">
            <span>Step {velEditor.index + 1}</span>
            <button
              type="button"
              onClick={() => setVelEditor(null)}
              className="px-1.5 py-0.5 text-[10px] rounded bg-[#2d2d36] hover:bg-[#3a3a46] text-[#c7cad6]"
            >
              Done
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#8b8d9c]">Velocity</span>
              <span className="font-mono text-[#e0913a] tabular-nums">{editedCell.velocity}</span>
            </div>
            <input
              type="range"
              min={0}
              max={127}
              value={editedCell.velocity}
              onChange={(e) => setStepVelocity(channel.id, velEditor.index, Number(e.target.value))}
              className="w-full h-1.5 bg-[#141418] rounded-lg cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#8b8d9c]">Pitch Offset</span>
              <span className="font-mono text-[#7aa2f7] tabular-nums">
                {(editedCell.pitchOffset ?? 0) > 0 ? '+' : ''}
                {editedCell.pitchOffset ?? 0} st
              </span>
            </div>
            <input
              type="range"
              min={-12}
              max={12}
              value={editedCell.pitchOffset ?? 0}
              onChange={(e) =>
                setStepMeta(channel.id, velEditor.index, {
                  pitchOffset: Number(e.target.value),
                  active: true,
                })
              }
              className="w-full h-1.5 bg-[#141418] rounded-lg cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#8b8d9c]">Probability</span>
              <span className="font-mono text-[#9ece6a] tabular-nums">
                {Math.round((editedCell.probability ?? 1) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={Math.round((editedCell.probability ?? 1) * 100)}
              onChange={(e) =>
                setStepMeta(channel.id, velEditor.index, {
                  probability: Number(e.target.value) / 100,
                })
              }
              className="w-full h-1.5 bg-[#141418] rounded-lg cursor-pointer"
            />
          </div>
        </div>
      )}
    </div>
  );
};
