/**
 * @file src/ui/ChannelRack.tsx
 * @role FL-style Channel Rack with pattern selector, time signature & bar length (1–64), channel playMode toggle, right-click context menus, automation-enabled Pan/Vol knobs, drag-drop sampler loading, and step sequencer grid.
 * @publicAPI ChannelRack
 */

import React, { useState } from 'react';
import { Copy, Music2, Plus, Settings2, Upload, Volume2 } from 'lucide-react';
import { audioEngine } from '../audio/engine';
import { INSTRUMENT_LIST, INSTRUMENT_REGISTRY } from '../instruments/registry';
import { Channel, ChannelPlayMode, createEmptySteps, InstrumentType } from '../model/channel';
import { getPatternLengthBeats, TimeSignatureDenominator } from '../model/pattern';
import { selectActivePattern } from '../state/selectors';
import { useDawStore } from '../state/store';
import { ContextMenu, ContextMenuItem } from './ContextMenu';
import { Knob } from './Knob';
import { StepSequencerGrid } from './StepSequencerGrid';

const PLAY_MODE_LABELS: Record<ChannelPlayMode, string> = {
  sequential: 'Seq',
  random: 'Rnd',
  singleShot: '1-Shot',
  hold: 'Hold',
};

export const ChannelRack: React.FC = () => {
  const project = useDawStore((s) => s.project);
  const currentStep = useDawStore((s) => s.currentStep);
  const isPlaying = useDawStore((s) => s.isPlaying);
  const activePattern = useDawStore(selectActivePattern);

  const selectPattern = useDawStore((s) => s.selectPattern);
  const addPattern = useDawStore((s) => s.addPattern);
  const duplicatePattern = useDawStore((s) => s.duplicatePattern);
  const setPatternLength = useDawStore((s) => s.setPatternLength);
  const setPatternTimeSignature = useDawStore((s) => s.setPatternTimeSignature);
  const selectChannel = useDawStore((s) => s.selectChannel);
  const addChannel = useDawStore((s) => s.addChannel);
  const cloneChannel = useDawStore((s) => s.cloneChannel);
  const removeChannel = useDawStore((s) => s.removeChannel);
  const updateChannel = useDawStore((s) => s.updateChannel);
  const setChannelMode = useDawStore((s) => s.setChannelMode);
  const setSettingsChannelId = useDawStore((s) => s.setSettingsChannelId);
  const loadSampleForChannel = useDawStore((s) => s.loadSampleForChannel);
  const loadPackSampleIntoChannel = useDawStore((s) => s.loadPackSampleIntoChannel);
  const clearChannelSteps = useDawStore((s) => s.clearChannelSteps);
  const fillEveryNSteps = useDawStore((s) => s.fillEveryNSteps);
  const createAutomationClip = useDawStore((s) => s.createAutomationClip);
  const toggleArmTarget = useDawStore((s) => s.toggleArmTarget);
  const focusPanel = useDawStore((s) => s.focusPanel);
  const setSwing = useDawStore((s) => s.setSwing);

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [dragOverChannelId, setDragOverChannelId] = useState<string | null>(null);
  const [rackStepView, setRackStepView] = useState<16 | 32 | 64>(16);
  const [rowMenu, setRowMenu] = useState<{ x: number; y: number; channel: Channel } | null>(null);

  const ts = activePattern.timeSignature ?? { numerator: 4, denominator: 4 };
  const patLenBeats = Math.max(1, getPatternLengthBeats(activePattern));

  const handleDropFile = (e: React.DragEvent, channelId: string) => {
    e.preventDefault();
    setDragOverChannelId(null);

    const packRaw = e.dataTransfer.getData('application/x-minifl-pack-item');
    if (packRaw) {
      try {
        const item = JSON.parse(packRaw);
        void loadPackSampleIntoChannel(channelId, item);
      } catch {
        // ignore invalid drag payload
      }
      return;
    }

    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('audio/') || /\.(wav|mp3|ogg|flac|m4a)$/i.test(file.name))) {
      void loadSampleForChannel(channelId, file);
    }
  };

  const rowMenuItems: ContextMenuItem[] = rowMenu
    ? [
        {
          id: 'settings',
          label: 'Channel Settings…',
          onSelect: () => setSettingsChannelId(rowMenu.channel.id),
        },
        {
          id: 'piano',
          label: 'Open in Piano Roll',
          onSelect: () => {
            selectChannel(rowMenu.channel.id);
            setChannelMode(rowMenu.channel.id, 'piano');
            focusPanel('pianoRoll');
          },
        },
        { id: 'd1', divider: true },
        {
          id: 'clone',
          label: 'Clone Channel',
          onSelect: () => cloneChannel(rowMenu.channel.id),
        },
        {
          id: 'fill4',
          label: 'Fill Every 4 Steps',
          onSelect: () => fillEveryNSteps(rowMenu.channel.id, 4),
        },
        {
          id: 'fill2',
          label: 'Fill Every 2 Steps',
          onSelect: () => fillEveryNSteps(rowMenu.channel.id, 2),
        },
        {
          id: 'clr',
          label: 'Clear Steps',
          onSelect: () => clearChannelSteps(rowMenu.channel.id),
        },
        { id: 'd2', divider: true },
        {
          id: 'auto-vol',
          label: 'Create Automation Clip (Volume)',
          onSelect: () =>
            createAutomationClip(
              {
                scope: 'channel',
                ownerId: rowMenu.channel.id,
                param: 'volume',
                label: `${rowMenu.channel.name} Vol`,
                min: 0,
                max: 1.4,
                unit: 'dB',
              },
              rowMenu.channel.volume
            ),
        },
        {
          id: 'auto-cutoff',
          label: 'Create Automation Clip (Cutoff)',
          onSelect: () =>
            createAutomationClip(
              {
                scope: 'channel',
                ownerId: rowMenu.channel.id,
                param: 'filterCutoff',
                label: `${rowMenu.channel.name} Cutoff`,
                min: 80,
                max: 18000,
                unit: 'Hz',
              },
              rowMenu.channel.params.filterCutoff
            ),
        },
        {
          id: 'arm-vol',
          label: 'Arm Volume for Recording',
          onSelect: () =>
            toggleArmTarget({
              scope: 'channel',
              ownerId: rowMenu.channel.id,
              param: 'volume',
              label: `${rowMenu.channel.name} Vol`,
              min: 0,
              max: 1.4,
              unit: 'dB',
            }),
        },
        { id: 'd3', divider: true },
        {
          id: 'delete',
          label: 'Delete Channel',
          danger: true,
          disabled: project.channels.length <= 1,
          onSelect: () => removeChannel(rowMenu.channel.id),
        },
      ]
    : [];

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#1b1b1f]">
      {/* Pattern selector & toolbar */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#202026] border-b border-[#2a2a32] shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
          {project.patterns.map((pat) => {
            const isActive = pat.id === project.activePatternId;
            return (
              <button
                key={pat.id}
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-minifl-pattern', pat.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => selectPattern(pat.id)}
                title={`${pat.name} — Click to switch, drag onto Playlist to arrange`}
                className={`flex items-center gap-1.5 px-2 py-1 rounded-[3px] text-[11px] font-medium border whitespace-nowrap transition-colors shrink-0 ${
                  isActive
                    ? 'bg-[#2e2e38] border-[#e0913a] text-[#e6e6ec]'
                    : 'bg-[#19191e] border-[#2a2a32] text-[#8b8d9c] hover:text-[#d4d6e0]'
                }`}
              >
                <span className="w-2 h-2 rounded-[2px] shrink-0" style={{ backgroundColor: pat.color }} />
                <span>{pat.name.replace(/^Pattern\s+/, 'Pat ')}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => addPattern()}
            title="New pattern"
            className="flex items-center justify-center w-6 h-6 rounded-[3px] bg-[#25252d] hover:bg-[#32323d] border border-[#2a2a32] text-[#c7cad6] shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => duplicatePattern(activePattern.id)}
            title="Duplicate active pattern"
            className="flex items-center justify-center w-6 h-6 rounded-[3px] bg-[#25252d] hover:bg-[#32323d] border border-[#2a2a32] text-[#c7cad6] shrink-0"
          >
            <Copy className="w-3 h-3" />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-[11px]">
          {/* Pattern length (1–64 bars) */}
          <div className="flex items-center gap-1 text-[#8b8d9c]" title="Pattern length in bars (1–64)">
            <span>Bars</span>
            <input
              type="number"
              min={1}
              max={64}
              value={activePattern.lengthBars}
              onChange={(e) => setPatternLength(activePattern.id, Number(e.target.value) || 1)}
              className="w-10 bg-[#151519] border border-[#2a2a32] rounded px-1 py-0.5 text-[11px] font-mono text-[#e6e6ec] text-center"
            />
          </div>

          {/* Per-pattern Time Signature */}
          <div className="flex items-center gap-0.5 text-[#8b8d9c]" title="Pattern time signature">
            <select
              value={ts.numerator}
              onChange={(e) =>
                setPatternTimeSignature(activePattern.id, {
                  numerator: Number(e.target.value),
                  denominator: ts.denominator,
                })
              }
              className="bg-[#151519] border border-[#2a2a32] rounded-l px-1 py-0.5 text-[11px] font-mono text-[#e6e6ec]"
            >
              {Array.from({ length: 16 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <span className="text-[#5e6070]">/</span>
            <select
              value={ts.denominator}
              onChange={(e) =>
                setPatternTimeSignature(activePattern.id, {
                  numerator: ts.numerator,
                  denominator: Number(e.target.value) as TimeSignatureDenominator,
                })
              }
              className="bg-[#151519] border border-[#2a2a32] rounded-r px-1 py-0.5 text-[11px] font-mono text-[#e6e6ec]"
            >
              {([2, 4, 8, 16] as TimeSignatureDenominator[]).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center bg-[#151519] border border-[#2a2a32] rounded-[3px] p-0.5">
            {([16, 32, 64] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => setRackStepView(cnt)}
                className={`px-1.5 py-0.5 text-[10px] font-mono rounded-[2px] ${
                  rackStepView === cnt
                    ? 'bg-[#e0913a] text-[#141417] font-semibold'
                    : 'text-[#8b8d9c] hover:text-white'
                }`}
              >
                {cnt}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 text-[#8b8d9c]" title="Shuffle / swing amount">
            <span>Swing</span>
            <input
              type="range"
              min={0}
              max={0.5}
              step={0.01}
              value={project.swing}
              onChange={(e) => setSwing(Number(e.target.value))}
              className="w-12 h-1"
            />
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setAddMenuOpen((v) => !v)}
              className="flex items-center gap-1 px-2 py-1 rounded-[3px] bg-[#2a2a34] hover:bg-[#363642] border border-[#3a3a46] text-[#e6e6ec] font-medium whitespace-nowrap"
            >
              <Plus className="w-3 h-3 text-[#e0913a]" />
              <span>Add</span>
            </button>
            {addMenuOpen && (
              <div
                className="absolute right-0 top-full mt-1 z-30 w-44 bg-[#202026] border border-[#3b3b47] rounded-[5px] shadow-2xl py-1"
                onMouseLeave={() => setAddMenuOpen(false)}
              >
                {INSTRUMENT_LIST.map((inst) => (
                  <button
                    key={inst.type}
                    type="button"
                    onClick={() => {
                      addChannel(inst.type as InstrumentType);
                      setAddMenuOpen(false);
                    }}
                    className="flex items-center justify-between w-full px-3 py-1.5 text-left text-xs text-[#d4d6e0] hover:bg-[#2d2d37] hover:text-white"
                  >
                    <span>{inst.label}</span>
                    <span className="text-[10px] font-mono text-[#757888]">{inst.shortLabel}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable channel rows */}
      <div className="flex-1 min-h-0 overflow-auto p-2 space-y-1">
        {project.channels.map((ch) => {
          const isSelected = ch.id === project.selectedChannelId;
          const steps = activePattern.steps[ch.id] ?? createEmptySteps(64);
          const noteCount = activePattern.notes[ch.id]?.length ?? 0;
          const meta = INSTRUMENT_REGISTRY[ch.type];
          const isDragOver = dragOverChannelId === ch.id;
          const playMode: ChannelPlayMode = ch.playMode ?? 'sequential';

          return (
            <div
              key={ch.id}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverChannelId(ch.id);
              }}
              onDragLeave={() => setDragOverChannelId(null)}
              onDrop={(e) => handleDropFile(e, ch.id)}
              onClick={() => selectChannel(ch.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setRowMenu({ x: e.clientX, y: e.clientY, channel: ch });
              }}
              className={`flex items-center gap-2 px-2 py-1 rounded-[4px] border min-w-max transition-colors ${
                isDragOver
                  ? 'bg-[#e0913a]/15 border-[#e0913a]'
                  : isSelected
                    ? 'bg-[#26262f] border-[#454555]'
                    : 'bg-[#202026] border-[#2a2a32] hover:border-[#363642]'
              }`}
            >
              {/* Mute / Solo */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateChannel(ch.id, { muted: !ch.muted });
                  }}
                  title={ch.muted ? 'Unmute channel' : 'Mute channel'}
                  className={`w-5 h-5 rounded-[3px] text-[10px] font-bold border transition-colors ${
                    ch.muted
                      ? 'bg-[#f7768e]/25 border-[#f7768e] text-[#f7768e]'
                      : 'bg-[#1a1a20] border-[#2d2d37] text-[#9ece6a]'
                  }`}
                >
                  M
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateChannel(ch.id, { solo: !ch.solo });
                  }}
                  title={ch.solo ? 'Unsolo channel' : 'Solo channel'}
                  className={`w-5 h-5 rounded-[3px] text-[10px] font-bold border transition-colors ${
                    ch.solo
                      ? 'bg-[#e0af68] border-[#e0af68] text-[#141417]'
                      : 'bg-[#1a1a20] border-[#2d2d37] text-[#757888] hover:text-[#e6e6ec]'
                  }`}
                >
                  S
                </button>
              </div>

              {/* Pan + Vol Knobs with automation targets */}
              <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                <Knob
                  value={ch.pan}
                  min={-1}
                  max={1}
                  defaultValue={0}
                  bipolar
                  size={24}
                  color="#7aa2f7"
                  unit="pan"
                  automationTarget={{
                    scope: 'channel',
                    ownerId: ch.id,
                    param: 'pan',
                    label: `${ch.name} Pan`,
                    min: -1,
                    max: 1,
                    unit: 'pan',
                  }}
                  formatValue={(v) =>
                    Math.abs(v) < 0.03 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`
                  }
                  onChange={(v) => updateChannel(ch.id, { pan: v })}
                />
                <Knob
                  value={ch.volume}
                  min={0}
                  max={1.4}
                  defaultValue={0.85}
                  size={24}
                  color={ch.color}
                  unit="%"
                  automationTarget={{
                    scope: 'channel',
                    ownerId: ch.id,
                    param: 'volume',
                    label: `${ch.name} Vol`,
                    min: 0,
                    max: 1.4,
                    unit: 'dB',
                  }}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => updateChannel(ch.id, { volume: v })}
                />
              </div>

              {/* Channel Name Button + Editable + Mixer route */}
              <div className="flex items-center gap-1.5 w-[132px] shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    selectChannel(ch.id);
                    void audioEngine.auditionNote(ch.id, ch.params.rootPitch, 108, 0.25);
                  }}
                  title="Audition instrument"
                  className="w-2.5 h-6 rounded-[2px] shrink-0 cursor-pointer"
                  style={{ backgroundColor: ch.color }}
                />
                <input
                  type="text"
                  value={ch.name}
                  onChange={(e) => updateChannel(ch.id, { name: e.target.value })}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full bg-transparent text-xs font-medium text-[#e6e6ec] focus:outline-none focus:bg-[#16161b] px-1 py-0.5 rounded truncate"
                  aria-label={`${ch.name} name`}
                />
                <span className="text-[9px] font-mono text-[#757888] shrink-0">
                  {ch.mixerTrackIndex + 1}
                </span>
              </div>

              {/* Play Mode Toggle + Random Prob */}
              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                <select
                  value={playMode}
                  onChange={(e) =>
                    updateChannel(ch.id, { playMode: e.target.value as ChannelPlayMode })
                  }
                  title="Channel play mode (Sequential / Random / Single-shot / Hold)"
                  className={`h-5 px-1 rounded-[3px] border text-[9px] font-mono outline-none ${
                    playMode !== 'sequential'
                      ? 'bg-[#e0913a]/15 border-[#e0913a]/60 text-[#e0913a]'
                      : 'bg-[#1a1a20] border-[#2d2d37] text-[#8b8d9c]'
                  }`}
                >
                  {(Object.keys(PLAY_MODE_LABELS) as ChannelPlayMode[]).map((m) => (
                    <option key={m} value={m}>
                      {PLAY_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
                {playMode === 'random' && (
                  <Knob
                    value={ch.randomProbability ?? 0.5}
                    min={0.05}
                    max={1}
                    defaultValue={0.5}
                    size={20}
                    color="#9ece6a"
                    unit="%"
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v) => updateChannel(ch.id, { randomProbability: v })}
                  />
                )}
              </div>

              {/* Mode toggle + Settings */}
              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => {
                    const nextMode = ch.mode === 'step' ? 'piano' : 'step';
                    setChannelMode(ch.id, nextMode);
                    if (nextMode === 'piano') {
                      selectChannel(ch.id);
                      focusPanel('pianoRoll');
                    }
                  }}
                  title={
                    ch.mode === 'piano'
                      ? 'Piano Roll mode (click to switch to Step mode)'
                      : 'Step Sequencer mode (click to open Piano Roll mode)'
                  }
                  className={`flex items-center justify-center w-6 h-6 rounded-[3px] border text-[10px] transition-colors ${
                    ch.mode === 'piano'
                      ? 'bg-[#e0913a]/20 border-[#e0913a]/60 text-[#e0913a]'
                      : 'bg-[#1a1a20] border-[#2d2d37] text-[#8b8d9c] hover:text-white'
                  }`}
                >
                  <Music2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsChannelId(ch.id)}
                  title={`${meta.label} settings`}
                  className="flex items-center justify-center w-6 h-6 rounded-[3px] bg-[#1a1a20] border border-[#2d2d37] text-[#8b8d9c] hover:text-white hover:border-[#4b4b5a] transition-colors"
                >
                  <Settings2 className="w-3 h-3" />
                </button>
              </div>

              {/* Step Grid OR Piano Roll Mini Preview */}
              <div className="flex-1 flex items-center gap-2 min-w-0">
                {ch.mode === 'step' ? (
                  <>
                    <StepSequencerGrid
                      channel={ch}
                      steps={steps}
                      stepCount={rackStepView}
                      playheadStep={currentStep}
                      isPlaying={isPlaying}
                    />
                    <div
                      className="hidden 2xl:flex items-center gap-0.5 ml-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => fillEveryNSteps(ch.id, 4)}
                        title="Fill every 4 steps"
                        className="px-1.5 py-0.5 text-[9px] rounded bg-[#25252d] hover:bg-[#32323e] text-[#8b8d9c] hover:text-white"
                      >
                        4s
                      </button>
                      <button
                        type="button"
                        onClick={() => fillEveryNSteps(ch.id, 2)}
                        title="Fill every 2 steps"
                        className="px-1.5 py-0.5 text-[9px] rounded bg-[#25252d] hover:bg-[#32323e] text-[#8b8d9c] hover:text-white"
                      >
                        2s
                      </button>
                      <button
                        type="button"
                        onClick={() => clearChannelSteps(ch.id)}
                        title="Clear steps"
                        className="px-1.5 py-0.5 text-[9px] rounded bg-[#25252d] hover:bg-[#f7768e]/20 text-[#8b8d9c] hover:text-[#f7768e]"
                      >
                        Clr
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      selectChannel(ch.id);
                      focusPanel('pianoRoll');
                    }}
                    className="relative flex items-center h-7 w-full min-w-[360px] max-w-[460px] bg-[#16161b] border border-[#2a2a32] hover:border-[#e0913a]/60 rounded-[3px] px-2 overflow-hidden transition-colors"
                    title="Click to edit notes in Piano Roll"
                  >
                    {(activePattern.notes[ch.id] ?? []).map((n) => {
                      const leftPct = Math.min(98, (n.startBeat / patLenBeats) * 100);
                      const widthPct = Math.max(
                        1.5,
                        Math.min(100 - leftPct, (n.durationBeats / patLenBeats) * 100)
                      );
                      const topPct = Math.max(8, Math.min(84, ((84 - n.midi) / 60) * 80 + 8));
                      return (
                        <span
                          key={n.id}
                          className="absolute h-[4px] rounded-[1px]"
                          style={{
                            left: `${leftPct}%`,
                            width: `${widthPct}%`,
                            top: `${topPct}%`,
                            backgroundColor: n.slide ? '#f5b841' : ch.color,
                            opacity: 0.55 + (n.velocity / 127) * 0.45,
                          }}
                        />
                      );
                    })}
                    {noteCount === 0 && (
                      <span className="text-[10px] text-[#6c6f7e]">
                        Piano Roll empty — click to draw notes
                      </span>
                    )}
                    {noteCount > 0 && (
                      <span className="ml-auto relative z-10 text-[9px] font-mono text-[#c7cad6] bg-[#16161b]/80 px-1 rounded">
                        {noteCount}n
                      </span>
                    )}
                  </button>
                )}

                {ch.type === 'sampler' && (
                  <label
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#25252d] hover:bg-[#32323d] text-[10px] text-[#c7cad6] cursor-pointer shrink-0"
                    title="Load WAV or MP3 sample"
                  >
                    {ch.sampleName ? (
                      <>
                        <Volume2 className="w-3 h-3 text-[#9ece6a]" />
                        <span className="max-w-[70px] truncate">{ch.sampleName}</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-3 h-3 text-[#e0913a]" />
                        <span>Drop WAV</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void loadSampleForChannel(ch.id, f);
                      }}
                    />
                  </label>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {rowMenu && (
        <ContextMenu
          x={rowMenu.x}
          y={rowMenu.y}
          title={rowMenu.channel.name}
          items={rowMenuItems}
          onClose={() => setRowMenu(null)}
        />
      )}
    </div>
  );
};
