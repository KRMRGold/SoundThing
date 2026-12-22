# SoundThing

A playable multilooper built around a spatial canvas of independently playable sound things.

Arrange sounds like instruments on a desk, then play, edit, and combine them independently. No conventional arrangement timeline required.

<img width="1908" height="977" alt="soundthing-demo-readme" src="https://github.com/user-attachments/assets/afe002b4-af56-4a16-8c25-9d555a92eacf" />



https://github.com/user-attachments/assets/db7a4ae5-caf7-45b5-8a68-f4e3e56520cf




*Alpha — still in active development. Expect rough edges; projects save in a portable format that older versions can usually still open.*

## What you can do

- **Make sounds** — drop in audio or a picture (Spectrogram / Brightness scan / Raw bytes), draw a waveform, record live, or generate tones and noise on the New Sound card, then turn it into a sound card.
- **Loop and edit** — select waveform regions, loop them, fade, slice, reverse, normalize, and sync loops to a master tempo (original BPM derived from loop length — the card reads e.g. **4 beats · 97 BPM → master 120** — with beat ticks, a phase meter and **Align**; SYNC toggles live without stopping the loop). **Scrub** (toggle under the waveform) turns dragging across the waveform into tape scrubbing — hear it forwards or backwards at hand speed, through the card's own level/effects, without touching the selection. **Automation** (toggle under the waveform) opens Level and Pitch lanes for one movable section of the waveform: drag the section on the waveform to move it (edges resize, points travel with it), click/drag the lanes for envelope points or use the flat sliders to drop just that section's level or pitch, with faint preview lines on the waveform. A first free take on an empty transport offers its inferred BPM: audition ½×/1×/2× clicks against the take, then set the master clock from it.
- **Make synth** — press **Make synth** on a sound card and it analyzes the selection (root pitch, cycle harmonics, envelope) and spawns an editable additive synth card beside it: drag the 16 harmonic bars, shape ADSR/Brightness plus **Noise** (breath/hiss layer) and **Transient** (the original attack, captured and pitch-tracked), play any pitch for any length from its keys; select or **Arm** it for MIDI/computer keys, or wire another card's note output into it and play it from that card's keys. The original sample stays untouched. The synth remembers its origin: set the root note, turn **Cycle** to pick which cycle to analyze, **Re-analyze**, and compare **A original** vs **B synth** at matched level.
- **Play instruments** — every sound card is also an instrument: waveform and loop transport on top, slim keys and ADSR below, one Pitch knob; play loops and pitched notes from the same card with computer keys or physical MIDI, or turn it into a drum rack of pads.
- **Chain + Sequencer** — arrange sounds, grooves, Sequencers and other Chains in repeating steps with independent parallel lanes, **Speed/Chance/Swing/Gate knobs**, **Reverse** and **Loop** toggles, per-step **Chance/Every/Gate** and **Region** knobs in the selected-step editor (a step can play just a slice of its card — Whole/½/¼ presets), **Start/End/Playhead** step-selection knobs, a **Seed** making Chance repeatable every Play (Every steps show their pass counter), duration preview bars, and **▶ launch from any step**. Drum racks own a step groove you can play pads over, and the Sequencer card is an FL-style channel rack whose rows trigger racks and sound cards (root note) or gate/toggle/parameter-lock effect cards per step — or **Send** just one input into an effect on chosen steps (last snare into the delay, tails ring on). **Timing** Tightness/Swing shape recorded feel without rewriting it. Played something good without recording? **Record → Recent actions** is one list of the last minute — played notes/pads, knob moves, mutes and scene launches. It turns the last 1/2/4 bars of notes/pads into an editable Sequencer pattern (placed on 16ths, one row per note/pad, raw early/late offset + velocity + held length kept), and its **Actions timeline** lets you shift or delete actions, then **Replay actions** plays them back at their captured beats (replay never records itself). **BPM** and **Beat Offset** knobs apply live while dragging. Rows and rack-groove pads have an **Euclid** generator (hits/rotation/probability/seed) that fills steps with evenly-spread rhythms — seeded probability thinning is repeatable, same settings same pattern.
- **Wire effects** — filter (incl. comb/formant), 4-band EQ with a draggable response graph and live spectrum, Delay cards (Echo/Spectral/Granular modes; raise **Taps** past 1 in Echo for multi-tap heads), reverb, ducker (sidechain or tempo-synced rhythm ducking with no key source), Drive cards (Clip/Fold modes), compressor, limiter, resonator cards (tuned chord/harmonic/MIDI resonances excited by transients), tape cards (speed/reverse scrubbing with pitch glide, tape-stop/start, grain hold, bounded-random wow drift, warmth), Slicer cards (Shuffle mode: each bar replays rearranged, sometimes reversed, by a deterministic seed; Stutter mode: a slice grabs and repeats), Granulator cards (live grain cloud with freeze, stereo spread, pitch variation, a SeaOfGrains mode where slow swells breathe density/position/size like waves, and a Looper mode where grains feed back into the buffer so the loop granulates itself and keeps evolving after the input stops), Vocoder cards (an internal saw/square/noise carrier speaks with the input spectrum through an 8/12/16-band filterbank, formant shift included), Degrade cards (Crush mode: sample-rate and bit-depth reduction; Noise mode: signal multiplied by shaped noise), Frequency shifter cards (every partial moves the same Hz amount, so harmonics go inharmonic — bells and metal; Feedback cascades the shift; **Hold** freezes the note and keeps shifting it after the source stops), Note Echo cards (tempo-synced note repeats through note wires, with decay and cumulative transpose), and Note Player cards (held notes arpeggiate chord tones through note wires to instruments, Synth and Resonator; press Play and the card holds its root note and plays the wired card itself; **Hold** latches arpeggiated notes after release). Right-click any knob to record one bar of movement into a looping Automation, or MIDI Learn a CC onto it. **Add → Effect** groups cards as Tone / Time / Instruments & texture / Dynamics & mix, and clicking any port opens a searchable connect menu of compatible targets (checked entries disconnect). One card can fan out to several effects, many cards can feed one effect, and effects can feed back into themselves safely.
- **Modulate anything** — LFOs and step automation mapped to knobs, ADSR, sample start/end, and effect controls; modulators can even modulate themselves. A sound card's **playhead phase** is a modulation source too: wire its modulation-out port to any knob and the loop position (Start → End) sweeps it each cycle. An **Envelope** follower card turns another sound's loudness into modulation (Attack/Release/Gain, live meter) — kick opens a filter, vocal ducks a delay. **Event wires** (pink diamond ports) fire when a loop wraps, crosses halfway or a marker (25%/75%), or its level crosses a threshold — optionally every 2/4 loops: play/stop/toggle/randomize another card, advance a Chain to its next segment, or toggle an effect's bypass, picked from the port's connect menu.
- **Randomize** — every card has a dice button that rolls its settings in musical ranges (one undo step); drum racks get **Randomize knobs** and **Randomize pads** (shuffle which sound sits on which pad, groove follows).
- **Morph + mutation** — the Morph card captures four states (A/B/C/D) of the selected cards' knobs — or every card on the level when nothing is selected — and an XY pad blends between them live, in each knob's own musical scale (a filter cutoff morphs by octaves, not hertz). Routing and discrete settings never change. Below the pad, seeded **mutation** nudges knobs and Sequencer/rack steps by an Amount from the captured original: same seed and generation, same result, downbeats protected, and **Return original** always gets you back. Device macros capture too, the XY pad itself takes modulation and MIDI Learn (right-click X/Y), and **Auto-mutate** steps the mutation every few bars while something plays.
- **Scenes** — capture combinations on colored pads. Launch by click or MIDI, drag pads to reorder and optionally advance after a chosen number of bars. **Pin** a card to protect it from scene changes; variation loops swap at the same beat position with a short crossfade.
- **Crossfader** — move between two groups of playing sounds and racks.
- **Waveform editing** — drag the top corners for fade length, bend the curves continuously and trim down to one decoded sample.
- **Performance inspector** — footer **Perf** shows live FPS/frame time (production included), ranked expensive cards with estimated ms and DOM/canvas size, and a Pause visualizers switch.
- **Stretch and resample** — compensate for pitch changes as you change speed, or record the processed master into a new loop. **Export** in Files captures the mix as WAV/MP3/FLAC for a chosen number of bars, optionally with per-card stems in a zip. Right-click any card and choose **Print to Sound** to capture its processed output, downstream effects included, into a new sound card (one cycle plus effect tail). Right-click a looping sound card and choose **Rewrite loop each cycle** to print that processed output back into the card itself every cycle, so the loop gradually mutates through its own effects (peak-capped; right-click again to stop). The **Playhead** start point is saved with the card and project.
- **Devices (Dream Synth)** — select a patch and press **Create Device** to collapse it into one front-panel card with four macro knobs (Brightness/Echo/Decay/Space by default, renameable, each driving any inside knobs over a chosen range). Double-click or press **Open** to choose each macro’s slot and control. **Knob** adjusts continuously, **Switch** toggles minimum and maximum, **Pad** holds maximum until released, and **Display** shows the value. Changing slots keeps existing mappings. Audio, note and modulation ports connect to the exposed cards inside. During playback, right-click a device with audio outputs and choose **Print to Sound** to record four bars plus effect tails. Shared downstream effects can include other sounds. Devices nest inside devices, duplicate as independent copies, save to **Files → Devices** for reuse, and export as portable `.soundthing-card` presets with their insides and audio.
- **Snapshots + groove + similar sounds** — **Files → Snapshots** keeps named save-points on a branching timeline: preview one, **Restore** it (the current canvas auto-snapshots first, so nothing is lost) or **Branch from here** to explore a fork. Right-click a sound card → **Extract groove to Sequencer** detects its hits and builds a Sequencer that plays with the original timing feel (early/late offsets + velocities; **Amount** dials from straight grid to exaggerated). **Files → In canvas → Map** plots canvas and folder sounds by character (dark→bright, short→long) — near dots sound similar, and a selected sound lists its nearest cousins with match %.
- **Save** — the canvas autosaves in your browser, and projects export as portable, self-contained `.soundthing` files. Saved projects carry a snapshot of the current theme (Settings → Appearance can turn that off); opening one offers **Use for this project** / **Save to my themes** / **Keep mine** instead of silently changing your look. Themes also export/import as standalone JSON for backup and sharing — duplicate names import as “Name 2”, never overwriting.

## Try it

SoundThing runs in the browser. To run it locally:

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Requires Node.js 20.19+ or 22.12+.

## Basics

1. First visit loads a demo project — press **▶ Play** for the full mix, or open **Scenes** and launch **Intro** (auto-advances Intro → Groove → Full). It showcases the current app: SYNC bass with beat ticks + section-automation dip, reversed hats through Tape, arp with Playhead start + pitched backwards head through the Slicer, **Dream Pluck** device (Looper granulator + Delay behind macros; double-click to open), Chain swing/seeded Chance/step region, Sequencer swing + send-to-Delay row (tails ring), **Morph** XY (auto-mutate on), **Note Player** (press Play to arpeggiate the pluck), event wire randomizing the Slicer every 4 bass loops, and Export in Files (WAV/MP3/FLAC). Edit anything to make it yours, or clear it from the banner.
2. Drag across a waveform to select a region; play it one-shot or looped. **+ Head** adds up to three extra playheads (2–4 total), each looping its own slice at its own speed, direction, pan, **pitch** (semitones, independent of speed), granular **Hold** freeze, and speed-envelope end — and every note (piano, computer keys, MIDI, note wires) retriggers all heads together.
3. Every sound card already plays loops and pitched notes; turn one into a drum rack if you like, add Chain/Sequencer/effect/modulator cards from the toolbar, and wire cards together by dragging a wire onto another card (anywhere on its body connects) or clicking a port and picking a compatible target from its connect menu.
4. Set the master **BPM** to sync loops; the master limiter (on by default, true-peak ceiling in dBTP) keeps the mix from clipping, runaway feedback auto-mutes, and **Mute** (Ctrl/⌘+.) is an always-available emergency mute.

Double-click a knob to reset it. Press **?** for keyboard shortcuts; **Ctrl/⌘+D** duplicates the selected card(s). The bottom panel is the transport: Play/Stop/Panic, master BPM with **Tap**, master volume, **EQ** (bypassable master EQ) and the limiter. Full how-to for every feature: **[User guide](./docs/GUIDE.md)**.

## Status

Candidate 0.248.0, alpha. Built with React, TypeScript, Vite, and Tone.js. Most of the code was generated by AI; I directed the design, requirements, testing, and iterative refinement.

## License

SoundThing is free and open-source software under the [GNU General Public License, version 3 or later](LICENSE) (GPL-3.0-or-later), to the extent the relevant rights are held. You may use, study, modify, share and sell the software under its terms. Distributed covered derivatives must preserve the applicable GPL freedoms.

Your original music and creative work are yours. SoundThing claims no ownership or royalties over them. Third-party components and bundled assets retain their separate terms; see [Third-party notices](THIRD_PARTY_NOTICES.md).

## Documentation

- [User guide](./docs/GUIDE.md) — detailed how-to for every feature.
- [Maintenance guide](./docs/MAINTENANCE.md) — current state, candidate history, code map, persistence/format details, known limitations.
- [Design document](./Design-v0.1.0.md) — product vision and principles.
- [Build specification](./build-spec.md) — milestones and acceptance criteria.
- [Technical decisions](./docs/decisions.md) — voice engine comparison and measurements.


**Performance page:** **Perform** opens scene pads + Morph, DJ decks with crossfader, and a footswitch view (keys 1–4) over the canvas.
