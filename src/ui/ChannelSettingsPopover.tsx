/**
 * @file src/ui/ChannelSettingsPopover.tsx
 * @role Live channel synthesis settings popover with glide time (0–500 ms), Mono/Legato toggle, automation-enabled knobs, playMode, mixer route, and sample loader.
 * @publicAPI ChannelSettingsPopover
 */

import React, { useEffect, useRef } from 'react';
import { Trash2, Upload, Volume2, X } from 'lucide-react';
import { audioEngine } from '../audio/engine';
import { INSTRUMENT_REGISTRY } from '../instruments/registry';
import { ChannelPlayMode } from '../model/channel';
import { midiToNoteName } from '../model/notes';
import { useDawStore } from '../state/store';
import { Knob } from './Knob';

const SampleWaveform: React.FC<{ channelId: string; color: string }> = ({ channelId, color }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 376;
    const h = 48;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#131317';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#2a2a32';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const buffer = audioEngine.getSampleBuffer(channelId);
    if (!buffer) return;
    const data = buffer.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / w));
    ctx.fillStyle = color;
    for (let x = 0; x < w; x++) {
      let min = 1;
      let max = -1;
      const start = x * step;
      for (let j = 0; j < step && start + j < data.length; j++) {
        const s = data[start + j];
        if (s < min) min = s;
        if (s > max) max = s;
      }
      const yTop = ((1 - max) / 2) * h;
      const yBot = ((1 - min) / 2) * h;
      ctx.fillRect(x, yTop, 1, Math.max(1, yBot - yTop));
    }
  }, [channelId, color]);

  return (
    <canvas
      ref={ref}
      className="w-full h-12 rounded-[3px] border border-[#2a2a32]"
      aria-label="Sample waveform preview"
    />
  );
};

export const ChannelSettingsPopover: React.FC = () => {
  const settingsChannelId = useDawStore((s) => s.settingsChannelId);
  const project = useDawStore((s) => s.project);
  const setSettingsChannelId = useDawStore((s) => s.setSettingsChannelId);
  const updateChannel = useDawStore((s) => s.updateChannel);
  const updateChannelParams = useDawStore((s) => s.updateChannelParams);
  const removeChannel = useDawStore((s) => s.removeChannel);
  const loadSampleForChannel = useDawStore((s) => s.loadSampleForChannel);

  if (!settingsChannelId) return null;
  const channel = project.channels.find((c) => c.id === settingsChannelId);
  if (!channel) return null;

  const meta = INSTRUMENT_REGISTRY[channel.type];
  const p = channel.params;

  const handleSampleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void loadSampleForChannel(channel.id, file);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
      onClick={() => setSettingsChannelId(null)}
    >
      <div
        className="w-full max-w-[460px] bg-[#202026] border border-[#3b3b47] rounded-[6px] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#25252d] border-b border-[#2a2a32]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-[2px] shrink-0" style={{ backgroundColor: channel.color }} />
            <input
              type="text"
              value={channel.name}
              onChange={(e) => updateChannel(channel.id, { name: e.target.value })}
              className="bg-transparent text-sm font-semibold text-[#e6e6ec] focus:outline-none focus:bg-[#1b1b1f] px-1 rounded min-w-0"
              aria-label="Channel name"
            />
            <span className="text-[11px] text-[#8b8d9c] shrink-0">· {meta.label}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void audioEngine.auditionNote(channel.id, p.rootPitch, 110, 0.35)}
              title="Audition sound"
              className="flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-[#2d2d36] hover:bg-[#3a3a46] text-[#e6e6ec]"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Test
            </button>
            <button
              type="button"
              onClick={() => setSettingsChannelId(null)}
              className="p-1 text-[#8b8d9c] hover:text-white rounded hover:bg-[#32323e]"
              aria-label="Close channel settings"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3.5">
          {/* Primary live knobs (automatable) */}
          <div>
            <div className="text-[11px] font-medium text-[#8b8d9c] mb-2">
              Voice & Filter Controls <span className="text-[9px] text-[#666876]">(Right-click to automate / type)</span>
            </div>
            <div className="grid grid-cols-4 gap-3 bg-[#1b1b1f] border border-[#2a2a32] rounded-[4px] p-3">
              <Knob
                label="Root"
                value={p.rootPitch}
                min={24}
                max={96}
                step={1}
                size={40}
                color={channel.color}
                unit="st"
                automationTarget={{
                  scope: 'channel',
                  ownerId: channel.id,
                  param: 'rootPitch',
                  label: `${channel.name} Root`,
                  min: 24,
                  max: 96,
                  unit: 'st',
                }}
                formatValue={(v) => midiToNoteName(v)}
                onChange={(v) => updateChannelParams(channel.id, { rootPitch: v })}
              />
              <Knob
                label="Decay"
                value={p.decay}
                min={0.03}
                max={2.0}
                step={0.01}
                size={40}
                color={channel.color}
                unit="s"
                automationTarget={{
                  scope: 'channel',
                  ownerId: channel.id,
                  param: 'decay',
                  label: `${channel.name} Decay`,
                  min: 0.03,
                  max: 2.0,
                  unit: 's',
                }}
                formatValue={(v) => `${(v * 1000).toFixed(0)}ms`}
                onChange={(v) => updateChannelParams(channel.id, { decay: v })}
              />
              <Knob
                label="Cutoff"
                value={p.filterCutoff}
                min={80}
                max={18000}
                step={20}
                size={40}
                color={channel.color}
                unit="Hz"
                automationTarget={{
                  scope: 'channel',
                  ownerId: channel.id,
                  param: 'filterCutoff',
                  label: `${channel.name} Cutoff`,
                  min: 80,
                  max: 18000,
                  unit: 'Hz',
                }}
                formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`)}
                onChange={(v) => updateChannelParams(channel.id, { filterCutoff: v })}
              />
              <Knob
                label="Reso"
                value={p.resonance}
                min={0.2}
                max={16}
                step={0.1}
                size={40}
                color={channel.color}
                automationTarget={{
                  scope: 'channel',
                  ownerId: channel.id,
                  param: 'resonance',
                  label: `${channel.name} Reso`,
                  min: 0.2,
                  max: 16,
                  unit: '',
                }}
                formatValue={(v) => v.toFixed(1)}
                onChange={(v) => updateChannelParams(channel.id, { resonance: v })}
              />
            </div>
          </div>

          {/* Glide / Portamento & Mono/Legato */}
          <div className="flex items-center justify-between gap-3 bg-[#1b1b1f] border border-[#2a2a32] rounded-[4px] px-3 py-2.5">
            <div className="flex items-center gap-3">
              <Knob
                label="Glide"
                value={channel.glideTimeMs ?? 80}
                min={0}
                max={500}
                defaultValue={80}
                step={5}
                size={34}
                color="#f5b841"
                unit="ms"
                formatValue={(v) => `${Math.round(v)}ms`}
                onChange={(v) => updateChannel(channel.id, { glideTimeMs: v })}
              />
              <div className="text-[11px]">
                <div className="text-[#d4d6e0] font-medium">Portamento / Slide</div>
                <div className="text-[10px] text-[#757888]">Glides pitch smoothly between notes</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => updateChannel(channel.id, { mono: !channel.mono })}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                channel.mono
                  ? 'bg-[#f5b841]/20 border-[#f5b841] text-[#f5b841]'
                  : 'bg-[#25252e] border-[#33333e] text-[#8b8d9c] hover:text-white'
              }`}
              title="Mono / Legato mode: single voice, glides even between non-slide notes"
            >
              {channel.mono ? 'Mono / Legato ON' : 'Polyphonic'}
            </button>
          </div>

          {/* Envelope & Character */}
          <div>
            <div className="text-[11px] font-medium text-[#8b8d9c] mb-2">Envelope & Character</div>
            <div className="grid grid-cols-5 gap-2 bg-[#1b1b1f] border border-[#2a2a32] rounded-[4px] p-3">
              <Knob
                label="Attack"
                value={p.attack}
                min={0.001}
                max={1.2}
                step={0.002}
                size={34}
                color="#7aa2f7"
                unit="s"
                formatValue={(v) => `${(v * 1000).toFixed(0)}ms`}
                onChange={(v) => updateChannelParams(channel.id, { attack: v })}
              />
              <Knob
                label="Sustain"
                value={p.sustain}
                min={0}
                max={1}
                step={0.01}
                size={34}
                color="#7aa2f7"
                unit="%"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => updateChannelParams(channel.id, { sustain: v })}
              />
              <Knob
                label="Release"
                value={p.release}
                min={0.02}
                max={2.0}
                step={0.01}
                size={34}
                color="#7aa2f7"
                unit="s"
                formatValue={(v) => `${(v * 1000).toFixed(0)}ms`}
                onChange={(v) => updateChannelParams(channel.id, { release: v })}
              />
              <Knob
                label="Detune"
                value={p.detune}
                min={0}
                max={45}
                step={1}
                size={34}
                color="#bb9af7"
                formatValue={(v) => `${Math.round(v)}¢`}
                onChange={(v) => updateChannelParams(channel.id, { detune: v })}
              />
              <Knob
                label="Drive"
                value={p.drive}
                min={0}
                max={1}
                step={0.01}
                size={34}
                color="#f7768e"
                unit="%"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => updateChannelParams(channel.id, { drive: v })}
              />
            </div>
          </div>

          {/* Routing, Play Mode & Step Length */}
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <label className="flex flex-col gap-1 text-[#a5a8b8]">
              <span>Mixer Track</span>
              <select
                value={channel.mixerTrackIndex}
                onChange={(e) =>
                  updateChannel(channel.id, { mixerTrackIndex: Number(e.target.value) })
                }
                className="bg-[#1b1b1f] border border-[#2a2a32] rounded px-2 py-1.5 text-[#e6e6ec] focus:outline-none focus:border-[#e0913a]"
              >
                {project.mixerTracks.map((mt) => (
                  <option key={mt.id} value={mt.index}>
                    {mt.index + 1} · {mt.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[#a5a8b8]">
              <span>Play Mode</span>
              <select
                value={channel.playMode ?? 'sequential'}
                onChange={(e) =>
                  updateChannel(channel.id, { playMode: e.target.value as ChannelPlayMode })
                }
                className="bg-[#1b1b1f] border border-[#2a2a32] rounded px-2 py-1.5 text-[#e6e6ec] focus:outline-none focus:border-[#e0913a]"
              >
                <option value="sequential">Sequential</option>
                <option value="random">Random</option>
                <option value="singleShot">Single-shot</option>
                <option value="hold">Hold</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[#a5a8b8]">
              <span>Step Length</span>
              <select
                value={channel.stepCount}
                onChange={(e) =>
                  updateChannel(channel.id, {
                    stepCount: Number(e.target.value) as 16 | 32 | 64,
                  })
                }
                className="bg-[#1b1b1f] border border-[#2a2a32] rounded px-2 py-1.5 text-[#e6e6ec] focus:outline-none focus:border-[#e0913a]"
              >
                <option value={16}>16 steps</option>
                <option value={32}>32 steps</option>
                <option value={64}>64 steps</option>
              </select>
            </label>
          </div>

          {/* Sampler Audio File Upload + Live Waveform Preview */}
          <div className="bg-[#1b1b1f] border border-[#2a2a32] rounded-[4px] px-3 py-2 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 text-xs">
                <div className="text-[#c7cad6] font-medium truncate">
                  {channel.sampleName ? channel.sampleName : 'Load Custom Audio Sample'}
                </div>
                <div className="text-[11px] text-[#757888]">
                  {channel.sampleDuration
                    ? `${channel.sampleDuration.toFixed(2)}s · WAV/MP3`
                    : 'Drop from Packs Browser or browse WAV/MP3'}
                </div>
              </div>
              <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#2d2d36] hover:bg-[#3a3a46] text-xs text-[#e6e6ec] cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>Browse</span>
                <input
                  type="file"
                  accept="audio/wav,audio/mpeg,audio/mp3,audio/ogg,audio/*"
                  onChange={handleSampleInput}
                  className="hidden"
                />
              </label>
            </div>
            {channel.sampleName && <SampleWaveform channelId={channel.id} color={channel.color} />}
          </div>

          {/* Footer Delete */}
          <div className="flex items-center justify-between pt-2 border-t border-[#2a2a32]">
            <button
              type="button"
              onClick={() => removeChannel(channel.id)}
              disabled={project.channels.length <= 1}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs text-[#f7768e] hover:bg-[#f7768e]/10 disabled:opacity-40 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove Channel
            </button>
            <button
              type="button"
              onClick={() => setSettingsChannelId(null)}
              className="px-3.5 py-1.5 rounded bg-[#e0913a] hover:bg-[#ec9f4b] text-[#141417] text-xs font-semibold transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
