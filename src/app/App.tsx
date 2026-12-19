/**
 * @file src/app/App.tsx
 * @role Root DAW shell with resizable split-pane layout for Channel Rack, Playlist, Piano Roll, and Mixer, keyboard shortcuts, AudioContext gesture unlock, and modals.
 * @publicAPI App
 */

import React, { useEffect, useState } from 'react';
import { audioEngine } from '../audio/engine';
import { initDawRuntime, useDawStore } from '../state/store';
import { BrowserPanel } from '../ui/BrowserPanel';
import { ChannelRack } from '../ui/ChannelRack';
import { ChannelSettingsPopover } from '../ui/ChannelSettingsPopover';
import { ExportModal } from '../ui/ExportModal';
import { MidiPanel } from '../ui/MidiPanel';
import { MixerPanel } from '../ui/MixerPanel';
import { Panel } from '../ui/Panel';
import { PianoRoll } from '../ui/PianoRoll';
import { Playlist } from '../ui/Playlist';
import { ProjectsModal } from '../ui/ProjectsModal';
import { TransportBar } from '../ui/TransportBar';
import { installKeyboardShortcuts } from './shortcuts';

export function App(): React.ReactElement {
  const panels = useDawStore((s) => s.panels);
  const activePanel = useDawStore((s) => s.activePanel);
  const togglePanel = useDawStore((s) => s.togglePanel);
  const focusPanel = useDawStore((s) => s.focusPanel);
  const toastMessage = useDawStore((s) => s.toastMessage);

  // Resizable split ratios (percentages)
  const [topHeightPct, setTopHeightPct] = useState(50);
  const [topSplitPct, setTopSplitPct] = useState(48);
  const [bottomSplitPct, setBottomSplitPct] = useState(50);

  useEffect(() => {
    const cleanupRuntime = initDawRuntime();
    const cleanupKeys = installKeyboardShortcuts();

    // Resume/create AudioContext on first user gesture per browser autoplay policy
    const unlockAudio = () => {
      void audioEngine.ensureContext();
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    return () => {
      cleanupRuntime();
      cleanupKeys();
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  const startResize = (
    e: React.PointerEvent<HTMLDivElement>,
    axis: 'x' | 'y',
    onDelta: (pct: number) => void,
    initialPct: number
  ) => {
    e.preventDefault();
    const parent = e.currentTarget.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const startPos = axis === 'x' ? e.clientX : e.clientY;
    const total = axis === 'x' ? rect.width : rect.height;

    const onMove = (ev: PointerEvent) => {
      const curr = axis === 'x' ? ev.clientX : ev.clientY;
      const deltaPct = ((curr - startPos) / Math.max(1, total)) * 100;
      onDelta(Math.max(22, Math.min(78, initialPct + deltaPct)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const hasTop = panels.channelRack || panels.playlist;
  const hasBottom = panels.pianoRoll || panels.mixer;
  const bothRows = hasTop && hasBottom;

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#1b1b1f] text-[#e6e6ec]">
      <TransportBar />

      {/* Main Dockable / Resizable Workspace with Left Sound Packs Browser */}
      <div className="flex-1 min-h-0 flex p-1.5 gap-1.5 overflow-hidden">
        <BrowserPanel />
        <main className="flex-1 min-h-0 min-w-0 flex flex-col gap-0 overflow-hidden">
        {!hasTop && !hasBottom && (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-sm text-[#8b8d9c]">
            <span>All studio panels are hidden.</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => focusPanel('channelRack')}
                className="px-3 py-1.5 rounded bg-[#25252d] hover:bg-[#32323d] border border-[#3a3a46] text-xs text-[#e6e6ec]"
              >
                Show Channel Rack (F6)
              </button>
              <button
                type="button"
                onClick={() => focusPanel('playlist')}
                className="px-3 py-1.5 rounded bg-[#25252d] hover:bg-[#32323d] border border-[#3a3a46] text-xs text-[#e6e6ec]"
              >
                Show Playlist (F5)
              </button>
              <button
                type="button"
                onClick={() => focusPanel('pianoRoll')}
                className="px-3 py-1.5 rounded bg-[#25252d] hover:bg-[#32323d] border border-[#3a3a46] text-xs text-[#e6e6ec]"
              >
                Show Piano Roll (F7)
              </button>
              <button
                type="button"
                onClick={() => focusPanel('mixer')}
                className="px-3 py-1.5 rounded bg-[#25252d] hover:bg-[#32323d] border border-[#3a3a46] text-xs text-[#e6e6ec]"
              >
                Show Mixer (F9)
              </button>
            </div>
          </div>
        )}

        {/* Top Row: Channel Rack + Playlist */}
        {hasTop && (
          <div
            className="flex min-h-0 min-w-0 overflow-hidden"
            style={{ height: bothRows ? `${topHeightPct}%` : '100%' }}
          >
            {panels.channelRack && (
              <div
                className="min-w-0 min-h-0 flex flex-col"
                style={{ width: panels.playlist ? `${topSplitPct}%` : '100%' }}
              >
                <Panel
                  title="Channel Rack"
                  shortcut="F6"
                  active={activePanel === 'channelRack'}
                  onFocus={() => focusPanel('channelRack')}
                  onClose={() => togglePanel('channelRack')}
                  className="flex-1"
                >
                  <ChannelRack />
                </Panel>
              </div>
            )}

            {panels.channelRack && panels.playlist && (
              <div
                role="separator"
                aria-orientation="vertical"
                onPointerDown={(e) => startResize(e, 'x', setTopSplitPct, topSplitPct)}
                className="w-1.5 shrink-0 cursor-col-resize hover:bg-[#e0913a]/40 transition-colors rounded-sm"
              />
            )}

            {panels.playlist && (
              <div
                className="min-w-0 min-h-0 flex flex-col"
                style={{ width: panels.channelRack ? `${100 - topSplitPct}%` : '100%' }}
              >
                <Panel
                  title="Playlist"
                  shortcut="F5"
                  active={activePanel === 'playlist'}
                  onFocus={() => focusPanel('playlist')}
                  onClose={() => togglePanel('playlist')}
                  className="flex-1"
                >
                  <Playlist />
                </Panel>
              </div>
            )}
          </div>
        )}

        {/* Horizontal row splitter */}
        {bothRows && (
          <div
            role="separator"
            aria-orientation="horizontal"
            onPointerDown={(e) => startResize(e, 'y', setTopHeightPct, topHeightPct)}
            className="h-1.5 shrink-0 cursor-row-resize hover:bg-[#e0913a]/40 transition-colors rounded-sm"
          />
        )}

        {/* Bottom Row: Piano Roll + Mixer */}
        {hasBottom && (
          <div
            className="flex min-h-0 min-w-0 overflow-hidden"
            style={{ height: bothRows ? `${100 - topHeightPct}%` : '100%' }}
          >
            {panels.pianoRoll && (
              <div
                className="min-w-0 min-h-0 flex flex-col"
                style={{ width: panels.mixer ? `${bottomSplitPct}%` : '100%' }}
              >
                <Panel
                  title="Piano Roll"
                  shortcut="F7"
                  active={activePanel === 'pianoRoll'}
                  onFocus={() => focusPanel('pianoRoll')}
                  onClose={() => togglePanel('pianoRoll')}
                  className="flex-1"
                >
                  <PianoRoll />
                </Panel>
              </div>
            )}

            {panels.pianoRoll && panels.mixer && (
              <div
                role="separator"
                aria-orientation="vertical"
                onPointerDown={(e) => startResize(e, 'x', setBottomSplitPct, bottomSplitPct)}
                className="w-1.5 shrink-0 cursor-col-resize hover:bg-[#e0913a]/40 transition-colors rounded-sm"
              />
            )}

            {panels.mixer && (
              <div
                className="min-w-0 min-h-0 flex flex-col"
                style={{ width: panels.pianoRoll ? `${100 - bottomSplitPct}%` : '100%' }}
              >
                <Panel
                  title="Mixer"
                  shortcut="F9"
                  active={activePanel === 'mixer'}
                  onFocus={() => focusPanel('mixer')}
                  onClose={() => togglePanel('mixer')}
                  className="flex-1"
                >
                  <MixerPanel />
                </Panel>
              </div>
            )}
          </div>
        )}
      </main>
      </div>

      {/* Modals & Popovers */}
      <ChannelSettingsPopover />
      <ProjectsModal />
      <ExportModal />
      <MidiPanel />

      {/* Transient Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-[5px] bg-[#25252d] border border-[#e0913a]/70 text-xs font-medium text-[#e6e6ec] shadow-2xl"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default App;
