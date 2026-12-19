/**
 * @file src/instruments/hat.ts
 * @role Synthesized closed and open hi-hat instruments using metallic square partials, filtered noise, and per-note attributes.
 * @publicAPI createHatInstrument
 */

import { SynthParams } from '../model/channel';
import {
  connectWithOptionalPan,
  getSharedNoiseBuffer,
  InstrumentVoice,
  modXToCutoffMultiplier,
  NoteAttributes,
} from './types';

const HAT_RATIOS = [1, 1.342, 1.618, 2.025, 2.411, 3.04];

export function createHatInstrument(
  ctx: BaseAudioContext,
  destination: AudioNode,
  isOpen: boolean
): InstrumentVoice {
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
      const baseDecay = isOpen ? Math.max(0.14, params.decay) : Math.max(0.025, Math.min(0.25, params.decay));
      const pitchShift = Math.pow(2, (midi + (attrs?.finePitch ?? 0) / 100 - 72) / 24);

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      const cutoff = Math.max(
        2500,
        Math.min(16500, params.filterCutoff * pitchShift * 0.82 * modXToCutoffMultiplier(attrs?.modX))
      );
      bandpass.frequency.setValueAtTime(cutoff, time);
      bandpass.Q.setValueAtTime(Math.max(0.4, Math.min(10, params.resonance * 0.6)), time);

      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.setValueAtTime(6200 * pitchShift, time);

      const amp = ctx.createGain();
      const atk = Math.max(0.001, Math.min(0.015, params.attack));
      amp.gain.setValueAtTime(0.0001, time);
      amp.gain.linearRampToValueAtTime((isOpen ? 0.42 : 0.48) * vel, time + atk);
      amp.gain.exponentialRampToValueAtTime(0.0001, time + atk + baseDecay);

      // Filtered noise component
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      const noiseLevel = ctx.createGain();
      noiseLevel.gain.setValueAtTime(0.7, time);
      noise.connect(noiseLevel);
      noiseLevel.connect(bandpass);

      // Metallic square oscillator bank
      const fundamental = 310 * pitchShift;
      const oscSum = ctx.createGain();
      oscSum.gain.setValueAtTime(0.06, time);
      const stopTime = time + atk + baseDecay + 0.04;

      for (let i = 0; i < HAT_RATIOS.length; i++) {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(fundamental * HAT_RATIOS[i], time);
        osc.detune.setValueAtTime((i - 2.5) * params.detune * 0.5, time);
        osc.connect(oscSum);
        osc.start(time);
        osc.stop(stopTime);
      }

      oscSum.connect(bandpass);
      bandpass.connect(highpass);
      highpass.connect(amp);
      connectWithOptionalPan(ctx, amp, destination, attrs?.pan);

      noise.start(time);
      noise.stop(stopTime);
    },
    dispose(): void {
      // No persistent nodes
    },
  };
}
