/**
 * @file src/instruments/sampler.ts
 * @role AudioBuffer sampler instrument with pitch-shifting, slide/glide playbackRate ramping, filter, and per-note attributes.
 * @publicAPI createSamplerInstrument
 */

import { SynthParams } from '../model/channel';
import {
  connectWithOptionalPan,
  InstrumentVoice,
  modXToCutoffMultiplier,
  NoteAttributes,
} from './types';

interface ActiveSampleVoice {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  amp: GainNode;
  rate: number;
  endTime: number;
}

export function createSamplerInstrument(
  ctx: BaseAudioContext,
  destination: AudioNode,
  getBuffer: () => AudioBuffer | null
): InstrumentVoice {
  let lastVoice: ActiveSampleVoice | null = null;

  return {
    trigger(
      time: number,
      midi: number,
      velocity: number,
      duration: number,
      params: SynthParams,
      attrs?: NoteAttributes
    ): void {
      const buffer = getBuffer();
      if (!buffer) return;

      const vel = Math.max(0.02, Math.min(1, velocity / 127));
      const semitoneDiff = midi + (attrs?.finePitch ?? 0) / 100 - params.rootPitch;
      const rate = Math.max(0.125, Math.min(8, Math.pow(2, semitoneDiff / 12)));
      const cutoff = Math.max(
        100,
        Math.min(18000, params.filterCutoff * modXToCutoffMultiplier(attrs?.modX))
      );

      // True slide / mono glide on active buffer source if still playing
      if (lastVoice && lastVoice.endTime > time + 0.01 && (attrs?.slide || attrs?.mono)) {
        const glideSec = Math.max(0.004, Math.min(0.5, (attrs.glideTimeMs ?? 80) / 1000));
        try {
          lastVoice.source.playbackRate.cancelScheduledValues(time);
          lastVoice.source.playbackRate.setValueAtTime(Math.max(0.125, lastVoice.rate), time);
          lastVoice.source.playbackRate.exponentialRampToValueAtTime(rate, time + glideSec);
          lastVoice.filter.frequency.setTargetAtTime(cutoff, time, glideSec * 0.4);
          lastVoice.rate = rate;
          return;
        } catch {
          // fall through to new voice
        }
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.setValueAtTime(rate, time);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, time);
      filter.Q.setValueAtTime(Math.max(0.1, Math.min(16, params.resonance)), time);

      const atk = Math.max(0.001, params.attack);
      const rel = Math.max(0.02, params.release);
      const maxDur = Math.max(0.05, Math.min(buffer.duration / rate, Math.max(duration, params.decay)));
      const endTime = time + maxDur;

      const amp = ctx.createGain();
      amp.gain.setValueAtTime(0.0001, time);
      amp.gain.linearRampToValueAtTime(vel * 0.95, time + atk);
      amp.gain.setValueAtTime(vel * 0.95, Math.max(time + atk + 0.005, endTime - 0.01));
      amp.gain.exponentialRampToValueAtTime(0.0001, endTime + rel);

      source.connect(filter);
      filter.connect(amp);
      connectWithOptionalPan(ctx, amp, destination, attrs?.pan);

      source.start(time);
      source.stop(endTime + rel + 0.03);
      lastVoice = { source, filter, amp, rate, endTime };
    },
    dispose(): void {
      lastVoice = null;
    },
  };
}
