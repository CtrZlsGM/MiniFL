/**
 * @file src/ui/BrowserPanel.tsx
 * @role FL Studio-inspired left Browser dock housing synthesized Sound Packs, Synth Presets, instant auditioning, search, and drag-to-load onto Channel Rack or Playlist.
 * @publicAPI BrowserPanel
 */

import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Music,
  Plus,
  Search,
  Sliders,
  Volume2,
  X,
} from 'lucide-react';
import { auditionPackItem, SOUND_PACKS, SoundPackItem } from '../audio/soundPacks';
import { useDawStore } from '../state/store';

export const BrowserPanel: React.FC = () => {
  const browserOpen = useDawStore((s) => s.browserOpen);
  const toggleBrowser = useDawStore((s) => s.toggleBrowser);
  const addChannelFromSoundPack = useDawStore((s) => s.addChannelFromSoundPack);
  const loadPackSampleIntoChannel = useDawStore((s) => s.loadPackSampleIntoChannel);
  const selectedChannelId = useDawStore((s) => s.project.selectedChannelId);

  const [query, setQuery] = useState('');
  const [expandedPacks, setExpandedPacks] = useState<Record<string, boolean>>({
    pack_trap: true,
    pack_house: true,
    pack_lofi: false,
    pack_synth: false,
    pack_presets: true,
  });
  const [previewingId, setPreviewingId] = useState<string | null>(null);

  const togglePack = (id: string) => {
    setExpandedPacks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredPacks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SOUND_PACKS;
    return SOUND_PACKS.map((pack) => ({
      ...pack,
      items: pack.items.filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          it.category.toLowerCase().includes(q) ||
          pack.name.toLowerCase().includes(q)
      ),
    })).filter((p) => p.items.length > 0);
  }, [query]);

  if (!browserOpen) return null;

  const handlePreview = (item: SoundPackItem) => {
    setPreviewingId(item.id);
    void auditionPackItem(item);
    window.setTimeout(() => {
      setPreviewingId((cur) => (cur === item.id ? null : cur));
    }, 320);
  };

  return (
    <aside className="w-[228px] shrink-0 flex flex-col min-h-0 bg-[#1e1e24] border border-[#2a2a32] rounded-[4px] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-2.5 h-8 bg-[#25252d] border-b border-[#2a2a32] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-semibold text-[#e0913a] whitespace-nowrap">
            Packs Browser
          </span>
          <span className="text-[10px] font-mono text-[#6c6f7e]">F8</span>
        </div>
        <button
          type="button"
          onClick={toggleBrowser}
          title="Hide Browser (F8)"
          className="p-0.5 rounded text-[#8b8d9c] hover:text-white hover:bg-[#32323e]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Search */}
      <div className="p-2 border-b border-[#2a2a32] bg-[#1b1b21] shrink-0">
        <div className="flex items-center gap-1.5 px-2 h-7 bg-[#141418] border border-[#2a2a32] focus-within:border-[#e0913a] rounded-[3px]">
          <Search className="w-3 h-3 text-[#6c6f7e] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search sounds & presets..."
            className="w-full bg-transparent text-[11px] text-[#e6e6ec] placeholder-[#6c6f7e] focus:outline-none"
          />
        </div>
        <div className="mt-1.5 text-[10px] text-[#757888] leading-snug">
          Click to preview · Drag to Rack/Playlist · Double-click to load
        </div>
      </div>

      {/* Pack Tree */}
      <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1">
        {filteredPacks.length === 0 && (
          <div className="p-4 text-center text-[11px] text-[#757888]">
            No sounds match "{query}".
          </div>
        )}

        {filteredPacks.map((pack) => {
          const isOpen = query.trim().length > 0 || expandedPacks[pack.id];
          return (
            <div key={pack.id} className="select-none">
              <button
                type="button"
                onClick={() => togglePack(pack.id)}
                className="flex items-center gap-1.5 w-full px-1.5 py-1 rounded-[3px] hover:bg-[#272731] text-left transition-colors"
              >
                {isOpen ? (
                  <ChevronDown className="w-3 h-3 text-[#757888] shrink-0" />
                ) : (
                  <ChevronRight className="w-3 h-3 text-[#757888] shrink-0" />
                )}
                {isOpen ? (
                  <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: pack.accent }} />
                ) : (
                  <Folder className="w-3.5 h-3.5 shrink-0" style={{ color: pack.accent }} />
                )}
                <span className="text-[11px] font-medium text-[#e6e6ec] truncate">
                  {pack.name}
                </span>
              </button>

              {isOpen && (
                <div className="pl-3 mt-0.5 space-y-0.5">
                  {pack.items.map((item) => {
                    const isPreview = previewingId === item.id;
                    return (
                      <div
                        key={item.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-minifl-pack-item', JSON.stringify(item));
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={() => handlePreview(item)}
                        onDoubleClick={() => void addChannelFromSoundPack(item)}
                        title={`${item.name} (${item.category}) — Click to preview, drag to a channel or playlist, double-click to add new channel`}
                        className={`flex items-center justify-between gap-1 px-1.5 py-1 rounded-[3px] cursor-pointer group transition-colors ${
                          isPreview
                            ? 'bg-[#e0913a]/20 text-white'
                            : 'hover:bg-[#262630] text-[#c7cad6]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {item.kind === 'preset' ? (
                            <Sliders className="w-3 h-3 shrink-0" style={{ color: item.color }} />
                          ) : isPreview ? (
                            <Volume2 className="w-3 h-3 shrink-0 text-[#9ece6a]" />
                          ) : (
                            <Music className="w-3 h-3 shrink-0" style={{ color: item.color }} />
                          )}
                          <span className="text-[11px] truncate">{item.name}</span>
                        </div>
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void loadPackSampleIntoChannel(selectedChannelId, item);
                            }}
                            title="Replace selected channel with this sound"
                            className="px-1 py-0.5 text-[9px] rounded bg-[#32323e] hover:bg-[#414152] text-[#d4d6e0]"
                          >
                            Use
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void addChannelFromSoundPack(item);
                            }}
                            title="Add as new channel"
                            className="p-0.5 rounded bg-[#e0913a] hover:bg-[#ec9f4b] text-[#141417]"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
