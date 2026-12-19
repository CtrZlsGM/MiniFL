/**
 * @file src/model/channel.ts
 * @role Channel definition, playback mode (Sequential/Random/Single-shot/Hold), glide/mono settings, step cell data, and synth params.
 * @publicAPI InstrumentType, ChannelMode, ChannelPlayMode, SynthParams, StepCell, Channel, createEmptySteps, createDefaultSynthParams
 */

export type InstrumentType =
  | 'kick'
  | 'snare'
  | 'closedHat'
  | 'openHat'
  | 'clap'
  | 'bass'
  | 'lead'
  | 'pad'
  | 'sampler';

/** Editor mode: Step Sequencer grid vs Piano Roll */
export type ChannelMode = 'step' | 'piano';

/** Triggering behavior mode */
export type ChannelPlayMode = 'sequential' | 'random' | 'singleShot' | 'hold';

export interface SynthParams {
  /** Root MIDI pitch (60 = C4) */
  rootPitch: number;
  /** Envelope attack in seconds */
  attack: number;
  /** Envelope decay in seconds */
  decay: number;
  /** Sustain level 0–1 */
  sustain: number;
  /** Release time in seconds */
  release: number;
  /** Lowpass filter cutoff frequency in Hz (80–18000) */
  filterCutoff: number;
  /** Filter resonance Q (0.1–20) */
  resonance: number;
  /** Detune spread in cents (0–50) */
  detune: number;
  /** Soft saturation / drive amount (0–1) */
  drive: number;
  /** Pitch envelope amount (kick/snare punch, 0–1) */
  pitchEnv: number;
}

export interface StepCell {
  active: boolean;
  /** Velocity 0–127 */
  velocity: number;
  /** Optional per-step MIDI pitch offset from rootPitch */
  pitchOffset?: number;
  /** Optional hit probability 0–1 (default 1.0 = always trigger) */
  probability?: number;
}

export interface Channel {
  id: string;
  name: string;
  type: InstrumentType;
  color: string;
  mode: ChannelMode;
  /** Channel triggering behavior mode (default 'sequential') */
  playMode?: ChannelPlayMode;
  /** Base firing probability when playMode === 'random' (0..1, default 0.5) */
  randomProbability?: number;
  /** Global glide / portamento time in milliseconds (0..500, default 80) */
  glideTimeMs?: number;
  /** Monophonic / Legato voice mode — glides even between non-slide notes */
  mono?: boolean;
  muted: boolean;
  solo: boolean;
  /** Linear gain 0–1.4 (1.0 = 0 dB) */
  volume: number;
  /** Stereo pan -1..+1 */
  pan: number;
  /** Assigned mixer track index (0..7) */
  mixerTrackIndex: number;
  /** Number of steps displayed/looped in step sequencer (16 | 32 | 64) */
  stepCount: 16 | 32 | 64;
  params: SynthParams;
  /** For sampler channels: original filename */
  sampleName?: string;
  /** For sampler channels: base64-encoded raw file bytes */
  sampleDataBase64?: string;
  /** Optional duration of loaded sample in seconds */
  sampleDuration?: number;
}

export function createEmptySteps(length = 64): StepCell[] {
  const steps: StepCell[] = new Array(length);
  for (let i = 0; i < length; i++) {
    steps[i] = { active: false, velocity: 100 };
  }
  return steps;
}

export function createDefaultSynthParams(type: InstrumentType): SynthParams {
  switch (type) {
    case 'kick':
      return {
        rootPitch: 36,
        attack: 0.002,
        decay: 0.34,
        sustain: 0.0,
        release: 0.08,
        filterCutoff: 3200,
        resonance: 1.2,
        detune: 0,
        drive: 0.25,
        pitchEnv: 0.85,
      };
    case 'snare':
      return {
        rootPitch: 50,
        attack: 0.001,
        decay: 0.21,
        sustain: 0.0,
        release: 0.06,
        filterCutoff: 7200,
        resonance: 1.4,
        detune: 0,
        drive: 0.2,
        pitchEnv: 0.55,
      };
    case 'closedHat':
      return {
        rootPitch: 72,
        attack: 0.001,
        decay: 0.075,
        sustain: 0.0,
        release: 0.03,
        filterCutoff: 11500,
        resonance: 2.0,
        detune: 12,
        drive: 0.1,
        pitchEnv: 0.0,
      };
    case 'openHat':
      return {
        rootPitch: 72,
        attack: 0.002,
        decay: 0.38,
        sustain: 0.0,
        release: 0.12,
        filterCutoff: 10800,
        resonance: 2.2,
        detune: 14,
        drive: 0.1,
        pitchEnv: 0.0,
      };
    case 'clap':
      return {
        rootPitch: 60,
        attack: 0.001,
        decay: 0.24,
        sustain: 0.0,
        release: 0.08,
        filterCutoff: 6400,
        resonance: 1.8,
        detune: 0,
        drive: 0.15,
        pitchEnv: 0.0,
      };
    case 'bass':
      return {
        rootPitch: 36,
        attack: 0.008,
        decay: 0.26,
        sustain: 0.45,
        release: 0.12,
        filterCutoff: 950,
        resonance: 5.5,
        detune: 8,
        drive: 0.32,
        pitchEnv: 0.15,
      };
    case 'lead':
      return {
        rootPitch: 60,
        attack: 0.012,
        decay: 0.22,
        sustain: 0.62,
        release: 0.18,
        filterCutoff: 5400,
        resonance: 2.6,
        detune: 14,
        drive: 0.22,
        pitchEnv: 0.0,
      };
    case 'pad':
      return {
        rootPitch: 60,
        attack: 0.28,
        decay: 0.6,
        sustain: 0.72,
        release: 0.65,
        filterCutoff: 2400,
        resonance: 1.6,
        detune: 22,
        drive: 0.08,
        pitchEnv: 0.0,
      };
    case 'sampler':
      return {
        rootPitch: 60,
        attack: 0.002,
        decay: 0.9,
        sustain: 1.0,
        release: 0.12,
        filterCutoff: 16000,
        resonance: 0.8,
        detune: 0,
        drive: 0.0,
        pitchEnv: 0.0,
      };
  }
}
