# SoundThing technical decisions

## Canvas and audio boundaries

Shared card data and node types live in `src/cardTypes.ts`. Both the app and the appearance playground use `src/cardParameters.ts` for parameter discovery and conversion. The snapshot writer and loop timing helpers depend on the shared types, so neither needs to import the React application.

Device changes in `src/deviceControls.ts` return a new node list. Apply target ranges and nested macro values in the same history edit. The canvas owns selection, messages and undo. Keep these outside the parameter calculations.

`src/mixerInputs.ts` derives mixer data from all cards, including hidden device children. `src/useCanvasMixer.ts` owns the connection to the audio engine, temporary effect overrides and Recorder commit handlers. Visibility changes must never disconnect a recording. The Web Audio node lifetime stays in `src/audio/cardMixer.ts`.

## Performance priorities for the live instrument

Prioritize responsive looping, recording, playable devices and mixing while the canvas is busy. Keep transport and audio independent of the visual scheduler. Existing synced loops use the Web Audio clock. Keep Chain and Sequencer compatibility while their future is undecided. Defer dedicated redesign or scheduling work for those cards.

The shared visual scheduler suspends offscreen waveform cursors, card meters and Recorder paints. It must never run audio events or commit recordings. Cursor movement still updates the visible node, while routing and snapshot consumers retain stable inputs. The project snapshot, device tree and linked-loop timing helpers can be tested independently of the canvas.

Next measurements should focus on long frames during capture, missed audio deadlines under UI load and sustained memory use. Compare identical fixtures and build modes. Keep the existing many-card benchmark in tests/bench/performance.mjs separate from the production demo and mixed recording tests.

## M9 sync wiring and sidechain Ducker

Sync wires reuse the stored Link Sync reference on each follower. Drawing a wire uses the existing loop tempo and phase logic, so earlier project archives can show their saved links without a migration.

Use a peak-envelope AudioWorklet to drive program gain from a separate trigger. The trigger can keep its normal destination and also feed a Ducker. This implements rhythmic ducking with Amount and Release. The standalone Compressor and its threshold and ratio controls remain scheduled for later. A browser that cannot load the worklet passes the program at unity. [Web Audio AudioWorkletNode](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletNode/AudioWorkletNode) · [Ableton sidechain reference](https://www.ableton.com/en/manual/live-audio-effect-reference/)

In a 48 kHz Chrome offline render, a 220 Hz program tone was reduced by 13.8 dB with Amount at 80% while a separate 880 Hz trigger sounded. Measured 100–140 ms after the trigger ended, the program had recovered to 98% of its original level with a 30 ms release and 51% with a 240 ms release. The trigger alone produced exactly zero program output.

## M8 sample slicing and drum racks

**December 5, 2026 · Prototype 0.13.0.** A rack contains one source reference plus slice offsets and pad settings. It starts with the source card's selected region. The original card and audio stay available for independent playback. Racks hold 16 pads in a four-by-four grid. MIDI notes 36–51 and the printed computer keys trigger forward one-shots in order. [Ableton Drum Rack pad assignment](https://help.ableton.com/hc/en-us/articles/209072869-Slicing-mode-in-Drum-Racks-produce-no-sound) · [Bitwig Drum Machine chains and C1 example](https://www.bitwig.com/userguide/latest/advanced_device_concepts/)

- Ableton Simpler supports transients with sensitivity, beat subdivisions, equal regions and manual waveform markers. Slice to Drum Rack gives each slice a separate pad. SoundThing uses those four ways to place markers, with an explicit **Slice** action for generated markers and a double-click or **Split pad** in Manual. [Ableton Simpler slicing](https://www.ableton.com/en/manual/live-instrument-reference/#slicing-playback-mode)
- Bitwig offers slicing at onsets, beat markers or grid divisions. An onset threshold controls which attacks are retained. Slice to Drum Machine creates a new instrument with independent slice chains, while Slice to Multisample collects the slices in one Sampler. SoundThing creates a separate card and stores source-time markers in the same project asset. [Bitwig Slicing to Notes](https://www.bitwig.com/userguide/latest/slicing_to_notes/)
- Ableton groups pads symmetrically. Bitwig also supports directional choke targets. SoundThing implements four symmetric groups per rack, plus Off. Each pad has its own level. Hitting a grouped pad fades the previous hit in that group over 5 ms. [Ableton choke groups](https://www.ableton.com/en/live-manual/12/instrument-drum-and-effect-racks/) · [Bitwig choke targets](https://www.bitwig.com/userguide/latest/advanced_device_concepts/)

The transient detector measures peak increases over 2 ms windows across all channels and uses a sensitivity threshold relative to the strongest attack. The first pad starts at the selected region's start. Transient mode keeps up to 15 additional strongest attacks and then sorts by time. Beat mode uses BPM and division; equal regions use a count. Manual edits are stored in seconds. Review real drum loops by ear to tune detection on complex mixes.

## M7 tempo sync and stretching

**December 5, 2026 · Prototype 0.12.0.** Use native Web Audio repitch for live loop sync. A shared audio clock preserves beat position at master BPM changes. Repitched loops use the selected region, join at its current beat offset, and automate the playback rate of the running source. No additional runtime dependency is needed. Set the original BPM manually or by tapping, and trim rhythmic loops to a whole number of beats. The first synced loop establishes beat one. Bars are four beats in this prototype. [Web Audio buffer source timing](https://www.w3.org/TR/webaudio/#AudioBufferSourceNode)

The comparison rendered a generated 440 Hz tone and a four-beat click loop at 24 kHz in headless Chrome 158.0.8127.108 on Windows. Both fixtures used a 120 BPM source and a 90 BPM target (0.75×). For 32 hits, a peak detector measured the largest absolute sample within ±200 ms of each grid point. The wall times are illustrative single offline renders of 22 seconds including setup. They do not measure real-device latency or CPU load.

| Method | Dominant pitch | Hit peak relative to grid | Offline wall time | License |
|---|---:|---:|---:|---|
| Native Web Audio repitch | 330 Hz | +0.46 ms for all 32 | 28.5 ms | Browser API with no additional library |
| Tone.js 15.1.22 `GrainPlayer`, default grains | 439 Hz | −66.33 to +0.33 ms | 173.8 ms | MIT |
| Signalsmith Stretch 1.3.2, default WASM/AudioWorklet | 440 Hz | +2.25 to +10.17 ms | 283.2 ms | MIT |

The repitch acceptance tolerance is 3 ms against the source beat and between two voices over eight bars. GrainPlayer started some hits early under the tested settings. Signalsmith preserved pitch and reported 120 ms of live-input algorithmic latency, which its scheduling API can compensate for with sufficient lead time. Keep it as the candidate for a future stretch mode after testing worklet scheduling, latency compensation, transient-heavy material and listening quality. Rubber Band was excluded from runtime comparison because its available licenses are GPL v2 or later and commercial. [Tone.js GrainPlayer and license](https://tonejs.github.io/docs/15.1.22/classes/GrainPlayer.html) · [Tone.js MIT license](https://github.com/Tonejs/Tone.js/blob/15.1.22/LICENSE.md) · [Signalsmith Web API](https://github.com/Signalsmith-Audio/signalsmith-stretch/tree/main/web/release) · [Signalsmith MIT license](https://github.com/Signalsmith-Audio/signalsmith-stretch/blob/main/LICENSE.txt) · [Rubber Band licensing](https://breakfastquay.com/rubberband/license.html)

Run `node tests/bench/tempo.mjs` from the repository root for the native and Tone cases. For the WASM case, use the official `signalsmith-stretch@1.3.2` package's `SignalsmithStretch.mjs` via `SOUNDTHING_STRETCH_MODULE`, a local URL path served by Vite from a disposable checkout. No WASM code ships with SoundThing.

### Live pitch-lock follow-up

The 0.36.0 follow-up used a real-time 48 kHz Web Audio context in headless Chrome 158.0.8127.108 on Windows. Synthetic drum and voiced-vowel loops ran together for 24 beats, changing from 120 to 90 to 150 BPM after playback started. The analysis measured drum peaks against the shared grid and against other drum voices. It counted a missing hit when no peak reached 0.08 amplitude within 75 ms of the grid, and a quiet vocal window when 20 ms RMS fell below 0.018 after startup. Relative drum spread is the greatest separation between peaks assigned to the same beat.

| Method | Concurrent loops | Actual change notice | Largest drum peak error | Largest drum spread |
|---|---:|---:|---:|---:|
| Native repitch | 4 | 229–239 ms | 0.85 ms | 0.04 ms |
| Signalsmith, default window | 4 | 229–239 ms | 7.00 ms | 2.31 ms |
| Signalsmith, default window | 8 | 229–239 ms | 7.38 ms | 3.29 ms |
| Signalsmith, default window | 4 | 10–18 ms | 8.73 ms | 2.31 ms |
| Signalsmith, 60 ms window | 8 | 239 ms | 9.23 ms | 3.10 ms |
| Signalsmith, 60 ms window | 4 | −0.67–18 ms | 9.23 ms | 2.88 ms |

All six runs detected every expected drum hit and zero quiet vocal windows. Signalsmith kept each measured vocal fundamental within 1 Hz of the fixture pitch. Native repitch shifted the 220 Hz fixture to 165 Hz at 90 BPM and 275 Hz at 150 BPM. The shorter window lowered the library's reported live-input latency from 120 to 60 ms, while its worst drum peak error rose. One nominal 20 ms change in that run arrived about 0.67 ms after its target.

Keep pitch lock experimental. Both stretch settings exceeded the existing 3 ms grid tolerance. Real recordings, subjective sound quality and CPU headroom on a busy canvas remain open checks.

Run `node tests/bench/livePitchLock.mjs` with `SOUNDTHING_STRETCH_MODULE` set to the filesystem path of the pinned package's `SignalsmithStretch.mjs`. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a local Chrome installation if needed. Setting `SOUNDTHING_PITCH_LOCK_AUDIO_DIRECTORY` to an existing directory writes the native repitch and default stretch mixes as WAVs.

### Preserving drum attacks while stretching vocals

For separate drum and vocal loops, the prototype uses SoundThing's drum-rack onset detector to find drum slices. It schedules the slices at their original speed and places the attacks on the new tempo grid, including swung offbeats. Signalsmith stretches the vocal tracks while preserving their pitch. This follows the slice-based approach used by ReCycle for percussive loops. [Reason Studios slice playback](https://docs.reasonstudios.com/reason14/dr-octo-rex-loop-player)

| Live run at 120 → 90 → 150 BPM | Concurrent loops | Drum hits detected | Worst grid error | Worst same-beat spread |
|---|---:|---:|---:|---:|
| Stretch all tracks, swung drums | 8 | 144 of 144 | 5.88 ms | 3.29 ms |
| Drum slices, straight drums | 8 | 96 of 96 | 1.02 ms | 0.29 ms |
| Drum slices, swung drums | 8 | 144 of 144 | 1.63 ms | 0.35 ms |
| Drum slices, swung drums, short notice | 8 | 144 of 144 | 1.74 ms | 0.67 ms |
| Drum slices, swung drums, short notice | 16 | 288 of 288 | 1.74 ms | 0.75 ms |

The short-notice runs sent tempo changes 18–39 ms ahead. All runs detected zero quiet vocal windows and held the vocal fundamentals within 1 Hz. The sliced runs met the 3 ms grid target for these fixtures. Real recordings, sustained percussion tails, audio with drums and vocals already mixed together, and tempo changes on a busy canvas still need evaluation.

Add `--sliced-drums` to the live benchmark command to reproduce this comparison. The audio export option writes the two eight-loop swung-drum mixes for listening.

## M5 voice engine

**December 5, 2026 · Prototype 0.9.0.** Use native Web Audio for note-triggered voices in instruments and drum racks. `createNoteVoiceBank()` from `src/audio/engine.ts` creates the bank. Each trigger creates an `AudioBufferSourceNode` and a gain envelope connected to SoundThing's master output. The bank uses the decoded buffer already held for the source ID. Finite notes start at the selected offset and run for the selected length in source seconds. Held loops use the region's boundaries, with the existing seam repair when the wrap would be abrupt. [Web Audio source timing and loops](https://www.w3.org/TR/webaudio/#AudioBufferSourceNode)

| Candidate | Region behavior in the render probe | Held notes and polyphony |
|---|---|---|
| Native Web Audio | Played the selected 880 Hz tone and ended at its boundary. | Region looping, independent note handles for repeated pitches, linear attack and release, and a configurable voice limit with oldest-voice stealing. |
| Tone.js `Sampler` with a trimmed buffer | Played the selected 880 Hz tone and ended at the trimmed boundary. | Attack, release, velocity and overlapping notes. The installed API releases all active voices at the specified pitch and provides no sample loop or voice-limit option. |
| Tone.js `Sampler` with the full buffer | Started with the 440 Hz tone and was still playing beyond the selected region's duration. | Same envelope and polyphony controls as the trimmed variant. |

The installed Tone.js version is 15.1.22. Its sampler starts at source offset zero, and `triggerRelease` walks all voices at the specified MIDI pitch. Implementing region loops and per-press release with that sampler would require a separate voice layer. [Tone.js 15.1.22 Sampler API](https://tonejs.github.io/docs/15.1.22/classes/Sampler.html)

### Measurements

Headless Chrome 158.0.8127.108 on Windows build 22631, Intel Core i5-6600K and Node 24.15.0. Each case used 16 simultaneous notes at distinct pitches, 48 kHz stereo, 5 ms attack and 40 ms release. The benchmark ran five rotated groups of twelve 1.6-second offline renders per case after warmup. Browser CPU time is the summed increase reported by Chrome DevTools for processes present at both ends of each batch. Values below are medians across groups. Offline wall time and aggregate CPU include browser overhead and vary between runs. [Chrome DevTools process metrics](https://chromedevtools.github.io/devtools-protocol/tot/SystemInfo/#method-getProcessInfo)

| Candidate | Browser CPU per render | Offline render wall time | Schedule 16 starts and releases |
|---|---:|---:|---:|
| Silence control | 3.3 ms | 2.2 ms | 0.0 ms |
| Native Web Audio | 36.4 ms | 40.5 ms | 1.49 ms |
| Tone.js trimmed | 40.3 ms | 37.5 ms | 3.58 ms |
| Tone.js full | 40.5 ms | 37.5 ms | 3.65 ms |

- **Decoded memory.** The 12-second source occupies 4,608,000 PCM bytes shared across banks. The trimmed Tone sampler adds 1,152,000 bytes for one 3-second region, or 4,608,000 bytes for four distinct equal-length regions. Native finite notes, native loops with aligned endpoints, and the full Tone sampler add zero application-owned PCM bytes for the fixture. An intentionally abrupt native wrap added a 1,151,792-byte seam-repaired copy. All voices in that bank share its copy. These totals cover explicit PCM allocations; browser-internal memory and audio nodes are outside the measurement.
- **Scheduling.** At an explicit start of 20 ms, the first sample above the detection threshold was within two frames in all three cases. A live Tone context showed 100 ms of clock offset at its installed default, 10 ms after setting `lookAhead` to 0.01 seconds, and 0 ms after setting it to zero. Native live notes use the underlying audio clock and leave Tone's global scheduling settings in place. These measurements cover the scheduling clock and rendered signal. MIDI transport, sound-card buffering and speaker latency require hardware checks. [Tone.js 15.1.22 Context API](https://tonejs.github.io/docs/15.1.22/classes/Context.html#lookAhead)

Region playback, held loops and independent same-pitch release are the deciding requirements. CPU measurements support the feasibility of all three render paths on this machine. The native prototype cuts stolen voices at the next note's scheduled start to honor the voice limit. Abrupt steals can click. M6 owns the instrument controls, full ADSR, event routing and physical-controller acceptance.

### Engine contract

- Call `resumeAudioEngine()` from an input gesture. Create a bank with a loaded source ID, root MIDI note, selected region, loop flag, voice limit and envelope times. Recreate the bank when those settings change.
- `noteOn(midiNote, velocity, when?)` uses normalized velocity in `(0, 1]` and returns a handle whose `release(when?)` affects that press. Submit scheduled attacks in audio-clock order. A future MIDI adapter maps velocity-zero messages to note-off.
- `releaseAll(when?)` releases the bank's voices. `dispose()` stops and disconnects them immediately. The engine also disposes the bank when it drops the source or clears the workspace.

From the repo root, run `node tests/bench/voices.mjs` after installing Playwright Chromium. The script prints the comparison as JSON. `PLAYWRIGHT_CHROMIUM_EXECUTABLE` can point to installed Chrome or Edge. Functional checks live in `tests/e2e/noteVoices.spec.ts`.
