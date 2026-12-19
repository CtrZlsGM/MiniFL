/**
 * @file src/ui/MidiPanel.tsx
 * @role Floating Web MIDI device status & input selector panel routing MIDI keyboard notes to the selected channel.
 * @publicAPI MidiPanel
 */

import React, { useEffect, useState } from 'react';
import { RefreshCw, Usb, X } from 'lucide-react';
import { midiManager, MidiStatus } from '../audio/midi';
import { midiToNoteName } from '../model/notes';
import { selectSelectedChannel } from '../state/selectors';
import { useDawStore } from '../state/store';

export const MidiPanel: React.FC = () => {
  const open = useDawStore((s) => s.midiPanelOpen);
  const setOpen = useDawStore((s) => s.setMidiPanelOpen);
  const selectedChannel = useDawStore(selectSelectedChannel);
  const [status, setStatus] = useState<MidiStatus>(() => midiManager.getStatus());

  useEffect(() => {
    return midiManager.subscribe(setStatus);
  }, []);

  if (!open) return null;

  return (
    <div className="fixed top-14 right-3 z-40 w-72 bg-[#202026] border border-[#3b3b47] rounded-[6px] shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 bg-[#25252d] border-b border-[#2a2a32]">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#e6e6ec]">
          <Usb className="w-3.5 h-3.5 text-[#7aa2f7]" />
          <span>MIDI Input</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="p-0.5 rounded text-[#8b8d9c] hover:text-white"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-3 space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[#8b8d9c]">Target channel</span>
          <span className="font-medium text-[#e0913a] truncate max-w-[140px]">
            {selectedChannel.name}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[#8b8d9c]">Status</span>
          <span className={status.connected ? 'text-[#9ece6a]' : 'text-[#a5a8b8]'}>
            {!status.supported
              ? 'Not supported'
              : status.connected
              ? `${status.devices.length} device(s)`
              : 'Disconnected'}
          </span>
        </div>

        {status.error && (
          <div className="text-[11px] text-[#f7768e] bg-[#f7768e]/10 border border-[#f7768e]/30 rounded px-2 py-1">
            {status.error}
          </div>
        )}

        <button
          type="button"
          onClick={() => void midiManager.requestAccess()}
          className="flex items-center justify-center gap-1.5 w-full py-1.5 rounded bg-[#2d2d37] hover:bg-[#393945] border border-[#3a3a46] text-xs font-medium text-[#e6e6ec]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {status.connected ? 'Refresh Devices' : 'Connect MIDI Devices'}
        </button>

        {status.connected && status.devices.length > 0 && (
          <label className="flex flex-col gap-1 text-[11px] text-[#8b8d9c]">
            <span>Input Device</span>
            <select
              value={status.selectedDeviceId}
              onChange={(e) => midiManager.selectDevice(e.target.value)}
              className="bg-[#16161b] border border-[#2a2a32] rounded px-2 py-1 text-xs text-[#e6e6ec]"
            >
              <option value="all">All Inputs</option>
              {status.devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {status.lastNote && (
          <div className="flex items-center justify-between text-[11px] font-mono text-[#a5a8b8] bg-[#16161b] border border-[#2a2a32] rounded px-2 py-1 tabular-nums">
            <span>Last note</span>
            <span className="text-[#9ece6a]">
              {midiToNoteName(status.lastNote.midi)} · vel {status.lastNote.velocity}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
