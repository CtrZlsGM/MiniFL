/**
 * @file src/audio/scheduler.ts
 * @role Sample-accurate lookahead scheduler (25 ms interval, 100 ms lookahead) driving step sequencer, piano roll notes (with slide/attributes), automation clips, channel play modes, playlist blocks, audio clips, and metronome.
 * @publicAPI LookaheadScheduler, SchedulerCallbacks, PlayheadSnapshot
 */

import { NoteAttributes } from '../instruments/types';
import { getBeatsPerBar, getPatternLengthBeats } from '../model/pattern';
import { Project } from '../model/project';

export interface PlayheadSnapshot {
  beat: number;
  stepInPattern: number;
  isPlaying: boolean;
}

export interface SchedulerCallbacks {
  getContext(): AudioContext | null;
  getProject(): Project;
  triggerChannelNote(
    channelId: string,
    time: number,
    midi: number,
    velocity: number,
    durationSec: number,
    attrs?: NoteAttributes
  ): void;
  evaluateAutomation(stepBeat: number, time: number): void;
  triggerAudioClip(clipBase64: string, time: number, maxDurationSec: number): void;
  triggerMetronome(time: number, accent: boolean): void;
  onPlayhead(snapshot: PlayheadSnapshot): void;
}

const LOOKAHEAD_INTERVAL_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.1;
const STEPS_PER_BEAT = 4; // 16th notes

export class LookaheadScheduler {
  private readonly callbacks: SchedulerCallbacks;
  private timerId: number | null = null;
  private isPlaying = false;
  private currentBeat = 0;
  private nextStepIndex = 0;
  private nextStepTime = 0;
  private lastUiNotify = 0;
  private readonly singleShotFired = new Set<string>();

  // Pre-allocated snapshot object to avoid GC churn inside timer callback
  private readonly snapshot: PlayheadSnapshot = {
    beat: 0,
    stepInPattern: 0,
    isPlaying: false,
  };

  constructor(callbacks: SchedulerCallbacks) {
    this.callbacks = callbacks;
  }

  start(fromBeat?: number): void {
    const ctx = this.callbacks.getContext();
    if (!ctx) return;

    if (typeof fromBeat === 'number') {
      this.currentBeat = Math.max(0, fromBeat);
      this.nextStepIndex = Math.floor(this.currentBeat * STEPS_PER_BEAT);
    }
    this.singleShotFired.clear();
    this.nextStepTime = ctx.currentTime + 0.03;
    this.isPlaying = true;

    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
    }
    this.timerId = window.setInterval(() => this.tick(), LOOKAHEAD_INTERVAL_MS);
    this.notifyUi();
  }

  pause(): void {
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.notifyUi();
  }

  stop(): void {
    this.pause();
    this.currentBeat = 0;
    this.nextStepIndex = 0;
    this.singleShotFired.clear();
    this.notifyUi();
  }

  seek(beat: number): void {
    const clamped = Math.max(0, beat);
    this.currentBeat = clamped;
    this.nextStepIndex = Math.floor(clamped * STEPS_PER_BEAT);
    this.singleShotFired.clear();
    const ctx = this.callbacks.getContext();
    if (ctx && this.isPlaying) {
      this.nextStepTime = ctx.currentTime + 0.02;
    }
    this.notifyUi();
  }

  getCurrentBeat(): number {
    return this.currentBeat;
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private getLoopBoundsBeats(project: Project): { start: number; end: number } {
    if (project.playbackMode === 'pattern') {
      const pat =
        project.patterns.find((p) => p.id === project.activePatternId) ?? project.patterns[0];
      const len = pat ? getPatternLengthBeats(pat) : 4;
      return { start: 0, end: Math.max(1, len) };
    }
    if (project.loop.enabled && project.loop.endBeat > project.loop.startBeat) {
      return { start: project.loop.startBeat, end: project.loop.endBeat };
    }
    let maxEnd = 16;
    for (let i = 0; i < project.playlistBlocks.length; i++) {
      const b = project.playlistBlocks[i];
      const end = b.startBeat + b.durationBeats;
      if (end > maxEnd) maxEnd = end;
    }
    return { start: 0, end: Math.ceil(maxEnd / 4) * 4 };
  }

  private tick(): void {
    if (!this.isPlaying) return;
    const ctx = this.callbacks.getContext();
    if (!ctx) return;

    const project = this.callbacks.getProject();
    const secPerBeat = 60 / Math.max(40, Math.min(240, project.bpm));
    const secPerStep = secPerBeat / STEPS_PER_BEAT;
    const bounds = this.getLoopBoundsBeats(project);
    const endStep = Math.round(bounds.end * STEPS_PER_BEAT);
    const startStep = Math.round(bounds.start * STEPS_PER_BEAT);
    const now = ctx.currentTime;

    // Protect against tab background stalls by re-syncing cleanly
    if (this.nextStepTime < now - 0.15) {
      this.nextStepTime = now + 0.02;
    }

    while (this.nextStepTime < now + SCHEDULE_AHEAD_SEC) {
      if (this.nextStepIndex >= endStep) {
        if (project.playbackMode === 'pattern' || project.loop.enabled) {
          this.nextStepIndex = startStep;
        } else {
          this.stop();
          return;
        }
      }

      const stepBeat = this.nextStepIndex / STEPS_PER_BEAT;
      const swingOffset =
        this.nextStepIndex % 2 === 1 ? project.swing * secPerStep * 0.65 : 0;
      const scheduledTime = this.nextStepTime + swingOffset;

      this.scheduleStepAt(project, stepBeat, this.nextStepIndex, scheduledTime, secPerBeat, secPerStep);

      this.currentBeat = stepBeat;
      this.nextStepIndex++;
      this.nextStepTime += secPerStep;
    }

    if (performance.now() - this.lastUiNotify > 28) {
      this.notifyUi();
    }
  }

  private scheduleStepAt(
    project: Project,
    stepBeat: number,
    absStepIndex: number,
    time: number,
    secPerBeat: number,
    secPerStep: number
  ): void {
    const activePat =
      project.patterns.find((p) => p.id === project.activePatternId) ?? project.patterns[0];
    const beatsPerBar = getBeatsPerBar(activePat?.timeSignature);
    const stepsPerBar = Math.max(1, Math.round(beatsPerBar * STEPS_PER_BEAT));

    // Metronome click on quarter notes
    if (project.metronomeEnabled && absStepIndex % STEPS_PER_BEAT === 0) {
      this.callbacks.triggerMetronome(time, absStepIndex % stepsPerBar === 0);
    }

    const anySoloChannel = project.channels.some((c) => c.solo);

    if (project.playbackMode === 'pattern') {
      if (!activePat) return;
      this.schedulePatternAtBeat(project, activePat.id, stepBeat, absStepIndex, time, secPerBeat, secPerStep, anySoloChannel);
      return;
    }

    // Sample-accurate automation clips in Song mode
    this.callbacks.evaluateAutomation(stepBeat, time);

    // Song / Playlist mode
    const anySoloTrack = project.playlistTracks.some((t) => t.solo);
    for (let i = 0; i < project.playlistBlocks.length; i++) {
      const block = project.playlistBlocks[i];
      if (block.muted || block.kind === 'automation') continue;

      const track = project.playlistTracks[block.trackIndex];
      if (track) {
        const audible = anySoloTrack ? track.solo : !track.muted;
        if (!audible) continue;
      }

      if (stepBeat < block.startBeat || stepBeat >= block.startBeat + block.durationBeats) {
        continue;
      }

      const relBeat = stepBeat - block.startBeat;
      const relStep = Math.round(relBeat * STEPS_PER_BEAT);

      if (block.kind === 'pattern' && block.patternId) {
        this.schedulePatternAtBeat(
          project,
          block.patternId,
          relBeat,
          relStep,
          time,
          secPerBeat,
          secPerStep,
          anySoloChannel
        );
      } else if (block.kind === 'audio' && block.audioDataBase64 && relStep === 0) {
        this.callbacks.triggerAudioClip(
          block.audioDataBase64,
          time,
          block.durationBeats * secPerBeat
        );
      }
    }
  }

  private schedulePatternAtBeat(
    project: Project,
    patternId: string,
    relBeat: number,
    relStep: number,
    time: number,
    secPerBeat: number,
    secPerStep: number,
    anySoloChannel: boolean
  ): void {
    const pattern = project.patterns.find((p) => p.id === patternId);
    if (!pattern) return;
    const patLenBeats = Math.max(0.25, getPatternLengthBeats(pattern));
    const patLenSteps = Math.max(4, Math.round(patLenBeats * STEPS_PER_BEAT));
    const wrappedBeat = ((relBeat % patLenBeats) + patLenBeats) % patLenBeats;
    const wrappedStep = ((relStep % patLenSteps) + patLenSteps) % patLenSteps;

    for (let c = 0; c < project.channels.length; c++) {
      const channel = project.channels[c];
      const audible = anySoloChannel ? channel.solo : !channel.muted;
      if (!audible) continue;

      const playMode = channel.playMode ?? 'sequential';
      const randProb = channel.randomProbability ?? 0.5;
      const glideTimeMs = channel.glideTimeMs ?? 80;
      const mono = Boolean(channel.mono);

      if (channel.mode === 'step') {
        const steps = pattern.steps[channel.id];
        if (!steps) continue;
        const chStep = wrappedStep % Math.max(16, channel.stepCount);
        const cell = steps[chStep];
        if (cell && cell.active) {
          if (playMode === 'singleShot') {
            const key = `${patternId}:${channel.id}:s:${chStep}`;
            if (this.singleShotFired.has(key)) continue;
            this.singleShotFired.add(key);
          } else if (playMode === 'random') {
            if (Math.random() >= randProb) continue;
          }

          const cellProb = cell.probability ?? 1;
          if (cellProb >= 1 || Math.random() < cellProb) {
            const midi = channel.params.rootPitch + (cell.pitchOffset ?? 0);
            const durSec = playMode === 'hold' ? secPerBeat * 2 : secPerStep * 0.9;
            this.callbacks.triggerChannelNote(channel.id, time, midi, cell.velocity, durSec, {
              glideTimeMs,
              mono,
            });
          }
        }
      } else {
        const notes = pattern.notes[channel.id];
        if (!notes) continue;
        for (let n = 0; n < notes.length; n++) {
          const note = notes[n];
          const diff = note.startBeat - wrappedBeat;
          if (diff >= -0.001 && diff < 0.25 - 0.001) {
            if (playMode === 'singleShot') {
              const key = `${patternId}:${channel.id}:n:${note.id}`;
              if (this.singleShotFired.has(key)) continue;
              this.singleShotFired.add(key);
            } else if (playMode === 'random') {
              if (Math.random() >= randProb) continue;
            }

            const fineOffsetSec = Math.max(0, diff) * secPerBeat;
            const rawDurSec = Math.max(0.05, note.durationBeats * secPerBeat);
            const durSec = playMode === 'hold' ? Math.max(rawDurSec, secPerBeat * 2) : rawDurSec;
            this.callbacks.triggerChannelNote(
              channel.id,
              time + fineOffsetSec,
              note.midi,
              note.velocity,
              durSec,
              {
                pan: note.pan,
                finePitch: note.finePitch,
                modX: note.modX,
                slide: note.slide,
                glideTimeMs,
                mono,
              }
            );
          }
        }
      }
    }
  }

  private notifyUi(): void {
    this.lastUiNotify = performance.now();
    this.snapshot.beat = this.currentBeat;
    this.snapshot.stepInPattern = Math.floor(this.currentBeat * STEPS_PER_BEAT);
    this.snapshot.isPlaying = this.isPlaying;
    this.callbacks.onPlayhead(this.snapshot);
  }
}
