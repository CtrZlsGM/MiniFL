/**
 * @file src/audio/transport.ts
 * @role Tone.js Transport wrapper for BPM control (40–240), tap tempo, and time-signature-aware bars.beats.ticks formatting.
 * @publicAPI formatBarsBeatsTicks, TapTempoCalculator, syncToneTransportBpm, setToneTransportState
 */

import * as Tone from 'tone';

/**
 * Formats a beat position (0-based quarter notes) into FL-style bars.beats.ticks (1-based).
 * Uses 96 PPQ ticks per quarter note and respects the active pattern's beatsPerBar.
 */
export function formatBarsBeatsTicks(beat: number, beatsPerBar = 4): string {
  const safe = Math.max(0, beat);
  const bpb = Math.max(0.5, beatsPerBar);
  const bar = Math.floor(safe / bpb) + 1;
  const beatInBar = Math.floor(safe % bpb) + 1;
  const ticks = Math.floor((safe - Math.floor(safe)) * 96);
  const bStr = String(bar).padStart(2, '0');
  const btStr = String(beatInBar);
  const tkStr = String(ticks).padStart(2, '0');
  return `${bStr}.${btStr}.${tkStr}`;
}

export class TapTempoCalculator {
  private taps: number[] = [];

  tap(): number | null {
    const now = performance.now();
    if (this.taps.length > 0 && now - this.taps[this.taps.length - 1] > 2200) {
      this.taps = [];
    }
    this.taps.push(now);
    if (this.taps.length > 6) {
      this.taps.shift();
    }
    if (this.taps.length < 2) return null;
    let sum = 0;
    for (let i = 1; i < this.taps.length; i++) {
      sum += this.taps[i] - this.taps[i - 1];
    }
    const avgMs = sum / (this.taps.length - 1);
    const bpm = Math.round(60000 / avgMs);
    return Math.max(40, Math.min(240, bpm));
  }
}

export function syncToneTransportBpm(bpm: number): void {
  try {
    const transport = Tone.getTransport();
    transport.bpm.value = Math.max(40, Math.min(240, bpm));
  } catch {
    // Ignore before AudioContext initialization
  }
}

export function setToneTransportState(state: 'play' | 'pause' | 'stop'): void {
  try {
    const transport = Tone.getTransport();
    if (state === 'play') {
      if (transport.state !== 'started') transport.start();
    } else if (state === 'pause') {
      transport.pause();
    } else {
      transport.stop();
    }
  } catch {
    // Ignore if Tone context not started yet
  }
}
