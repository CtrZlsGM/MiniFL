/**
 * @file src/model/playlist.ts
 * @role Arrangement playlist model with tracks, pattern blocks, audio clips, automation clips, and loop settings.
 * @publicAPI PlaylistTrack, PlaylistBlockKind, PlaylistBlock, LoopRegion, createBlockId, createDefaultPlaylistTracks
 */

export interface PlaylistTrack {
  id: string;
  name: string;
  muted: boolean;
  solo: boolean;
}

export type PlaylistBlockKind = 'pattern' | 'audio' | 'automation';

export interface PlaylistBlock {
  id: string;
  trackIndex: number;
  kind: PlaylistBlockKind;
  patternId?: string;
  audioClipName?: string;
  audioDataBase64?: string;
  automationClipId?: string;
  label: string;
  color: string;
  muted?: boolean;
  /** Start time in beats (quarter notes) */
  startBeat: number;
  /** Duration in beats */
  durationBeats: number;
}

export interface LoopRegion {
  enabled: boolean;
  startBeat: number;
  endBeat: number;
}

let blockCounter = 1;
export function createBlockId(): string {
  return `blk_${Date.now().toString(36)}_${(blockCounter++).toString(36)}`;
}

export function createDefaultPlaylistTracks(count = 8): PlaylistTrack[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `trk_${i + 1}`,
    name: `Track ${i + 1}`,
    muted: false,
    solo: false,
  }));
}
