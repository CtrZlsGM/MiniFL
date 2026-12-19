/**
 * @file src/instruments/bass.ts
 * @role Subtractive bass/808 synth with dual oscillators, sub triangle, resonant lowpass filter envelope, drive, true FL-style slide/glide, mono/legato, and per-note attributes.
 * @publicAPI createBassInstrument
 */

import { SynthParams } from '../model/channel';
import { midiToFreq } from '../model/notes';
import { InstrumentVoice, modXToCutoffMultiplier, NoteAttributes } from './types';

function makeSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const k = 1 + amount * 8;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

interface PersistentBassVoice {
  saw: OscillatorNode;
  sub: OscillatorNode;
  sq: OscillatorNode;
  filter: BiquadFilterNode;
  shaper: WaveShaperNode;
  amp: GainNode;
  panner: StereoPannerNode;
  activeUntil: number;
  lastFreq: number;
}

export function createBassInstrument(ctx: BaseAudioContext, destination: AudioNode): InstrumentVoice {
  const curves = new Map<number, Float32Array<ArrayBuffer>>();
  const getCurve = (drive: number) => {
    const key = Math.round(drive * 16);
    let c = curves.get(key);
    if (!c) {
      c = makeSaturationCurve(key / 16);
      curves.set(key, c);
    }
    return c;
  };

  let voice: PersistentBassVoice | null = null;
  let lastDriveKey = -1;

  const ensureVoice = (time: number, freq: number): PersistentBassVoice => {
    if (voice) return voice;

    const saw = ctx.createOscillator();
    saw.type = 'sawtooth';
    saw.frequency.setValueAtTime(freq, time);

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(freq * 0.5, time);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.55, time);

    const sq = ctx.createOscillator();
    sq.type = 'square';
    sq.frequency.setValueAtTime(freq, time);
    const sqGain = ctx.createGain();
    sqGain.gain.setValueAtTime(0.28, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, time);

    const shaper = ctx.createWaveShaper();
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, time);

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(0, time);

    saw.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    sq.connect(sqGain);
    sqGain.connect(filter);
    filter.connect(shaper);
    shaper.connect(amp);
    amp.connect(panner);
    panner.connect(destination);

    saw.start(time);
    sub.start(time);
    sq.start(time);

    voice = { saw, sub, sq, filter, shaper, amp, panner, activeUntil: -1, lastFreq: freq };
    return voice;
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
      const freq = Math.max(24, midiToFreq(midi, attrs?.finePitch ?? 0));
      const atk = Math.max(0.002, params.attack);
      const dec = Math.max(0.03, params.decay);
      const rel = Math.max(0.02, params.release);
      const sus = Math.max(0.05, Math.min(1, params.sustain));
      const dur = Math.max(0.05, duration);
      const noteEnd = time + dur;

      const v = ensureVoice(time, freq);
      const driveKey = Math.round(params.drive * 16);
      if (driveKey !== lastDriveKey) {
        v.shaper.curve = getCurve(params.drive);
        lastDriveKey = driveKey;
      }

      const isActive = v.activeUntil >= time - 0.035;
      const shouldSlide = Boolean(attrs?.slide) || (Boolean(attrs?.mono) && isActive);
      const glideSec = Math.max(0.004, Math.min(0.5, (attrs?.glideTimeMs ?? 80) / 1000));

      v.saw.detune.setValueAtTime(-params.detune * 0.5, time);
      v.sq.detune.setValueAtTime(params.detune * 0.6, time);
      v.panner.pan.setValueAtTime(Math.max(-1, Math.min(1, attrs?.pan ?? 0)), time);

      const baseCutoff = Math.max(
        80,
        Math.min(16000, params.filterCutoff * modXToCutoffMultiplier(attrs?.modX))
      );
      v.filter.Q.setValueAtTime(Math.max(0.2, Math.min(18, params.resonance)), time);

      if (shouldSlide && v.lastFreq > 0) {
        // FL-style slide: glide pitch without retriggering amplitude envelope
        v.saw.frequency.cancelScheduledValues(time);
        v.sub.frequency.cancelScheduledValues(time);
        v.sq.frequency.cancelScheduledValues(time);

        v.saw.frequency.setValueAtTime(Math.max(24, v.lastFreq), time);
        v.sub.frequency.setValueAtTime(Math.max(12, v.lastFreq * 0.5), time);
        v.sq.frequency.setValueAtTime(Math.max(24, v.lastFreq), time);

        v.saw.frequency.exponentialRampToValueAtTime(freq, time + glideSec);
        v.sub.frequency.exponentialRampToValueAtTime(freq * 0.5, time + glideSec);
        v.sq.frequency.exponentialRampToValueAtTime(freq, time + glideSec);

        // Smoothly glide cutoff if modX changed
        v.filter.frequency.cancelScheduledValues(time);
        v.filter.frequency.setTargetAtTime(Math.max(80, baseCutoff * (0.65 + sus * 0.5)), time, glideSec * 0.4);

        // Extend amp smoothly without retriggering attack
        v.amp.gain.cancelScheduledValues(time);
        const holdGain = Math.max(0.05, 0.58 * vel * Math.max(sus, 0.5));
        if (!isActive) {
          v.amp.gain.setValueAtTime(0.0001, time);
          v.amp.gain.linearRampToValueAtTime(holdGain, time + Math.min(0.015, atk));
        } else {
          v.amp.gain.setTargetAtTime(holdGain, time, 0.015);
        }
        v.amp.gain.setValueAtTime(holdGain, noteEnd);
        v.amp.gain.exponentialRampToValueAtTime(0.0001, noteEnd + rel);
      } else {
        v.saw.frequency.cancelScheduledValues(time);
        v.sub.frequency.cancelScheduledValues(time);
        v.sq.frequency.cancelScheduledValues(time);
        v.saw.frequency.setValueAtTime(freq, time);
        v.sub.frequency.setValueAtTime(freq * 0.5, time);
        v.sq.frequency.setValueAtTime(freq, time);

        const envPeak = Math.min(16000, baseCutoff * (1.8 + vel * 2.2));
        v.filter.frequency.cancelScheduledValues(time);
        v.filter.frequency.setValueAtTime(baseCutoff * 0.8, time);
        v.filter.frequency.exponentialRampToValueAtTime(envPeak, time + atk + 0.01);
        v.filter.frequency.exponentialRampToValueAtTime(
          Math.max(80, baseCutoff * (0.65 + sus * 0.5)),
          time + atk + dec
        );

        v.amp.gain.cancelScheduledValues(time);
        v.amp.gain.setValueAtTime(0.0001, time);
        v.amp.gain.linearRampToValueAtTime(0.58 * vel, time + atk);
        v.amp.gain.exponentialRampToValueAtTime(Math.max(0.001, 0.58 * vel * sus), time + atk + dec);
        v.amp.gain.setValueAtTime(Math.max(0.001, 0.58 * vel * sus), noteEnd);
        v.amp.gain.exponentialRampToValueAtTime(0.0001, noteEnd + rel);
      }

      v.lastFreq = freq;
      v.activeUntil = noteEnd;
    },
    dispose(): void {
      if (voice) {
        try {
          voice.saw.stop();
          voice.sub.stop();
          voice.sq.stop();
          voice.saw.disconnect();
          voice.sub.disconnect();
          voice.sq.disconnect();
          voice.filter.disconnect();
          voice.shaper.disconnect();
          voice.amp.disconnect();
          voice.panner.disconnect();
        } catch {
          // ignore
        }
        voice = null;
      }
      curves.clear();
    },
  };
}
