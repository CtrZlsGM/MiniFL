/**
 * @file src/audio/mixer.ts
 * @role Web Audio mixer graph with click-free live FX AudioParam updates, 2 insert slots, Reverb/Delay send buses, arbitrary cycle-safe routing matrix (pre/post-fader), sidechain ducking, stereo AnalyserNode meters, master FFT spectrum, and master limiter.
 * @publicAPI MixerGraph, StereoMeterReading, createImpulseResponse, buildMixerGraph
 */

import { InsertEffect, MasterState, MixerSendRoute, MixerTrackState, SendBusState } from '../model/project';

export interface StereoMeterReading {
  left: number; // 0..1 peak linear
  right: number;
}

interface MeterNodes {
  splitter: ChannelSplitterNode;
  leftAnalyser: AnalyserNode;
  rightAnalyser: AnalyserNode;
  scratchLeft: Float32Array<ArrayBuffer>;
  scratchRight: Float32Array<ArrayBuffer>;
}

interface LiveInsertSlot {
  input: GainNode;
  output: GainNode;
  nodes: AudioNode[];
  type: InsertEffect['type'];
  enabled: boolean;
  dryGain?: GainNode;
  wetGain?: GainNode;
  convolver?: ConvolverNode;
  dampFilter?: BiquadFilterNode;
  reverbDecayKey?: number;
  delayNode?: DelayNode;
  feedbackGain?: GainNode;
  filterNode?: BiquadFilterNode;
  compressorNode?: DynamicsCompressorNode;
}

interface LiveRouteNode {
  id: string;
  key: string;
  preFader: boolean;
  gainNode: GainNode;
  sourceNode: AudioNode;
  destNode: AudioNode;
}

interface TrackNodes {
  index: number;
  input: GainNode;
  slot1: LiveInsertSlot;
  slot2: LiveInsertSlot;
  preFaderTap: GainNode;
  panner: StereoPannerNode;
  fader: GainNode;
  duckGain: GainNode;
  muteGain: GainNode;
  masterRouteGain: GainNode;
  sendReverb: GainNode;
  sendDelay: GainNode;
  customRoutes: Map<string, LiveRouteNode>;
  meter: MeterNodes | null;
}

export interface MixerGraph {
  getTrackInput(index: number): AudioNode;
  syncTracks(tracks: MixerTrackState[]): void;
  syncSends(sends: SendBusState): void;
  syncMaster(master: MasterState): void;
  /** Audio-clock parameter automation helpers */
  setTrackFaderAt(index: number, value: number, time: number): void;
  setTrackPanAt(index: number, value: number, time: number): void;
  setTrackSendAt(index: number, bus: 'reverb' | 'delay', value: number, time: number): void;
  setInsertParamAt(
    index: number,
    slotIndex: 0 | 1,
    param: 'mix' | 'param1' | 'param2',
    value: number,
    time: number
  ): void;
  setMasterVolumeAt(value: number, time: number): void;
  /** Sidechain ducking triggered when a source mixer track receives a note-on */
  triggerSidechain(sourceTrackIndex: number, tracks: MixerTrackState[], time: number): void;
  readTrackMeter(index: number, out: StereoMeterReading): void;
  readMasterMeter(out: StereoMeterReading): void;
  readMasterSpectrum(out: Uint8Array<ArrayBuffer>): boolean;
  dispose(): void;
}

/**
 * Generates a stereo impulse response for ConvolverNode reverb using
 * exponentially decaying warm lowpass-filtered noise.
 */
export function createImpulseResponse(
  ctx: BaseAudioContext,
  durationSeconds: number,
  decayRate = 2.6
): AudioBuffer {
  const safeDur = Math.max(0.25, Math.min(6, durationSeconds));
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * safeDur);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decayRate);
      const ramp = i < sampleRate * 0.006 ? i / (sampleRate * 0.006) : 1;
      const white = Math.random() * 2 - 1;
      const coef = 0.25 + (1 - t) * 0.55;
      lp = lp + coef * (white - lp);
      data[i] = lp * env * ramp * 0.8;
    }
  }
  return impulse;
}

function createMeterNodes(ctx: BaseAudioContext): MeterNodes {
  const splitter = ctx.createChannelSplitter(2);
  const leftAnalyser = ctx.createAnalyser();
  const rightAnalyser = ctx.createAnalyser();
  leftAnalyser.fftSize = 256;
  rightAnalyser.fftSize = 256;
  leftAnalyser.smoothingTimeConstant = 0.3;
  rightAnalyser.smoothingTimeConstant = 0.3;
  splitter.connect(leftAnalyser, 0);
  splitter.connect(rightAnalyser, 1);

  return {
    splitter,
    leftAnalyser,
    rightAnalyser,
    scratchLeft: new Float32Array(new ArrayBuffer(leftAnalyser.fftSize * 4)),
    scratchRight: new Float32Array(new ArrayBuffer(rightAnalyser.fftSize * 4)),
  };
}

function computePeak(analyser: AnalyserNode, buf: Float32Array<ArrayBuffer>): number {
  analyser.getFloatTimeDomainData(buf);
  let max = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = Math.abs(buf[i]);
    if (v > max) max = v;
  }
  return max;
}

function createEmptySlot(ctx: BaseAudioContext): LiveInsertSlot {
  const input = ctx.createGain();
  const output = ctx.createGain();
  input.connect(output);
  return {
    input,
    output,
    nodes: [],
    type: 'none',
    enabled: false,
  };
}

function rebuildSlot(
  ctx: BaseAudioContext,
  slot: LiveInsertSlot,
  fx: InsertEffect,
  reverbCache: Map<number, AudioBuffer>
): void {
  slot.input.disconnect();
  for (const old of slot.nodes) {
    try {
      old.disconnect();
    } catch {
      // ignore
    }
  }
  slot.nodes = [];
  slot.dryGain = undefined;
  slot.wetGain = undefined;
  slot.convolver = undefined;
  slot.dampFilter = undefined;
  slot.reverbDecayKey = undefined;
  slot.delayNode = undefined;
  slot.feedbackGain = undefined;
  slot.filterNode = undefined;
  slot.compressorNode = undefined;
  slot.type = fx.type;
  slot.enabled = fx.enabled;

  if (!fx.enabled || fx.type === 'none') {
    slot.input.connect(slot.output);
    return;
  }

  const now = ctx.currentTime;
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const mix = Math.max(0, Math.min(1, fx.mix));
  dry.gain.setValueAtTime(1 - mix, now);
  wet.gain.setValueAtTime(mix, now);
  slot.input.connect(dry);
  dry.connect(slot.output);
  slot.dryGain = dry;
  slot.wetGain = wet;
  slot.nodes.push(dry, wet);

  if (fx.type === 'reverb') {
    const convolver = ctx.createConvolver();
    const decayKey = Math.max(5, Math.min(50, Math.round(fx.param1 * 10)));
    let ir = reverbCache.get(decayKey);
    if (!ir) {
      ir = createImpulseResponse(ctx, decayKey / 10, 2.5);
      reverbCache.set(decayKey, ir);
    }
    convolver.buffer = ir;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.setValueAtTime(Math.max(400, Math.min(16000, fx.param2)), now);

    slot.input.connect(convolver);
    convolver.connect(damp);
    damp.connect(wet);
    wet.connect(slot.output);

    slot.convolver = convolver;
    slot.dampFilter = damp;
    slot.reverbDecayKey = decayKey;
    slot.nodes.push(convolver, damp);
  } else if (fx.type === 'delay') {
    const delay = ctx.createDelay(2.0);
    delay.delayTime.setValueAtTime(Math.max(0.02, Math.min(1.5, fx.param1)), now);
    const fb = ctx.createGain();
    fb.gain.setValueAtTime(Math.max(0, Math.min(0.88, fx.param2)), now);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(4200, now);

    slot.input.connect(delay);
    delay.connect(tone);
    tone.connect(fb);
    fb.connect(delay);
    tone.connect(wet);
    wet.connect(slot.output);

    slot.delayNode = delay;
    slot.feedbackGain = fb;
    slot.nodes.push(delay, fb, tone);
  } else if (fx.type === 'filter') {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(80, Math.min(18000, fx.param1)), now);
    filter.Q.setValueAtTime(Math.max(0.2, Math.min(16, fx.param2)), now);

    slot.input.connect(filter);
    filter.connect(wet);
    wet.connect(slot.output);

    slot.filterNode = filter;
    slot.nodes.push(filter);
  } else if (fx.type === 'compressor') {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(Math.max(-48, Math.min(0, fx.param1)), now);
    comp.ratio.setValueAtTime(Math.max(1, Math.min(20, fx.param2)), now);
    comp.knee.setValueAtTime(10, now);
    comp.attack.setValueAtTime(0.006, now);
    comp.release.setValueAtTime(0.14, now);

    slot.input.connect(comp);
    comp.connect(wet);
    wet.connect(slot.output);

    slot.compressorNode = comp;
    slot.nodes.push(comp);
  }
}

function syncSlot(
  ctx: BaseAudioContext,
  slot: LiveInsertSlot,
  fx: InsertEffect,
  reverbCache: Map<number, AudioBuffer>
): void {
  if (slot.type !== fx.type || slot.enabled !== fx.enabled) {
    rebuildSlot(ctx, slot, fx, reverbCache);
    return;
  }
  if (!fx.enabled || fx.type === 'none') return;

  const now = ctx.currentTime;
  const mix = Math.max(0, Math.min(1, fx.mix));
  slot.dryGain?.gain.setTargetAtTime(1 - mix, now, 0.015);
  slot.wetGain?.gain.setTargetAtTime(mix, now, 0.015);

  if (fx.type === 'reverb') {
    slot.dampFilter?.frequency.setTargetAtTime(Math.max(400, Math.min(16000, fx.param2)), now, 0.02);
    const decayKey = Math.max(5, Math.min(50, Math.round(fx.param1 * 10)));
    if (slot.convolver && slot.reverbDecayKey !== decayKey) {
      let ir = reverbCache.get(decayKey);
      if (!ir) {
        ir = createImpulseResponse(ctx, decayKey / 10, 2.5);
        reverbCache.set(decayKey, ir);
      }
      slot.convolver.buffer = ir;
      slot.reverbDecayKey = decayKey;
    }
  } else if (fx.type === 'delay') {
    slot.delayNode?.delayTime.setTargetAtTime(Math.max(0.02, Math.min(1.5, fx.param1)), now, 0.03);
    slot.feedbackGain?.gain.setTargetAtTime(Math.max(0, Math.min(0.88, fx.param2)), now, 0.015);
  } else if (fx.type === 'filter') {
    slot.filterNode?.frequency.setTargetAtTime(Math.max(80, Math.min(18000, fx.param1)), now, 0.015);
    slot.filterNode?.Q.setTargetAtTime(Math.max(0.2, Math.min(16, fx.param2)), now, 0.015);
  } else if (fx.type === 'compressor') {
    slot.compressorNode?.threshold.setTargetAtTime(Math.max(-48, Math.min(0, fx.param1)), now, 0.02);
    slot.compressorNode?.ratio.setTargetAtTime(Math.max(1, Math.min(20, fx.param2)), now, 0.02);
  }
}

function getRouteKey(route: MixerSendRoute): string {
  const d = route.destination;
  const destStr =
    d.kind === 'master' ? 'master' : d.kind === 'send' ? `send:${d.bus}` : `track:${d.trackIndex}`;
  return `${destStr}|${route.preFader ? 'pre' : 'post'}`;
}

export function buildMixerGraph(
  ctx: BaseAudioContext,
  trackCount: number,
  enableMeters: boolean
): MixerGraph {
  const reverbCache = new Map<number, AudioBuffer>();
  const masterBus = ctx.createGain();
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.88, ctx.currentTime);

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-1.5, ctx.currentTime);
  limiter.knee.setValueAtTime(0, ctx.currentTime);
  limiter.ratio.setValueAtTime(20, ctx.currentTime);
  limiter.attack.setValueAtTime(0.002, ctx.currentTime);
  limiter.release.setValueAtTime(0.08, ctx.currentTime);

  const masterMeter = enableMeters ? createMeterNodes(ctx) : null;
  let spectrumAnalyser: AnalyserNode | null = null;
  if (enableMeters) {
    spectrumAnalyser = ctx.createAnalyser();
    spectrumAnalyser.fftSize = 256;
    spectrumAnalyser.smoothingTimeConstant = 0.72;
    limiter.connect(spectrumAnalyser);
  }

  masterBus.connect(masterGain);
  masterGain.connect(limiter);
  limiter.connect(ctx.destination);
  if (masterMeter) {
    limiter.connect(masterMeter.splitter);
  }

  // Send Bus 1: Reverb
  const reverbSendIn = ctx.createGain();
  const reverbConvolver = ctx.createConvolver();
  reverbConvolver.buffer = createImpulseResponse(ctx, 2.6, 2.6);
  const reverbDamp = ctx.createBiquadFilter();
  reverbDamp.type = 'lowpass';
  reverbDamp.frequency.setValueAtTime(4800, ctx.currentTime);
  const reverbReturn = ctx.createGain();
  reverbReturn.gain.setValueAtTime(0.5, ctx.currentTime);

  reverbSendIn.connect(reverbConvolver);
  reverbConvolver.connect(reverbDamp);
  reverbDamp.connect(reverbReturn);
  reverbReturn.connect(masterBus);

  // Send Bus 2: Delay
  const delaySendIn = ctx.createGain();
  const delayNode = ctx.createDelay(2.0);
  delayNode.delayTime.setValueAtTime(0.242, ctx.currentTime);
  const delayFeedback = ctx.createGain();
  delayFeedback.gain.setValueAtTime(0.45, ctx.currentTime);
  const delayTone = ctx.createBiquadFilter();
  delayTone.type = 'lowpass';
  delayTone.frequency.setValueAtTime(3600, ctx.currentTime);
  const delayReturn = ctx.createGain();
  delayReturn.gain.setValueAtTime(0.45, ctx.currentTime);

  delaySendIn.connect(delayNode);
  delayNode.connect(delayTone);
  delayTone.connect(delayFeedback);
  delayFeedback.connect(delayNode);
  delayTone.connect(delayReturn);
  delayReturn.connect(masterBus);

  const tracks: TrackNodes[] = [];
  for (let i = 0; i < trackCount; i++) {
    const input = ctx.createGain();
    const slot1 = createEmptySlot(ctx);
    const slot2 = createEmptySlot(ctx);
    const preFaderTap = ctx.createGain();
    const panner = ctx.createStereoPanner();
    const fader = ctx.createGain();
    const duckGain = ctx.createGain();
    duckGain.gain.setValueAtTime(1, ctx.currentTime);
    const muteGain = ctx.createGain();
    const masterRouteGain = ctx.createGain();
    masterRouteGain.gain.setValueAtTime(1, ctx.currentTime);
    const sendRev = ctx.createGain();
    const sendDel = ctx.createGain();
    sendRev.gain.setValueAtTime(0, ctx.currentTime);
    sendDel.gain.setValueAtTime(0, ctx.currentTime);

    input.connect(slot1.input);
    slot1.output.connect(slot2.input);
    slot2.output.connect(preFaderTap);
    preFaderTap.connect(panner);
    panner.connect(fader);
    fader.connect(duckGain);
    duckGain.connect(muteGain);
    muteGain.connect(masterRouteGain);
    masterRouteGain.connect(masterBus);

    // Post-fader convenience sends
    muteGain.connect(sendRev);
    sendRev.connect(reverbSendIn);
    muteGain.connect(sendDel);
    sendDel.connect(delaySendIn);

    const meter = enableMeters ? createMeterNodes(ctx) : null;
    if (meter) {
      muteGain.connect(meter.splitter);
    }

    tracks.push({
      index: i,
      input,
      slot1,
      slot2,
      preFaderTap,
      panner,
      fader,
      duckGain,
      muteGain,
      masterRouteGain,
      sendReverb: sendRev,
      sendDelay: sendDel,
      customRoutes: new Map(),
      meter,
    });
  }

  let currentReverbDecay = 2.6;
  let limiterEnabled = true;

  const resolveDestinationNode = (route: MixerSendRoute, sourceIdx: number): AudioNode | null => {
    const d = route.destination;
    if (d.kind === 'master') return masterBus;
    if (d.kind === 'send') return d.bus === 'reverb' ? reverbSendIn : delaySendIn;
    if (d.kind === 'track' && d.trackIndex !== sourceIdx && tracks[d.trackIndex]) {
      return tracks[d.trackIndex].input;
    }
    return null;
  };

  return {
    getTrackInput(index: number): AudioNode {
      const idx = Math.max(0, Math.min(tracks.length - 1, index));
      return tracks[idx].input;
    },

    syncTracks(states: MixerTrackState[]): void {
      const now = ctx.currentTime;
      const anySolo = states.some((t) => t.solo);
      for (let i = 0; i < tracks.length; i++) {
        const node = tracks[i];
        const state = states[i];
        if (!state) continue;

        node.fader.gain.setTargetAtTime(Math.max(0, Math.min(1.5, state.volume)), now, 0.015);
        node.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, state.pan)), now, 0.015);
        const audible = anySolo ? state.solo : !state.muted;
        node.muteGain.gain.setTargetAtTime(audible ? 1 : 0, now, 0.01);
        const toMaster = state.routeToMaster !== false;
        node.masterRouteGain.gain.setTargetAtTime(toMaster ? 1 : 0, now, 0.015);
        node.sendReverb.gain.setTargetAtTime(Math.max(0, Math.min(1, state.sendReverb)), now, 0.015);
        node.sendDelay.gain.setTargetAtTime(Math.max(0, Math.min(1, state.sendDelay)), now, 0.015);

        // Sync custom routing matrix sends
        const routes = state.routes ?? [];
        const activeIds = new Set<string>();
        for (const r of routes) {
          activeIds.add(r.id);
          const key = getRouteKey(r);
          const existing = node.customRoutes.get(r.id);
          if (existing && existing.key === key) {
            existing.gainNode.gain.setTargetAtTime(Math.max(0, Math.min(1.5, r.level)), now, 0.015);
          } else {
            if (existing) {
              try {
                existing.sourceNode.disconnect(existing.gainNode);
                existing.gainNode.disconnect();
              } catch {
                // ignore
              }
            }
            const destNode = resolveDestinationNode(r, i);
            if (!destNode) continue;
            const sourceNode = r.preFader ? node.preFaderTap : node.muteGain;
            const gainNode = ctx.createGain();
            gainNode.gain.setValueAtTime(Math.max(0, Math.min(1.5, r.level)), now);
            sourceNode.connect(gainNode);
            gainNode.connect(destNode);
            node.customRoutes.set(r.id, {
              id: r.id,
              key,
              preFader: r.preFader,
              gainNode,
              sourceNode,
              destNode,
            });
          }
        }
        // Remove stale routes
        for (const [rid, existing] of node.customRoutes.entries()) {
          if (!activeIds.has(rid)) {
            try {
              existing.sourceNode.disconnect(existing.gainNode);
              existing.gainNode.disconnect();
            } catch {
              // ignore
            }
            node.customRoutes.delete(rid);
          }
        }

        syncSlot(ctx, node.slot1, state.inserts[0], reverbCache);
        syncSlot(ctx, node.slot2, state.inserts[1], reverbCache);
      }
    },

    syncSends(sends: SendBusState): void {
      const now = ctx.currentTime;
      reverbReturn.gain.setTargetAtTime(Math.max(0, Math.min(1.5, sends.reverb.volume)), now, 0.02);
      reverbDamp.frequency.setTargetAtTime(Math.max(400, Math.min(16000, sends.reverb.damping)), now, 0.02);
      if (Math.abs(sends.reverb.decay - currentReverbDecay) > 0.15) {
        currentReverbDecay = sends.reverb.decay;
        reverbConvolver.buffer = createImpulseResponse(ctx, currentReverbDecay, 2.6);
      }

      delayReturn.gain.setTargetAtTime(Math.max(0, Math.min(1.5, sends.delay.volume)), now, 0.02);
      delayNode.delayTime.setTargetAtTime(Math.max(0.02, Math.min(1.5, sends.delay.time)), now, 0.03);
      delayFeedback.gain.setTargetAtTime(Math.max(0, Math.min(0.88, sends.delay.feedback)), now, 0.02);
      delayTone.frequency.setTargetAtTime(Math.max(400, Math.min(16000, sends.delay.tone)), now, 0.02);
    },

    syncMaster(master: MasterState): void {
      const now = ctx.currentTime;
      masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, master.volume)), now, 0.015);
      limiter.threshold.setTargetAtTime(
        master.limiterEnabled ? Math.max(-24, Math.min(0, master.limiterThreshold)) : 0,
        now,
        0.02
      );
      if (master.limiterEnabled !== limiterEnabled) {
        limiterEnabled = master.limiterEnabled;
        limiter.ratio.setValueAtTime(limiterEnabled ? 20 : 1, now);
      }
    },

    setTrackFaderAt(index: number, value: number, time: number): void {
      const node = tracks[index];
      if (!node) return;
      node.fader.gain.setTargetAtTime(Math.max(0, Math.min(1.5, value)), time, 0.012);
    },

    setTrackPanAt(index: number, value: number, time: number): void {
      const node = tracks[index];
      if (!node) return;
      node.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, value)), time, 0.012);
    },

    setTrackSendAt(index: number, bus: 'reverb' | 'delay', value: number, time: number): void {
      const node = tracks[index];
      if (!node) return;
      const param = bus === 'reverb' ? node.sendReverb.gain : node.sendDelay.gain;
      param.setTargetAtTime(Math.max(0, Math.min(1, value)), time, 0.012);
    },

    setInsertParamAt(
      index: number,
      slotIndex: 0 | 1,
      param: 'mix' | 'param1' | 'param2',
      value: number,
      time: number
    ): void {
      const node = tracks[index];
      if (!node) return;
      const slot = slotIndex === 0 ? node.slot1 : node.slot2;
      if (!slot.enabled || slot.type === 'none') return;
      if (param === 'mix') {
        const mix = Math.max(0, Math.min(1, value));
        slot.dryGain?.gain.setTargetAtTime(1 - mix, time, 0.012);
        slot.wetGain?.gain.setTargetAtTime(mix, time, 0.012);
      } else if (slot.type === 'filter') {
        if (param === 'param1') {
          slot.filterNode?.frequency.setTargetAtTime(Math.max(80, Math.min(18000, value)), time, 0.012);
        } else {
          slot.filterNode?.Q.setTargetAtTime(Math.max(0.2, Math.min(16, value)), time, 0.012);
        }
      } else if (slot.type === 'reverb') {
        if (param === 'param2') {
          slot.dampFilter?.frequency.setTargetAtTime(Math.max(400, Math.min(16000, value)), time, 0.015);
        }
      } else if (slot.type === 'delay') {
        if (param === 'param1') {
          slot.delayNode?.delayTime.setTargetAtTime(Math.max(0.02, Math.min(1.5, value)), time, 0.02);
        } else {
          slot.feedbackGain?.gain.setTargetAtTime(Math.max(0, Math.min(0.88, value)), time, 0.015);
        }
      } else if (slot.type === 'compressor') {
        if (param === 'param1') {
          slot.compressorNode?.threshold.setTargetAtTime(Math.max(-48, Math.min(0, value)), time, 0.015);
        } else {
          slot.compressorNode?.ratio.setTargetAtTime(Math.max(1, Math.min(20, value)), time, 0.015);
        }
      }
    },

    setMasterVolumeAt(value: number, time: number): void {
      masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, value)), time, 0.012);
    },

    triggerSidechain(sourceTrackIndex: number, states: MixerTrackState[], time: number): void {
      for (let i = 0; i < tracks.length; i++) {
        const state = states[i];
        const sc = state?.sidechain;
        if (!sc || !sc.enabled || sc.sourceTrackIndex !== sourceTrackIndex || i === sourceTrackIndex) {
          continue;
        }
        const duckParam = tracks[i].duckGain.gain;
        const depthLin = Math.pow(10, Math.max(-24, Math.min(0, sc.depthDb)) / 20);
        const atkSec = Math.max(0.001, Math.min(0.2, sc.attackMs / 1000));
        const relSec = Math.max(0.02, Math.min(1.5, sc.releaseMs / 1000));

        duckParam.cancelScheduledValues(time);
        duckParam.setValueAtTime(1.0, time);
        duckParam.linearRampToValueAtTime(Math.max(0.03, depthLin), time + atkSec);
        duckParam.exponentialRampToValueAtTime(1.0, time + atkSec + relSec);
      }
    },

    readTrackMeter(index: number, out: StereoMeterReading): void {
      const m = tracks[index]?.meter;
      if (!m) {
        out.left = 0;
        out.right = 0;
        return;
      }
      out.left = computePeak(m.leftAnalyser, m.scratchLeft);
      out.right = computePeak(m.rightAnalyser, m.scratchRight);
    },

    readMasterMeter(out: StereoMeterReading): void {
      if (!masterMeter) {
        out.left = 0;
        out.right = 0;
        return;
      }
      out.left = computePeak(masterMeter.leftAnalyser, masterMeter.scratchLeft);
      out.right = computePeak(masterMeter.rightAnalyser, masterMeter.scratchRight);
    },

    readMasterSpectrum(out: Uint8Array<ArrayBuffer>): boolean {
      if (!spectrumAnalyser) return false;
      spectrumAnalyser.getByteFrequencyData(out);
      return true;
    },

    dispose(): void {
      reverbCache.clear();
      for (const t of tracks) {
        t.customRoutes.forEach((r) => {
          try {
            r.sourceNode.disconnect(r.gainNode);
            r.gainNode.disconnect();
          } catch {
            // ignore
          }
        });
        t.customRoutes.clear();
        t.input.disconnect();
        t.preFaderTap.disconnect();
        t.duckGain.disconnect();
        t.muteGain.disconnect();
        t.masterRouteGain.disconnect();
        t.sendReverb.disconnect();
        t.sendDelay.disconnect();
      }
      masterBus.disconnect();
      masterGain.disconnect();
      limiter.disconnect();
      reverbSendIn.disconnect();
      delaySendIn.disconnect();
    },
  };
}
