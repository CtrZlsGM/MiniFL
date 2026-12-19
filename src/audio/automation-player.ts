/**
 * @file src/audio/automation-player.ts
 * @role Audio-clock automation clip evaluator applying envelope values to channel, mixer, insert FX, and master AudioParams.
 * @publicAPI AutomationAudioCallbacks, AutomationPlayer
 */

import {
  denormalizeAutomationValue,
  evaluateAutomationNormalized,
  AutomationClipData,
  AutomationTarget,
} from '../model/automation';
import { Channel } from '../model/channel';
import { InsertEffect, Project } from '../model/project';

export interface AutomationAudioCallbacks {
  setChannelGain(channelId: string, value: number, time: number): void;
  setChannelPan(channelId: string, value: number, time: number): void;
  setChannelParam(channelId: string, param: keyof Channel['params'], value: number): void;
  setMixerFader(trackIndex: number, value: number, time: number): void;
  setMixerPan(trackIndex: number, value: number, time: number): void;
  setMixerSend(trackIndex: number, bus: 'reverb' | 'delay', value: number, time: number): void;
  setInsertParam(
    trackIndex: number,
    slotIndex: 0 | 1,
    param: 'mix' | 'param1' | 'param2',
    value: number,
    time: number
  ): void;
  setMasterVolume(value: number, time: number): void;
}

/**
 * Scales a normalized 0..1 automation value into the concrete numeric range for insert FX parameters.
 */
export function mapInsertAutomationValue(fx: InsertEffect, param: string, norm: number): number {
  const n = Math.max(0, Math.min(1, norm));
  if (param === 'mix') return n;
  if (fx.type === 'filter') {
    if (param === 'param1') return 80 * Math.pow(18000 / 80, n); // exponential cutoff
    if (param === 'param2') return 0.2 + n * 15.8;
  } else if (fx.type === 'reverb') {
    if (param === 'param1') return 0.3 + n * 4.7;
    if (param === 'param2') return 400 + n * 15600;
  } else if (fx.type === 'delay') {
    if (param === 'param1') return 0.02 + n * 1.48;
    if (param === 'param2') return n * 0.88;
  } else if (fx.type === 'compressor') {
    if (param === 'param1') return -48 + n * 48;
    if (param === 'param2') return 1 + n * 19;
  }
  return n;
}

/**
 * Evaluates all active automation blocks at `stepBeat` and applies their target values
 * directly on the Web Audio clock with zero heap allocations in the hot loop.
 */
export class AutomationPlayer {
  private readonly callbacks: AutomationAudioCallbacks;

  constructor(callbacks: AutomationAudioCallbacks) {
    this.callbacks = callbacks;
  }

  evaluateAtBeat(project: Project, stepBeat: number, time: number): void {
    const clips = project.automationClips;
    if (!clips || clips.length === 0) return;

    const tracks = project.playlistTracks;
    const anySoloTrack = tracks.some((t) => t.solo);
    const blocks = project.playlistBlocks;

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      if (block.kind !== 'automation' || block.muted || !block.automationClipId) continue;

      const track = tracks[block.trackIndex];
      if (track) {
        const audible = anySoloTrack ? track.solo : !track.muted;
        if (!audible) continue;
      }

      if (stepBeat < block.startBeat || stepBeat >= block.startBeat + block.durationBeats) {
        continue;
      }

      const clip = this.findClip(clips, block.automationClipId);
      if (!clip || clip.points.length === 0) continue;

      const relBeat = stepBeat - block.startBeat;
      const norm = evaluateAutomationNormalized(clip.points, relBeat, block.durationBeats);
      this.applyTargetNormalized(project, clip.target, norm, time);
    }
  }

  applyTargetNormalized(
    project: Project,
    target: AutomationTarget,
    norm: number,
    time: number
  ): void {
    if (target.scope === 'master') {
      if (target.param === 'volume') {
        this.callbacks.setMasterVolume(denormalizeAutomationValue(norm, target), time);
      }
      return;
    }

    if (target.scope === 'channel') {
      const val = denormalizeAutomationValue(norm, target);
      if (target.param === 'volume') {
        this.callbacks.setChannelGain(target.ownerId, val, time);
      } else if (target.param === 'pan') {
        this.callbacks.setChannelPan(target.ownerId, val, time);
      } else if (target.param === 'filterCutoff') {
        // Use perceptual exponential scaling for filter cutoff
        const hz = target.min * Math.pow(target.max / Math.max(1, target.min), norm);
        this.callbacks.setChannelParam(target.ownerId, 'filterCutoff', hz);
      } else if (
        target.param === 'resonance' ||
        target.param === 'decay' ||
        target.param === 'rootPitch' ||
        target.param === 'attack' ||
        target.param === 'sustain' ||
        target.param === 'release' ||
        target.param === 'detune' ||
        target.param === 'drive' ||
        target.param === 'pitchEnv'
      ) {
        this.callbacks.setChannelParam(target.ownerId, target.param, val);
      }
      return;
    }

    const trackIndex = Number.parseInt(target.ownerId, 10);
    if (!Number.isFinite(trackIndex) || trackIndex < 0) return;

    if (target.scope === 'mixer') {
      const val = denormalizeAutomationValue(norm, target);
      if (target.param === 'volume') {
        this.callbacks.setMixerFader(trackIndex, val, time);
      } else if (target.param === 'pan') {
        this.callbacks.setMixerPan(trackIndex, val, time);
      } else if (target.param === 'sendReverb') {
        this.callbacks.setMixerSend(trackIndex, 'reverb', val, time);
      } else if (target.param === 'sendDelay') {
        this.callbacks.setMixerSend(trackIndex, 'delay', val, time);
      }
      return;
    }

    if (target.scope === 'insert') {
      const slotIndex: 0 | 1 = target.slotIndex === 1 ? 1 : 0;
      const track = project.mixerTracks[trackIndex];
      const fx = track?.inserts[slotIndex];
      if (!fx) return;
      if (target.param === 'mix' || target.param === 'param1' || target.param === 'param2') {
        const mapped = mapInsertAutomationValue(fx, target.param, norm);
        this.callbacks.setInsertParam(trackIndex, slotIndex, target.param, mapped, time);
      }
    }
  }

  private findClip(clips: AutomationClipData[], id: string): AutomationClipData | undefined {
    for (let i = 0; i < clips.length; i++) {
      if (clips[i].id === id) return clips[i];
    }
    return undefined;
  }
}
