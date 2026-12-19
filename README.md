# MiniFL — Browser-Based DAW

MiniFL is a browser-based digital audio workstation inspired by FL Studio's core workflow: **Channel Rack**, **Step Sequencer**, **Piano Roll** (with Slide notes & per-note attribute lanes), **Playlist** (with Automation Clips), **Mixer** (with Routing Matrix & Sidechain Ducking), **Web MIDI input**, **IndexedDB project persistence** (schema v2), and **Offline WAV / Stems ZIP / MIDI export**.

It runs entirely client-side with no backend required.

## Setup & Commands

```bash
npm install
npm run dev      # Start Vite dev server on http://localhost:3000
npm run build    # Production build to dist/
npm run preview  # Preview production build locally
npm run lint     # Strict TypeScript check (tsc --noEmit)
```

## Architecture

- **Decoupled Audio Engine (`src/audio/`)**: Web Audio API + Tone.js transport sync with a sample-accurate lookahead scheduler (`25 ms` interval, `100 ms` lookahead), audio-clock `AutomationPlayer`, and real-time sidechain ducking.
- **Instruments (`src/instruments/`)**: Pure Web Audio synthesized instruments accepting any `BaseAudioContext` (live or offline): Kick, Snare, Closed Hat, Open Hat, Clap, Subtractive Bass (persistent mono/legato slide voice), Detuned Lead, 4-Voice Pad, and AudioBuffer Sampler (with `playbackRate` glide).
- **Mixer (`src/audio/mixer.ts`)**: 8 mixer insert tracks + Master strip, 2 chainable insert FX slots per track (Reverb, Delay, Filter, Compressor), 2 send buses (Reverb/Delay), arbitrary cycle-safe Routing Matrix (pre/post-fader sends to any track, send bus, or master), per-track sidechain ducking, stereo peak meters, live FFT spectrum, and brickwall master limiter.
- **Exports (`src/audio/export.ts`)**: Offline 44.1 kHz 16-bit PCM stereo **Mix/Pattern WAV**, **Stems (.zip)** (one WAV per active mixer track via `jszip`), **MIDI (.mid)** (SMF Type 1, one track per channel), and **Project (.minifl)** JSON.
- **Persistence (`src/model/persistence.ts`)**: IndexedDB auto-save every 10 seconds, manual save/load/delete, automatic v1→v2 schema migration, and `.minifl` export/import.
- **Default Demo Project (`src/model/demo-project.ts`)**: First load opens **Demo — 808 Bass** (130 BPM, 4 patterns, 8-bar loop, 808 slide notes, Kick→808 sidechain ducking, and a Lead filter cutoff automation clip).

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / Pause |
| `F5` | Toggle Playlist |
| `F6` | Toggle Channel Rack |
| `F7` | Toggle Piano Roll |
| `F9` | Toggle Mixer |
| `Ctrl+A` | Select all notes/blocks |
| `Ctrl+C` / `Ctrl+V` | Copy / Paste selection |
| `Ctrl+D` | Duplicate selection |
| `Delete` / `Backspace` | Delete selection |
| `ArrowUp` / `ArrowDown` | Transpose selection ±1 semitone (`Shift` = ±1 octave) |
| `Ctrl+S` | Save project to IndexedDB |
| `Ctrl+O` | Open Projects Manager |
| `Esc` | Clear selection / close active dialog or menu |

## Phase-2 Features

- [x] **Automation Clips & Live Recording**: Right-click any automatable knob/fader → *Create automation clip* or *Arm for automation recording*; breakpoint envelopes with `linear`, `smooth`, and `hold` curves, double-click exact value entry, and quantized recording when Transport Record is armed.
- [x] **Slide Notes (Portamento / Glide)**: Right-click Piano Roll notes → *Slide* toggle; per-channel `Glide` (0–500 ms) and `Mono / Legato` toggle; distinct triangle marker and connector curves.
- [x] **PAT / SONG Mode Toggle**: Prominent mode switch next to Play with time-signature-aware bar/beat/tick LCD readout and seamless playback restart on switch.
- [x] **Type-In Values**: Right-click type-in on all knobs and faders (dB, Hz, %, ms, s, st, pan) plus hold-and-type digits on knobs and click-to-type dB readouts on mixer faders.
- [x] **Full Mixer Routing Matrix**: *Route to Master* toggle and *Send to…* routing to other tracks, Reverb/Delay buses, or Master with pre/post-fader toggles, dB sliders, and cycle detection warning.
- [x] **Sidechain Ducking**: Per-track *Duck to…* source selector, depth (-24..0 dB), attack/release controls, real-time & offline rendering, and `DUCK` strip badge.
- [x] **Per-Note Attribute Lanes**: Collapsible Velocity, Pan, Fine Pitch (±100¢), and Mod X (0–127 filter cutoff multiplier) lanes in the Piano Roll.
- [x] **Pattern Length & Time Signatures**: 1–64 bars and per-pattern time signatures (`1–16` / `2, 4, 8, 16`) reflected in rulers, transport readout, and scheduler.
- [x] **Multi-Select & Clipboard**: `Shift+drag` marquee selection, multi-item move, copy/paste/duplicate/transpose/humanize/delete across Piano Roll & Playlist.
- [x] **Right-Click Context Menus**: Unified portal context menu across knobs, faders, mixer strips, channel rows, step cells, Piano Roll notes, and Playlist blocks.
- [x] **Channel Play Modes**: Per-channel `sequential`, `random` (with probability), `singleShot`, and `hold`.
- [x] **Stems ZIP & MIDI Export**: Alongside Mix/Pattern WAV and `.minifl` project export.

## Known Limitations

- Audio clip blocks dropped directly on the Playlist play from start-of-clip without BPM time-stretching.
- Web MIDI API requires a Chromium-based browser (or Web MIDI extension) over HTTPS or `localhost`.
- Very large embedded WAV samples inside `.minifl` exports increase JSON size due to base64 encoding.
- Sidechain ducking is trigger-driven (scheduled on source track note-on events) rather than envelope-following raw audio amplitude.
