/**
 * @file src/ui/ExportModal.tsx
 * @role Export dialog supporting OfflineAudioContext WAV mix/pattern render, per-track Stems ZIP, SMF Type 1 MIDI (.mid), and .minifl project file export.
 * @publicAPI ExportModal
 */

import React, { useState } from 'react';
import { Archive, Download, FileJson, Music, X } from 'lucide-react';
import { audioEngine } from '../audio/engine';
import { exportProjectFile } from '../model/persistence';
import { getBeatsPerBar } from '../model/pattern';
import { useDawStore } from '../state/store';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const ExportModal: React.FC = () => {
  const open = useDawStore((s) => s.exportModalOpen);
  const setOpen = useDawStore((s) => s.setExportModalOpen);
  const project = useDawStore((s) => s.project);
  const setToast = useDawStore((s) => s.setToast);

  const [scope, setScope] = useState<'playlist-loop' | 'pattern'>('playlist-loop');
  const [patternId, setPatternId] = useState<string>(project.activePatternId);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');

  if (!open) return null;

  const getFileBase = () => {
    const safeBase = project.name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'minifl';
    const patName =
      project.patterns
        .find((p) => p.id === patternId)
        ?.name.replace(/[^a-zA-Z0-9_-]/g, '_')
        .toLowerCase() ?? 'pattern';
    return scope === 'pattern' ? `${safeBase}_${patName}` : safeBase;
  };

  const handleExportWav = async () => {
    setRendering(true);
    setProgress(0.05);
    setStatusLabel('Preparing offline render...');
    try {
      const wavBlob = await audioEngine.renderToWav(
        project,
        { scope, patternId },
        (frac, label) => {
          setProgress(frac);
          setStatusLabel(label);
        }
      );
      const filename = scope === 'pattern' ? `${getFileBase()}.wav` : `${getFileBase()}_mix.wav`;
      triggerDownload(wavBlob, filename);
      setToast(`Exported ${filename}`);
      setOpen(false);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'WAV export failed');
    } finally {
      setRendering(false);
    }
  };

  const handleExportStems = async () => {
    setRendering(true);
    setProgress(0.05);
    setStatusLabel('Preparing stem render...');
    try {
      const zipBlob = await audioEngine.renderStemsZip(
        project,
        { scope, patternId },
        (frac, label) => {
          setProgress(frac);
          setStatusLabel(label);
        }
      );
      const filename = `${getFileBase()}_stems.zip`;
      triggerDownload(zipBlob, filename);
      setToast(`Exported ${filename}`);
      setOpen(false);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Stems ZIP export failed');
    } finally {
      setRendering(false);
    }
  };

  const handleExportMidi = () => {
    try {
      const midiBlob = audioEngine.exportMidi(project, { scope, patternId });
      const filename = `${getFileBase()}.mid`;
      triggerDownload(midiBlob, filename);
      setToast(`Exported ${filename}`);
      setOpen(false);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'MIDI export failed');
    }
  };

  const handleExportProject = async () => {
    try {
      await exportProjectFile(project);
      setToast('Exported .minifl project');
      setOpen(false);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Project export failed');
    }
  };

  const activePattern = project.patterns.find((p) => p.id === patternId) ?? project.patterns[0];
  const activeTimeSig = activePattern?.timeSignature ?? { numerator: 4, denominator: 4 };
  const activeBeatsPerBar = getBeatsPerBar(activeTimeSig);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => !rendering && setOpen(false)}
    >
      <div
        className="w-full max-w-[460px] bg-[#202026] border border-[#3b3b47] rounded-[6px] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 bg-[#25252d] border-b border-[#2a2a32]">
          <span className="text-sm font-semibold text-[#e6e6ec]">Export Audio, Stems & MIDI</span>
          <button
            type="button"
            disabled={rendering}
            onClick={() => setOpen(false)}
            className="p-1 rounded text-[#8b8d9c] hover:text-white hover:bg-[#32323e] disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          <div className="space-y-2">
            <label className="flex items-center gap-2.5 p-2.5 rounded border border-[#2a2a32] bg-[#19191e] cursor-pointer hover:border-[#454555]">
              <input
                type="radio"
                name="export-scope"
                checked={scope === 'playlist-loop'}
                disabled={rendering}
                onChange={() => setScope('playlist-loop')}
              />
              <div>
                <div className="font-medium text-[#e6e6ec]">Playlist Arrangement / Loop Region</div>
                <div className="text-[11px] text-[#757888]">
                  {project.loop.enabled
                    ? `Bars ${Math.floor(project.loop.startBeat / 4) + 1}–${Math.ceil(project.loop.endBeat / 4)} (${project.bpm} BPM)`
                    : `Full arrangement (${project.bpm} BPM)`}
                </div>
              </div>
            </label>

            <label className="flex items-center gap-2.5 p-2.5 rounded border border-[#2a2a32] bg-[#19191e] cursor-pointer hover:border-[#454555]">
              <input
                type="radio"
                name="export-scope"
                checked={scope === 'pattern'}
                disabled={rendering}
                onChange={() => setScope('pattern')}
              />
              <div className="flex-1 min-w-0">
                <div className="font-medium text-[#e6e6ec]">Single Pattern</div>
                <div className="text-[11px] text-[#757888]">
                  Render selected pattern ({activeTimeSig.numerator}/{activeTimeSig.denominator},{' '}
                  {activeBeatsPerBar} beats/bar) with FX tail
                </div>
              </div>
            </label>
          </div>

          {scope === 'pattern' && (
            <label className="flex flex-col gap-1 text-[#a5a8b8]">
              <span>Pattern to Export</span>
              <select
                value={patternId}
                disabled={rendering}
                onChange={(e) => setPatternId(e.target.value)}
                className="bg-[#16161b] border border-[#2a2a32] rounded px-2.5 py-1.5 text-xs text-[#e6e6ec]"
              >
                {project.patterns.map((p) => {
                  const ts = p.timeSignature ?? { numerator: 4, denominator: 4 };
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.lengthBars} bars · {ts.numerator}/{ts.denominator})
                    </option>
                  );
                })}
              </select>
            </label>
          )}

          {/* Export Format Grid */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={rendering}
              onClick={() => void handleExportWav()}
              className="flex flex-col items-start gap-1 p-2.5 rounded border border-[#e0913a]/60 bg-[#e0913a]/15 hover:bg-[#e0913a]/25 text-left transition-colors disabled:opacity-50"
            >
              <div className="flex items-center gap-1.5 font-semibold text-[#e0913a]">
                <Download className="w-3.5 h-3.5" />
                <span>Mix WAV</span>
              </div>
              <span className="text-[10px] text-[#c7cad6]">44.1 kHz · 16-bit Stereo</span>
            </button>

            <button
              type="button"
              disabled={rendering}
              onClick={() => void handleExportStems()}
              className="flex flex-col items-start gap-1 p-2.5 rounded border border-[#7aa2f7]/50 bg-[#7aa2f7]/10 hover:bg-[#7aa2f7]/20 text-left transition-colors disabled:opacity-50"
            >
              <div className="flex items-center gap-1.5 font-semibold text-[#7aa2f7]">
                <Archive className="w-3.5 h-3.5" />
                <span>Stems (.zip)</span>
              </div>
              <span className="text-[10px] text-[#c7cad6]">One WAV per active track</span>
            </button>

            <button
              type="button"
              disabled={rendering}
              onClick={handleExportMidi}
              className="flex flex-col items-start gap-1 p-2.5 rounded border border-[#9ece6a]/50 bg-[#9ece6a]/10 hover:bg-[#9ece6a]/20 text-left transition-colors disabled:opacity-50"
            >
              <div className="flex items-center gap-1.5 font-semibold text-[#9ece6a]">
                <Music className="w-3.5 h-3.5" />
                <span>MIDI (.mid)</span>
              </div>
              <span className="text-[10px] text-[#c7cad6]">SMF Type 1 · 1 track/ch</span>
            </button>

            <button
              type="button"
              disabled={rendering}
              onClick={() => void handleExportProject()}
              className="flex flex-col items-start gap-1 p-2.5 rounded border border-[#3a3a46] bg-[#19191e] hover:bg-[#25252e] text-left transition-colors disabled:opacity-50"
            >
              <div className="flex items-center gap-1.5 font-semibold text-[#e6e6ec]">
                <FileJson className="w-3.5 h-3.5" />
                <span>Project (.minifl)</span>
              </div>
              <span className="text-[10px] text-[#8b8d9c]">Full state & automation</span>
            </button>
          </div>

          {rendering && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#c7cad6]">
                <span>{statusLabel}</span>
                <span className="font-mono tabular-nums">{Math.round(progress * 100)}%</span>
              </div>
              <div className="w-full h-2 bg-[#141418] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#e0913a] transition-all duration-150"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end pt-2 border-t border-[#2a2a32]">
            <button
              type="button"
              disabled={rendering}
              onClick={() => setOpen(false)}
              className="px-3 py-1.5 rounded bg-[#2a2a34] hover:bg-[#363642] text-xs text-[#e6e6ec] disabled:opacity-40"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
