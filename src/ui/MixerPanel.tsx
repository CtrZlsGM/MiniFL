/**
 * @file src/ui/MixerPanel.tsx
 * @role Mixer console with 8 insert tracks, stereo peak meters, automatable faders with dB type-in, pan/sends, mute/solo, Routing Matrix with cycle prevention, Sidechain Ducking, 2 insert effect slots per strip, 2 send buses (Reverb/Delay), Master strip with limiter, and right-click context menus.
 * @publicAPI MixerPanel
 */

import React, { useState } from 'react';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { AutomationTarget, getAutomationTargetKey } from '../model/automation';
import {
  InsertEffect,
  InsertEffectType,
  MixerRouteDestination,
  MixerTrackState,
} from '../model/project';
import { useDawStore } from '../state/store';
import { ContextMenu, ContextMenuItem } from './ContextMenu';
import { Knob } from './Knob';
import { Meter } from './Meter';
import { Spectrum } from './Spectrum';

const EFFECT_OPTIONS: Array<{ value: InsertEffectType; label: string }> = [
  { value: 'none', label: 'Empty' },
  { value: 'reverb', label: 'Reverb' },
  { value: 'delay', label: 'Delay' },
  { value: 'filter', label: 'Filter' },
  { value: 'compressor', label: 'Comp' },
];

type InspectorTab = 'fx' | 'route' | 'duck';

function formatDb(linear: number): string {
  if (linear <= 0.005) return '-inf';
  const db = 20 * Math.log10(linear);
  return `${db > 0 ? '+' : ''}${db.toFixed(1)}`;
}

function parseDbToLinear(raw: string, maxLinear = 1.4): number | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  if (cleaned === '-inf' || cleaned === 'inf') return 0;
  const num = Number.parseFloat(cleaned.replace(/[^0-9.\-+]/g, ''));
  if (!Number.isFinite(num)) return null;
  if (num <= -60) return 0;
  const lin = Math.pow(10, num / 20);
  return Math.max(0, Math.min(maxLinear, lin));
}

function makeMixerTarget(
  track: MixerTrackState,
  param: 'volume' | 'pan' | 'sendReverb' | 'sendDelay'
): AutomationTarget {
  switch (param) {
    case 'volume':
      return {
        scope: 'mixer',
        ownerId: String(track.index),
        param: 'volume',
        label: `${track.name} Fader`,
        min: 0,
        max: 1.4,
        unit: 'dB',
      };
    case 'pan':
      return {
        scope: 'mixer',
        ownerId: String(track.index),
        param: 'pan',
        label: `${track.name} Pan`,
        min: -1,
        max: 1,
        unit: 'pan',
      };
    case 'sendReverb':
      return {
        scope: 'mixer',
        ownerId: String(track.index),
        param: 'sendReverb',
        label: `${track.name} Rev Send`,
        min: 0,
        max: 1,
        unit: '%',
      };
    case 'sendDelay':
      return {
        scope: 'mixer',
        ownerId: String(track.index),
        param: 'sendDelay',
        label: `${track.name} Dly Send`,
        min: 0,
        max: 1,
        unit: '%',
      };
  }
}

const MASTER_VOLUME_TARGET: AutomationTarget = {
  scope: 'master',
  ownerId: 'master',
  param: 'volume',
  label: 'Master Fader',
  min: 0,
  max: 1.4,
  unit: 'dB',
};

function makeInsertTarget(
  track: MixerTrackState,
  slotIndex: 0 | 1,
  fx: InsertEffect,
  param: 'mix' | 'param1' | 'param2',
  label: string,
  min: number,
  max: number,
  unit: string
): AutomationTarget {
  return {
    scope: 'insert',
    ownerId: String(track.index),
    slotIndex,
    param,
    label: `${track.name} ${fx.type.toUpperCase()} ${label}`,
    min,
    max,
    unit,
  };
}

function encodeDestination(dest: MixerRouteDestination): string {
  if (dest.kind === 'master') return 'master';
  if (dest.kind === 'send') return `send:${dest.bus}`;
  return `track:${dest.trackIndex}`;
}

function decodeDestination(value: string): MixerRouteDestination {
  if (value === 'master') return { kind: 'master' };
  if (value === 'send:reverb') return { kind: 'send', bus: 'reverb' };
  if (value === 'send:delay') return { kind: 'send', bus: 'delay' };
  const idx = Number.parseInt(value.replace('track:', ''), 10);
  return { kind: 'track', trackIndex: Number.isFinite(idx) ? idx : 0 };
}

function formatDestinationLabel(dest: MixerRouteDestination, tracks: MixerTrackState[]): string {
  if (dest.kind === 'master') return 'Master';
  if (dest.kind === 'send') return dest.bus === 'reverb' ? 'Reverb Bus' : 'Delay Bus';
  const t = tracks[dest.trackIndex];
  return t ? `Ch ${t.index + 1} · ${t.name}` : `Ch ${dest.trackIndex + 1}`;
}

interface FaderMenuState {
  x: number;
  y: number;
  target: AutomationTarget;
  currentValue: number;
  isMaster: boolean;
  trackIndex?: number;
}

interface FaderTypeInState {
  x: number;
  y: number;
  draft: string;
  label: string;
  onCommit: (linear: number) => void;
}

export const MixerPanel: React.FC = () => {
  const project = useDawStore((s) => s.project);
  const isRecording = useDawStore((s) => s.isRecording);
  const updateMixerTrack = useDawStore((s) => s.updateMixerTrack);
  const resetMixerTrackFx = useDawStore((s) => s.resetMixerTrackFx);
  const setRouteToMaster = useDawStore((s) => s.setRouteToMaster);
  const addMixerRoute = useDawStore((s) => s.addMixerRoute);
  const updateMixerRoute = useDawStore((s) => s.updateMixerRoute);
  const removeMixerRoute = useDawStore((s) => s.removeMixerRoute);
  const updateSidechain = useDawStore((s) => s.updateSidechain);
  const updateInsertEffect = useDawStore((s) => s.updateInsertEffect);
  const setInsertEffectType = useDawStore((s) => s.setInsertEffectType);
  const updateSends = useDawStore((s) => s.updateSends);
  const updateMaster = useDawStore((s) => s.updateMaster);
  const createAutomationClip = useDawStore((s) => s.createAutomationClip);
  const toggleArmTarget = useDawStore((s) => s.toggleArmTarget);
  const recordAutomationSample = useDawStore((s) => s.recordAutomationSample);

  const [selectedTrackIdx, setSelectedTrackIdx] = useState<number>(0);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('fx');
  const [newRouteDest, setNewRouteDest] = useState<string>('send:reverb');
  const [newRoutePreFader, setNewRoutePreFader] = useState<boolean>(false);
  const [stripMenu, setStripMenu] = useState<{ x: number; y: number; track: MixerTrackState } | null>(
    null
  );
  const [faderMenu, setFaderMenu] = useState<FaderMenuState | null>(null);
  const [typeIn, setTypeIn] = useState<FaderTypeInState | null>(null);

  const selectedTrack = project.mixerTracks[selectedTrackIdx] ?? project.mixerTracks[0];
  const armedTargets = project.armedTargets ?? [];

  const isTargetArmed = (target: AutomationTarget): boolean => {
    const key = getAutomationTargetKey(target);
    return armedTargets.some((t) => getAutomationTargetKey(t) === key);
  };

  const openDbTypeIn = (
    x: number,
    y: number,
    label: string,
    currentLinear: number,
    onCommit: (linear: number) => void
  ) => {
    const draft = currentLinear <= 0.005 ? '-60' : (20 * Math.log10(currentLinear)).toFixed(1);
    setTypeIn({ x, y, draft, label, onCommit });
  };

  const handleTrackFaderChange = (track: MixerTrackState, value: number) => {
    updateMixerTrack(track.index, { volume: value });
    const target = makeMixerTarget(track, 'volume');
    if (isRecording && isTargetArmed(target)) {
      recordAutomationSample(target, value);
    }
  };

  const handleMasterFaderChange = (value: number) => {
    updateMaster({ volume: value });
    if (isRecording && isTargetArmed(MASTER_VOLUME_TARGET)) {
      recordAutomationSample(MASTER_VOLUME_TARGET, value);
    }
  };

  const handleAddRoute = () => {
    const dest = decodeDestination(newRouteDest);
    const added = addMixerRoute(selectedTrack.index, dest, newRoutePreFader);
    if (added && dest.kind === 'track' && dest.trackIndex === selectedTrack.index) {
      return;
    }
  };

  const renderSlotInspector = (slotIndex: 0 | 1, fx: InsertEffect) => (
    <div
      key={slotIndex}
      className="bg-[#1b1b1f] border border-[#2a2a32] rounded-[4px] p-2 space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold text-[#c7cad6]">Slot {slotIndex + 1}</span>
        <select
          value={fx.type}
          onChange={(e) =>
            setInsertEffectType(selectedTrack.index, slotIndex, e.target.value as InsertEffectType)
          }
          className="bg-[#25252d] border border-[#32323e] rounded px-1.5 py-0.5 text-[10px] text-[#e6e6ec]"
        >
          {EFFECT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {fx.type !== 'none' && (
          <button
            type="button"
            onClick={() =>
              updateInsertEffect(selectedTrack.index, slotIndex, { enabled: !fx.enabled })
            }
            className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${
              fx.enabled
                ? 'bg-[#9ece6a]/20 border-[#9ece6a]/60 text-[#9ece6a]'
                : 'bg-[#25252d] border-[#32323e] text-[#757888]'
            }`}
          >
            {fx.enabled ? 'ON' : 'OFF'}
          </button>
        )}
      </div>

      {fx.type !== 'none' && (
        <div className="flex items-center justify-around pt-1">
          <Knob
            label="Mix"
            value={fx.mix}
            min={0}
            max={1}
            defaultValue={fx.type === 'filter' || fx.type === 'compressor' ? 1 : 0.3}
            step={0.01}
            size={28}
            color="#e0913a"
            unit="%"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            automationTarget={makeInsertTarget(selectedTrack, slotIndex, fx, 'mix', 'Mix', 0, 1, '%')}
            onChange={(v) => updateInsertEffect(selectedTrack.index, slotIndex, { mix: v })}
          />
          {fx.type === 'reverb' && (
            <>
              <Knob
                label="Decay"
                value={fx.param1}
                min={0.3}
                max={5}
                defaultValue={2.0}
                step={0.1}
                size={28}
                color="#7aa2f7"
                unit="s"
                formatValue={(v) => `${v.toFixed(1)}s`}
                automationTarget={makeInsertTarget(
                  selectedTrack,
                  slotIndex,
                  fx,
                  'param1',
                  'Decay',
                  0.3,
                  5,
                  's'
                )}
                onChange={(v) => updateInsertEffect(selectedTrack.index, slotIndex, { param1: v })}
              />
              <Knob
                label="Damp"
                value={fx.param2}
                min={400}
                max={16000}
                defaultValue={4500}
                step={100}
                size={28}
                color="#7aa2f7"
                unit="Hz"
                formatValue={(v) => `${(v / 1000).toFixed(1)}k`}
                automationTarget={makeInsertTarget(
                  selectedTrack,
                  slotIndex,
                  fx,
                  'param2',
                  'Damp',
                  400,
                  16000,
                  'Hz'
                )}
                onChange={(v) => updateInsertEffect(selectedTrack.index, slotIndex, { param2: v })}
              />
            </>
          )}
          {fx.type === 'delay' && (
            <>
              <Knob
                label="Time"
                value={fx.param1}
                min={0.02}
                max={1.5}
                defaultValue={0.24}
                step={0.01}
                size={28}
                color="#7dcfff"
                unit="s"
                formatValue={(v) => `${Math.round(v * 1000)}ms`}
                automationTarget={makeInsertTarget(
                  selectedTrack,
                  slotIndex,
                  fx,
                  'param1',
                  'Time',
                  0.02,
                  1.5,
                  's'
                )}
                onChange={(v) => updateInsertEffect(selectedTrack.index, slotIndex, { param1: v })}
              />
              <Knob
                label="Fdbk"
                value={fx.param2}
                min={0}
                max={0.88}
                defaultValue={0.42}
                step={0.01}
                size={28}
                color="#7dcfff"
                unit="%"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                automationTarget={makeInsertTarget(
                  selectedTrack,
                  slotIndex,
                  fx,
                  'param2',
                  'Fdbk',
                  0,
                  0.88,
                  '%'
                )}
                onChange={(v) => updateInsertEffect(selectedTrack.index, slotIndex, { param2: v })}
              />
            </>
          )}
          {fx.type === 'filter' && (
            <>
              <Knob
                label="Cutoff"
                value={fx.param1}
                min={80}
                max={18000}
                defaultValue={2400}
                step={50}
                size={28}
                color="#bb9af7"
                unit="Hz"
                formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`)}
                automationTarget={makeInsertTarget(
                  selectedTrack,
                  slotIndex,
                  fx,
                  'param1',
                  'Cutoff',
                  80,
                  18000,
                  'Hz'
                )}
                onChange={(v) => updateInsertEffect(selectedTrack.index, slotIndex, { param1: v })}
              />
              <Knob
                label="Reso"
                value={fx.param2}
                min={0.2}
                max={16}
                defaultValue={1.6}
                step={0.1}
                size={28}
                color="#bb9af7"
                formatValue={(v) => v.toFixed(1)}
                automationTarget={makeInsertTarget(
                  selectedTrack,
                  slotIndex,
                  fx,
                  'param2',
                  'Reso',
                  0.2,
                  16,
                  ''
                )}
                onChange={(v) => updateInsertEffect(selectedTrack.index, slotIndex, { param2: v })}
              />
            </>
          )}
          {fx.type === 'compressor' && (
            <>
              <Knob
                label="Thresh"
                value={fx.param1}
                min={-48}
                max={0}
                defaultValue={-16}
                step={0.5}
                size={28}
                color="#f7768e"
                formatValue={(v) => `${v.toFixed(0)}dB`}
                automationTarget={makeInsertTarget(
                  selectedTrack,
                  slotIndex,
                  fx,
                  'param1',
                  'Thresh',
                  -48,
                  0,
                  'dB'
                )}
                onChange={(v) => updateInsertEffect(selectedTrack.index, slotIndex, { param1: v })}
              />
              <Knob
                label="Ratio"
                value={fx.param2}
                min={1}
                max={20}
                defaultValue={4}
                step={0.5}
                size={28}
                color="#f7768e"
                formatValue={(v) => `${v.toFixed(1)}:1`}
                automationTarget={makeInsertTarget(
                  selectedTrack,
                  slotIndex,
                  fx,
                  'param2',
                  'Ratio',
                  1,
                  20,
                  ''
                )}
                onChange={(v) => updateInsertEffect(selectedTrack.index, slotIndex, { param2: v })}
              />
            </>
          )}
        </div>
      )}
    </div>
  );

  const selectedRoutes = selectedTrack.routes ?? [];
  const selectedRouteToMaster = selectedTrack.routeToMaster !== false;
  const selectedSidechain = selectedTrack.sidechain ?? {
    enabled: false,
    sourceTrackIndex: 0,
    depthDb: -6,
    attackMs: 4,
    releaseMs: 140,
  };

  const renderRoutingInspector = () => (
    <div className="space-y-2">
      <div className="bg-[#1b1b1f] border border-[#2a2a32] rounded-[4px] p-2 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold text-[#c7cad6]">Direct Master</span>
          <button
            type="button"
            onClick={() => setRouteToMaster(selectedTrack.index, !selectedRouteToMaster)}
            className={`px-2 py-0.5 rounded-[3px] text-[9px] font-semibold border transition-colors ${
              selectedRouteToMaster
                ? 'bg-[#9ece6a]/20 border-[#9ece6a]/60 text-[#9ece6a]'
                : 'bg-[#25252d] border-[#32323e] text-[#757888]'
            }`}
          >
            {selectedRouteToMaster ? 'ROUTED' : 'OFF'}
          </button>
        </div>

        <div className="border-t border-[#2a2a32] pt-2 space-y-1.5">
          <div className="text-[10px] font-semibold text-[#c7cad6]">Send to…</div>
          <div className="flex items-center gap-1">
            <select
              value={newRouteDest}
              onChange={(e) => setNewRouteDest(e.target.value)}
              className="flex-1 min-w-0 bg-[#25252d] border border-[#32323e] rounded px-1.5 py-1 text-[10px] text-[#e6e6ec]"
            >
              <option value="send:reverb">Reverb Bus</option>
              <option value="send:delay">Delay Bus</option>
              <option value="master">Master (Send)</option>
              {project.mixerTracks
                .filter((t) => t.index !== selectedTrack.index)
                .map((t) => (
                  <option key={t.id} value={`track:${t.index}`}>
                    Ch {t.index + 1} · {t.name}
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={() => setNewRoutePreFader((v) => !v)}
              title="Toggle pre-fader vs post-fader send tap"
              className={`px-1.5 py-1 rounded text-[9px] font-semibold border shrink-0 ${
                newRoutePreFader
                  ? 'bg-[#7dcfff]/20 border-[#7dcfff]/60 text-[#7dcfff]'
                  : 'bg-[#25252d] border-[#32323e] text-[#8b8d9c]'
              }`}
            >
              {newRoutePreFader ? 'PRE' : 'POST'}
            </button>
            <button
              type="button"
              onClick={handleAddRoute}
              title="Add send route"
              className="p-1 rounded bg-[#e0913a] hover:bg-[#ec9f4b] text-[#141417] shrink-0"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {selectedRoutes.length === 0 ? (
        <div className="text-[10px] text-[#6d7080] text-center py-3 border border-dashed border-[#2a2a32] rounded-[4px]">
          No custom send routes
        </div>
      ) : (
        <div className="space-y-1.5">
          {selectedRoutes.map((route) => {
            const label = formatDestinationLabel(route.destination, project.mixerTracks);
            return (
              <div
                key={route.id}
                className="bg-[#1b1b1f] border border-[#2a2a32] rounded-[4px] p-1.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-medium text-[#e6e6ec] truncate">{label}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        updateMixerRoute(selectedTrack.index, route.id, {
                          preFader: !route.preFader,
                        })
                      }
                      className={`px-1 py-0.5 rounded text-[8px] font-semibold border ${
                        route.preFader
                          ? 'bg-[#7dcfff]/20 border-[#7dcfff]/60 text-[#7dcfff]'
                          : 'bg-[#25252d] border-[#32323e] text-[#8b8d9c]'
                      }`}
                    >
                      {route.preFader ? 'PRE' : 'POST'}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeMixerRoute(selectedTrack.index, route.id)}
                      title="Remove route"
                      className="p-0.5 rounded text-[#757888] hover:text-[#f7768e]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="range"
                    min={0}
                    max={1.4}
                    step={0.01}
                    value={route.level}
                    onChange={(e) =>
                      updateMixerRoute(selectedTrack.index, route.id, {
                        level: Number(e.target.value),
                      })
                    }
                    className="flex-1 h-1 accent-[#e0913a] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={(e) =>
                      openDbTypeIn(e.clientX, e.clientY, `${label} Send`, route.level, (lin) =>
                        updateMixerRoute(selectedTrack.index, route.id, { level: lin })
                      )
                    }
                    className="w-10 text-right text-[9px] font-mono tabular-nums text-[#a5a8b8] hover:text-[#e0913a]"
                    title="Click to type exact dB level"
                  >
                    {formatDb(route.level)}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderSidechainInspector = () => (
    <div className="bg-[#1b1b1f] border border-[#2a2a32] rounded-[4px] p-2 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold text-[#c7cad6]">Sidechain Ducking</span>
        <button
          type="button"
          onClick={() =>
            updateSidechain(selectedTrack.index, { enabled: !selectedSidechain.enabled })
          }
          className={`px-2 py-0.5 rounded-[3px] text-[9px] font-semibold border transition-colors ${
            selectedSidechain.enabled
              ? 'bg-[#e0913a]/25 border-[#e0913a] text-[#e0913a]'
              : 'bg-[#25252d] border-[#32323e] text-[#757888]'
          }`}
        >
          {selectedSidechain.enabled ? 'DUCK ON' : 'OFF'}
        </button>
      </div>

      <label className="flex flex-col gap-1 text-[10px] text-[#8b8d9c]">
        <span>Duck to… (trigger source)</span>
        <select
          value={selectedSidechain.sourceTrackIndex}
          onChange={(e) =>
            updateSidechain(selectedTrack.index, {
              sourceTrackIndex: Number.parseInt(e.target.value, 10),
            })
          }
          className="bg-[#25252d] border border-[#32323e] rounded px-1.5 py-1 text-[10px] text-[#e6e6ec]"
        >
          {project.mixerTracks
            .filter((t) => t.index !== selectedTrack.index)
            .map((t) => (
              <option key={t.id} value={t.index}>
                Ch {t.index + 1} · {t.name}
              </option>
            ))}
        </select>
      </label>

      <div className="flex items-center justify-around pt-1">
        <Knob
          label="Depth"
          value={selectedSidechain.depthDb}
          min={-24}
          max={0}
          defaultValue={-6}
          step={0.5}
          size={30}
          color="#f7768e"
          formatValue={(v) => `${v.toFixed(1)}dB`}
          onChange={(v) => updateSidechain(selectedTrack.index, { depthDb: v })}
        />
        <Knob
          label="Attack"
          value={selectedSidechain.attackMs}
          min={1}
          max={80}
          defaultValue={4}
          step={1}
          size={30}
          color="#e0913a"
          unit="ms"
          formatValue={(v) => `${Math.round(v)}ms`}
          onChange={(v) => updateSidechain(selectedTrack.index, { attackMs: v })}
        />
        <Knob
          label="Release"
          value={selectedSidechain.releaseMs}
          min={30}
          max={800}
          defaultValue={140}
          step={5}
          size={30}
          color="#7aa2f7"
          unit="ms"
          formatValue={(v) => `${Math.round(v)}ms`}
          onChange={(v) => updateSidechain(selectedTrack.index, { releaseMs: v })}
        />
      </div>

      <div className="text-[9px] text-[#6d7080] leading-snug">
        Gain dips by {selectedSidechain.depthDb.toFixed(1)} dB whenever{' '}
        {project.mixerTracks[selectedSidechain.sourceTrackIndex]?.name ?? 'Source'} triggers.
      </div>
    </div>
  );

  const buildStripMenuItems = (track: MixerTrackState): ContextMenuItem[] => {
    const faderTarget = makeMixerTarget(track, 'volume');
    const armed = isTargetArmed(faderTarget);
    const routed = track.routeToMaster !== false;
    return [
      {
        id: 'auto-fader',
        label: 'Create automation clip (Fader)',
        onSelect: () => createAutomationClip(faderTarget, track.volume),
      },
      {
        id: 'arm-fader',
        label: armed ? 'Unarm fader automation' : 'Arm fader for recording',
        checked: armed,
        onSelect: () => toggleArmTarget(faderTarget),
      },
      { id: 'd1', divider: true },
      {
        id: 'mute',
        label: track.muted ? 'Unmute track' : 'Mute track',
        checked: track.muted,
        onSelect: () => updateMixerTrack(track.index, { muted: !track.muted }),
      },
      {
        id: 'solo',
        label: track.solo ? 'Unsolo track' : 'Solo track',
        checked: track.solo,
        onSelect: () => updateMixerTrack(track.index, { solo: !track.solo }),
      },
      {
        id: 'master',
        label: 'Route to Master',
        checked: routed,
        onSelect: () => setRouteToMaster(track.index, !routed),
      },
      {
        id: 'routing-tab',
        label: 'Open Routing Matrix…',
        onSelect: () => {
          setSelectedTrackIdx(track.index);
          setInspectorTab('route');
        },
      },
      {
        id: 'duck-tab',
        label: 'Open Sidechain Ducking…',
        onSelect: () => {
          setSelectedTrackIdx(track.index);
          setInspectorTab('duck');
        },
      },
      { id: 'd2', divider: true },
      {
        id: 'reset-fx',
        label: 'Reset FX slots',
        danger: true,
        onSelect: () => resetMixerTrackFx(track.index),
      },
    ];
  };

  const buildFaderMenuItems = (fm: FaderMenuState): ContextMenuItem[] => {
    const armed = isTargetArmed(fm.target);
    return [
      {
        id: 'create-auto',
        label: 'Create automation clip',
        onSelect: () => createAutomationClip(fm.target, fm.currentValue),
      },
      {
        id: 'arm-auto',
        label: armed ? 'Unarm automation recording' : 'Arm for automation recording',
        checked: armed,
        onSelect: () => toggleArmTarget(fm.target),
      },
      { id: 'div', divider: true },
      {
        id: 'type-db',
        label: 'Type value (dB)…',
        onSelect: () =>
          openDbTypeIn(fm.x, fm.y, fm.target.label, fm.currentValue, (lin) => {
            if (fm.isMaster) handleMasterFaderChange(lin);
            else if (fm.trackIndex !== undefined) {
              const t = project.mixerTracks[fm.trackIndex];
              if (t) handleTrackFaderChange(t, lin);
            }
          }),
      },
      {
        id: 'reset-db',
        label: 'Reset to 0 dB',
        onSelect: () => {
          if (fm.isMaster) handleMasterFaderChange(1.0);
          else if (fm.trackIndex !== undefined) {
            const t = project.mixerTracks[fm.trackIndex];
            if (t) handleTrackFaderChange(t, 1.0);
          }
        },
      },
    ];
  };

  const masterArmed = isTargetArmed(MASTER_VOLUME_TARGET);
  const hasCustomRouting = selectedRoutes.length > 0 || !selectedRouteToMaster;

  return (
    <div className="flex h-full min-h-0 bg-[#18181d] overflow-x-auto overflow-y-hidden">
      {/* 8 Mixer Track Strips */}
      <div className="flex items-stretch gap-1 p-2 shrink-0">
        {project.mixerTracks.map((track) => {
          const isSelected = track.index === selectedTrackIdx;
          const faderTarget = makeMixerTarget(track, 'volume');
          const faderArmed = isTargetArmed(faderTarget);
          const isDucked = Boolean(track.sidechain?.enabled);
          const routeCount = track.routes?.length ?? 0;

          return (
            <div
              key={track.id}
              onClick={() => setSelectedTrackIdx(track.index)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSelectedTrackIdx(track.index);
                setStripMenu({ x: e.clientX, y: e.clientY, track });
              }}
              className={`flex flex-col items-center justify-between w-[74px] p-1.5 rounded-[4px] border transition-colors shrink-0 ${
                isSelected
                  ? 'bg-[#282832] border-[#e0913a]'
                  : 'bg-[#202026] border-[#2a2a32] hover:border-[#3c3c48]'
              }`}
            >
              {/* Track Index, Badges & Name */}
              <div className="w-full text-center mb-1">
                <div className="flex items-center justify-center gap-1 leading-none">
                  <span className="text-[9px] font-mono text-[#757888]">{track.index + 1}</span>
                  {isDucked && (
                    <span
                      title={`Ducked by ${project.mixerTracks[track.sidechain?.sourceTrackIndex ?? 0]?.name ?? 'Source'}`}
                      className="px-1 py-[1px] rounded-[2px] bg-[#e0913a]/25 border border-[#e0913a]/70 text-[7px] font-bold text-[#e0913a]"
                    >
                      DUCK
                    </span>
                  )}
                  {routeCount > 0 && !isDucked && (
                    <span
                      title={`${routeCount} custom send route(s)`}
                      className="px-1 py-[1px] rounded-[2px] bg-[#7dcfff]/20 border border-[#7dcfff]/50 text-[7px] font-mono text-[#7dcfff]"
                    >
                      R{routeCount}
                    </span>
                  )}
                </div>
                <div className="text-[10px] font-medium text-[#d4d6e0] truncate mt-0.5">
                  {track.name}
                </div>
              </div>

              {/* Pan + Sends */}
              <div className="flex flex-col items-center gap-1 mb-1">
                <Knob
                  value={track.pan}
                  min={-1}
                  max={1}
                  defaultValue={0}
                  bipolar
                  size={24}
                  color="#7aa2f7"
                  unit="pan"
                  automationTarget={makeMixerTarget(track, 'pan')}
                  formatValue={(v) =>
                    Math.abs(v) < 0.03
                      ? 'C'
                      : v < 0
                        ? `L${Math.round(-v * 100)}`
                        : `R${Math.round(v * 100)}`
                  }
                  onChange={(v) => updateMixerTrack(track.index, { pan: v })}
                />
                <div className="flex items-center gap-1">
                  <Knob
                    label="R"
                    value={track.sendReverb}
                    min={0}
                    max={1}
                    defaultValue={0}
                    size={20}
                    color="#bb9af7"
                    unit="%"
                    automationTarget={makeMixerTarget(track, 'sendReverb')}
                    formatValue={(v) => `Rev ${Math.round(v * 100)}%`}
                    onChange={(v) => updateMixerTrack(track.index, { sendReverb: v })}
                  />
                  <Knob
                    label="D"
                    value={track.sendDelay}
                    min={0}
                    max={1}
                    defaultValue={0}
                    size={20}
                    color="#7dcfff"
                    unit="%"
                    automationTarget={makeMixerTarget(track, 'sendDelay')}
                    formatValue={(v) => `Dly ${Math.round(v * 100)}%`}
                    onChange={(v) => updateMixerTrack(track.index, { sendDelay: v })}
                  />
                </div>
              </div>

              {/* Meter + Vertical Fader */}
              <div className="relative flex items-center justify-center gap-1.5 my-1">
                <Meter source={track.index} height={94} width={14} />
                <div className="relative h-24 flex items-center justify-center w-5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleArmTarget(faderTarget);
                    }}
                    title={
                      faderArmed
                        ? 'Fader armed for automation recording (click to disarm)'
                        : 'Arm fader for automation recording'
                    }
                    className={`absolute -top-1.5 right-0.5 z-10 w-2.5 h-2.5 rounded-full border border-[#141418] transition-colors ${
                      faderArmed
                        ? isRecording
                          ? 'bg-[#ff3b4a] animate-pulse'
                          : 'bg-[#ff4f5e]'
                        : 'bg-[#343440] opacity-40 hover:opacity-100'
                    }`}
                  />
                  <input
                    type="range"
                    min={0}
                    max={1.4}
                    step={0.01}
                    value={track.volume}
                    onChange={(e) => handleTrackFaderChange(track, Number(e.target.value))}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleTrackFaderChange(track, 1.0);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setFaderMenu({
                        x: e.clientX,
                        y: e.clientY,
                        target: faderTarget,
                        currentValue: track.volume,
                        isMaster: false,
                        trackIndex: track.index,
                      });
                    }}
                    aria-label={`${track.name} volume`}
                    className={`w-24 h-1.5 -rotate-90 origin-center cursor-pointer bg-[#141418] rounded-lg ${
                      faderArmed ? 'ring-1 ring-[#ff4f5e]' : ''
                    }`}
                  />
                </div>
              </div>

              {/* dB readout + Mute/Solo */}
              <div className="w-full flex flex-col items-center gap-1 mt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openDbTypeIn(e.clientX, e.clientY, `${track.name} Fader`, track.volume, (lin) =>
                      handleTrackFaderChange(track, lin)
                    );
                  }}
                  title="Click to type exact dB value"
                  className="text-[9px] font-mono tabular-nums text-[#8b8d9c] hover:text-[#e0913a]"
                >
                  {formatDb(track.volume)}
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateMixerTrack(track.index, { muted: !track.muted });
                    }}
                    className={`w-6 h-5 rounded-[3px] text-[9px] font-bold border ${
                      track.muted
                        ? 'bg-[#f7768e]/25 border-[#f7768e] text-[#f7768e]'
                        : 'bg-[#19191f] border-[#2d2d37] text-[#9ece6a]'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateMixerTrack(track.index, { solo: !track.solo });
                    }}
                    className={`w-6 h-5 rounded-[3px] text-[9px] font-bold border ${
                      track.solo
                        ? 'bg-[#e0af68] border-[#e0af68] text-[#141417]'
                        : 'bg-[#19191f] border-[#2d2d37] text-[#757888]'
                    }`}
                  >
                    S
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* Master Strip */}
        <div className="flex flex-col items-center justify-between w-[88px] p-1.5 rounded-[4px] bg-[#24242e] border border-[#e0913a]/60 shrink-0 ml-1">
          <div className="w-full text-center mb-1">
            <div className="text-[9px] font-mono text-[#e0913a]">OUT</div>
            <div className="text-[11px] font-bold text-[#e6e6ec]">Master</div>
          </div>

          <button
            type="button"
            onClick={() => updateMaster({ limiterEnabled: !project.master.limiterEnabled })}
            className={`flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[9px] font-semibold border transition-colors ${
              project.master.limiterEnabled
                ? 'bg-[#9ece6a]/20 border-[#9ece6a]/60 text-[#9ece6a]'
                : 'bg-[#19191f] border-[#2d2d37] text-[#757888]'
            }`}
            title="Toggle master brickwall limiter"
          >
            <ShieldCheck className="w-3 h-3" />
            <span>LIM</span>
          </button>

          <Knob
            label="Ceiling"
            value={project.master.limiterThreshold}
            min={-12}
            max={0}
            defaultValue={-0.8}
            step={0.5}
            size={22}
            color="#9ece6a"
            formatValue={(v) => `${v.toFixed(1)}dB`}
            onChange={(v) => updateMaster({ limiterThreshold: v })}
          />

          <div className="relative flex items-center justify-center gap-2 my-1">
            <Meter source="master" height={94} width={18} />
            <div className="relative h-24 flex items-center justify-center w-5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleArmTarget(MASTER_VOLUME_TARGET);
                }}
                title={
                  masterArmed
                    ? 'Master fader armed for automation recording (click to disarm)'
                    : 'Arm Master fader for automation recording'
                }
                className={`absolute -top-1.5 right-0.5 z-10 w-2.5 h-2.5 rounded-full border border-[#141418] transition-colors ${
                  masterArmed
                    ? isRecording
                      ? 'bg-[#ff3b4a] animate-pulse'
                      : 'bg-[#ff4f5e]'
                    : 'bg-[#343440] opacity-40 hover:opacity-100'
                }`}
              />
              <input
                type="range"
                min={0}
                max={1.4}
                step={0.01}
                value={project.master.volume}
                onChange={(e) => handleMasterFaderChange(Number(e.target.value))}
                onDoubleClick={() => handleMasterFaderChange(1.0)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setFaderMenu({
                    x: e.clientX,
                    y: e.clientY,
                    target: MASTER_VOLUME_TARGET,
                    currentValue: project.master.volume,
                    isMaster: true,
                  });
                }}
                aria-label="Master volume"
                className={`w-24 h-1.5 -rotate-90 origin-center cursor-pointer ${
                  masterArmed ? 'ring-1 ring-[#ff4f5e]' : ''
                }`}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={(e) =>
              openDbTypeIn(e.clientX, e.clientY, 'Master Fader', project.master.volume, (lin) =>
                handleMasterFaderChange(lin)
              )
            }
            title="Click to type exact dB value"
            className="text-[10px] font-mono tabular-nums font-semibold text-[#e0913a] hover:text-[#f2ad5d]"
          >
            {formatDb(project.master.volume)} dB
          </button>
        </div>
      </div>

      {/* Right-side Track Inspector (FX / Routing Matrix / Sidechain Ducking) & Send Buses */}
      <div className="flex flex-col gap-2 p-2 w-[256px] shrink-0 border-l border-[#2a2a32] bg-[#1e1e24] overflow-y-auto">
        <div className="text-[11px] font-semibold text-[#e6e6ec] flex items-center justify-between">
          <span className="truncate">{selectedTrack.name}</span>
          <span className="text-[9px] font-mono text-[#757888]">Ch {selectedTrack.index + 1}</span>
        </div>

        {/* Compact Inspector Tabs */}
        <div className="grid grid-cols-3 gap-1 bg-[#16161b] p-0.5 rounded-[4px] border border-[#2a2a32]">
          <button
            type="button"
            onClick={() => setInspectorTab('fx')}
            className={`py-1 rounded-[3px] text-[10px] font-semibold transition-colors ${
              inspectorTab === 'fx'
                ? 'bg-[#2a2a34] text-[#e6e6ec]'
                : 'text-[#757888] hover:text-[#c7cad6]'
            }`}
          >
            FX
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab('route')}
            className={`flex items-center justify-center gap-1 py-1 rounded-[3px] text-[10px] font-semibold transition-colors ${
              inspectorTab === 'route'
                ? 'bg-[#2a2a34] text-[#e6e6ec]'
                : 'text-[#757888] hover:text-[#c7cad6]'
            }`}
          >
            <span>Route</span>
            {hasCustomRouting && <span className="w-1.5 h-1.5 rounded-full bg-[#7dcfff]" />}
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab('duck')}
            className={`flex items-center justify-center gap-1 py-1 rounded-[3px] text-[10px] font-semibold transition-colors ${
              inspectorTab === 'duck'
                ? 'bg-[#2a2a34] text-[#e6e6ec]'
                : 'text-[#757888] hover:text-[#c7cad6]'
            }`}
          >
            <span>Duck</span>
            {selectedSidechain.enabled && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#e0913a]" />
            )}
          </button>
        </div>

        {inspectorTab === 'fx' && (
          <div className="space-y-2">
            {renderSlotInspector(0, selectedTrack.inserts[0])}
            {renderSlotInspector(1, selectedTrack.inserts[1])}
          </div>
        )}

        {inspectorTab === 'route' && renderRoutingInspector()}
        {inspectorTab === 'duck' && renderSidechainInspector()}

        {/* Live Master FFT Spectrum */}
        <div className="bg-[#1b1b1f] border border-[#2a2a32] rounded-[4px] p-1.5 flex flex-col gap-1 mt-auto">
          <div className="flex items-center justify-between text-[9px] text-[#757888] px-0.5">
            <span>Master Spectrum</span>
            <span className="font-mono">FFT</span>
          </div>
          <Spectrum width={226} height={44} />
        </div>

        {/* Shared Send Buses */}
        <div className="bg-[#1b1b1f] border border-[#2a2a32] rounded-[4px] p-2 space-y-2">
          <div className="text-[10px] font-semibold text-[#c7cad6]">Send Returns</div>
          <div className="flex items-center justify-around">
            <Knob
              label="Reverb"
              value={project.sends.reverb.volume}
              min={0}
              max={1.2}
              defaultValue={0.5}
              size={26}
              color="#bb9af7"
              unit="%"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => updateSends({ reverb: { volume: v } })}
            />
            <Knob
              label="Decay"
              value={project.sends.reverb.decay}
              min={0.5}
              max={5}
              defaultValue={2.2}
              step={0.1}
              size={26}
              color="#bb9af7"
              unit="s"
              formatValue={(v) => `${v.toFixed(1)}s`}
              onChange={(v) => updateSends({ reverb: { decay: v } })}
            />
            <Knob
              label="Delay"
              value={project.sends.delay.volume}
              min={0}
              max={1.2}
              defaultValue={0.45}
              size={26}
              color="#7dcfff"
              unit="%"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => updateSends({ delay: { volume: v } })}
            />
            <Knob
              label="Fdbk"
              value={project.sends.delay.feedback}
              min={0}
              max={0.85}
              defaultValue={0.4}
              size={26}
              color="#7dcfff"
              unit="%"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => updateSends({ delay: { feedback: v } })}
            />
          </div>
        </div>
      </div>

      {/* Right-click Context Menus */}
      {stripMenu && (
        <ContextMenu
          x={stripMenu.x}
          y={stripMenu.y}
          title={`Ch ${stripMenu.track.index + 1} · ${stripMenu.track.name}`}
          items={buildStripMenuItems(stripMenu.track)}
          onClose={() => setStripMenu(null)}
        />
      )}

      {faderMenu && (
        <ContextMenu
          x={faderMenu.x}
          y={faderMenu.y}
          title={`${faderMenu.target.label} (${formatDb(faderMenu.currentValue)} dB)`}
          items={buildFaderMenuItems(faderMenu)}
          onClose={() => setFaderMenu(null)}
        />
      )}

      {typeIn && (
        <div
          style={{ left: Math.max(8, typeIn.x - 50), top: Math.max(8, typeIn.y - 14) }}
          className="fixed z-[9999] flex items-center gap-1 rounded border border-[#e0913a] bg-[#1a1a20] p-1 shadow-2xl"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <input
            autoFocus
            type="text"
            aria-label={typeIn.label}
            value={typeIn.draft}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setTypeIn({ ...typeIn, draft: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const parsed = parseDbToLinear(typeIn.draft);
                if (parsed !== null) typeIn.onCommit(parsed);
                setTypeIn(null);
              } else if (e.key === 'Escape') {
                setTypeIn(null);
              }
            }}
            onBlur={() => setTypeIn(null)}
            className="w-16 rounded bg-[#111115] px-1.5 py-0.5 font-mono text-[11px] text-white outline-none"
          />
          <span className="pr-1 font-mono text-[9px] text-[#9a9aa6]">dB</span>
        </div>
      )}
    </div>
  );
};
