/**
 * @file src/audio/export.ts
 * @role WAV encoding, offline mixer stem zip export (jszip), and hand-rolled SMF Type 1 MIDI (.mid) writer.
 * @publicAPI encodeAudioBufferToWav, exportStemsToZip, exportProjectToMidi
 */

import JSZip from 'jszip';
import { getBeatsPerBar, getPatternLengthBeats } from '../model/pattern';
import { Project } from '../model/project';

/**
 * Encodes a Web Audio AudioBuffer as a 16-bit signed linear PCM stereo/mono WAV Blob.
 */
export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([ab], { type: 'audio/wav' });
}

export type RenderWavFn = (
  project: Project,
  options: { scope: 'playlist-loop' | 'pattern'; patternId?: string }
) => Promise<Blob>;

/**
 * Renders every mixer track that has routed channels (or active sends) to its own WAV file
 * and packages all stems into a single `.zip` archive using jszip.
 */
export async function exportStemsToZip(
  project: Project,
  renderMix: RenderWavFn,
  scope: 'playlist-loop' | 'pattern',
  patternId?: string,
  onProgress?: (fraction: number, label: string) => void
): Promise<Blob> {
  const zip = new JSZip();
  const safeProjName = project.name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'minifl';

  // Determine which mixer tracks are actively used
  const activeIndices = new Set<number>();
  for (const ch of project.channels) {
    activeIndices.add(ch.mixerTrackIndex);
  }
  const indices = Array.from(activeIndices).sort((a, b) => a - b);
  if (indices.length === 0) {
    throw new Error('No active mixer tracks to export');
  }

  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    const track = project.mixerTracks[idx];
    const trackLabel = (track?.name ?? `Track_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    onProgress?.(i / indices.length, `Rendering stem ${i + 1}/${indices.length}: ${track?.name ?? idx + 1}`);

    const soloProject: Project = {
      ...project,
      mixerTracks: project.mixerTracks.map((t) => ({
        ...t,
        solo: t.index === idx,
        muted: false,
      })),
    };

    const wavBlob = await renderMix(soloProject, { scope, patternId });
    const wavBytes = await wavBlob.arrayBuffer();
    zip.file(`${safeProjName}_stem_${String(idx + 1).padStart(2, '0')}_${trackLabel}.wav`, wavBytes);
  }

  onProgress?.(0.95, 'Compressing ZIP archive...');
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  onProgress?.(1, 'Complete');
  return zipBlob;
}

// ---------------------------------------------------------------------------
// Standard MIDI File (SMF Type 1) writer — zero external dependencies
// ---------------------------------------------------------------------------

function writeVarLen(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function writeU32(out: number[], value: number): void {
  out.push((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
}

function writeU16(out: number[], value: number): void {
  out.push((value >>> 8) & 0xff, value & 0xff);
}

function buildTrackChunk(events: number[]): number[] {
  const chunk: number[] = [0x4d, 0x54, 0x72, 0x6b]; // "MTrk"
  writeU32(chunk, events.length);
  for (let i = 0; i < events.length; i++) {
    chunk.push(events[i]);
  }
  return chunk;
}

interface MidiEvent {
  tick: number;
  order: number;
  bytes: number[];
}

/**
 * Exports either the active pattern or the full Playlist arrangement as a Standard MIDI File
 * (SMF Type 1, 480 PPQ) with a tempo/time-signature conductor track and one track per channel.
 */
export function exportProjectToMidi(
  project: Project,
  scope: 'playlist-loop' | 'pattern',
  patternId?: string
): Blob {
  const PPQ = 480;
  const tracksData: number[][] = [];

  // Track 0: Tempo + Time Signature meta track
  const conductor: number[] = [];
  const usPerQuarter = Math.round(60_000_000 / Math.max(40, Math.min(240, project.bpm)));
  const activePat =
    project.patterns.find((p) => p.id === (patternId ?? project.activePatternId)) ??
    project.patterns[0];
  const ts = activePat?.timeSignature ?? { numerator: 4, denominator: 4 };
  const denPow = Math.max(0, Math.round(Math.log2(ts.denominator)));

  // Time Signature Meta Event
  conductor.push(0x00, 0xff, 0x58, 0x04, ts.numerator, denPow, 24, 8);
  // Set Tempo Meta Event
  conductor.push(
    0x00,
    0xff,
    0x51,
    0x03,
    (usPerQuarter >>> 16) & 0xff,
    (usPerQuarter >>> 8) & 0xff,
    usPerQuarter & 0xff
  );
  // End of track
  conductor.push(0x00, 0xff, 0x2f, 0x00);
  tracksData.push(buildTrackChunk(conductor));

  // Determine playback range
  let startBeat = 0;
  let endBeat = 16;
  if (scope === 'pattern' && activePat) {
    startBeat = 0;
    endBeat = getPatternLengthBeats(activePat);
  } else if (project.loop.enabled && project.loop.endBeat > project.loop.startBeat) {
    startBeat = project.loop.startBeat;
    endBeat = project.loop.endBeat;
  } else {
    let maxEnd = 8;
    for (const b of project.playlistBlocks) {
      if (b.startBeat + b.durationBeats > maxEnd) maxEnd = b.startBeat + b.durationBeats;
    }
    const bpb = getBeatsPerBar(ts);
    endBeat = Math.ceil(maxEnd / bpb) * bpb;
  }

  // One MIDI track per channel
  project.channels.forEach((ch, chIdx) => {
    const midiCh = ch.type === 'kick' || ch.type === 'snare' || ch.type === 'closedHat' || ch.type === 'openHat' || ch.type === 'clap'
      ? 9 // GM Drum Channel 10
      : chIdx % 9;
    const events: MidiEvent[] = [];

    const addNote = (beatStart: number, durBeats: number, midi: number, vel: number) => {
      const note = Math.max(0, Math.min(127, Math.round(midi)));
      const velocity = Math.max(1, Math.min(127, Math.round(vel)));
      const t0 = Math.max(0, Math.round(beatStart * PPQ));
      const t1 = Math.max(t0 + 12, Math.round((beatStart + durBeats) * PPQ));
      events.push({ tick: t0, order: 1, bytes: [0x90 | midiCh, note, velocity] });
      events.push({ tick: t1, order: 0, bytes: [0x80 | midiCh, note, 0] });
    };

    const collectPattern = (patId: string, originBeat: number, phaseBeats: number, durBeats: number) => {
      const pat = project.patterns.find((p) => p.id === patId);
      if (!pat) return;
      const patLenBeats = getPatternLengthBeats(pat);

      if (ch.mode === 'step') {
        const steps = pat.steps[ch.id];
        if (!steps) return;
        const chSteps = Math.max(16, ch.stepCount);
        const totalSteps = Math.round(durBeats * 4);
        const phaseSteps = Math.round(phaseBeats * 4);
        const patLenSteps = Math.round(patLenBeats * 4);
        for (let s = 0; s < totalSteps; s++) {
          const absStep = phaseSteps + s;
          const cell = steps[(absStep % patLenSteps) % chSteps];
          if (cell && cell.active) {
            addNote(originBeat + s * 0.25, 0.22, ch.params.rootPitch + (cell.pitchOffset ?? 0), cell.velocity);
          }
        }
      } else {
        const notes = pat.notes[ch.id];
        if (!notes) return;
        const firstRep = Math.floor(phaseBeats / patLenBeats);
        const endPhase = phaseBeats + durBeats;
        for (let rep = firstRep; rep * patLenBeats < endPhase; rep++) {
          const repOffset = rep * patLenBeats;
          for (const n of notes) {
            const absBeat = repOffset + n.startBeat;
            if (absBeat < phaseBeats - 0.001 || absBeat >= endPhase - 0.001) continue;
            addNote(originBeat + (absBeat - phaseBeats), n.durationBeats, n.midi, n.velocity);
          }
        }
      }
    };

    if (scope === 'pattern' && activePat) {
      collectPattern(activePat.id, 0, 0, endBeat - startBeat);
    } else {
      for (const block of project.playlistBlocks) {
        if (block.kind !== 'pattern' || !block.patternId || block.muted) continue;
        const blkStart = Math.max(startBeat, block.startBeat);
        const blkEnd = Math.min(endBeat, block.startBeat + block.durationBeats);
        if (blkEnd <= blkStart) continue;
        collectPattern(block.patternId, blkStart - startBeat, blkStart - block.startBeat, blkEnd - blkStart);
      }
    }

    events.sort((a, b) => a.tick - b.tick || a.order - b.order);

    const trackBytes: number[] = [];
    // Track Name Meta Event
    const nameBytes = Array.from(ch.name.slice(0, 64)).map((c) => c.charCodeAt(0) & 0x7f);
    trackBytes.push(0x00, 0xff, 0x03, nameBytes.length, ...nameBytes);

    let lastTick = 0;
    for (const ev of events) {
      const delta = Math.max(0, ev.tick - lastTick);
      trackBytes.push(...writeVarLen(delta), ...ev.bytes);
      lastTick = ev.tick;
    }
    trackBytes.push(0x00, 0xff, 0x2f, 0x00);
    tracksData.push(buildTrackChunk(trackBytes));
  });

  // Header chunk: MThd
  const header: number[] = [0x4d, 0x54, 0x68, 0x64];
  writeU32(header, 6);
  writeU16(header, 1); // Format 1
  writeU16(header, tracksData.length);
  writeU16(header, PPQ);

  let totalLen = header.length;
  for (const t of tracksData) totalLen += t.length;

  const out = new Uint8Array(new ArrayBuffer(totalLen));
  let pos = 0;
  out.set(header, pos);
  pos += header.length;
  for (const t of tracksData) {
    out.set(t, pos);
    pos += t.length;
  }

  return new Blob([out], { type: 'audio/midi' });
}
