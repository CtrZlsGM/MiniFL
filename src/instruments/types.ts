/**
 * @file src/instruments/types.ts
 * @role Shared voice interface, per-note expression attributes (slide/glide, pan, fine pitch, modX), and per-context white noise buffer cache.
 * @publicAPI NoteAttributes, InstrumentVoice, getSharedNoiseBuffer, modXToCutoffMultiplier, connectWithOptionalPan
 */

import { SynthParams } from '../model/channel';

export interface NoteAttributes {
  /** Per-note stereo pan (-1..+1) */
  pan?: number;
  /** Per-note fine pitch offset in cents (-100..+100) */
  finePitch?: number;
  /** Per-note Mod X controller (0..127, 64 neutral — scales filter cutoff) */
  modX?: number;
  /** FL-style Slide / Portamento: glides pitch from active note without retriggering envelope */
  slide?: boolean;
  /** Per-channel glide time in milliseconds (0..500, default 80) */
  glideTimeMs?: number;
  /** Per-channel Mono / Legato mode: glides even between non-slide notes */
  mono?: boolean;
}

export interface InstrumentVoice {
  trigger(
    time: number,
    midi: number,
    velocity: number,
    duration: number,
    params: SynthParams,
    attrs?: NoteAttributes
  ): void;
  dispose(): void;
}

/**
 * Maps MIDI Mod X (0..127, 64 neutral) to an exponential cutoff frequency multiplier.
 */
export function modXToCutoffMultiplier(modX?: number): number {
  if (typeof modX !== 'number') return 1;
  const norm = Math.max(0, Math.min(127, modX)) - 64;
  return Math.pow(2, norm / 42);
}

/**
 * Connects a node to destination directly when pan is centered, or through a StereoPannerNode otherwise.
 */
export function connectWithOptionalPan(
  ctx: BaseAudioContext,
  source: AudioNode,
  destination: AudioNode,
  pan?: number
): StereoPannerNode | null {
  if (typeof pan !== 'number' || Math.abs(pan) < 0.01) {
    source.connect(destination);
    return null;
  }
  const panner = ctx.createStereoPanner();
  panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime);
  source.connect(panner);
  panner.connect(destination);
  return panner;
}

const noiseBufferMap = new WeakMap<BaseAudioContext, AudioBuffer>();

/**
 * Returns a cached 2-second white noise buffer for the given AudioContext
 * so drum/clap synthesis callbacks never allocate sample arrays during playback.
 */
export function getSharedNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buf = noiseBufferMap.get(ctx);
  if (!buf) {
    const length = Math.floor(ctx.sampleRate * 2);
    buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBufferMap.set(ctx, buf);
  }
  return buf;
}
