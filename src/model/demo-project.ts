/**
 * @file src/model/demo-project.ts
 * @role Bundled "Demo — 808 Bass" starter project featuring 808 slide notes, 4 patterns, 8-bar Playlist loop, reverb send, sidechain ducking, and a live filter automation clip sweeping the lead.
 * @publicAPI buildDemo808Project
 */

import { CHANNEL_COLORS, PATTERN_COLORS } from '../app/theme';
import {
  AutomationClipData,
  createAutomationClipId,
  createAutomationPointId,
} from './automation';
import { Channel, createDefaultSynthParams, createEmptySteps, InstrumentType } from './channel';
import { createNoteId, PianoNote } from './notes';
import { DEFAULT_TIME_SIGNATURE, Pattern } from './pattern';
import { createBlockId, createDefaultPlaylistTracks, PlaylistBlock } from './playlist';
import {
  createDefaultInsertEffect,
  createDefaultMixerTrack,
  MixerTrackState,
  Project,
  SCHEMA_VERSION,
} from './project';

function makeChannel(
  id: string,
  name: string,
  type: InstrumentType,
  mixerTrackIndex: number,
  colorIndex: number,
  mode: 'step' | 'piano',
  volume: number,
  pan = 0,
  extra?: Partial<Channel>
): Channel {
  return {
    id,
    name,
    type,
    color: CHANNEL_COLORS[colorIndex % CHANNEL_COLORS.length],
    mode,
    playMode: 'sequential',
    randomProbability: 0.5,
    glideTimeMs: 80,
    mono: type === 'bass',
    muted: false,
    solo: false,
    volume,
    pan,
    mixerTrackIndex,
    stepCount: 16,
    params: createDefaultSynthParams(type),
    ...extra,
  };
}

function setSteps(activeIndices: Array<number | [number, number]>, defaultVel = 106) {
  const arr = createEmptySteps(64);
  for (const item of activeIndices) {
    if (typeof item === 'number') {
      if (item >= 0 && item < 64) arr[item] = { active: true, velocity: defaultVel };
    } else {
      const [idx, vel] = item;
      if (idx >= 0 && idx < 64) arr[idx] = { active: true, velocity: vel };
    }
  }
  return arr;
}

function note(
  midi: number,
  startBeat: number,
  durationBeats: number,
  velocity = 104,
  opts?: { slide?: boolean; pan?: number; finePitch?: number; modX?: number }
): PianoNote {
  return {
    id: createNoteId(),
    midi,
    startBeat,
    durationBeats,
    velocity,
    slide: opts?.slide ?? false,
    pan: opts?.pan ?? 0,
    finePitch: opts?.finePitch ?? 0,
    modX: opts?.modX ?? 64,
  };
}

export function buildDemo808Project(name = 'Demo — 808 Bass'): Project {
  const channels: Channel[] = [
    makeChannel('ch_kick', 'Kick', 'kick', 0, 0, 'step', 0.96, 0, {
      params: { ...createDefaultSynthParams('kick'), decay: 0.32, drive: 0.34, pitchEnv: 0.92 },
    }),
    makeChannel('ch_808', '808 Bass', 'bass', 3, 5, 'piano', 0.86, 0, {
      mono: true,
      glideTimeMs: 95,
      params: {
        ...createDefaultSynthParams('bass'),
        rootPitch: 36,
        filterCutoff: 620,
        resonance: 3.4,
        detune: 6,
        drive: 0.44,
        attack: 0.008,
        decay: 0.48,
        sustain: 0.65,
        release: 0.16,
      },
    }),
    makeChannel('ch_snare', 'Snare', 'snare', 1, 1, 'step', 0.84, 0),
    makeChannel('ch_chat', 'Closed Hat', 'closedHat', 2, 2, 'step', 0.62, -0.14),
    makeChannel('ch_ohat', 'Open Hat', 'openHat', 2, 3, 'step', 0.54, 0.2),
    makeChannel('ch_clap', 'Clap', 'clap', 1, 4, 'step', 0.72, 0.05),
    makeChannel('ch_lead', 'Pluck Lead', 'lead', 4, 6, 'piano', 0.68, 0.06, {
      params: {
        ...createDefaultSynthParams('lead'),
        filterCutoff: 1400,
        resonance: 3.2,
        detune: 18,
      },
    }),
    makeChannel('ch_pad', 'Analog Pad', 'pad', 5, 7, 'piano', 0.46, -0.04),
  ];

  const cIds = channels.map((c) => c.id);

  // Pattern A: Intro 808 Groove + Pad (2 bars = 8 beats)
  const patA: Pattern = {
    id: 'pat_a',
    name: 'Pattern A',
    color: PATTERN_COLORS[0],
    lengthBars: 2,
    timeSignature: { ...DEFAULT_TIME_SIGNATURE },
    steps: {
      ch_kick: setSteps([0, 6, 10, 16, 22, 26], 116),
      ch_snare: setSteps([8, 24], 96),
      ch_chat: setSteps([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30], 78),
      ch_ohat: setSteps([14, 30], 72),
      ch_clap: setSteps([8, 24], 88),
    },
    notes: {
      ch_808: [
        note(33, 0, 1.4, 118),
        note(45, 1.4, 0.55, 104, { slide: true, modX: 88 }), // classic octave 808 slide up!
        note(33, 2.5, 1.4, 112),
        note(29, 4, 1.4, 116),
        note(41, 5.4, 0.55, 104, { slide: true, modX: 90 }),
        note(31, 6.5, 1.4, 114),
      ],
      ch_lead: [
        note(69, 0, 0.5, 92, { pan: -0.25, modX: 72 }),
        note(72, 1.0, 0.5, 96, { pan: 0.2, modX: 82 }),
        note(76, 2.0, 0.75, 104, { pan: 0, modX: 92 }),
        note(74, 3.0, 0.75, 94, { pan: -0.15, modX: 78 }),
        note(69, 4.0, 0.5, 94, { pan: 0.2, modX: 76 }),
        note(72, 5.0, 0.5, 98, { pan: -0.2, modX: 88 }),
        note(76, 6.0, 1.25, 108, { pan: 0, modX: 100 }),
      ],
      ch_pad: [
        note(57, 0, 3.8, 70),
        note(60, 0, 3.8, 66),
        note(64, 0, 3.8, 66),
        note(53, 4, 1.9, 70),
        note(57, 4, 1.9, 66),
        note(55, 6, 1.9, 72),
        note(59, 6, 1.9, 68),
      ],
    },
  };

  // Pattern B: Full 808 Bounce + Lead Melody (2 bars = 8 beats)
  const patB: Pattern = {
    id: 'pat_b',
    name: 'Pattern B',
    color: PATTERN_COLORS[1],
    lengthBars: 2,
    timeSignature: { ...DEFAULT_TIME_SIGNATURE },
    steps: {
      ch_kick: setSteps([0, 6, 10, 14, 16, 22, 26], 122),
      ch_snare: setSteps([8, 24, [15, 64]], 108),
      ch_chat: setSteps([
        [0, 92], [1, 56], [2, 86], [3, 52], [4, 96], [5, 58], [6, 84], [7, 102],
        [8, 92], [9, 64], [10, 90], [11, 52], [12, 98], [13, 62], [14, 106], [15, 74],
      ], 84),
      ch_ohat: setSteps([4, 12, 20, 28], 80),
      ch_clap: setSteps([8, 24], 98),
    },
    notes: {
      ch_808: [
        note(33, 0, 1.4, 122),
        note(45, 1.4, 0.55, 110, { slide: true, modX: 98 }),
        note(40, 2.0, 0.5, 106, { slide: true, modX: 82 }),
        note(33, 2.5, 1.35, 118),
        note(29, 4.0, 1.4, 122),
        note(36, 5.4, 0.55, 106, { slide: true }),
        note(31, 6.0, 1.0, 118),
        note(43, 7.0, 0.9, 110, { slide: true, modX: 108 }),
      ],
      ch_lead: [
        note(69, 0, 0.5, 108, { pan: -0.3, modX: 90 }),
        note(72, 0.5, 0.5, 96, { pan: 0.3, modX: 80 }),
        note(76, 1.0, 0.75, 116, { pan: 0, modX: 110 }),
        note(74, 2.0, 0.5, 100, { pan: -0.2, finePitch: -8 }),
        note(72, 2.5, 0.5, 102, { pan: 0.2 }),
        note(69, 3.0, 0.75, 106, { pan: 0, modX: 96 }),
        note(65, 4.0, 0.5, 104, { pan: -0.25 }),
        note(69, 4.5, 0.5, 100, { pan: 0.25 }),
        note(72, 5.0, 0.75, 114, { pan: 0, modX: 112 }),
        note(74, 6.0, 0.5, 108, { pan: -0.15 }),
        note(79, 6.5, 0.75, 120, { pan: 0.15, slide: true, modX: 120 }),
        note(76, 7.25, 0.7, 104, { pan: 0 }),
      ],
      ch_pad: [
        note(57, 0, 3.8, 72),
        note(60, 0, 3.8, 68),
        note(64, 0, 3.8, 68),
        note(53, 4, 1.9, 72),
        note(57, 4, 1.9, 68),
        note(55, 6, 1.9, 74),
        note(59, 6, 1.9, 70),
      ],
    },
  };

  // Pattern C: Half-time Break (2 bars)
  const patC: Pattern = {
    id: 'pat_c',
    name: 'Pattern C',
    color: PATTERN_COLORS[2],
    lengthBars: 2,
    timeSignature: { ...DEFAULT_TIME_SIGNATURE },
    steps: {
      ch_kick: setSteps([0, 16], 108),
      ch_snare: setSteps([], 96),
      ch_chat: setSteps([2, 6, 10, 14, 18, 22, 26, 30], 74),
      ch_ohat: setSteps([14, 30], 68),
      ch_clap: setSteps([8, 24, [30, 72]], 92),
    },
    notes: {
      ch_808: [
        note(33, 0, 3.6, 104),
        note(29, 4, 2.0, 106),
        note(31, 6, 1.8, 108, { slide: true }),
      ],
      ch_lead: [
        note(69, 0, 0.4, 92, { modX: 60 }),
        note(72, 0.5, 0.4, 96, { modX: 70 }),
        note(76, 1.0, 0.4, 102, { modX: 84 }),
        note(79, 1.5, 0.8, 108, { modX: 98 }),
        note(76, 2.5, 0.5, 96),
        note(74, 3.0, 0.8, 100),
        note(69, 4.0, 0.4, 94),
        note(72, 4.5, 0.4, 98),
        note(76, 5.0, 0.4, 104),
        note(81, 5.5, 1.2, 114, { slide: true, modX: 118 }),
        note(79, 7.0, 0.9, 106, { modX: 108 }),
      ],
      ch_pad: [
        note(57, 0, 3.9, 82),
        note(60, 0, 3.9, 78),
        note(64, 0, 3.9, 78),
        note(53, 4, 3.9, 82),
        note(57, 4, 3.9, 78),
        note(60, 4, 3.9, 78),
      ],
    },
  };

  // Pattern D: Heavy Drop (2 bars)
  const patD: Pattern = {
    id: 'pat_d',
    name: 'Pattern D',
    color: PATTERN_COLORS[3],
    lengthBars: 2,
    timeSignature: { ...DEFAULT_TIME_SIGNATURE },
    steps: {
      ch_kick: setSteps([0, 3, 6, 10, 14, 16, 19, 22, 26], 125),
      ch_snare: setSteps([8, 24, [15, 86], [31, 90]], 114),
      ch_chat: setSteps([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 92),
      ch_ohat: setSteps([4, 12, 20, 28], 88),
      ch_clap: setSteps([8, 24, [29, 72]], 104),
    },
    notes: {
      ch_808: [
        note(33, 0, 1.2, 124),
        note(45, 1.2, 0.6, 114, { slide: true, modX: 112 }),
        note(33, 2.0, 0.9, 122),
        note(36, 3.0, 0.9, 114, { slide: true }),
        note(29, 4.0, 1.2, 124),
        note(41, 5.2, 0.6, 114, { slide: true, modX: 112 }),
        note(31, 6.0, 0.9, 122),
        note(43, 7.0, 0.9, 118, { slide: true, modX: 120 }),
      ],
      ch_lead: [
        note(81, 0, 0.75, 116, { modX: 118 }),
        note(79, 1.0, 0.5, 108),
        note(76, 1.5, 0.5, 110),
        note(72, 2.0, 0.75, 112),
        note(74, 3.0, 0.5, 108),
        note(76, 3.5, 0.5, 112),
        note(77, 4.0, 0.75, 116),
        note(76, 5.0, 0.5, 108),
        note(72, 5.5, 0.5, 108),
        note(79, 6.0, 1.0, 122, { modX: 124 }),
        note(76, 7.25, 0.7, 112),
      ],
      ch_pad: [
        note(57, 0, 3.8, 78),
        note(64, 0, 3.8, 74),
        note(69, 0, 3.8, 74),
        note(53, 4, 1.8, 78),
        note(60, 4, 1.8, 74),
        note(55, 6, 1.8, 80),
        note(62, 6, 1.8, 76),
      ],
    },
  };

  for (const pat of [patA, patB, patC, patD]) {
    for (const cid of cIds) {
      if (!pat.steps[cid]) pat.steps[cid] = createEmptySteps(64);
      if (!pat.notes[cid]) pat.notes[cid] = [];
    }
  }

  // Mixer routing with Kick sidechain ducking on the 808 Bass!
  const mixerTracks: MixerTrackState[] = [
    {
      ...createDefaultMixerTrack(0, 'Kick'),
      volume: 0.98,
      inserts: [createDefaultInsertEffect('compressor'), createDefaultInsertEffect('none')],
    },
    {
      ...createDefaultMixerTrack(1, 'Snare / Clap'),
      volume: 0.86,
      sendReverb: 0.24,
    },
    {
      ...createDefaultMixerTrack(2, 'Hats'),
      volume: 0.78,
      sendReverb: 0.14,
      sendDelay: 0.18,
    },
    {
      ...createDefaultMixerTrack(3, '808 Bass'),
      volume: 0.92,
      sidechain: {
        enabled: true,
        sourceTrackIndex: 0, // Ducked by Kick!
        depthDb: -6,
        attackMs: 3,
        releaseMs: 135,
      },
      inserts: [
        { type: 'filter', enabled: true, mix: 1.0, param1: 1150, param2: 1.2 },
        createDefaultInsertEffect('compressor'),
      ],
    },
    {
      ...createDefaultMixerTrack(4, 'Lead'),
      volume: 0.78,
      sendReverb: 0.36,
      sendDelay: 0.34,
      inserts: [createDefaultInsertEffect('delay'), createDefaultInsertEffect('none')],
    },
    {
      ...createDefaultMixerTrack(5, 'Pad'),
      volume: 0.72,
      sendReverb: 0.56,
      inserts: [createDefaultInsertEffect('reverb'), createDefaultInsertEffect('none')],
    },
    createDefaultMixerTrack(6, 'Sampler / FX'),
    createDefaultMixerTrack(7, 'Aux Bus'),
  ];

  // Live Automation Clip sweeping Pluck Lead's filter cutoff across the 8-bar loop!
  const leadFilterClip: AutomationClipData = {
    id: createAutomationClipId(),
    name: 'Lead Cutoff Sweep',
    color: '#e0913a',
    target: {
      scope: 'channel',
      ownerId: 'ch_lead',
      param: 'filterCutoff',
      label: 'Pluck Lead · Cutoff',
      min: 80,
      max: 18000,
      unit: 'Hz',
    },
    points: [
      { id: createAutomationPointId(), beat: 0, value: 0.12, curve: 'smooth' },
      { id: createAutomationPointId(), beat: 8, value: 0.42, curve: 'smooth' },
      { id: createAutomationPointId(), beat: 16, value: 0.25, curve: 'linear' },
      { id: createAutomationPointId(), beat: 24, value: 0.85, curve: 'smooth' },
      { id: createAutomationPointId(), beat: 32, value: 0.55, curve: 'linear' },
    ],
  };

  const playlistTracks = createDefaultPlaylistTracks(8);
  playlistTracks[2].name = 'Automation';

  const playlistBlocks: PlaylistBlock[] = [
    {
      id: createBlockId(),
      trackIndex: 0,
      kind: 'pattern',
      patternId: 'pat_a',
      label: 'Pattern A',
      color: patA.color,
      startBeat: 0,
      durationBeats: 8,
    },
    {
      id: createBlockId(),
      trackIndex: 0,
      kind: 'pattern',
      patternId: 'pat_b',
      label: 'Pattern B',
      color: patB.color,
      startBeat: 8,
      durationBeats: 8,
    },
    {
      id: createBlockId(),
      trackIndex: 1,
      kind: 'pattern',
      patternId: 'pat_c',
      label: 'Pattern C',
      color: patC.color,
      startBeat: 16,
      durationBeats: 8,
    },
    {
      id: createBlockId(),
      trackIndex: 0,
      kind: 'pattern',
      patternId: 'pat_d',
      label: 'Pattern D',
      color: patD.color,
      startBeat: 24,
      durationBeats: 8,
    },
    {
      id: createBlockId(),
      trackIndex: 2,
      kind: 'automation',
      automationClipId: leadFilterClip.id,
      label: leadFilterClip.name,
      color: leadFilterClip.color,
      startBeat: 0,
      durationBeats: 32,
    },
  ];

  return {
    id: `proj_demo_808`,
    name,
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Date.now(),
    bpm: 130,
    swing: 0.08,
    playbackMode: 'song',
    activePatternId: 'pat_b',
    selectedChannelId: 'ch_808',
    metronomeEnabled: false,
    loop: {
      enabled: true,
      startBeat: 0,
      endBeat: 32, // 8 bars
    },
    channels,
    patterns: [patA, patB, patC, patD],
    playlistTracks,
    playlistBlocks,
    mixerTracks,
    sends: {
      reverb: { volume: 0.56, decay: 2.6, damping: 4800 },
      delay: { volume: 0.48, time: 0.23, feedback: 0.46, tone: 3600 },
    },
    master: {
      volume: 0.88,
      limiterEnabled: true,
      limiterThreshold: -1.5,
    },
    automationClips: [leadFilterClip],
    armedTargets: [],
    automationRecordRate: 4,
  };
}
