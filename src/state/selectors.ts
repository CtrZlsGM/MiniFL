/**
 * @file src/state/selectors.ts
 * @role Reusable state selectors for active pattern, selected channel, and pattern metadata.
 * @publicAPI selectActivePattern, selectSelectedChannel, selectChannelSteps, selectChannelNotes
 */

import { Channel, createEmptySteps, StepCell } from '../model/channel';
import { PianoNote } from '../model/notes';
import { Pattern } from '../model/pattern';
import { DawStore } from './store';

export function selectActivePattern(state: DawStore): Pattern {
  return (
    state.project.patterns.find((p) => p.id === state.project.activePatternId) ??
    state.project.patterns[0]
  );
}

export function selectSelectedChannel(state: DawStore): Channel {
  return (
    state.project.channels.find((c) => c.id === state.project.selectedChannelId) ??
    state.project.channels[0]
  );
}

const EMPTY_STEPS: StepCell[] = createEmptySteps(64);
const EMPTY_NOTES: PianoNote[] = [];

export function selectChannelSteps(state: DawStore, channelId: string): StepCell[] {
  const pat = selectActivePattern(state);
  return pat?.steps[channelId] ?? EMPTY_STEPS;
}

export function selectChannelNotes(state: DawStore, channelId: string): PianoNote[] {
  const pat = selectActivePattern(state);
  return pat?.notes[channelId] ?? EMPTY_NOTES;
}
