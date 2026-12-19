/**
 * @file src/ui/Playlist.tsx
 * @role Arrangement Playlist timeline with Automation Clip envelope blocks, marquee multi-select, copy/paste/duplicate/mute/solo context menu, audio clip drop, loop region, time-sig ruler, zoom, and draggable green playhead.
 * @publicAPI Playlist
 */

import React, { useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { getBeatsPerBar, getPatternLengthBeats } from '../model/pattern';
import { PlaylistBlock } from '../model/playlist';
import { selectActivePattern } from '../state/selectors';
import { useDawStore } from '../state/store';
import { AutomationLane } from './AutomationLane';
import { ContextMenu, ContextMenuItem } from './ContextMenu';

const TRACK_HEIGHT = 50;
const HEADER_WIDTH = 112;
const TOTAL_BARS = 24;

export const Playlist: React.FC = () => {
  const project = useDawStore((s) => s.project);
  const activePattern = useDawStore(selectActivePattern);
  const playlistZoom = useDawStore((s) => s.playlistZoom);
  const setPlaylistZoom = useDawStore((s) => s.setPlaylistZoom);
  const currentBeat = useDawStore((s) => s.currentBeat);
  const selectedBlockIds = useDawStore((s) => s.selectedBlockIds);
  const setSelectedBlockIds = useDawStore((s) => s.setSelectedBlockIds);

  const selectPattern = useDawStore((s) => s.selectPattern);
  const addPlaylistBlock = useDawStore((s) => s.addPlaylistBlock);
  const updatePlaylistBlock = useDawStore((s) => s.updatePlaylistBlock);
  const deletePlaylistBlock = useDawStore((s) => s.deletePlaylistBlock);
  const duplicatePlaylistBlock = useDawStore((s) => s.duplicatePlaylistBlock);
  const moveSelectedBlocks = useDawStore((s) => s.moveSelectedBlocks);
  const deleteSelectedBlocks = useDawStore((s) => s.deleteSelectedBlocks);
  const copySelectedBlocks = useDawStore((s) => s.copySelectedBlocks);
  const pasteBlocksAtPlayhead = useDawStore((s) => s.pasteBlocksAtPlayhead);
  const duplicateSelectedBlocks = useDawStore((s) => s.duplicateSelectedBlocks);
  const togglePlaylistTrackMute = useDawStore((s) => s.togglePlaylistTrackMute);
  const togglePlaylistTrackSolo = useDawStore((s) => s.togglePlaylistTrackSolo);
  const renamePlaylistTrack = useDawStore((s) => s.renamePlaylistTrack);
  const updateLoop = useDawStore((s) => s.updateLoop);
  const seek = useDawStore((s) => s.seek);
  const setPlaybackMode = useDawStore((s) => s.setPlaybackMode);
  const focusPanel = useDawStore((s) => s.focusPanel);

  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [snapBeats, setSnapBeats] = useState<number>(1);
  const [blockMenu, setBlockMenu] = useState<{ x: number; y: number; block: PlaylistBlock } | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const tracksContainerRef = useRef<HTMLDivElement | null>(null);

  const beatsPerBar = getBeatsPerBar(activePattern?.timeSignature);
  const totalBeats = TOTAL_BARS * beatsPerBar;
  const timelineWidth = totalBeats * playlistZoom;
  const selectedSet = useMemo(() => new Set(selectedBlockIds), [selectedBlockIds]);

  const snap = (beat: number) => Math.max(0, Math.round(beat / snapBeats) * snapBeats);

  const handleDropOnGrid = (e: React.DragEvent<HTMLDivElement>, trackIndex: number) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const beat = snap((e.clientX - rect.left) / playlistZoom);

    const patternId = e.dataTransfer.getData('application/x-minifl-pattern');
    if (patternId) {
      const pat = project.patterns.find((p) => p.id === patternId);
      if (pat) {
        addPlaylistBlock({
          trackIndex,
          kind: 'pattern',
          patternId: pat.id,
          label: pat.name,
          color: pat.color,
          startBeat: beat,
          durationBeats: getPatternLengthBeats(pat),
        });
      }
      return;
    }

    const packRaw = e.dataTransfer.getData('application/x-minifl-pack-item');
    if (packRaw) {
      try {
        const item = JSON.parse(packRaw);
        if (item.kind === 'sample') {
          void import('../audio/soundPacks').then(async ({ getPackSampleBase64 }) => {
            const { base64, duration, fileName } = await getPackSampleBase64(item);
            const beats = Math.max(1, Math.ceil((duration * project.bpm) / 60));
            addPlaylistBlock({
              trackIndex,
              kind: 'audio',
              audioClipName: fileName,
              audioDataBase64: base64,
              label: item.name,
              color: item.color ?? '#7dcfff',
              startBeat: beat,
              durationBeats: beats,
            });
          });
        }
      } catch {
        // ignore invalid payload
      }
      return;
    }

    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('audio/') || /\.(wav|mp3|ogg|flac|m4a)$/i.test(file.name))) {
      void file.arrayBuffer().then((ab) => {
        const bytes = new Uint8Array(ab);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        addPlaylistBlock({
          trackIndex,
          kind: 'audio',
          audioClipName: file.name,
          audioDataBase64: btoa(binary),
          label: file.name.replace(/\.[^.]+$/, ''),
          color: '#7dcfff',
          startBeat: beat,
          durationBeats: beatsPerBar * 2,
        });
      });
    }
  };

  const handleGridMouseDown = (e: React.MouseEvent<HTMLDivElement>, trackIndex: number) => {
    focusPanel('playlist');
    if (e.button !== 0 || e.target !== e.currentTarget) return;

    if (e.shiftKey && tracksContainerRef.current) {
      e.preventDefault();
      const cRect = tracksContainerRef.current.getBoundingClientRect();
      const startX = e.clientX - cRect.left - HEADER_WIDTH;
      const startY = e.clientY - cRect.top;
      setMarquee({ x1: startX, y1: startY, x2: startX, y2: startY });

      const onMove = (ev: MouseEvent) => {
        const cx = Math.max(0, Math.min(timelineWidth, ev.clientX - cRect.left - HEADER_WIDTH));
        const cy = Math.max(0, Math.min(project.playlistTracks.length * TRACK_HEIGHT, ev.clientY - cRect.top));
        setMarquee({ x1: startX, y1: startY, x2: cx, y2: cy });
      };
      const onUp = (ev: MouseEvent) => {
        const cx = Math.max(0, Math.min(timelineWidth, ev.clientX - cRect.left - HEADER_WIDTH));
        const cy = Math.max(0, Math.min(project.playlistTracks.length * TRACK_HEIGHT, ev.clientY - cRect.top));
        const minX = Math.min(startX, cx);
        const maxX = Math.max(startX, cx);
        const minY = Math.min(startY, cy);
        const maxY = Math.max(startY, cy);
        const hits: string[] = [];
        for (const b of project.playlistBlocks) {
          const bL = b.startBeat * playlistZoom;
          const bR = bL + b.durationBeats * playlistZoom;
          const bT = b.trackIndex * TRACK_HEIGHT;
          const bB = bT + TRACK_HEIGHT;
          if (bR >= minX && bL <= maxX && bB >= minY && bT <= maxY) {
            hits.push(b.id);
          }
        }
        setSelectedBlockIds(hits);
        setMarquee(null);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const beat = snap((e.clientX - rect.left) / playlistZoom);
    if (!activePattern) return;
    addPlaylistBlock({
      trackIndex,
      kind: 'pattern',
      patternId: activePattern.id,
      label: activePattern.name,
      color: activePattern.color,
      startBeat: beat,
      durationBeats: getPatternLengthBeats(activePattern),
    });
  };

  const handleBlockMouseDown = (
    e: React.MouseEvent<HTMLDivElement>,
    block: PlaylistBlock,
    mode: 'move' | 'resize'
  ) => {
    focusPanel('playlist');
    e.stopPropagation();
    if (e.button === 2) {
      e.preventDefault();
      if (!selectedSet.has(block.id)) setSelectedBlockIds([block.id]);
      setBlockMenu({ x: e.clientX, y: e.clientY, block });
      return;
    }
    if (e.button !== 0) return;

    const isMultiMove = selectedSet.has(block.id) && selectedBlockIds.length > 1 && mode === 'move';
    if (!selectedSet.has(block.id)) {
      if (e.shiftKey) setSelectedBlockIds([...selectedBlockIds, block.id]);
      else setSelectedBlockIds([block.id]);
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const origStart = block.startBeat;
    const origTrack = block.trackIndex;
    const origDur = block.durationBeats;
    let targetId = block.id;
    let lastDeltaBeats = 0;
    let lastDeltaTrack = 0;

    if (mode === 'move' && (e.ctrlKey || e.metaKey)) {
      const dupId = duplicatePlaylistBlock(block.id, origStart, origTrack);
      if (dupId) targetId = dupId;
    }

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (mode === 'move') {
        if (isMultiMove) {
          const snappedDelta = Math.round(dx / playlistZoom / snapBeats) * snapBeats;
          const trackDelta = Math.round(dy / TRACK_HEIGHT);
          const dB = snappedDelta - lastDeltaBeats;
          const dT = trackDelta - lastDeltaTrack;
          if (Math.abs(dB) > 0.001 || dT !== 0) {
            moveSelectedBlocks(dB, dT);
            lastDeltaBeats = snappedDelta;
            lastDeltaTrack = trackDelta;
          }
        } else {
          const nextBeat = snap(origStart + dx / playlistZoom);
          const trackDelta = Math.round(dy / TRACK_HEIGHT);
          const nextTrack = Math.max(0, Math.min(project.playlistTracks.length - 1, origTrack + trackDelta));
          updatePlaylistBlock(targetId, { startBeat: nextBeat, trackIndex: nextTrack });
        }
      } else {
        const rawDur = origDur + dx / playlistZoom;
        const nextDur = Math.max(snapBeats, Math.round(rawDur / snapBeats) * snapBeats);
        updatePlaylistBlock(targetId, { durationBeats: nextDur });
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleLoopEdgeDrag = (e: React.MouseEvent, edge: 'start' | 'end') => {
    e.stopPropagation();
    const startX = e.clientX;
    const origStart = project.loop.startBeat;
    const origEnd = project.loop.endBeat;

    const onMove = (ev: MouseEvent) => {
      const deltaBeats = (ev.clientX - startX) / playlistZoom;
      if (edge === 'start') {
        const next = Math.max(0, Math.min(origEnd - beatsPerBar, snap(origStart + deltaBeats)));
        updateLoop({ startBeat: next });
      } else {
        const next = Math.max(origStart + beatsPerBar, Math.min(totalBeats, snap(origEnd + deltaBeats)));
        updateLoop({ endBeat: next });
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const blockMenuItems: ContextMenuItem[] = blockMenu
    ? [
        {
          id: 'rename',
          label: 'Rename Clip',
          onSelect: () => setEditingBlockId(blockMenu.block.id),
        },
        {
          id: 'mute',
          label: blockMenu.block.muted ? 'Unmute Clip' : 'Mute Clip',
          checked: Boolean(blockMenu.block.muted),
          onSelect: () =>
            updatePlaylistBlock(blockMenu.block.id, { muted: !blockMenu.block.muted }),
        },
        {
          id: 'solo-trk',
          label: 'Solo Track',
          checked: Boolean(project.playlistTracks[blockMenu.block.trackIndex]?.solo),
          onSelect: () => togglePlaylistTrackSolo(blockMenu.block.trackIndex),
        },
        { id: 'd1', divider: true },
        ...(blockMenu.block.kind === 'pattern'
          ? project.patterns.slice(0, 6).map((pat) => ({
              id: `pat_${pat.id}`,
              label: `Switch to ${pat.name}`,
              checked: blockMenu.block.patternId === pat.id,
              onSelect: () =>
                updatePlaylistBlock(blockMenu.block.id, {
                  patternId: pat.id,
                  label: pat.name,
                  color: pat.color,
                }),
            }))
          : []),
        ...(blockMenu.block.kind === 'pattern' ? [{ id: 'd2', divider: true }] : []),
        {
          id: 'copy',
          label: 'Copy Selected',
          shortcut: 'Ctrl+C',
          onSelect: () => copySelectedBlocks(),
        },
        {
          id: 'paste',
          label: 'Paste at Playhead',
          shortcut: 'Ctrl+V',
          onSelect: () => pasteBlocksAtPlayhead(),
        },
        {
          id: 'dup',
          label: 'Duplicate',
          shortcut: 'Ctrl+D',
          onSelect: () => duplicateSelectedBlocks(),
        },
        { id: 'd3', divider: true },
        {
          id: 'del',
          label: selectedBlockIds.length > 1 ? `Delete ${selectedBlockIds.length} Clips` : 'Delete Clip',
          shortcut: 'Del',
          danger: true,
          onSelect: () => {
            if (selectedBlockIds.length > 1) deleteSelectedBlocks();
            else deletePlaylistBlock(blockMenu.block.id);
          },
        },
      ]
    : [];

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#18181d]">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#202026] border-b border-[#2a2a32] shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[10px] text-[#757888] mr-1 whitespace-nowrap">Drag pattern:</span>
          {project.patterns.map((pat) => (
            <button
              key={pat.id}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-minifl-pattern', pat.id);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => selectPattern(pat.id)}
              title={`Drag ${pat.name} onto a track below (Shift+drag grid for marquee select)`}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-medium border cursor-grab active:cursor-grabbing whitespace-nowrap shrink-0 ${
                pat.id === project.activePatternId
                  ? 'bg-[#2e2e38] border-[#e0913a] text-[#e6e6ec]'
                  : 'bg-[#19191e] border-[#2a2a32] text-[#a5a8b8] hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: pat.color }} />
              <span>{pat.name.replace(/^Pattern\s+/, 'Pat ')}</span>
            </button>
          ))}
          {selectedBlockIds.length > 0 && (
            <span className="ml-1 text-[10px] font-mono text-[#9ece6a] px-1.5 py-0.5 bg-[#9ece6a]/10 border border-[#9ece6a]/30 rounded">
              {selectedBlockIds.length} sel
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 text-[10px]">
          <div className="flex items-center gap-1 text-[#8b8d9c]">
            <span>Snap</span>
            <select
              value={snapBeats}
              onChange={(e) => setSnapBeats(Number(e.target.value))}
              className="bg-[#151519] border border-[#2a2a32] rounded px-1.5 py-0.5 font-mono text-[#e6e6ec]"
            >
              <option value={beatsPerBar}>Bar</option>
              <option value={beatsPerBar / 2}>1/2 Bar</option>
              <option value={1}>Beat</option>
              <option value={0.25}>1/4 Beat</option>
            </select>
          </div>
          <div className="flex items-center gap-0.5 bg-[#151519] border border-[#2a2a32] rounded p-0.5">
            <button
              type="button"
              onClick={() => setPlaylistZoom(playlistZoom - 8)}
              title="Zoom out"
              className="p-0.5 text-[#8b8d9c] hover:text-white"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPlaylistZoom(playlistZoom + 8)}
              title="Zoom in"
              className="p-0.5 text-[#8b8d9c] hover:text-white"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable timeline */}
      <div className="flex-1 min-h-0 overflow-auto relative">
        <div className="flex flex-col min-w-max">
          {/* Ruler */}
          <div className="flex sticky top-0 z-20 bg-[#222229] border-b border-[#2a2a32] h-6">
            <div
              className="sticky left-0 z-30 flex items-center px-2 bg-[#222229] border-r border-[#2a2a32] text-[10px] text-[#8b8d9c] shrink-0"
              style={{ width: HEADER_WIDTH }}
            >
              Tracks
            </div>
            <div
              className="relative cursor-ew-resize select-none"
              style={{ width: timelineWidth }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                const rulerEl = e.currentTarget;
                const scrub = (clientX: number, snapToBeat: boolean) => {
                  const rect = rulerEl.getBoundingClientRect();
                  const rawBeat = Math.max(0, Math.min(totalBeats, (clientX - rect.left) / playlistZoom));
                  const beat = snapToBeat ? Math.round(rawBeat) : rawBeat;
                  setPlaybackMode('song');
                  seek(beat);
                };
                scrub(e.clientX, e.shiftKey);
                const onMove = (ev: PointerEvent) => scrub(ev.clientX, ev.shiftKey);
                const onUp = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              }}
            >
              {project.loop.enabled && (
                <div
                  className="absolute inset-y-0 bg-[#e0913a]/25 border-x-2 border-[#e0913a]"
                  style={{
                    left: project.loop.startBeat * playlistZoom,
                    width: Math.max(playlistZoom, (project.loop.endBeat - project.loop.startBeat) * playlistZoom),
                  }}
                >
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => handleLoopEdgeDrag(e, 'start')}
                    className="absolute left-0 inset-y-0 w-2 cursor-ew-resize"
                    title="Drag loop start"
                  />
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => handleLoopEdgeDrag(e, 'end')}
                    className="absolute right-0 inset-y-0 w-2 cursor-ew-resize"
                    title="Drag loop end"
                  />
                </div>
              )}

              {Array.from({ length: TOTAL_BARS }, (_, bar) => (
                <div
                  key={bar}
                  className="absolute top-0 bottom-0 border-l border-[#3a3a46] pl-1 text-[9px] font-mono text-[#b5b8c8] flex items-center pointer-events-none"
                  style={{ left: bar * beatsPerBar * playlistZoom }}
                >
                  {bar + 1}
                </div>
              ))}

              {project.playbackMode === 'song' && (
                <div
                  className="absolute bottom-0 -ml-[6px] w-3 h-3.5 z-30 flex flex-col items-center pointer-events-none"
                  style={{ left: currentBeat * playlistZoom }}
                >
                  <div className="w-2.5 h-2 bg-[#9ece6a] rounded-t-[2px]" />
                  <div className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[5px] border-t-[#9ece6a]" />
                </div>
              )}
            </div>
          </div>

          {/* Tracks & Blocks */}
          <div ref={tracksContainerRef} className="relative flex flex-col">
            {project.playlistTracks.map((track, trackIdx) => {
              const blocks = project.playlistBlocks.filter((b) => b.trackIndex === trackIdx);
              return (
                <div
                  key={track.id}
                  className="flex border-b border-[#25252e]"
                  style={{ height: TRACK_HEIGHT }}
                >
                  <div
                    className="sticky left-0 z-10 flex items-center justify-between gap-1 px-1.5 bg-[#202026] border-r border-[#2a2a32] shrink-0"
                    style={{ width: HEADER_WIDTH }}
                  >
                    <input
                      type="text"
                      value={track.name}
                      onChange={(e) => renamePlaylistTrack(trackIdx, e.target.value)}
                      className="w-full min-w-0 bg-transparent text-[10px] font-medium text-[#c7cad6] focus:outline-none focus:bg-[#16161b] px-1 rounded truncate"
                    />
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => togglePlaylistTrackMute(trackIdx)}
                        className={`w-4 h-4 rounded-[2px] text-[9px] font-bold ${
                          track.muted ? 'bg-[#f7768e]/30 text-[#f7768e]' : 'bg-[#19191f] text-[#9ece6a]'
                        }`}
                        title="Mute track"
                      >
                        M
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePlaylistTrackSolo(trackIdx)}
                        className={`w-4 h-4 rounded-[2px] text-[9px] font-bold ${
                          track.solo ? 'bg-[#e0af68] text-[#141417]' : 'bg-[#19191f] text-[#757888] hover:text-white'
                        }`}
                        title="Solo track"
                      >
                        S
                      </button>
                    </div>
                  </div>

                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => handleDropOnGrid(e, trackIdx)}
                    onMouseDown={(e) => handleGridMouseDown(e, trackIdx)}
                    onContextMenu={(e) => e.preventDefault()}
                    className="relative bg-[#1a1a20] hover:bg-[#1d1d24] transition-colors"
                    style={{ width: timelineWidth, height: TRACK_HEIGHT }}
                  >
                    {Array.from({ length: TOTAL_BARS }, (_, bar) => (
                      <div
                        key={bar}
                        className="absolute inset-y-0 border-l border-[#2e2e39] pointer-events-none"
                        style={{ left: bar * beatsPerBar * playlistZoom }}
                      />
                    ))}

                    {blocks.map((blk) => {
                      const left = blk.startBeat * playlistZoom;
                      const width = Math.max(20, blk.durationBeats * playlistZoom - 2);
                      const isEditing = editingBlockId === blk.id;
                      const isSelected = selectedSet.has(blk.id);
                      const autoClip =
                        blk.kind === 'automation' && blk.automationClipId
                          ? (project.automationClips ?? []).find((c) => c.id === blk.automationClipId)
                          : undefined;

                      return (
                        <div
                          key={blk.id}
                          onMouseDown={(e) => handleBlockMouseDown(e, blk, 'move')}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingBlockId(blk.id);
                          }}
                          onContextMenu={(e) => e.preventDefault()}
                          title={`${blk.label}${blk.muted ? ' (MUTED)' : ''} — Drag to move, Ctrl+Drag duplicate, Right-click menu`}
                          style={{
                            left,
                            width,
                            top: 2,
                            height: TRACK_HEIGHT - 4,
                            borderColor: isSelected ? '#ffffff' : blk.color,
                            backgroundColor: `${blk.color}24`,
                            opacity: blk.muted ? 0.35 : 1,
                          }}
                          className={`absolute rounded-[3px] border overflow-hidden flex flex-col cursor-grab active:cursor-grabbing group ${
                            isSelected ? 'ring-1 ring-white/70 z-[5]' : ''
                          }`}
                        >
                          <div
                            className="flex items-center justify-between px-1.5 h-3.5 shrink-0"
                            style={{ backgroundColor: blk.color }}
                          >
                            {isEditing ? (
                              <input
                                type="text"
                                autoFocus
                                defaultValue={blk.label}
                                onBlur={(e) => {
                                  updatePlaylistBlock(blk.id, {
                                    label: e.target.value.trim() || blk.label,
                                  });
                                  setEditingBlockId(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') e.currentTarget.blur();
                                }}
                                onMouseDown={(e) => e.stopPropagation()}
                                className="w-full bg-white text-[#141417] text-[9px] px-0.5 rounded outline-none"
                              />
                            ) : (
                              <span className="text-[8.5px] font-bold text-[#141417] truncate">
                                {blk.kind === 'automation' ? `∿ ${blk.label}` : blk.label}
                              </span>
                            )}
                          </div>

                          {autoClip ? (
                            <div className="flex-1 overflow-hidden bg-[#141419]/80">
                              <AutomationLane
                                clip={autoClip}
                                durationBeats={blk.durationBeats}
                                width={Math.max(16, width - 2)}
                                height={TRACK_HEIGHT - 20}
                                snapBeats={snapBeats / 4}
                              />
                            </div>
                          ) : (
                            <div className="flex-1 flex items-center gap-[3px] px-1.5 opacity-60 pointer-events-none">
                              {Array.from(
                                { length: Math.min(12, Math.max(2, Math.floor(width / 22))) },
                                (_, i) => (
                                  <span
                                    key={i}
                                    className="h-1 flex-1 rounded-full"
                                    style={{ backgroundColor: blk.color }}
                                  />
                                )
                              )}
                            </div>
                          )}

                          <div
                            onMouseDown={(e) => handleBlockMouseDown(e, blk, 'resize')}
                            className="absolute right-0 inset-y-0 w-2 cursor-ew-resize hover:bg-white/40"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Marquee Selection Box */}
            {marquee && (
              <div
                className="absolute pointer-events-none border border-[#9ece6a] bg-[#9ece6a]/15 z-20"
                style={{
                  left: HEADER_WIDTH + Math.min(marquee.x1, marquee.x2),
                  top: Math.min(marquee.y1, marquee.y2),
                  width: Math.abs(marquee.x2 - marquee.x1),
                  height: Math.abs(marquee.y2 - marquee.y1),
                }}
              />
            )}

            {/* Draggable Playhead line across all tracks */}
            {project.playbackMode === 'song' && (
              <div
                title="Drag playhead to scrub (Shift to snap to beat)"
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const container = e.currentTarget.parentElement;
                  if (!container) return;
                  const scrub = (clientX: number, snapToBeat: boolean) => {
                    const rect = container.getBoundingClientRect();
                    const rawBeat = Math.max(
                      0,
                      Math.min(totalBeats, (clientX - rect.left - HEADER_WIDTH) / playlistZoom)
                    );
                    seek(snapToBeat ? Math.round(rawBeat) : rawBeat);
                  };
                  scrub(e.clientX, e.shiftKey);
                  const onMove = (ev: PointerEvent) => scrub(ev.clientX, ev.shiftKey);
                  const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                  };
                  window.addEventListener('pointermove', onMove);
                  window.addEventListener('pointerup', onUp);
                }}
                className="absolute inset-y-0 w-3 -ml-[5px] cursor-ew-resize z-20 flex justify-center group"
                style={{ left: HEADER_WIDTH + currentBeat * playlistZoom }}
              >
                <div className="w-[2px] h-full bg-[#9ece6a] group-hover:bg-[#b8e685] group-hover:shadow-[0_0_6px_rgba(158,206,106,0.75)] transition-all" />
              </div>
            )}
          </div>
        </div>
      </div>

      {blockMenu && (
        <ContextMenu
          x={blockMenu.x}
          y={blockMenu.y}
          title={blockMenu.block.label}
          items={blockMenuItems}
          onClose={() => setBlockMenu(null)}
        />
      )}
    </div>
  );
};
