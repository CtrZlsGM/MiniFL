/**
 * @file src/instruments/registry.ts
 * @role Instrument type registry mapping channel types to display metadata and live/offline voice factories.
 * @publicAPI InstrumentMeta, INSTRUMENT_REGISTRY, INSTRUMENT_LIST, createInstrumentVoice
 */

import { InstrumentType } from '../model/channel';
import { createBassInstrument } from './bass';
import { createClapInstrument } from './clap';
import { createHatInstrument } from './hat';
import { createKickInstrument } from './kick';
import { createLeadInstrument } from './lead';
import { createPadInstrument } from './pad';
import { createSamplerInstrument } from './sampler';
import { createSnareInstrument } from './snare';
import { InstrumentVoice } from './types';

export interface InstrumentMeta {
  type: InstrumentType;
  label: string;
  shortLabel: string;
  defaultMode: 'step' | 'piano';
  defaultMixerTrack: number;
  description: string;
}

export const INSTRUMENT_REGISTRY: Record<InstrumentType, InstrumentMeta> = {
  kick: {
    type: 'kick',
    label: 'Kick',
    shortLabel: 'KIK',
    defaultMode: 'step',
    defaultMixerTrack: 0,
    description: 'Punchy analog kick drum with pitch sweep',
  },
  snare: {
    type: 'snare',
    label: 'Snare',
    shortLabel: 'SNR',
    defaultMode: 'step',
    defaultMixerTrack: 1,
    description: 'Tonal body + filtered wire noise burst',
  },
  closedHat: {
    type: 'closedHat',
    label: 'Closed Hat',
    shortLabel: 'CHH',
    defaultMode: 'step',
    defaultMixerTrack: 2,
    description: 'Crisp tight metallic hi-hat',
  },
  openHat: {
    type: 'openHat',
    label: 'Open Hat',
    shortLabel: 'OHH',
    defaultMode: 'step',
    defaultMixerTrack: 2,
    description: 'Sizzling sustained metallic hi-hat',
  },
  clap: {
    type: 'clap',
    label: 'Clap',
    shortLabel: 'CLP',
    defaultMode: 'step',
    defaultMixerTrack: 1,
    description: 'Multi-transient stereo handclap',
  },
  bass: {
    type: 'bass',
    label: 'Bass',
    shortLabel: 'BAS',
    defaultMode: 'piano',
    defaultMixerTrack: 3,
    description: 'Subtractive monosynth with sub + drive',
  },
  lead: {
    type: 'lead',
    label: 'Lead',
    shortLabel: 'LED',
    defaultMode: 'piano',
    defaultMixerTrack: 4,
    description: 'Detuned sawtooth pluck / lead synth',
  },
  pad: {
    type: 'pad',
    label: 'Pad',
    shortLabel: 'PAD',
    defaultMode: 'piano',
    defaultMixerTrack: 5,
    description: 'Warm slow-attack 4-voice detuned pad',
  },
  sampler: {
    type: 'sampler',
    label: 'Sampler',
    shortLabel: 'SMP',
    defaultMode: 'step',
    defaultMixerTrack: 6,
    description: 'Drop WAV/MP3 files and pitch across keys',
  },
};

export const INSTRUMENT_LIST: InstrumentMeta[] = Object.values(INSTRUMENT_REGISTRY);

export function createInstrumentVoice(
  type: InstrumentType,
  ctx: BaseAudioContext,
  destination: AudioNode,
  getBuffer: () => AudioBuffer | null
): InstrumentVoice {
  switch (type) {
    case 'kick':
      return createKickInstrument(ctx, destination);
    case 'snare':
      return createSnareInstrument(ctx, destination);
    case 'closedHat':
      return createHatInstrument(ctx, destination, false);
    case 'openHat':
      return createHatInstrument(ctx, destination, true);
    case 'clap':
      return createClapInstrument(ctx, destination);
    case 'bass':
      return createBassInstrument(ctx, destination);
    case 'lead':
      return createLeadInstrument(ctx, destination);
    case 'pad':
      return createPadInstrument(ctx, destination);
    case 'sampler':
      return createSamplerInstrument(ctx, destination, getBuffer);
  }
}
