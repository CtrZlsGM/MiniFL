/**
 * @file src/audio/soundPacks.ts
 * @role Procedural FL-style Sound Packs library generating real AudioBuffer WAV one-shots & synth presets completely offline in the browser.
 * @publicAPI SoundPackItem, SoundPack, SOUND_PACKS, synthesizePackSample, getPackSampleBase64, auditionPackItem
 */

import { InstrumentType, SynthParams } from '../model/channel';
import { audioEngine, encodeAudioBufferToWav } from './engine';

export type PackItemKind = 'sample' | 'preset';

export interface SoundPackItem {
  id: string;
  name: string;
  category: 'Kicks' | 'Snares' | 'Hats' | 'Claps' | 'Perc / FX' | '808 / Bass' | 'Keys / Plucks' | 'Presets';
  kind: PackItemKind;
  packId: string;
  color: string;
  durationSec: number;
  /** For sample items: procedural recipe key */
  recipe?: string;
  /** For preset items: target instrument type & synth params */
  presetInstrument?: InstrumentType;
  presetParams?: Partial<SynthParams>;
  presetRootPitch?: number;
}

export interface SoundPack {
  id: string;
  name: string;
  subtitle: string;
  accent: string;
  items: SoundPackItem[];
}

export const SOUND_PACKS: SoundPack[] = [
  {
    id: 'pack_trap',
    name: 'Trap & 808 Essentials',
    subtitle: '9 sounds · Punchy 808s & crisp drums',
    accent: '#e0913a',
    items: [
      { id: 'trp_808_boom', packId: 'pack_trap', name: '808 Spinz Boom', category: '808 / Bass', kind: 'sample', color: '#e0913a', durationSec: 0.95, recipe: '808_boom' },
      { id: 'trp_808_sub', packId: 'pack_trap', name: '808 Clean Sub', category: '808 / Bass', kind: 'sample', color: '#e0913a', durationSec: 1.1, recipe: '808_sub' },
      { id: 'trp_kick', packId: 'pack_trap', name: 'Trap Rack Kick', category: 'Kicks', kind: 'sample', color: '#f7768e', durationSec: 0.36, recipe: 'kick_trap' },
      { id: 'trp_snare', packId: 'pack_trap', name: 'Tight Trap Snare', category: 'Snares', kind: 'sample', color: '#7aa2f7', durationSec: 0.24, recipe: 'snare_trap' },
      { id: 'trp_rim', packId: 'pack_trap', name: 'Woody Rimshot', category: 'Perc / FX', kind: 'sample', color: '#e0af68', durationSec: 0.14, recipe: 'rim' },
      { id: 'trp_clap', packId: 'pack_trap', name: 'Layered Clap', category: 'Claps', kind: 'sample', color: '#bb9af7', durationSec: 0.28, recipe: 'clap_tight' },
      { id: 'trp_chat', packId: 'pack_trap', name: 'Crispy Tick Hat', category: 'Hats', kind: 'sample', color: '#7dcfff', durationSec: 0.08, recipe: 'hat_closed_crisp' },
      { id: 'trp_ohat', packId: 'pack_trap', name: 'Sizzle Open Hat', category: 'Hats', kind: 'sample', color: '#7dcfff', durationSec: 0.42, recipe: 'hat_open' },
      { id: 'trp_bell', packId: 'pack_trap', name: 'Dark Metro Bell', category: 'Keys / Plucks', kind: 'sample', color: '#9ece6a', durationSec: 0.9, recipe: 'bell_dark' },
    ],
  },
  {
    id: 'pack_house',
    name: 'House & Techno 909',
    subtitle: '9 sounds · Classic club punch',
    accent: '#9ece6a',
    items: [
      { id: 'hs_kick_909', packId: 'pack_house', name: '909 Club Kick', category: 'Kicks', kind: 'sample', color: '#9ece6a', durationSec: 0.42, recipe: 'kick_909' },
      { id: 'hs_kick_deep', packId: 'pack_house', name: 'Deep Warehouse Kick', category: 'Kicks', kind: 'sample', color: '#9ece6a', durationSec: 0.48, recipe: 'kick_deep' },
      { id: 'hs_snare_909', packId: 'pack_house', name: '909 House Snare', category: 'Snares', kind: 'sample', color: '#7aa2f7', durationSec: 0.28, recipe: 'snare_909' },
      { id: 'hs_clap', packId: 'pack_house', name: 'Disco Stereo Clap', category: 'Claps', kind: 'sample', color: '#bb9af7', durationSec: 0.34, recipe: 'clap_wide' },
      { id: 'hs_chat', packId: 'pack_house', name: 'Offbeat Hat', category: 'Hats', kind: 'sample', color: '#7dcfff', durationSec: 0.11, recipe: 'hat_909' },
      { id: 'hs_ride', packId: 'pack_house', name: 'Techno Ride', category: 'Hats', kind: 'sample', color: '#7dcfff', durationSec: 0.65, recipe: 'ride' },
      { id: 'hs_stab', packId: 'pack_house', name: 'Minor Chord Stab', category: 'Keys / Plucks', kind: 'sample', color: '#e0913a', durationSec: 0.55, recipe: 'chord_stab' },
      { id: 'hs_bass', packId: 'pack_house', name: 'Acid 303 Blip', category: '808 / Bass', kind: 'sample', color: '#f7768e', durationSec: 0.38, recipe: 'acid_blip' },
      { id: 'hs_riser', packId: 'pack_house', name: 'Noise Sweep FX', category: 'Perc / FX', kind: 'sample', color: '#e0af68', durationSec: 1.4, recipe: 'fx_sweep' },
    ],
  },
  {
    id: 'pack_lofi',
    name: 'Lo-Fi & Chillhop',
    subtitle: '8 sounds · Warm dusty textures',
    accent: '#bb9af7',
    items: [
      { id: 'lf_kick', packId: 'pack_lofi', name: 'Dusty Thump Kick', category: 'Kicks', kind: 'sample', color: '#bb9af7', durationSec: 0.38, recipe: 'kick_lofi' },
      { id: 'lf_snare', packId: 'pack_lofi', name: 'Vinyl Snare', category: 'Snares', kind: 'sample', color: '#7aa2f7', durationSec: 0.32, recipe: 'snare_lofi' },
      { id: 'lf_hat', packId: 'pack_lofi', name: 'Soft Brush Hat', category: 'Hats', kind: 'sample', color: '#7dcfff', durationSec: 0.14, recipe: 'hat_lofi' },
      { id: 'lf_snap', packId: 'pack_lofi', name: 'Finger Snap', category: 'Claps', kind: 'sample', color: '#e0af68', durationSec: 0.18, recipe: 'snap' },
      { id: 'lf_keys', packId: 'pack_lofi', name: 'Warm Rhodes Chord', category: 'Keys / Plucks', kind: 'sample', color: '#9ece6a', durationSec: 1.25, recipe: 'rhodes_chord' },
      { id: 'lf_sub', packId: 'pack_lofi', name: 'Tape Sub Bass', category: '808 / Bass', kind: 'sample', color: '#e0913a', durationSec: 0.85, recipe: 'bass_lofi' },
      { id: 'lf_perc', packId: 'pack_lofi', name: 'Shaker Hit', category: 'Perc / FX', kind: 'sample', color: '#f7768e', durationSec: 0.16, recipe: 'shaker' },
      { id: 'lf_crash', packId: 'pack_lofi', name: 'Lo-Fi Soft Crash', category: 'Perc / FX', kind: 'sample', color: '#7dcfff', durationSec: 1.2, recipe: 'crash_soft' },
    ],
  },
  {
    id: 'pack_synth',
    name: 'Synthwave & Retro',
    subtitle: '8 sounds · Analog punch & brass',
    accent: '#7dcfff',
    items: [
      { id: 'sw_kick', packId: 'pack_synth', name: 'Linn Retro Kick', category: 'Kicks', kind: 'sample', color: '#7dcfff', durationSec: 0.4, recipe: 'kick_retro' },
      { id: 'sw_snare', packId: 'pack_synth', name: 'Gated 80s Snare', category: 'Snares', kind: 'sample', color: '#f7768e', durationSec: 0.46, recipe: 'snare_gated' },
      { id: 'sw_tom', packId: 'pack_synth', name: 'Synth Tom', category: 'Perc / FX', kind: 'sample', color: '#e0913a', durationSec: 0.42, recipe: 'tom_synth' },
      { id: 'sw_hat', packId: 'pack_synth', name: 'Tight Analog Hat', category: 'Hats', kind: 'sample', color: '#9ece6a', durationSec: 0.09, recipe: 'hat_closed_crisp' },
      { id: 'sw_clap', packId: 'pack_synth', name: 'Retro Wide Clap', category: 'Claps', kind: 'sample', color: '#bb9af7', durationSec: 0.36, recipe: 'clap_wide' },
      { id: 'sw_zap', packId: 'pack_synth', name: 'Laser Zap FX', category: 'Perc / FX', kind: 'sample', color: '#e0af68', durationSec: 0.35, recipe: 'fx_zap' },
      { id: 'sw_pluck', packId: 'pack_synth', name: 'Neon Pluck', category: 'Keys / Plucks', kind: 'sample', color: '#7aa2f7', durationSec: 0.55, recipe: 'pluck_neon' },
      { id: 'sw_bass', packId: 'pack_synth', name: 'Juno Oct Bass', category: '808 / Bass', kind: 'sample', color: '#f7768e', durationSec: 0.6, recipe: 'bass_juno' },
    ],
  },
  {
    id: 'pack_presets',
    name: 'Synth Channel Presets',
    subtitle: '6 presets · Live tweakable voices',
    accent: '#e0af68',
    items: [
      {
        id: 'pre_reese',
        packId: 'pack_presets',
        name: 'Dark Reese Bass',
        category: 'Presets',
        kind: 'preset',
        color: '#f7768e',
        durationSec: 0.5,
        presetInstrument: 'bass',
        presetRootPitch: 36,
        presetParams: { filterCutoff: 620, resonance: 4.5, detune: 28, drive: 0.55, attack: 0.02, decay: 0.4, sustain: 0.72, release: 0.2 },
      },
      {
        id: 'pre_acid',
        packId: 'pack_presets',
        name: 'Squelchy Acid Bass',
        category: 'Presets',
        kind: 'preset',
        color: '#e0913a',
        durationSec: 0.35,
        presetInstrument: 'bass',
        presetRootPitch: 36,
        presetParams: { filterCutoff: 780, resonance: 12.5, detune: 4, drive: 0.62, attack: 0.004, decay: 0.22, sustain: 0.18, release: 0.08 },
      },
      {
        id: 'pre_supersaw',
        packId: 'pack_presets',
        name: 'Festival Supersaw',
        category: 'Presets',
        kind: 'preset',
        color: '#7aa2f7',
        durationSec: 0.6,
        presetInstrument: 'lead',
        presetRootPitch: 60,
        presetParams: { filterCutoff: 9800, resonance: 1.8, detune: 32, drive: 0.25, attack: 0.015, decay: 0.25, sustain: 0.8, release: 0.28 },
      },
      {
        id: 'pre_pluck',
        packId: 'pack_presets',
        name: 'Glass Arp Pluck',
        category: 'Presets',
        kind: 'preset',
        color: '#7dcfff',
        durationSec: 0.35,
        presetInstrument: 'lead',
        presetRootPitch: 60,
        presetParams: { filterCutoff: 3200, resonance: 3.4, detune: 10, drive: 0.05, attack: 0.003, decay: 0.14, sustain: 0.15, release: 0.18 },
      },
      {
        id: 'pre_warm_pad',
        packId: 'pack_presets',
        name: 'Dreamy Tape Pad',
        category: 'Presets',
        kind: 'preset',
        color: '#bb9af7',
        durationSec: 1.0,
        presetInstrument: 'pad',
        presetRootPitch: 60,
        presetParams: { filterCutoff: 1450, resonance: 1.4, detune: 34, drive: 0.12, attack: 0.55, decay: 0.8, sustain: 0.82, release: 1.1 },
      },
      {
        id: 'pre_punch_kick',
        packId: 'pack_presets',
        name: 'Hard Punch Kick',
        category: 'Presets',
        kind: 'preset',
        color: '#9ece6a',
        durationSec: 0.32,
        presetInstrument: 'kick',
        presetRootPitch: 38,
        presetParams: { decay: 0.28, filterCutoff: 4600, resonance: 1.8, drive: 0.52, pitchEnv: 0.95 },
      },
    ],
  },
];

const renderedBufferCache = new Map<string, AudioBuffer>();
const base64Cache = new Map<string, string>();

function makeNoiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function makeDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const ab = new ArrayBuffer(n * 4);
  const curve = new Float32Array(ab);
  const k = 1 + amount * 16;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

function renderRecipeToContext(ctx: OfflineAudioContext, recipe: string, dur: number): void {
  const t = 0;
  const noise = makeNoiseBuffer(ctx, Math.max(0.5, dur));

  switch (recipe) {
    case '808_boom':
    case '808_sub': {
      const osc = ctx.createOscillator();
      osc.type = recipe === '808_boom' ? 'sine' : 'triangle';
      const startF = recipe === '808_boom' ? 165 : 110;
      const endF = recipe === '808_boom' ? 44 : 38;
      osc.frequency.setValueAtTime(startF, t);
      osc.frequency.exponentialRampToValueAtTime(endF, t + 0.08);
      osc.frequency.exponentialRampToValueAtTime(endF * 0.92, t + dur);

      const amp = ctx.createGain();
      amp.gain.setValueAtTime(0.001, t);
      amp.gain.linearRampToValueAtTime(0.95, t + 0.004);
      amp.gain.exponentialRampToValueAtTime(0.001, t + dur);

      const shaper = ctx.createWaveShaper();
      shaper.curve = makeDriveCurve(recipe === '808_boom' ? 0.55 : 0.12);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(recipe === '808_boom' ? 580 : 320, t);

      osc.connect(shaper);
      shaper.connect(lp);
      lp.connect(amp);
      amp.connect(ctx.destination);
      osc.start(t);
      osc.stop(dur);
      break;
    }

    case 'kick_trap':
    case 'kick_909':
    case 'kick_deep':
    case 'kick_lofi':
    case 'kick_retro': {
      const isDeep = recipe === 'kick_deep';
      const isLofi = recipe === 'kick_lofi';
      const is909 = recipe === 'kick_909';
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(is909 ? 220 : isDeep ? 140 : 185, t);
      osc.frequency.exponentialRampToValueAtTime(isDeep ? 42 : isLofi ? 58 : 50, t + 0.055);
      osc.frequency.exponentialRampToValueAtTime(isDeep ? 36 : 44, t + dur * 0.7);

      const amp = ctx.createGain();
      amp.gain.setValueAtTime(0.001, t);
      amp.gain.linearRampToValueAtTime(0.96, t + 0.002);
      amp.gain.exponentialRampToValueAtTime(0.001, t + dur);

      const click = ctx.createBufferSource();
      click.buffer = noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isLofi ? 1200 : is909 ? 3400 : 2800, t);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(isLofi ? 0.16 : 0.32, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.018);

      const shaper = ctx.createWaveShaper();
      shaper.curve = makeDriveCurve(is909 ? 0.35 : isLofi ? 0.25 : 0.42);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isLofi ? 950 : 6500, t);

      osc.connect(amp);
      click.connect(bp);
      bp.connect(cg);
      cg.connect(lp);
      amp.connect(shaper);
      shaper.connect(lp);
      lp.connect(ctx.destination);
      osc.start(t);
      click.start(t);
      osc.stop(dur);
      click.stop(0.04);
      break;
    }

    case 'snare_trap':
    case 'snare_909':
    case 'snare_lofi':
    case 'snare_gated': {
      const isGated = recipe === 'snare_gated';
      const isLofi = recipe === 'snare_lofi';
      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(isLofi ? 190 : 240, t);
      body.frequency.exponentialRampToValueAtTime(isLofi ? 125 : 145, t + 0.07);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.6, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + (isGated ? 0.22 : 0.14));

      const n = ctx.createBufferSource();
      n.buffer = noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(isLofi ? 700 : 1200, t);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isLofi ? 3800 : 9500, t);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.85, t);
      if (isGated) {
        ng.gain.setValueAtTime(0.75, t + dur * 0.72);
        ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
      } else {
        ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
      }

      body.connect(bg);
      bg.connect(ctx.destination);
      n.connect(hp);
      hp.connect(lp);
      lp.connect(ng);
      ng.connect(ctx.destination);
      body.start(t);
      n.start(t);
      body.stop(dur);
      n.stop(dur);
      break;
    }

    case 'clap_tight':
    case 'clap_wide':
    case 'snap': {
      const n = ctx.createBufferSource();
      n.buffer = noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(recipe === 'snap' ? 2100 : 1450, t);
      bp.Q.setValueAtTime(recipe === 'snap' ? 2.6 : 1.7, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      const hits = recipe === 'snap' ? [0, 0.008] : [0, 0.011, 0.022, 0.032];
      hits.forEach((off, i) => {
        g.gain.setValueAtTime(i === hits.length - 1 ? 0.9 : 0.72, off);
        if (i < hits.length - 1) g.gain.exponentialRampToValueAtTime(0.05, off + 0.009);
      });
      g.gain.exponentialRampToValueAtTime(0.001, dur);
      n.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      n.start(t);
      n.stop(dur);
      break;
    }

    case 'hat_closed_crisp':
    case 'hat_open':
    case 'hat_909':
    case 'hat_lofi':
    case 'ride':
    case 'crash_soft':
    case 'shaker': {
      const n = ctx.createBufferSource();
      n.buffer = noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(
        recipe === 'shaker' ? 3600 : recipe === 'hat_lofi' ? 4200 : recipe === 'crash_soft' ? 2800 : 6800,
        t
      );
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(recipe === 'hat_lofi' ? 9200 : 16500, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(recipe === 'crash_soft' ? 0.55 : 0.72, t + (recipe === 'shaker' ? 0.025 : 0.002));
      g.gain.exponentialRampToValueAtTime(0.001, dur);
      n.connect(hp);
      hp.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      n.start(t);
      n.stop(dur);
      break;
    }

    case 'rim': {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(340, t + 0.02);
      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.setValueAtTime(1680, t);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1800, t);
      bp.Q.setValueAtTime(2.5, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.85, t);
      g.gain.exponentialRampToValueAtTime(0.001, dur);
      osc.connect(g);
      osc2.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc2.start(t);
      osc.stop(dur);
      osc2.stop(dur);
      break;
    }

    case 'tom_synth': {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, t);
      osc.frequency.exponentialRampToValueAtTime(98, t + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.85, t);
      g.gain.exponentialRampToValueAtTime(0.001, dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(dur);
      break;
    }

    case 'bell_dark': {
      const ratios = [1, 2.756, 5.404];
      const base = 523.25;
      ratios.forEach((r, i) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * r, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.4 / (i + 1), t);
        g.gain.exponentialRampToValueAtTime(0.001, dur / (i * 0.6 + 1));
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(dur);
      });
      break;
    }

    case 'chord_stab':
    case 'rhodes_chord': {
      const freqs = recipe === 'rhodes_chord' ? [220, 261.63, 329.63, 392.0] : [261.63, 311.13, 392.0];
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(recipe === 'rhodes_chord' ? 1900 : 4200, t);
      lp.frequency.exponentialRampToValueAtTime(480, dur);
      const amp = ctx.createGain();
      amp.gain.setValueAtTime(0.001, t);
      amp.gain.linearRampToValueAtTime(0.55, t + (recipe === 'rhodes_chord' ? 0.025 : 0.006));
      amp.gain.exponentialRampToValueAtTime(0.001, dur);
      lp.connect(amp);
      amp.connect(ctx.destination);

      freqs.forEach((f) => {
        const osc = ctx.createOscillator();
        osc.type = recipe === 'rhodes_chord' ? 'sine' : 'sawtooth';
        osc.frequency.setValueAtTime(f, t);
        osc.detune.setValueAtTime((Math.random() - 0.5) * 14, t);
        osc.connect(lp);
        osc.start(t);
        osc.stop(dur);
      });
      break;
    }

    case 'acid_blip':
    case 'bass_lofi':
    case 'bass_juno': {
      const osc = ctx.createOscillator();
      osc.type = recipe === 'bass_lofi' ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(recipe === 'acid_blip' ? 110 : 65.41, t);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.setValueAtTime(recipe === 'acid_blip' ? 14 : 3.2, t);
      lp.frequency.setValueAtTime(recipe === 'acid_blip' ? 2600 : 1200, t);
      lp.frequency.exponentialRampToValueAtTime(160, dur * 0.8);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.85, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, dur);
      osc.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(dur);
      break;
    }

    case 'pluck_neon': {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, t);
      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(440, t);
      osc2.detune.setValueAtTime(18, t);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(5200, t);
      lp.frequency.exponentialRampToValueAtTime(400, dur * 0.8);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.55, t);
      g.gain.exponentialRampToValueAtTime(0.001, dur);
      osc.connect(lp);
      osc2.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc2.start(t);
      osc.stop(dur);
      osc2.stop(dur);
      break;
    }

    case 'fx_zap': {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(2200, t);
      osc.frequency.exponentialRampToValueAtTime(85, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.55, t);
      g.gain.exponentialRampToValueAtTime(0.001, dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(dur);
      break;
    }

    case 'fx_sweep':
    default: {
      const n = ctx.createBufferSource();
      n.buffer = noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(3.2, t);
      bp.frequency.setValueAtTime(180, t);
      bp.frequency.exponentialRampToValueAtTime(6400, dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.01, t);
      g.gain.exponentialRampToValueAtTime(0.6, dur * 0.85);
      g.gain.exponentialRampToValueAtTime(0.001, dur);
      n.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      n.start(t);
      n.stop(dur);
      break;
    }
  }
}

export async function synthesizePackSample(item: SoundPackItem): Promise<AudioBuffer> {
  const cached = renderedBufferCache.get(item.id);
  if (cached) return cached;

  const sampleRate = 44100;
  const frames = Math.max(1024, Math.ceil(sampleRate * item.durationSec));
  const offline = new OfflineAudioContext(2, frames, sampleRate);
  renderRecipeToContext(offline, item.recipe ?? 'kick_trap', item.durationSec);
  const rendered = await offline.startRendering();
  renderedBufferCache.set(item.id, rendered);
  return rendered;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export async function getPackSampleBase64(item: SoundPackItem): Promise<{ base64: string; duration: number; fileName: string }> {
  const buffer = await synthesizePackSample(item);
  let base64 = base64Cache.get(item.id);
  if (!base64) {
    const wavBlob = encodeAudioBufferToWav(buffer);
    base64 = arrayBufferToBase64(await wavBlob.arrayBuffer());
    base64Cache.set(item.id, base64);
  }
  const fileName = `${item.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.wav`;
  return { base64, duration: buffer.duration, fileName };
}

export async function auditionPackItem(item: SoundPackItem): Promise<void> {
  const ctx = await audioEngine.ensureContext();
  if (item.kind === 'preset' && item.presetInstrument) {
    // Quick preview via temporary offline-like voice graph on live context
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.75, ctx.currentTime);
    gain.connect(ctx.destination);
    const { createInstrumentVoice } = await import('../instruments/registry');
    const { createDefaultSynthParams } = await import('../model/channel');
    const params = {
      ...createDefaultSynthParams(item.presetInstrument),
      ...(item.presetParams ?? {}),
    };
    const voice = createInstrumentVoice(item.presetInstrument, ctx, gain, () => null);
    voice.trigger(ctx.currentTime + 0.005, item.presetRootPitch ?? params.rootPitch, 110, 0.35, params);
    return;
  }

  const buffer = await synthesizePackSample(item);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.82, ctx.currentTime);
  src.connect(g);
  g.connect(ctx.destination);
  src.start();
}
