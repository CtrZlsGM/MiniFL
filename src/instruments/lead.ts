/**
 * @file src/instruments/lead.ts
 * @role Bright detuned dual-oscillator lead synth with filter envelope, mono/legato glide, slide notes, and per-note attributes.
 * @publicAPI createLeadInstrument
 */

import { SynthParams } from '../model/channel';
import { midiToFreq } from '../model/notes';
import {
  connectWithOptionalPan,
  InstrumentVoice,
  modXToCutoffMultiplier,
  NoteAttributes,
} from './types';

interface PersistentLeadVoice {
  osc1: OscillatorNode;
  osc2: OscillatorNode;
  osc3: OscillatorNode;
  filter: BiquadFilterNode;
  amp: GainNode;
  panner: StereoPannerNode;
  activeUntil: number;
  lastFreq: number;
}

export function createLeadInstrument(ctx: BaseAudioContext, destination: AudioNode): InstrumentVoice {
  let monoVoice: PersistentLeadVoice | null = null;
  let lastTriggerFreq = 0;
  let lastTriggerEnd = -1;

  const ensureMonoVoice = (time: number, freq: number): PersistentLeadVoice => {
    if (monoVoice) return monoVoice;
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq, time);
    const osc3 = ctx.createOscillator();
    osc3.type = 'triangle';
    osc3.frequency.setValueAtTime(freq * 2, time);
    const octGain = ctx.createGain();
    octGain.gain.setValueAtTime(0.18, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, time);
    const panner = ctx.createStereoPanner();

    osc1.connect(filter);
    osc2.connect(filter);
    osc3.connect(octGain);
    octGain.connect(filter);
    filter.connect(amp);
    amp.connect(panner);
    panner.connect(destination);

    osc1.start(time);
    osc2.start(time);
    osc3.start(time);

    monoVoice = { osc1, osc2, osc3, filter, amp, panner, activeUntil: -1, lastFreq: freq };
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
      const atk = Math.max(0.003, params.attack);
      const dec = Math.max(0.04, params.decay);
      const rel = Math.max(0.04, params.release);
      const sus = Math.max(0.05, Math.min(1, params.sustain));
      const noteEnd = time + Math.max(0.06, duration);
      const cutoff = Math.max(
        180,
        Math.min(17000, params.filterCutoff * modXToCutoffMultiplier(attrs?.modX))
      );

      if (attrs?.mono || attrs?.slide) {
        const v = ensureMonoVoice(time, lastTriggerFreq > 0 ? lastTriggerFreq : freq);
        const startFreq = v.activeUntil >= time - 0.05 ? v.lastFreq : (lastTriggerFreq > 0 && lastTriggerEnd >= time - 0.08 ? lastTriggerFreq : freq);
        const shouldGlide = Boolean(attrs.slide) || (Boolean(attrs.mono) && v.activeUntil >= time - 0.04);
        const glideSec = Math.max(0.004, Math.min(0.5, (attrs.glideTimeMs ?? 80) / 1000));

        v.osc1.detune.setValueAtTime(-params.detune, time);
        v.osc2.detune.setValueAtTime(params.detune, time);
        v.panner.pan.setValueAtTime(Math.max(-1, Math.min(1, attrs.pan ?? 0)), time);
        v.filter.Q.setValueAtTime(Math.max(0.2, Math.min(16, params.resonance)), time);

        v.osc1.frequency.cancelScheduledValues(time);
        v.osc2.frequency.cancelScheduledValues(time);
        v.osc3.frequency.cancelScheduledValues(time);

        if (shouldGlide) {
          v.osc1.frequency.setValueAtTime(startFreq, time);
          v.osc2.frequency.setValueAtTime(startFreq, time);
          v.osc3.frequency.setValueAtTime(startFreq * 2, time);
          v.osc1.frequency.exponentialRampToValueAtTime(freq, time + glideSec);
          v.osc2.frequency.exponentialRampToValueAtTime(freq, time + glideSec);
          v.osc3.frequency.exponentialRampToValueAtTime(freq * 2, time + glideSec);

          v.filter.frequency.cancelScheduledValues(time);
          v.filter.frequency.setTargetAtTime(Math.max(180, cutoff * (0.5 + sus * 0.5)), time, glideSec * 0.4);

          const holdPeak = 0.24 * vel * Math.max(sus, 0.55);
          v.amp.gain.cancelScheduledValues(time);
          if (v.activeUntil < time - 0.04) {
            v.amp.gain.setValueAtTime(0.0001, time);
            v.amp.gain.linearRampToValueAtTime(holdPeak, time + Math.min(0.02, atk));
          } else {
            v.amp.gain.setTargetAtTime(holdPeak, time, 0.015);
          }
          v.amp.gain.setValueAtTime(holdPeak, noteEnd);
          v.amp.gain.exponentialRampToValueAtTime(0.0001, noteEnd + rel);
        } else {
          v.osc1.frequency.setValueAtTime(freq, time);
          v.osc2.frequency.setValueAtTime(freq, time);
          v.osc3.frequency.setValueAtTime(freq * 2, time);

          v.filter.frequency.cancelScheduledValues(time);
          v.filter.frequency.setValueAtTime(Math.min(17000, cutoff * (1.2 + vel)), time);
          v.filter.frequency.exponentialRampToValueAtTime(Math.max(180, cutoff * (0.45 + sus * 0.55)), time + atk + dec);

          const peak = 0.24 * vel;
          v.amp.gain.cancelScheduledValues(time);
          v.amp.gain.setValueAtTime(0.0001, time);
          v.amp.gain.linearRampToValueAtTime(peak, time + atk);
          v.amp.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * sus), time + atk + dec);
          v.amp.gain.setValueAtTime(Math.max(0.001, peak * sus), noteEnd);
          v.amp.gain.exponentialRampToValueAtTime(0.0001, noteEnd + rel);
        }

        v.lastFreq = freq;
        v.activeUntil = noteEnd;
        lastTriggerFreq = freq;
        lastTriggerEnd = noteEnd;
        return;
      }

      // Standard polyphonic voice
      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(freq, time);
      osc1.detune.setValueAtTime(-params.detune, time);

      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(freq, time);
      osc2.detune.setValueAtTime(params.detune, time);

      const osc3 = ctx.createOscillator();
      osc3.type = 'triangle';
      osc3.frequency.setValueAtTime(freq * 2, time);
      const octGain = ctx.createGain();
      octGain.gain.setValueAtTime(0.18, time);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(17000, cutoff * (1.2 + vel)), time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(180, cutoff * (0.45 + sus * 0.55)), time + atk + dec);
      filter.Q.setValueAtTime(Math.max(0.2, Math.min(16, params.resonance)), time);

      const amp = ctx.createGain();
      const peak = 0.24 * vel;
      amp.gain.setValueAtTime(0.0001, time);
      amp.gain.linearRampToValueAtTime(peak, time + atk);
      amp.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * sus), time + atk + dec);
      amp.gain.setValueAtTime(Math.max(0.001, peak * sus), noteEnd);
      amp.gain.exponentialRampToValueAtTime(0.0001, noteEnd + rel);

      osc1.connect(filter);
      osc2.connect(filter);
      osc3.connect(octGain);
      octGain.connect(filter);
      filter.connect(amp);
      connectWithOptionalPan(ctx, amp, destination, attrs?.pan);

      const stopTime = noteEnd + rel + 0.06;
      osc1.start(time);
      osc2.start(time);
      osc3.start(time);
      osc1.stop(stopTime);
      osc2.stop(stopTime);
      osc3.stop(stopTime);

      lastTriggerFreq = freq;
      lastTriggerEnd = noteEnd;
    },
    dispose(): void {
      if (monoVoice) {
        try {
          monoVoice.osc1.stop();
          monoVoice.osc2.stop();
          monoVoice.osc3.stop();
          monoVoice.osc1.disconnect();
          monoVoice.osc2.disconnect();
          monoVoice.osc3.disconnect();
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
