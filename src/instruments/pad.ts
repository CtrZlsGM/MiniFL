/**
 * @file src/instruments/pad.ts
 * @role Lush analog pad made from 4 detuned oscillators with slow attack, mono/legato slide support, and per-note attributes.
 * @publicAPI createPadInstrument
 */

import { SynthParams } from '../model/channel';
import { midiToFreq } from '../model/notes';
import {
  connectWithOptionalPan,
  InstrumentVoice,
  modXToCutoffMultiplier,
  NoteAttributes,
} from './types';

interface PersistentPadVoice {
  oscs: OscillatorNode[];
  filter: BiquadFilterNode;
  amp: GainNode;
  panner: StereoPannerNode;
  activeUntil: number;
  lastFreq: number;
}

export function createPadInstrument(ctx: BaseAudioContext, destination: AudioNode): InstrumentVoice {
  let monoVoice: PersistentPadVoice | null = null;
  let lastTriggerFreq = 0;
  let lastTriggerEnd = -1;

  const ensureMonoVoice = (time: number, freq: number): PersistentPadVoice => {
    if (monoVoice) return monoVoice;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, time);
    const panner = ctx.createStereoPanner();
    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      osc.connect(filter);
      osc.start(time);
      oscs.push(osc);
    }
    filter.connect(amp);
    amp.connect(panner);
    panner.connect(destination);
    monoVoice = { oscs, filter, amp, panner, activeUntil: -1, lastFreq: freq };
    return monoVoice;
  };

  return {
    trigger(
      time: number,
      midi: number,
      velocity: number,
      duration: number,
      params: SynthParams,
      attrs?: NoteAttributes
    ): void {
      const vel = Math.max(0.02, Math.min(1, velocity / 127));
      const freq = Math.max(55, midiToFreq(midi, attrs?.finePitch ?? 0));
      const atk = Math.max(0.04, params.attack);
      const dec = Math.max(0.1, params.decay);
      const rel = Math.max(0.15, params.release);
      const sus = Math.max(0.1, Math.min(1, params.sustain));
      const noteEnd = time + Math.max(0.2, duration);
      const baseCutoff = Math.max(
        200,
        Math.min(14000, params.filterCutoff * modXToCutoffMultiplier(attrs?.modX))
      );
      const detunes = [-params.detune, -params.detune * 0.35, params.detune * 0.35, params.detune];

      if (attrs?.mono || attrs?.slide) {
        const v = ensureMonoVoice(time, lastTriggerFreq > 0 ? lastTriggerFreq : freq);
        const startFreq = v.activeUntil >= time - 0.05 ? v.lastFreq : (lastTriggerFreq > 0 && lastTriggerEnd >= time - 0.1 ? lastTriggerFreq : freq);
        const shouldGlide = Boolean(attrs.slide) || (Boolean(attrs.mono) && v.activeUntil >= time - 0.05);
        const glideSec = Math.max(0.004, Math.min(0.5, (attrs.glideTimeMs ?? 80) / 1000));

        v.panner.pan.setValueAtTime(Math.max(-1, Math.min(1, attrs.pan ?? 0)), time);
        v.filter.Q.setValueAtTime(Math.max(0.2, Math.min(10, params.resonance)), time);

        for (let i = 0; i < v.oscs.length; i++) {
          const osc = v.oscs[i];
          osc.detune.setValueAtTime(detunes[i], time);
          osc.frequency.cancelScheduledValues(time);
          if (shouldGlide) {
            osc.frequency.setValueAtTime(startFreq, time);
            osc.frequency.exponentialRampToValueAtTime(freq, time + glideSec);
          } else {
            osc.frequency.setValueAtTime(freq, time);
          }
        }

        const peak = 0.14 * vel;
        if (shouldGlide) {
          v.filter.frequency.cancelScheduledValues(time);
          v.filter.frequency.setTargetAtTime(baseCutoff * 0.9, time, glideSec * 0.5);
          v.amp.gain.cancelScheduledValues(time);
          const hold = Math.max(0.01, peak * Math.max(sus, 0.6));
          if (v.activeUntil < time - 0.05) {
            v.amp.gain.setValueAtTime(0.0001, time);
            v.amp.gain.linearRampToValueAtTime(hold, time + atk * 0.5);
          } else {
            v.amp.gain.setTargetAtTime(hold, time, 0.03);
          }
          v.amp.gain.setValueAtTime(hold, noteEnd);
          v.amp.gain.exponentialRampToValueAtTime(0.0001, noteEnd + rel);
        } else {
          v.filter.frequency.cancelScheduledValues(time);
          v.filter.frequency.setValueAtTime(baseCutoff * 0.45, time);
          v.filter.frequency.linearRampToValueAtTime(baseCutoff * 1.15, time + atk + dec * 0.5);
          v.filter.frequency.linearRampToValueAtTime(baseCutoff * 0.65, noteEnd + rel);
          v.amp.gain.cancelScheduledValues(time);
          v.amp.gain.setValueAtTime(0.0001, time);
          v.amp.gain.linearRampToValueAtTime(peak, time + atk);
          v.amp.gain.linearRampToValueAtTime(Math.max(0.001, peak * sus), time + atk + dec);
          v.amp.gain.setValueAtTime(Math.max(0.001, peak * sus), noteEnd);
          v.amp.gain.exponentialRampToValueAtTime(0.0001, noteEnd + rel);
        }

        v.lastFreq = freq;
        v.activeUntil = noteEnd;
        lastTriggerFreq = freq;
        lastTriggerEnd = noteEnd;
        return;
      }

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(baseCutoff * 0.45, time);
      filter.frequency.linearRampToValueAtTime(baseCutoff * 1.15, time + atk + dec * 0.5);
      filter.frequency.linearRampToValueAtTime(baseCutoff * 0.65, noteEnd + rel);
      filter.Q.setValueAtTime(Math.max(0.2, Math.min(10, params.resonance)), time);

      const amp = ctx.createGain();
      const peak = 0.14 * vel;
      amp.gain.setValueAtTime(0.0001, time);
      amp.gain.linearRampToValueAtTime(peak, time + atk);
      amp.gain.linearRampToValueAtTime(Math.max(0.001, peak * sus), time + atk + dec);
      amp.gain.setValueAtTime(Math.max(0.001, peak * sus), noteEnd);
      amp.gain.exponentialRampToValueAtTime(0.0001, noteEnd + rel);

      const stopTime = noteEnd + rel + 0.1;

      for (let i = 0; i < detunes.length; i++) {
        const osc = ctx.createOscillator();
        osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, time);
        osc.detune.setValueAtTime(detunes[i], time);
        osc.connect(filter);
        osc.start(time);
        osc.stop(stopTime);
      }

      filter.connect(amp);
      connectWithOptionalPan(ctx, amp, destination, attrs?.pan);

      lastTriggerFreq = freq;
      lastTriggerEnd = noteEnd;
    },
    dispose(): void {
      if (monoVoice) {
        try {
          for (const o of monoVoice.oscs) {
            o.stop();
            o.disconnect();
          }
          monoVoice.filter.disconnect();
          monoVoice.amp.disconnect();
          monoVoice.panner.disconnect();
        } catch {
          // ignore
        }
        monoVoice = null;
      }
    },
  };
}
