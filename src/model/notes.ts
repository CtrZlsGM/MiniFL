/**
 * @file src/model/notes.ts
 * @role Piano roll note model (with slide/glide, pan, fine pitch, modX), MIDI conversion utilities, and snap constants.
 * @publicAPI PianoNote, SnapDivision, NOTE_NAMES, PIANO_MIN_MIDI, PIANO_MAX_MIDI, midiToNoteName, midiToFreq, isBlackKey, getSnapBeats, snapBeatValue, createNoteId
 */

export interface PianoNote {
  id: string;
  /** MIDI note number (0–127, where 60 = C4) */
  midi: number;
  /** Start time in beats (quarter notes) relative to pattern start */
  startBeat: number;
  /** Duration in beats (quarter notes) */
  durationBeats: number;
  /** MIDI velocity (0–127) */
  velocity: number;
  /** FL-style Slide / Portamento note: glides pitch from previous note without retriggering envelope */
  slide?: boolean;
  /** Per-note stereo pan (-1 left .. +1 right, default 0) */
  pan?: number;
  /** Per-note fine pitch offset in cents (-100 .. +100, default 0) */
  finePitch?: number;
  /** Per-note Mod X controller (0..127, default 64 — maps to filter cutoff) */
  modX?: number;
}

export type SnapDivision = '1/4' | '1/8' | '1/16' | '1/32' | 'off';

export const NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

export const PIANO_MIN_MIDI = 24; // C1
export const PIANO_MAX_MIDI = 84; // C6

export function midiToNoteName(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const note = NOTE_NAMES[clamped % 12];
  return `${note}${octave}`;
}

export function midiToFreq(midi: number, finePitchCents = 0): number {
  return 440 * Math.pow(2, (midi + finePitchCents / 100 - 69) / 12);
}

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export function getSnapBeats(snap: SnapDivision): number {
  switch (snap) {
    case '1/4':
      return 1;
    case '1/8':
      return 0.5;
    case '1/16':
      return 0.25;
    case '1/32':
      return 0.125;
    case 'off':
      return 0.015625;
  }
}

export function snapBeatValue(beat: number, snap: SnapDivision): number {
  if (snap === 'off') return Math.max(0, beat);
  const grid = getSnapBeats(snap);
  return Math.max(0, Math.round(beat / grid) * grid);
}

let noteCounter = 1;
export function createNoteId(): string {
  return `n_${Date.now().toString(36)}_${(noteCounter++).toString(36)}`;
}
