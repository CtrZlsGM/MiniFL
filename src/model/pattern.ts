/**
 * @file src/model/pattern.ts
 * @role Pattern model storing per-channel step arrays, piano roll notes, bar length (1–64), and per-pattern time signature.
 * @publicAPI TimeSignatureDenominator, TimeSignature, Pattern, DEFAULT_TIME_SIGNATURE, getBeatsPerBar, createEmptyPattern, getPatternLengthBeats, clonePattern
 */

import { StepCell, createEmptySteps } from './channel';
import { PianoNote, createNoteId } from './notes';

export type TimeSignatureDenominator = 2 | 4 | 8 | 16;

export interface TimeSignature {
  numerator: number; // 1–16
  denominator: TimeSignatureDenominator;
}

export const DEFAULT_TIME_SIGNATURE: TimeSignature = {
  numerator: 4,
  denominator: 4,
};

export interface Pattern {
  id: string;
  name: string;
  color: string;
  /** Length in bars (1–64) */
  lengthBars: number;
  /** Optional per-pattern time signature (defaults to 4/4) */
  timeSignature?: TimeSignature;
  /** Per-channel 64-step arrays (keyed by channel id) */
  steps: Record<string, StepCell[]>;
  /** Per-channel piano roll note arrays (keyed by channel id) */
  notes: Record<string, PianoNote[]>;
}

/**
 * Returns number of quarter-note beats in a single bar for the given time signature.
 * E.g. 4/4 -> 4, 3/4 -> 3, 6/8 -> 3, 5/4 -> 5.
 */
export function getBeatsPerBar(ts?: TimeSignature): number {
  const num = Math.max(1, Math.min(16, ts?.numerator ?? 4));
  const den = ts?.denominator ?? 4;
  return (num * 4) / den;
}

export function createEmptyPattern(
  id: string,
  name: string,
  color: string,
  channelIds: string[],
  lengthBars = 1,
  timeSignature: TimeSignature = { ...DEFAULT_TIME_SIGNATURE }
): Pattern {
  const steps: Record<string, StepCell[]> = {};
  const notes: Record<string, PianoNote[]> = {};
  for (const cid of channelIds) {
    steps[cid] = createEmptySteps(64);
    notes[cid] = [];
  }
  return {
    id,
    name,
    color,
    lengthBars: Math.max(1, Math.min(64, Math.round(lengthBars))),
    timeSignature,
    steps,
    notes,
  };
}

export function getPatternLengthBeats(pattern: Pattern): number {
  const bpb = getBeatsPerBar(pattern.timeSignature);
  const bars = Math.max(1, Math.min(64, pattern.lengthBars));
  return bars * bpb;
}

export function clonePattern(source: Pattern, newId: string, newName: string): Pattern {
  const steps: Record<string, StepCell[]> = {};
  for (const [cid, arr] of Object.entries(source.steps)) {
    steps[cid] = arr.map((s) => ({ ...s }));
  }
  const notes: Record<string, PianoNote[]> = {};
  for (const [cid, list] of Object.entries(source.notes)) {
    notes[cid] = list.map((n) => ({ ...n, id: createNoteId() }));
  }
  return {
    id: newId,
    name: newName,
    color: source.color,
    lengthBars: source.lengthBars,
    timeSignature: source.timeSignature ? { ...source.timeSignature } : { ...DEFAULT_TIME_SIGNATURE },
    steps,
    notes,
  };
}
