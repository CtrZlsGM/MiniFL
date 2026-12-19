/**
 * @file src/audio/engine.ts
 * @role Decoupled headless Web Audio + Tone.js engine managing AudioContext, channel voices, mixer graph, real-time scheduling, automation modulation, sidechain ducking, sample loading, stem zip export, MIDI export, and OfflineAudioContext WAV export.
 * @publicAPI audioEngine, AudioEngine, EngineEvent, decodeBase64Audio, encodeAudioBufferToWav
 */

import * as Tone from 'tone';
import { createInstrumentVoice } from '../instruments/registry';
import { InstrumentVoice, NoteAttributes } from '../instruments/types';
import { AutomationTarget } from '../model/automation';
import { Channel, SynthParams } from '../model/channel';
import { getPatternLengthBeats } from '../model/pattern';
import { Project } from '../model/project';
import { AutomationPlayer } from './automation-player';
import { encodeAudioBufferToWav, exportProjectToMidi, exportStemsToZip } from './export';
import { buildMixerGraph, MixerGraph, StereoMeterReading } from './mixer';
import { LookaheadScheduler, PlayheadSnapshot } from './scheduler';
import { setToneTransportState, syncToneTransportBpm } from './transport';
import { registerSynthWorklet } from './worklets/synth-worklet';

export { encodeAudioBufferToWav };

export type EngineEvent =
  | { type: 'playhead'; snapshot: PlayheadSnapshot }
  | { type: 'context-ready'; sampleRate: number }
  | { type: 'sample-loaded'; channelId: string; name: string; duration: number };

interface ChannelAudioNodes {
  id: string;
  instrumentType: Channel['type'];
  mixerTrackIndex: number;
  inputGain: GainNode;
  panner: StereoPannerNode;
  voice: InstrumentVoice;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function decodeBase64Audio(
  ctx: BaseAudioContext,
  base64: string
): Promise<AudioBuffer> {
  const ab = base64ToArrayBuffer(base64);
  return ctx.decodeAudioData(ab.slice(0));
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private mixer: MixerGraph | null = null;
  private project: Project | null = null;
  private channelNodes = new Map<string, ChannelAudioNodes>();
  private channelParamOverrides = new Map<string, Partial<SynthParams>>();
  private sampleBuffers = new Map<string, AudioBuffer>();
  private clipBuffers = new Map<string, AudioBuffer>();
  private listeners = new Set<(event: EngineEvent) => void>();
  private readonly scheduler: LookaheadScheduler;
  private readonly automationPlayer: AutomationPlayer;

  constructor() {
    this.automationPlayer = new AutomationPlayer({
      setChannelGain: (channelId, value, time) => {
        const cn = this.channelNodes.get(channelId);
        cn?.inputGain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, value)), time, 0.012);
      },
      setChannelPan: (channelId, value, time) => {
        const cn = this.channelNodes.get(channelId);
        cn?.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, value)), time, 0.012);
      },
      setChannelParam: (channelId, param, value) => {
        let ov = this.channelParamOverrides.get(channelId);
        if (!ov) {
          ov = {};
          this.channelParamOverrides.set(channelId, ov);
        }
        ov[param] = value;
      },
      setMixerFader: (trackIndex, value, time) => {
        this.mixer?.setTrackFaderAt(trackIndex, value, time);
      },
      setMixerPan: (trackIndex, value, time) => {
        this.mixer?.setTrackPanAt(trackIndex, value, time);
      },
      setMixerSend: (trackIndex, bus, value, time) => {
        this.mixer?.setTrackSendAt(trackIndex, bus, value, time);
      },
      setInsertParam: (trackIndex, slotIndex, param, value, time) => {
        this.mixer?.setInsertParamAt(trackIndex, slotIndex, param, value, time);
      },
      setMasterVolume: (value, time) => {
        this.mixer?.setMasterVolumeAt(value, time);
      },
    });

    this.scheduler = new LookaheadScheduler({
      getContext: () => this.ctx,
      getProject: () => this.project!,
      triggerChannelNote: (channelId, time, midi, velocity, durationSec, attrs) => {
        this.triggerChannelAt(channelId, time, midi, velocity, durationSec, attrs);
      },
      evaluateAutomation: (stepBeat, time) => {
        if (!this.project) return;
        this.automationPlayer.evaluateAtBeat(this.project, stepBeat, time);
      },
      triggerAudioClip: (clipBase64, time, maxDurationSec) => {
        this.playClipBufferAt(clipBase64, time, maxDurationSec);
      },
      triggerMetronome: (time, accent) => {
        this.triggerMetronomeClick(time, accent);
      },
      onPlayhead: (snapshot) => {
        this.emit({ type: 'playhead', snapshot });
      },
    });
  }

  subscribe(listener: (event: EngineEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: EngineEvent): void {
    this.listeners.forEach((fn) => fn(event));
  }

  async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      try {
        Tone.setContext(this.ctx);
      } catch {
        // Tone context sync fallback
      }
      void registerSynthWorklet(this.ctx);
      if (this.project) {
        this.rebuildGraph(this.project);
      }
      this.emit({ type: 'context-ready', sampleRate: this.ctx.sampleRate });
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  setProject(project: Project, rebuild = false): void {
    const prevProjectId = this.project?.id;
    this.project = project;
    syncToneTransportBpm(project.bpm);

    if (!this.ctx) return;

    if (rebuild || prevProjectId !== project.id || !this.mixer) {
      this.channelParamOverrides.clear();
      this.rebuildGraph(project);
      return;
    }

    this.syncGraphParams(project);
  }

  rebuildGraph(project: Project): void {
    this.project = project;
    if (!this.ctx) return;

    this.channelNodes.forEach((cn) => {
      cn.voice.dispose();
      cn.inputGain.disconnect();
      cn.panner.disconnect();
    });
    this.channelNodes.clear();
    if (this.mixer) {
      this.mixer.dispose();
      this.mixer = null;
    }

    const mixer = buildMixerGraph(this.ctx, project.mixerTracks.length, true);
    this.mixer = mixer;
    mixer.syncTracks(project.mixerTracks);
    mixer.syncSends(project.sends);
    mixer.syncMaster(project.master);

    for (const ch of project.channels) {
      this.ensureChannelNodes(ch);
      if (ch.sampleDataBase64 && !this.sampleBuffers.has(ch.id)) {
        void this.decodeChannelSample(ch.id, ch.sampleDataBase64, ch.sampleName ?? 'sample.wav');
      }
    }
  }

  private ensureChannelNodes(ch: Channel): ChannelAudioNodes {
    const ctx = this.ctx!;
    const mixer = this.mixer!;
    let existing = this.channelNodes.get(ch.id);
    if (existing && existing.instrumentType === ch.type) {
      if (existing.mixerTrackIndex !== ch.mixerTrackIndex) {
        existing.panner.disconnect();
        existing.panner.connect(mixer.getTrackInput(ch.mixerTrackIndex));
        existing.mixerTrackIndex = ch.mixerTrackIndex;
      }
      return existing;
    }

    if (existing) {
      existing.voice.dispose();
      existing.inputGain.disconnect();
      existing.panner.disconnect();
    }

    const inputGain = ctx.createGain();
    inputGain.gain.setValueAtTime(Math.max(0, Math.min(1.5, ch.volume)), ctx.currentTime);
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, ch.pan)), ctx.currentTime);
    inputGain.connect(panner);
    panner.connect(mixer.getTrackInput(ch.mixerTrackIndex));

    const voice = createInstrumentVoice(
      ch.type,
      ctx,
      inputGain,
      () => this.sampleBuffers.get(ch.id) ?? null
    );

    existing = {
      id: ch.id,
      instrumentType: ch.type,
      mixerTrackIndex: ch.mixerTrackIndex,
      inputGain,
      panner,
      voice,
    };
    this.channelNodes.set(ch.id, existing);
    return existing;
  }

  private syncGraphParams(project: Project): void {
    if (!this.ctx || !this.mixer) return;
    const now = this.ctx.currentTime;
    const activeIds = new Set<string>();

    for (const ch of project.channels) {
      activeIds.add(ch.id);
      const cn = this.ensureChannelNodes(ch);
      cn.inputGain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, ch.volume)), now, 0.012);
      cn.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, ch.pan)), now, 0.012);
    }

    for (const [id, cn] of this.channelNodes.entries()) {
      if (!activeIds.has(id)) {
        cn.voice.dispose();
        cn.inputGain.disconnect();
        cn.panner.disconnect();
        this.channelNodes.delete(id);
        this.channelParamOverrides.delete(id);
      }
    }

    this.mixer.syncTracks(project.mixerTracks);
    this.mixer.syncSends(project.sends);
    this.mixer.syncMaster(project.master);
  }

  clearAutomationOverrides(): void {
    this.channelParamOverrides.clear();
  }

  applyLiveAutomationNormalized(target: AutomationTarget, norm: number): void {
    if (!this.ctx || !this.project) return;
    this.automationPlayer.applyTargetNormalized(this.project, target, norm, this.ctx.currentTime);
  }

  async play(fromBeat?: number): Promise<void> {
    await this.ensureContext();
    if (!this.project) return;
    syncToneTransportBpm(this.project.bpm);
    setToneTransportState('play');
    this.scheduler.start(fromBeat);
  }

  pause(): void {
    this.scheduler.pause();
    setToneTransportState('pause');
  }

  stop(): void {
    this.scheduler.stop();
    this.channelParamOverrides.clear();
    setToneTransportState('stop');
  }

  seek(beat: number): void {
    this.scheduler.seek(beat);
  }

  getIsPlaying(): boolean {
    return this.scheduler.getIsPlaying();
  }

  getCurrentBeat(): number {
    return this.scheduler.getCurrentBeat();
  }

  triggerChannelAt(
    channelId: string,
    time: number,
    midi: number,
    velocity = 104,
    durationSec = 0.25,
    attrs?: NoteAttributes
  ): void {
    if (!this.ctx || !this.project) return;
    const ch = this.project.channels.find((c) => c.id === channelId);
    if (!ch) return;
    const cn = this.ensureChannelNodes(ch);
    const ov = this.channelParamOverrides.get(channelId);
    const params: SynthParams = ov ? { ...ch.params, ...ov } : ch.params;
    cn.voice.trigger(time, midi, velocity, durationSec, params, {
      ...attrs,
      glideTimeMs: attrs?.glideTimeMs ?? ch.glideTimeMs ?? 80,
      mono: attrs?.mono ?? ch.mono ?? false,
    });
    // Trigger mixer sidechain ducking on any track listening to this channel's mixer track
    this.mixer?.triggerSidechain(ch.mixerTrackIndex, this.project.mixerTracks, time);
  }

  async auditionNote(
    channelId: string,
    midi: number,
    velocity = 105,
    durationSec = 0.28,
    attrs?: NoteAttributes
  ): Promise<void> {
    const ctx = await this.ensureContext();
    this.triggerChannelAt(channelId, ctx.currentTime + 0.004, midi, velocity, durationSec, attrs);
  }

  async loadSampleFile(
    channelId: string,
    file: File
  ): Promise<{ base64: string; name: string; duration: number }> {
    const ctx = await this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    const base64 = arrayBufferToBase64(arrayBuffer);
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    this.sampleBuffers.set(channelId, decoded);
    this.emit({
      type: 'sample-loaded',
      channelId,
      name: file.name,
      duration: decoded.duration,
    });
    return { base64, name: file.name, duration: decoded.duration };
  }

  async loadSampleBase64(
    channelId: string,
    base64: string,
    name: string
  ): Promise<{ base64: string; name: string; duration: number }> {
    const ctx = await this.ensureContext();
    const decoded = await decodeBase64Audio(ctx, base64);
    this.sampleBuffers.set(channelId, decoded);
    this.emit({
      type: 'sample-loaded',
      channelId,
      name,
      duration: decoded.duration,
    });
    return { base64, name, duration: decoded.duration };
  }

  getSampleBuffer(channelId: string): AudioBuffer | null {
    return this.sampleBuffers.get(channelId) ?? null;
  }

  private async decodeChannelSample(channelId: string, base64: string, name: string): Promise<void> {
    if (!this.ctx) return;
    try {
      const decoded = await decodeBase64Audio(this.ctx, base64);
      this.sampleBuffers.set(channelId, decoded);
      this.emit({ type: 'sample-loaded', channelId, name, duration: decoded.duration });
    } catch {
      // Ignore corrupt sample payloads
    }
  }

  private playClipBufferAt(base64: string, time: number, maxDurationSec: number): void {
    if (!this.ctx || !this.mixer) return;
    let buf = this.clipBuffers.get(base64);
    if (!buf) {
      void decodeBase64Audio(this.ctx, base64).then((decoded) => {
        this.clipBuffers.set(base64, decoded);
      });
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.mixer.getTrackInput(6));
    src.start(time);
    src.stop(time + Math.min(buf.duration, Math.max(0.05, maxDurationSec)));
  }

  private triggerMetronomeClick(time: number, accent: boolean): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1480 : 980, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(accent ? 0.2 : 0.12, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.038);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(time);
    osc.stop(time + 0.045);
  }

  readTrackMeter(index: number, out: StereoMeterReading): void {
    if (!this.mixer) {
      out.left = 0;
      out.right = 0;
      return;
    }
    this.mixer.readTrackMeter(index, out);
  }

  readMasterMeter(out: StereoMeterReading): void {
    if (!this.mixer) {
      out.left = 0;
      out.right = 0;
      return;
    }
    this.mixer.readMasterMeter(out);
  }

  readMasterSpectrum(out: Uint8Array<ArrayBuffer>): boolean {
    if (!this.mixer) return false;
    return this.mixer.readMasterSpectrum(out);
  }

  /**
   * Renders the current playlist loop region (or an individual pattern) to a stereo 16-bit WAV
   * using OfflineAudioContext with identical instruments, slide notes, sidechain ducking,
   * automation clips, mixer inserts, sends, and master limiter.
   */
  async renderToWav(
    project: Project,
    options: { scope: 'playlist-loop' | 'pattern'; patternId?: string },
    onProgress?: (fraction: number, label: string) => void
  ): Promise<Blob> {
    const sampleRate = 44100;
    const secPerBeat = 60 / Math.max(40, Math.min(240, project.bpm));
    const secPerStep = secPerBeat / 4;

    let startBeat = 0;
    let endBeat = 16;
    if (options.scope === 'pattern') {
      const pat =
        project.patterns.find((p) => p.id === (options.patternId ?? project.activePatternId)) ??
        project.patterns[0];
      startBeat = 0;
      endBeat = pat ? getPatternLengthBeats(pat) : 4;
    } else if (project.loop.enabled && project.loop.endBeat > project.loop.startBeat) {
      startBeat = project.loop.startBeat;
      endBeat = project.loop.endBeat;
    } else {
      let maxEnd = 8;
      for (const b of project.playlistBlocks) {
        if (b.startBeat + b.durationBeats > maxEnd) maxEnd = b.startBeat + b.durationBeats;
      }
      startBeat = 0;
      endBeat = Math.ceil(maxEnd / 4) * 4;
    }

    const tailSeconds = 1.6;
    const totalSeconds = Math.max(1, (endBeat - startBeat) * secPerBeat + tailSeconds);
    const totalFrames = Math.ceil(totalSeconds * sampleRate);

    onProgress?.(0.08, 'Building offline audio graph...');
    const offline = new OfflineAudioContext(2, totalFrames, sampleRate);
    const mixer = buildMixerGraph(offline, project.mixerTracks.length, false);
    mixer.syncTracks(project.mixerTracks);
    mixer.syncSends(project.sends);
    mixer.syncMaster(project.master);

    const offlineSamples = new Map<string, AudioBuffer>();
    for (const ch of project.channels) {
      if (ch.sampleDataBase64) {
        try {
          offlineSamples.set(ch.id, await decodeBase64Audio(offline, ch.sampleDataBase64));
        } catch {
          // ignore
        }
      }
    }

    const voices = new Map<string, InstrumentVoice>();
    const chInputs = new Map<string, { gain: GainNode; panner: StereoPannerNode }>();
    const chOverrides = new Map<string, Partial<SynthParams>>();

    for (const ch of project.channels) {
      const inputGain = offline.createGain();
      inputGain.gain.setValueAtTime(Math.max(0, Math.min(1.5, ch.volume)), 0);
      const panner = offline.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, ch.pan)), 0);
      inputGain.connect(panner);
      panner.connect(mixer.getTrackInput(ch.mixerTrackIndex));
      chInputs.set(ch.id, { gain: inputGain, panner });
      voices.set(
        ch.id,
        createInstrumentVoice(ch.type, offline, inputGain, () => offlineSamples.get(ch.id) ?? null)
      );
    }

    // Evaluate automation clips on offline timeline
    if (options.scope === 'playlist-loop' && project.automationClips && project.automationClips.length > 0) {
      const offlineAuto = new AutomationPlayer({
        setChannelGain: (cid, val, t) => chInputs.get(cid)?.gain.gain.setTargetAtTime(val, t, 0.012),
        setChannelPan: (cid, val, t) => chInputs.get(cid)?.panner.pan.setTargetAtTime(val, t, 0.012),
        setChannelParam: (cid, param, val) => {
          const ov = chOverrides.get(cid) ?? {};
          ov[param] = val;
          chOverrides.set(cid, ov);
        },
        setMixerFader: (idx, val, t) => mixer.setTrackFaderAt(idx, val, t),
        setMixerPan: (idx, val, t) => mixer.setTrackPanAt(idx, val, t),
        setMixerSend: (idx, bus, val, t) => mixer.setTrackSendAt(idx, bus, val, t),
        setInsertParam: (idx, slot, param, val, t) => mixer.setInsertParamAt(idx, slot, param, val, t),
        setMasterVolume: (val, t) => mixer.setMasterVolumeAt(val, t),
      });
      for (let b = startBeat; b < endBeat; b += 0.25) {
        offlineAuto.evaluateAtBeat(project, b, (b - startBeat) * secPerBeat);
      }
    }

    onProgress?.(0.28, 'Scheduling pattern & note events...');
    const anySoloChannel = project.channels.some((c) => c.solo);
    const anySoloTrack = project.playlistTracks.some((t) => t.solo);

    const schedulePattern = (
      patternId: string,
      originSec: number,
      phaseBeats: number,
      durationBeats: number
    ) => {
      const pattern = project.patterns.find((p) => p.id === patternId);
      if (!pattern) return;
      const patLenBeats = getPatternLengthBeats(pattern);
      const patLenSteps = Math.max(4, Math.round(patLenBeats * 4));
      const totalSteps = Math.round(durationBeats * 4);
      const phaseSteps = Math.round(phaseBeats * 4);

      for (const ch of project.channels) {
        const audible = anySoloChannel ? ch.solo : !ch.muted;
        if (!audible) continue;
        const voice = voices.get(ch.id);
        if (!voice) continue;
        const ov = chOverrides.get(ch.id);
        const params: SynthParams = ov ? { ...ch.params, ...ov } : ch.params;
        const glideTimeMs = ch.glideTimeMs ?? 80;
        const mono = Boolean(ch.mono);

        if (ch.mode === 'step') {
          const steps = pattern.steps[ch.id];
          if (!steps) continue;
          const chSteps = Math.max(16, ch.stepCount);
          for (let s = 0; s < totalSteps; s++) {
            const absStep = phaseSteps + s;
            const cell = steps[(absStep % patLenSteps) % chSteps];
            if (cell && cell.active) {
              const prob = cell.probability ?? 1;
              if (prob < 1 && Math.random() >= prob) continue;
              const swingOffset = absStep % 2 === 1 ? project.swing * secPerStep * 0.65 : 0;
              const t = originSec + s * secPerStep + swingOffset;
              const midi = params.rootPitch + (cell.pitchOffset ?? 0);
              voice.trigger(t, midi, cell.velocity, secPerStep * 0.9, params, { glideTimeMs, mono });
              mixer.triggerSidechain(ch.mixerTrackIndex, project.mixerTracks, t);
            }
          }
        } else {
          const notes = pattern.notes[ch.id];
          if (!notes) continue;
          const firstRep = Math.floor(phaseBeats / patLenBeats);
          const endPhase = phaseBeats + durationBeats;
          for (let rep = firstRep; rep * patLenBeats < endPhase; rep++) {
            const repBeatOffset = rep * patLenBeats;
            for (const note of notes) {
              const absBeat = repBeatOffset + note.startBeat;
              if (absBeat < phaseBeats - 0.001 || absBeat >= endPhase - 0.001) continue;
              const t = originSec + (absBeat - phaseBeats) * secPerBeat;
              voice.trigger(
                t,
                note.midi,
                note.velocity,
                Math.max(0.05, note.durationBeats * secPerBeat),
                params,
                {
                  pan: note.pan,
                  finePitch: note.finePitch,
                  modX: note.modX,
                  slide: note.slide,
                  glideTimeMs,
                  mono,
                }
              );
              mixer.triggerSidechain(ch.mixerTrackIndex, project.mixerTracks, t);
            }
          }
        }
      }
    };

    if (options.scope === 'pattern') {
      schedulePattern(options.patternId ?? project.activePatternId, 0, 0, endBeat - startBeat);
    } else {
      for (const block of project.playlistBlocks) {
        if (block.muted || block.kind === 'automation') continue;
        const track = project.playlistTracks[block.trackIndex];
        if (track) {
          const audible = anySoloTrack ? track.solo : !track.muted;
          if (!audible) continue;
        }
        const blkStart = Math.max(startBeat, block.startBeat);
        const blkEnd = Math.min(endBeat, block.startBeat + block.durationBeats);
        if (blkEnd <= blkStart) continue;

        if (block.kind === 'pattern' && block.patternId) {
          const originSec = Math.max(0, (blkStart - startBeat) * secPerBeat);
          const phaseBeats = Math.max(0, blkStart - block.startBeat);
          schedulePattern(block.patternId, originSec, phaseBeats, blkEnd - blkStart);
        } else if (block.kind === 'audio' && block.audioDataBase64) {
          try {
            const clipBuf = await decodeBase64Audio(offline, block.audioDataBase64);
            const src = offline.createBufferSource();
            src.buffer = clipBuf;
            src.connect(mixer.getTrackInput(6));
            src.start(Math.max(0, (block.startBeat - startBeat) * secPerBeat));
          } catch {
            // ignore
          }
        }
      }
    }

    onProgress?.(0.55, 'Rendering audio stream...');
    const rendered = await offline.startRendering();
    onProgress?.(0.85, 'Encoding 16-bit PCM WAV...');
    const wavBlob = encodeAudioBufferToWav(rendered);
    onProgress?.(1, 'Complete');
    return wavBlob;
  }

  async renderStemsZip(
    project: Project,
    options: { scope: 'playlist-loop' | 'pattern'; patternId?: string },
    onProgress?: (fraction: number, label: string) => void
  ): Promise<Blob> {
    return exportStemsToZip(
      project,
      (p, o) => this.renderToWav(p, o),
      options.scope,
      options.patternId,
      onProgress
    );
  }

  exportMidi(
    project: Project,
    options: { scope: 'playlist-loop' | 'pattern'; patternId?: string }
  ): Blob {
    return exportProjectToMidi(project, options.scope, options.patternId);
  }
}

export const audioEngine = new AudioEngine();
