/**
 * @file src/model/project.ts
 * @role Top-level project schema, mixer routing matrix & sidechain config, insert effects, cycle detection, and default project factory.
 * @publicAPI InsertEffectType, InsertEffect, MixerRouteTarget, MixerSendRoute, SidechainConfig, MixerTrackState, SendBusState, MasterState, Project, SCHEMA_VERSION, createDefaultInsertEffect, createDefaultMixerTrack, wouldCreateRoutingCycle, createBlankProject, createDefaultProject
 */

import { CHANNEL_COLORS, PATTERN_COLORS } from '../app/theme';
import { AutomationClipData, AutomationTarget } from './automation';
import { Channel, createDefaultSynthParams, InstrumentType } from './channel';
import { createEmptyPattern, DEFAULT_TIME_SIGNATURE, Pattern } from './pattern';
import {
  createDefaultPlaylistTracks,
  LoopRegion,
  PlaylistBlock,
  PlaylistTrack,
} from './playlist';
import { buildDemo808Project } from './demo-project';

export const SCHEMA_VERSION = 2;

export type InsertEffectType = 'none' | 'reverb' | 'delay' | 'filter' | 'compressor';

export interface InsertEffect {
  type: InsertEffectType;
  enabled: boolean;
  /** Mix wet/dry 0..1 */
  mix: number;
  /** Reverb decay (s), Delay time (s), Filter cutoff (Hz), Compressor threshold (dB) */
  param1: number;
  /** Reverb damping (Hz), Delay feedback (0..0.88), Filter Q (0.2..16), Compressor ratio (1..20) */
  param2: number;
}

/** Destination target for mixer track routing matrix */
export type MixerRouteDestination =
  | { kind: 'master' }
  | { kind: 'send'; bus: 'reverb' | 'delay' }
  | { kind: 'track'; trackIndex: number };

export interface MixerSendRoute {
  id: string;
  destination: MixerRouteDestination;
  /** Linear gain 0..1.4 */
  level: number;
  /** Post-fader vs Pre-fader tap */
  preFader: boolean;
}

export interface SidechainConfig {
  enabled: boolean;
  /** Source mixer track index triggering the duck (e.g. 0 = Kick) */
  sourceTrackIndex: number;
  /** Duck attenuation in dB (negative, e.g. -6 dB, range -24..0) */
  depthDb: number;
  /** Duck attack time in ms */
  attackMs: number;
  /** Duck release time in ms */
  releaseMs: number;
}

export interface MixerTrackState {
  id: string;
  index: number;
  name: string;
  /** Linear gain 0–1.4 (1.0 = 0 dB) */
  volume: number;
  /** Stereo pan -1..+1 */
  pan: number;
  muted: boolean;
  solo: boolean;
  /** Convenience send level to Reverb bus (0..1) */
  sendReverb: number;
  /** Convenience send level to Delay bus (0..1) */
  sendDelay: number;
  /** Whether track routes directly to Master (default true) */
  routeToMaster?: boolean;
  /** Arbitrary routing matrix sends (other mixer tracks, send buses, or master) */
  routes?: MixerSendRoute[];
  /** Optional sidechain ducking config driven by another mixer track */
  sidechain?: SidechainConfig;
  /** Two chainable insert effect slots */
  inserts: [InsertEffect, InsertEffect];
}

export interface SendBusState {
  reverb: {
    volume: number;
    decay: number;
    damping: number;
  };
  delay: {
    volume: number;
    time: number;
    feedback: number;
    tone: number;
  };
}

export interface MasterState {
  volume: number;
  limiterEnabled: boolean;
  limiterThreshold: number; // dB (-24..0)
}

export interface Project {
  id: string;
  name: string;
  schemaVersion: number;
  updatedAt: number;
  bpm: number;
  swing: number; // 0..0.5
  playbackMode: 'pattern' | 'song';
  activePatternId: string;
  selectedChannelId: string;
  metronomeEnabled: boolean;
  loop: LoopRegion;
  channels: Channel[];
  patterns: Pattern[];
  playlistTracks: PlaylistTrack[];
  playlistBlocks: PlaylistBlock[];
  mixerTracks: MixerTrackState[];
  sends: SendBusState;
  master: MasterState;
  /** Phase-2 Automation clips referenced by Playlist blocks of kind 'automation' */
  automationClips?: AutomationClipData[];
  /** Parameters currently armed for live automation recording */
  armedTargets?: AutomationTarget[];
  /** Quantization rate (steps per beat) for live automation recording (default 4 = 16th) */
  automationRecordRate?: number;
}

export function createDefaultInsertEffect(type: InsertEffectType = 'none'): InsertEffect {
  switch (type) {
    case 'reverb':
      return { type: 'reverb', enabled: true, mix: 0.3, param1: 2.0, param2: 4500 };
    case 'delay':
      return { type: 'delay', enabled: true, mix: 0.25, param1: 0.24, param2: 0.42 };
    case 'filter':
      return { type: 'filter', enabled: true, mix: 1.0, param1: 2400, param2: 1.6 };
    case 'compressor':
      return { type: 'compressor', enabled: true, mix: 1.0, param1: -16, param2: 4 };
    case 'none':
    default:
      return { type: 'none', enabled: false, mix: 0.3, param1: 0.5, param2: 0.5 };
  }
}

export function createDefaultMixerTrack(index: number, name?: string): MixerTrackState {
  return {
    id: `mx_${index + 1}`,
    index,
    name: name ?? `Insert ${index + 1}`,
    volume: 0.9,
    pan: 0,
    muted: false,
    solo: false,
    sendReverb: 0,
    sendDelay: 0,
    routeToMaster: true,
    routes: [],
    sidechain: {
      enabled: false,
      sourceTrackIndex: 0,
      depthDb: -6,
      attackMs: 4,
      releaseMs: 140,
    },
    inserts: [createDefaultInsertEffect('none'), createDefaultInsertEffect('none')],
  };
}

/**
 * Checks whether adding a route from `sourceIndex` to `targetIndex` would introduce
 * a cycle in the mixer routing graph.
 */
export function wouldCreateRoutingCycle(
  tracks: MixerTrackState[],
  sourceIndex: number,
  targetIndex: number
): boolean {
  if (sourceIndex === targetIndex) return true;
  const visited = new Set<number>();
  const stack: number[] = [targetIndex];

  while (stack.length > 0) {
    const curr = stack.pop()!;
    if (curr === sourceIndex) return true;
    if (visited.has(curr)) continue;
    visited.add(curr);
    const track = tracks[curr];
    if (!track?.routes) continue;
    for (const r of track.routes) {
      if (r.destination.kind === 'track') {
        stack.push(r.destination.trackIndex);
      }
    }
  }
  return false;
}

/**
 * Creates a completely blank project with empty patterns, empty playlist,
 * no automation clips, no insert FX, no custom sends, and no sidechain ducking.
 */
export function createBlankProject(name = 'Untitled Project'): Project {
  const starterDefs: Array<{
    id: string;
    name: string;
    type: InstrumentType;
    mode: 'step' | 'piano';
    mixerTrackIndex: number;
    colorIndex: number;
  }> = [
    { id: 'ch_kick', name: 'Kick', type: 'kick', mode: 'step', mixerTrackIndex: 0, colorIndex: 0 },
    { id: 'ch_snare', name: 'Snare', type: 'snare', mode: 'step', mixerTrackIndex: 1, colorIndex: 1 },
    { id: 'ch_chat', name: 'Closed Hat', type: 'closedHat', mode: 'step', mixerTrackIndex: 2, colorIndex: 2 },
    { id: 'ch_ohat', name: 'Open Hat', type: 'openHat', mode: 'step', mixerTrackIndex: 2, colorIndex: 3 },
    { id: 'ch_clap', name: 'Clap', type: 'clap', mode: 'step', mixerTrackIndex: 1, colorIndex: 4 },
    { id: 'ch_bass', name: 'Bass', type: 'bass', mode: 'piano', mixerTrackIndex: 3, colorIndex: 5 },
    { id: 'ch_lead', name: 'Lead', type: 'lead', mode: 'piano', mixerTrackIndex: 4, colorIndex: 6 },
    { id: 'ch_pad', name: 'Pad', type: 'pad', mode: 'piano', mixerTrackIndex: 5, colorIndex: 7 },
  ];

  const channels: Channel[] = starterDefs.map((def) => ({
    id: def.id,
    name: def.name,
    type: def.type,
    color: CHANNEL_COLORS[def.colorIndex % CHANNEL_COLORS.length],
    mode: def.mode,
    playMode: 'sequential',
    randomProbability: 0.5,
    glideTimeMs: 80,
    mono: def.type === 'bass',
    muted: false,
    solo: false,
    volume: 0.85,
    pan: 0,
    mixerTrackIndex: def.mixerTrackIndex,
    stepCount: 16,
    params: createDefaultSynthParams(def.type),
  }));

  const channelIds = channels.map((c) => c.id);
  const patterns: Pattern[] = [
    createEmptyPattern('pat_a', 'Pattern A', PATTERN_COLORS[0], channelIds, 1, {
      ...DEFAULT_TIME_SIGNATURE,
    }),
  ];

  const mixerTracks: MixerTrackState[] = Array.from({ length: 8 }, (_, i) =>
    createDefaultMixerTrack(i, `Insert ${i + 1}`)
  );

  return {
    id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Date.now(),
    bpm: 120,
    swing: 0,
    playbackMode: 'pattern',
    activePatternId: 'pat_a',
    selectedChannelId: 'ch_kick',
    metronomeEnabled: false,
    loop: {
      enabled: true,
      startBeat: 0,
      endBeat: 16,
    },
    channels,
    patterns,
    playlistTracks: createDefaultPlaylistTracks(8),
    playlistBlocks: [],
    mixerTracks,
    sends: {
      reverb: { volume: 0, decay: 2.2, damping: 4500 },
      delay: { volume: 0, time: 0.25, feedback: 0.38, tone: 4200 },
    },
    master: {
      volume: 1.0,
      limiterEnabled: true,
      limiterThreshold: -0.8,
    },
    automationClips: [],
    armedTargets: [],
    automationRecordRate: 4,
  };
}

export function createDefaultProject(name?: string): Project {
  return buildDemo808Project(name);
}
