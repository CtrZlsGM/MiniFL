/**
 * @file src/instruments/clap.ts
 * @role Synthesized multi-transient handclap using staggered bandpass-filtered noise bursts and per-note attributes.
 * @publicAPI createClapInstrument
 */

import { SynthParams } from '../model/channel';
import {
  connectWithOptionalPan,
  getSharedNoiseBuffer,
  InstrumentVoice,
  modXToCutoffMultiplier,
  NoteAttributes,
} from './types';

export function createClapInstrument(ctx: BaseAudioContext, destination: AudioNode): InstrumentVoice {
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
      const pitchScale = Math.pow(2, (midi + (attrs?.finePitch ?? 0) / 100 - 60) / 36);
      const decay = Math.max(0.08, params.decay);

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const cutoff = Math.max(
        500,
        Math.min(10000, params.filterCutoff * 0.22 * pitchScale * modXToCutoffMultiplier(attrs?.modX))
      );
      bp.frequency.setValueAtTime(cutoff, time);
      bp.Q.setValueAtTime(Math.max(0.8, Math.min(10, params.resonance)), time);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);

      // 3 crisp pre-slap bursts + tail
      const offsets = [0, 0.011, 0.022];
      for (let i = 0; i < offsets.length; i++) {
        const t = time + offsets[i];
        env.gain.setValueAtTime(0.72 * vel, t);
        env.gain.exponentialRampToValueAtTime(0.05 * vel, t + 0.009);
      }
      const tailStart = time + 0.032;
      env.gain.setValueAtTime(0.85 * vel, tailStart);
      env.gain.exponentialRampToValueAtTime(0.0001, tailStart + decay);

      noise.connect(bp);
      bp.connect(env);
      connectWithOptionalPan(ctx, env, destination, attrs?.pan);

      noise.start(time);
      noise.stop(tailStart + decay + 0.05);
    },
    dispose(): void {
      // No persistent nodes
    },
  };
}
