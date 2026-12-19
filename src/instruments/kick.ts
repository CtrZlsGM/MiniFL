/**
 * @file src/instruments/kick.ts
 * @role Synthesized punchy analog-style kick drum with pitch envelope, body filter, soft saturation, and per-note attributes.
 * @publicAPI createKickInstrument
 */

import { SynthParams } from '../model/channel';
import { midiToFreq } from '../model/notes';
import {
  connectWithOptionalPan,
  InstrumentVoice,
  modXToCutoffMultiplier,
  NoteAttributes,
} from './types';

function makeDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const k = 1 + amount * 14;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

export function createKickInstrument(ctx: BaseAudioContext, destination: AudioNode): InstrumentVoice {
  const driveCurveCache = new Map<number, Float32Array<ArrayBuffer>>();
  const getCurve = (drive: number) => {
    const key = Math.round(drive * 20);
    let c = driveCurveCache.get(key);
    if (!c) {
      c = makeDriveCurve(key / 20);
      driveCurveCache.set(key, c);
    }
    return c;
  };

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
      const baseFreq = Math.max(28, Math.min(200, midiToFreq(midi, attrs?.finePitch ?? 0)));
      const pitchBoost = 1 + params.pitchEnv * 3.8;
      const decay = Math.max(0.06, params.decay);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * pitchBoost, time);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.15, time + 0.035);
      osc.frequency.exponentialRampToValueAtTime(baseFreq, time + decay * 0.6);

      // Subtle click transient for beater attack
      const clickOsc = ctx.createOscillator();
      clickOsc.type = 'triangle';
      clickOsc.frequency.setValueAtTime(baseFreq * 6.5, time);
      clickOsc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, time + 0.018);

      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(0.32 * vel, time);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.022);

      const amp = ctx.createGain();
      const atk = Math.max(0.001, Math.min(0.02, params.attack));
      amp.gain.setValueAtTime(0.0001, time);
      amp.gain.linearRampToValueAtTime(vel * 1.05, time + atk);
      amp.gain.exponentialRampToValueAtTime(0.0001, time + atk + decay);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const cutoff = Math.max(120, Math.min(18000, params.filterCutoff * modXToCutoffMultiplier(attrs?.modX)));
      filter.frequency.setValueAtTime(cutoff, time);
      filter.Q.setValueAtTime(Math.max(0.1, Math.min(18, params.resonance)), time);

      const shaper = ctx.createWaveShaper();
      shaper.curve = getCurve(params.drive);

      osc.connect(amp);
      clickOsc.connect(clickGain);
      clickGain.connect(filter);
      amp.connect(filter);
      filter.connect(shaper);
      connectWithOptionalPan(ctx, shaper, destination, attrs?.pan);

      const stopTime = time + atk + decay + 0.05;
      osc.start(time);
      clickOsc.start(time);
      osc.stop(stopTime);
      clickOsc.stop(time + 0.04);
    },
    dispose(): void {
      driveCurveCache.clear();
    },
  };
}
