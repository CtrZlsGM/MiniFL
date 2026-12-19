/**
 * @file src/instruments/snare.ts
 * @role Synthesized snare drum combining a pitch-dropped tonal body, filtered noise burst, and per-note attributes.
 * @publicAPI createSnareInstrument
 */

import { SynthParams } from '../model/channel';
import { midiToFreq } from '../model/notes';
import {
  connectWithOptionalPan,
  getSharedNoiseBuffer,
  InstrumentVoice,
  modXToCutoffMultiplier,
  NoteAttributes,
} from './types';

export function createSnareInstrument(ctx: BaseAudioContext, destination: AudioNode): InstrumentVoice {
  const noiseBuffer = getSharedNoiseBuffer(ctx);

  return {
    trigger(
      time: number,
      midi: number,
      velocity: number,
      _duration: number,
      params: SynthParams,
      attrs?: NoteAttributes
    ): void {
      const vel = Math.max(0.02, Math.min(1, velocity / 127));
      const bodyFreq = Math.max(90, Math.min(520, midiToFreq(midi, attrs?.finePitch ?? 0) * 1.1));
      const decay = Math.max(0.05, params.decay);

      // Tonal body
      const bodyOsc = ctx.createOscillator();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(bodyFreq * (1 + params.pitchEnv * 0.8), time);
      bodyOsc.frequency.exponentialRampToValueAtTime(bodyFreq * 0.72, time + 0.08);

      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(0.55 * vel, time);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.18, decay * 0.8));

      // Snare wires noise
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;

      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.setValueAtTime(950, time);

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      const cutoff = Math.max(400, Math.min(18000, params.filterCutoff * modXToCutoffMultiplier(attrs?.modX)));
      lowpass.frequency.setValueAtTime(cutoff, time);
      lowpass.Q.setValueAtTime(Math.max(0.2, Math.min(16, params.resonance)), time);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.0001, time);
      noiseGain.gain.linearRampToValueAtTime(0.75 * vel, time + Math.max(0.001, params.attack));
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

      bodyOsc.connect(bodyGain);
      bodyGain.connect(lowpass);

      noise.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(noiseGain);

      const outGain = ctx.createGain();
      outGain.gain.setValueAtTime(1 + params.drive * 0.6, time);

      bodyGain.connect(outGain);
      noiseGain.connect(outGain);
      connectWithOptionalPan(ctx, outGain, destination, attrs?.pan);

      const stopTime = time + decay + 0.05;
      bodyOsc.start(time);
      bodyOsc.stop(stopTime);
      noise.start(time);
      noise.stop(stopTime);
    },
    dispose(): void {
      // Shared noise buffer managed per AudioContext
    },
  };
}
