/**
 * @file src/audio/midi.ts
 * @role Web MIDI API manager for listing hardware MIDI inputs and routing Note On/Off events to the selected channel.
 * @publicAPI MidiDeviceInfo, MidiStatus, midiManager
 */

import { audioEngine } from './engine';

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
}

export interface MidiStatus {
  supported: boolean;
  connected: boolean;
  error: string | null;
  devices: MidiDeviceInfo[];
  selectedDeviceId: string | 'all';
  lastNote: { midi: number; velocity: number; timestamp: number } | null;
}

class MidiManager {
  private access: MIDIAccess | null = null;
  private listeners = new Set<(status: MidiStatus) => void>();
  private getSelectedChannelId: () => string = () => '';
  private status: MidiStatus = {
    supported:
      typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function',
    connected: false,
    error: null,
    devices: [],
    selectedDeviceId: 'all',
    lastNote: null,
  };

  setChannelResolver(resolver: () => string): void {
    this.getSelectedChannelId = resolver;
  }

  subscribe(listener: (status: MidiStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.status);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getStatus(): MidiStatus {
    return this.status;
  }

  private emit(): void {
    const snap: MidiStatus = { ...this.status, devices: [...this.status.devices] };
    this.listeners.forEach((fn) => fn(snap));
  }

  async requestAccess(): Promise<void> {
    if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') {
      this.status = {
        ...this.status,
        supported: false,
        connected: false,
        error: 'Web MIDI API is not supported in this browser.',
      };
      this.emit();
      return;
    }

    try {
      const access = await navigator.requestMIDIAccess();
      this.access = access;
      access.onstatechange = () => this.refreshDevices();
      this.refreshDevices();
    } catch (err) {
      this.status = {
        ...this.status,
        connected: false,
        error: err instanceof Error ? err.message : 'MIDI permission denied.',
      };
      this.emit();
    }
  }

  selectDevice(deviceId: string | 'all'): void {
    this.status.selectedDeviceId = deviceId;
    this.refreshDevices();
  }

  private refreshDevices(): void {
    if (!this.access) return;
    const devices: MidiDeviceInfo[] = [];
    this.access.inputs.forEach((input: MIDIInput) => {
      devices.push({
        id: input.id,
        name: input.name || 'Unnamed MIDI Input',
        manufacturer: input.manufacturer || 'Unknown',
        state: input.state || 'connected',
      });

      const listen =
        this.status.selectedDeviceId === 'all' || this.status.selectedDeviceId === input.id;
      input.onmidimessage = listen ? (e: MIDIMessageEvent) => this.handleMessage(e) : null;
    });

    this.status = {
      ...this.status,
      connected: true,
      error: null,
      devices,
    };
    this.emit();
  }

  private handleMessage(event: MIDIMessageEvent): void {
    const data = event.data;
    if (!data || data.length < 3) return;
    const statusByte = data[0];
    const cmd = statusByte & 0xf0;
    const midiNote = data[1];
    const velocity = data[2];

    if (cmd === 0x90 && velocity > 0) {
      const channelId = this.getSelectedChannelId();
      if (channelId) {
        void audioEngine.auditionNote(channelId, midiNote, velocity, 0.35);
      }
      this.status.lastNote = { midi: midiNote, velocity, timestamp: Date.now() };
      this.emit();
    }
  }
}

export const midiManager = new MidiManager();
