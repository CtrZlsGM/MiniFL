/**
 * @file src/ui/TransportBar.tsx
 * @role Top DAW transport bar: Play/Pause/Stop, Record (automation), prominent PAT/SONG mode toggle, BPM + tap tempo, time-sig-aware LCD position readout, loop, metronome, panel toggles, MIDI, Projects, and Export.
 * @publicAPI TransportBar
 */

import React, { useRef, useState } from 'react';
import {
  Circle,
  Download,
  FolderOpen,
  Keyboard,
  LayoutGrid,
  Library,
  Music,
  Pause,
  Play,
  Redo2,
  Repeat,
  Rows3,
  Sliders,
  Square,
  Undo2,
  Usb,
} from 'lucide-react';
import { formatBarsBeatsTicks, TapTempoCalculator } from '../audio/transport';
import { getBeatsPerBar } from '../model/pattern';
import { selectActivePattern } from '../state/selectors';
import { useDawStore } from '../state/store';

export const TransportBar: React.FC = () => {
  const project = useDawStore((s) => s.project);
  const activePattern = useDawStore(selectActivePattern);
  const isPlaying = useDawStore((s) => s.isPlaying);
  const isRecording = useDawStore((s) => s.isRecording);
  const currentBeat = useDawStore((s) => s.currentBeat);
  const panels = useDawStore((s) => s.panels);
  const togglePlay = useDawStore((s) => s.togglePlay);
  const toggleRecord = useDawStore((s) => s.toggleRecord);
  const pause = useDawStore((s) => s.pause);
  const stop = useDawStore((s) => s.stop);
  const setBpm = useDawStore((s) => s.setBpm);
  const setPlaybackMode = useDawStore((s) => s.setPlaybackMode);
  const toggleMetronome = useDawStore((s) => s.toggleMetronome);
  const updateLoop = useDawStore((s) => s.updateLoop);
  const togglePanel = useDawStore((s) => s.togglePanel);
  const setProjectsModalOpen = useDawStore((s) => s.setProjectsModalOpen);
  const setExportModalOpen = useDawStore((s) => s.setExportModalOpen);
  const setMidiPanelOpen = useDawStore((s) => s.setMidiPanelOpen);
  const midiPanelOpen = useDawStore((s) => s.midiPanelOpen);
  const lastSavedAt = useDawStore((s) => s.lastSavedAt);
  const browserOpen = useDawStore((s) => s.browserOpen);
  const toggleBrowser = useDawStore((s) => s.toggleBrowser);
  const typingKeyboardEnabled = useDawStore((s) => s.typingKeyboardEnabled);
  const toggleTypingKeyboard = useDawStore((s) => s.toggleTypingKeyboard);
  const canUndo = useDawStore((s) => s.canUndo);
  const canRedo = useDawStore((s) => s.canRedo);
  const undo = useDawStore((s) => s.undo);
  const redo = useDawStore((s) => s.redo);

  const tapCalc = useRef(new TapTempoCalculator());
  const [tapFlash, setTapFlash] = useState(false);

  const handleTapTempo = () => {
    setTapFlash(true);
    window.setTimeout(() => setTapFlash(false), 110);
    const detected = tapCalc.current.tap();
    if (detected !== null) {
      setBpm(detected);
    }
  };

  const handleBpmDrag = (e: React.PointerEvent<HTMLInputElement>) => {
    if (e.button !== 0 || !e.shiftKey) return;
    e.preventDefault();
    const startY = e.clientY;
    const startBpm = project.bpm;
    const onMove = (ev: PointerEvent) => {
      setBpm(startBpm + Math.round((startY - ev.clientY) / 3));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const ts = activePattern?.timeSignature ?? { numerator: 4, denominator: 4 };
  const beatsPerBar = getBeatsPerBar(ts);
  const posText = formatBarsBeatsTicks(currentBeat, beatsPerBar);
  const armedCount = project.armedTargets?.length ?? 0;

  return (
    <header className="flex items-center justify-between gap-3 px-3 h-12 bg-[#16161a] border-b border-[#2a2a32] shrink-0 overflow-x-auto">
      {/* Zone 1: Brand + Project */}
      <div className="flex items-center gap-3 shrink-0">
        <span className="text-sm font-bold tracking-tight text-[#e0913a] whitespace-nowrap shrink-0">
          MiniFL
        </span>
        <button
          type="button"
          onClick={() => setProjectsModalOpen(true)}
          className="flex items-center gap-1.5 px-2 py-1 text-xs text-[#c7cad6] hover:text-white bg-[#202026] hover:bg-[#2a2a33] border border-[#2a2a32] rounded-[4px] whitespace-nowrap shrink-0 transition-colors"
          title="Open or save projects (Ctrl+O)"
        >
          <FolderOpen className="w-3.5 h-3.5 text-[#8b8d9c]" />
          <span className="max-w-[120px] truncate">{project.name}</span>
        </button>

        <div className="hidden sm:flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            title="Undo (Ctrl+Z)"
            className="flex items-center justify-center w-6 h-6 rounded-[3px] bg-[#202026] border border-[#2a2a32] text-[#a5a8b8] hover:text-white disabled:opacity-35 transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={redo}
            title="Redo (Ctrl+Shift+Z)"
            className="flex items-center justify-center w-6 h-6 rounded-[3px] bg-[#202026] border border-[#2a2a32] text-[#a5a8b8] hover:text-white disabled:opacity-35 transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Zone 2: PAT/SONG Mode + Transport + Record + BPM + LCD */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          className="flex items-center bg-[#121216] border border-[#32323d] rounded-[4px] p-0.5 shrink-0"
          role="group"
          aria-label="Playback mode"
        >
          <button
            type="button"
            onClick={() => setPlaybackMode('pattern')}
            className={`px-2.5 py-0.5 text-[10px] font-bold tracking-wide rounded-[3px] whitespace-nowrap transition-colors ${
              project.playbackMode === 'pattern'
                ? 'bg-[#e0913a] text-[#141417] shadow-sm'
                : 'text-[#8b8d9c] hover:text-[#e6e6ec]'
            }`}
            title="Loop active pattern (PAT mode)"
          >
            PAT
          </button>
          <button
            type="button"
            onClick={() => setPlaybackMode('song')}
            className={`px-2.5 py-0.5 text-[10px] font-bold tracking-wide rounded-[3px] whitespace-nowrap transition-colors ${
              project.playbackMode === 'song'
                ? 'bg-[#9ece6a] text-[#141417] shadow-sm'
                : 'text-[#8b8d9c] hover:text-[#e6e6ec]'
            }`}
            title="Play Playlist arrangement (SONG mode)"
          >
            SONG
          </button>
        </div>

        {/* Play / Pause / Stop / Record */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void togglePlay()}
            aria-label={isPlaying ? 'Pause' : `Play ${project.playbackMode}`}
            title={`Play / Pause ${project.playbackMode.toUpperCase()} (Space)`}
            className={`flex items-center justify-center w-8 h-7 rounded-[4px] border transition-colors shrink-0 ${
              isPlaying
                ? 'bg-[#9ece6a] border-[#9ece6a] text-[#141417]'
                : 'bg-[#25252d] border-[#33333e] text-[#e6e6ec] hover:bg-[#31313c]'
            }`}
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => pause()}
            aria-label="Pause playback"
            title="Pause"
            className="flex items-center justify-center w-7 h-7 rounded-[4px] bg-[#25252d] border border-[#33333e] text-[#c7cad6] hover:text-white hover:bg-[#31313c] transition-colors shrink-0"
          >
            <Pause className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => stop()}
            aria-label="Stop"
            title="Stop & return to start"
            className="flex items-center justify-center w-7 h-7 rounded-[4px] bg-[#25252d] border border-[#33333e] text-[#c7cad6] hover:text-white hover:bg-[#31313c] transition-colors shrink-0"
          >
            <Square className="w-3 h-3 fill-current" />
          </button>
          <button
            type="button"
            onClick={toggleRecord}
            aria-label="Record automation"
            title={
              armedCount > 0
                ? `Record automation (${armedCount} param${armedCount > 1 ? 's' : ''} armed)`
                : 'Record automation (right-click a knob to arm)'
            }
            className={`relative flex items-center justify-center w-7 h-7 rounded-[4px] border transition-colors shrink-0 ${
              isRecording
                ? 'bg-[#ff3b4a]/25 border-[#ff3b4a] text-[#ff4f5e] animate-pulse'
                : 'bg-[#25252d] border-[#33333e] text-[#f7768e]/80 hover:text-[#ff4f5e] hover:bg-[#31313c]'
            }`}
          >
            <Circle className="w-3 h-3 fill-current" />
            {armedCount > 0 && (
              <span className="absolute -top-1 -right-1 px-1 rounded-full bg-[#ff4f5e] text-[8px] font-bold text-white leading-tight">
                {armedCount}
              </span>
            )}
          </button>
        </div>

        {/* BPM + Tap Tempo */}
        <div className="flex items-center gap-1 bg-[#111115] border border-[#2a2a32] rounded-[4px] px-2 h-7 shrink-0">
          <input
            type="number"
            min={40}
            max={240}
            value={project.bpm}
            onPointerDown={handleBpmDrag}
            onChange={(e) => setBpm(Number(e.target.value) || 120)}
            aria-label="Tempo BPM"
            className="w-11 bg-transparent text-[#e0913a] font-mono text-sm font-semibold tabular-nums focus:outline-none text-right"
          />
          <span className="text-[9px] text-[#757888] font-mono">BPM</span>
          <button
            type="button"
            onClick={handleTapTempo}
            className={`ml-1 px-1.5 py-0.5 text-[9px] font-semibold rounded-[3px] border transition-colors whitespace-nowrap ${
              tapFlash
                ? 'bg-[#e0913a] border-[#e0913a] text-[#141417]'
                : 'bg-[#202026] border-[#33333e] text-[#a5a8b8] hover:text-white'
            }`}
            title="Tap repeatedly to set tempo"
          >
            TAP
          </button>
        </div>

        {/* LCD Position Readout + Time Sig */}
        <div
          className="flex items-center gap-1.5 px-2.5 h-7 bg-[#111115] border border-[#2a2a32] rounded-[4px] font-mono text-xs font-semibold tabular-nums text-[#9ece6a] shrink-0"
          title={`Position (${project.playbackMode.toUpperCase()} mode · ${ts.numerator}/${ts.denominator})`}
        >
          <span>{posText}</span>
          <span className="text-[9px] text-[#757888] border-l border-[#2a2a32] pl-1.5">
            {ts.numerator}/{ts.denominator}
          </span>
        </div>

        {/* Loop + Metronome */}
        <button
          type="button"
          onClick={() => updateLoop({ enabled: !project.loop.enabled })}
          className={`flex items-center gap-1 px-2 h-7 rounded-[4px] border text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 ${
            project.loop.enabled
              ? 'bg-[#e0913a]/15 border-[#e0913a]/60 text-[#e0913a]'
              : 'bg-[#202026] border-[#2a2a32] text-[#8b8d9c] hover:text-[#e6e6ec]'
          }`}
          title="Toggle playlist loop region"
        >
          <Repeat className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Loop</span>
        </button>

        <button
          type="button"
          onClick={toggleMetronome}
          className={`flex items-center gap-1 px-2 h-7 rounded-[4px] border text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 ${
            project.metronomeEnabled
              ? 'bg-[#9ece6a]/15 border-[#9ece6a]/60 text-[#9ece6a]'
              : 'bg-[#202026] border-[#2a2a32] text-[#8b8d9c] hover:text-[#e6e6ec]'
          }`}
          title="Toggle metronome click"
        >
          <Music className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Click</span>
        </button>
      </div>

      {/* Zone 3: Panel Toggles + MIDI + Export */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="flex items-center bg-[#202026] border border-[#2a2a32] rounded-[4px] p-0.5 shrink-0">
          <button
            type="button"
            onClick={toggleBrowser}
            title="Packs Browser (F8)"
            className={`flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-medium whitespace-nowrap transition-colors ${
              browserOpen ? 'bg-[#33333f] text-[#e0913a]' : 'text-[#757888] hover:text-[#c7cad6]'
            }`}
          >
            <Library className="w-3 h-3" />
            <span className="hidden xl:inline">Packs</span>
          </button>
          <button
            type="button"
            onClick={() => togglePanel('playlist')}
            title="Playlist (F5)"
            className={`flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-medium whitespace-nowrap transition-colors ${
              panels.playlist ? 'bg-[#33333f] text-[#e6e6ec]' : 'text-[#757888] hover:text-[#c7cad6]'
            }`}
          >
            <Rows3 className="w-3 h-3" />
            <span className="hidden xl:inline">Playlist</span>
          </button>
          <button
            type="button"
            onClick={() => togglePanel('channelRack')}
            title="Channel Rack (F6)"
            className={`flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-medium whitespace-nowrap transition-colors ${
              panels.channelRack ? 'bg-[#33333f] text-[#e6e6ec]' : 'text-[#757888] hover:text-[#c7cad6]'
            }`}
          >
            <LayoutGrid className="w-3 h-3" />
            <span className="hidden xl:inline">Rack</span>
          </button>
          <button
            type="button"
            onClick={() => togglePanel('pianoRoll')}
            title="Piano Roll (F7)"
            className={`flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-medium whitespace-nowrap transition-colors ${
              panels.pianoRoll ? 'bg-[#33333f] text-[#e6e6ec]' : 'text-[#757888] hover:text-[#c7cad6]'
            }`}
          >
            <Music className="w-3 h-3" />
            <span className="hidden xl:inline">Piano</span>
          </button>
          <button
            type="button"
            onClick={() => togglePanel('mixer')}
            title="Mixer (F9)"
            className={`flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-medium whitespace-nowrap transition-colors ${
              panels.mixer ? 'bg-[#33333f] text-[#e6e6ec]' : 'text-[#757888] hover:text-[#c7cad6]'
            }`}
          >
            <Sliders className="w-3 h-3" />
            <span className="hidden xl:inline">Mixer</span>
          </button>
        </div>

        <button
          type="button"
          onClick={toggleTypingKeyboard}
          className={`flex items-center justify-center w-7 h-7 rounded-[4px] border transition-colors shrink-0 ${
            typingKeyboardEnabled
              ? 'bg-[#e0913a]/20 border-[#e0913a]/60 text-[#e0913a]'
              : 'bg-[#202026] border-[#2a2a32] text-[#757888] hover:text-white'
          }`}
          title="Typing keyboard to piano (Z–M, Q–I, [ / ] octave)"
        >
          <Keyboard className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setMidiPanelOpen(!midiPanelOpen)}
          className={`flex items-center gap-1 px-2 h-7 rounded-[4px] border text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 ${
            midiPanelOpen
              ? 'bg-[#7aa2f7]/20 border-[#7aa2f7]/60 text-[#7aa2f7]'
              : 'bg-[#202026] border-[#2a2a32] text-[#a5a8b8] hover:text-white'
          }`}
          title="MIDI Input Devices"
        >
          <Usb className="w-3.5 h-3.5" />
          <span className="hidden md:inline">MIDI</span>
        </button>

        <button
          type="button"
          onClick={() => setExportModalOpen(true)}
          className="flex items-center gap-1.5 px-2.5 h-7 rounded-[4px] bg-[#e0913a] hover:bg-[#ec9f4b] text-[#141417] text-[11px] font-semibold whitespace-nowrap transition-colors shrink-0"
          title={
            lastSavedAt
              ? `Export WAV / Stems / MIDI (Last saved ${new Date(lastSavedAt).toLocaleTimeString()})`
              : 'Export WAV / Stems / MIDI'
          }
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
