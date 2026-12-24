# Soundthing: Initial Design v0.21.0

- **Artifact:** Initial design
- **Version:** 0.21.0
- **Status:** Living design document, reconciled against shipped candidate 0.255.1 on 2026-12-22. Sections below mix shipped behavior, design rationale and still-open ideas; where a heading or paragraph says "future/planned" but a shipped note has been added, the shipped note is current. MAINTENANCE.md is the operational record of what exists; README/GUIDE describe how to use it.

**Reconciliation summary (0.289.0):** shipped since the older backlog text was written — merged sample+instrument cards (740px wide, head knobs contained), Chain (renamed from Pattern) with nesting/repeats/lanes, Speed/Chance/Swing/Gate/Reverse/Loop knobs, per-step Chance/Every/Gate/Region, Start/End/Playhead and seeded Chance; Sequencer channel rack with Gate/Toggle/Lock/Send effect rows, Euclidean fills, Timing Tightness/Swing and captured raw offset/velocity/duration; Scenes with pin/variation/loop range; Crossfader; Dream Synth nested devices with macro panel slots and easier inside editing; Make synth with noise/transient layers, manual root/cycle and A/B origin; effect consolidations (Delay Echo/Spectral/Granular with Taps, Drive Clip/Fold, Slicer Shuffle/Stutter, Degrade Crush/Noise, segmented mode buttons highlighted when active); Resonator/Tape/Granulator Cloud-Sea-Looper/Vocoder/Frequency shifter (+Hold)/Note Echo/Note Player (+Hold; Chord/Scale removed); envelope follower and event wires v2 (markers/thresholds/every-N/Chain advance); Morph XY + seeded mutation + auto-mutate + modulation/MIDI-Learn targets; multi-playhead with per-head pitch/hold/speed-end and all-heads note triggering; section Level/Pitch automation; spectral editing view; non-destructive Reverse toggle; playhead-phase modulation; persisted Playhead start (Playhead = sample start, Start/End = selection); Print to Sound and Rewrite loop each cycle; Recent actions (one store: notes/pads/knobs/mutes/scenes, editable timeline, replay); export mix/stems WAV/MP3/FLAC from Files; wire bypass (right-click); portable themes; Snapshots inside Files; sync that derives original BPM from loop length with live toggle, beat ticks, phase meter and Align; audio safety (emergency Mute, −1 dBTP limiter, auto-mute); Performance page (Perform in transport: Scenes/Decks/Footswitch). Since then also shipped: Vocoder external carrier + Envelope→LFO, Chain p-locks/wait-cue/clip-launch/events/copy, spectral Stretch/Morph/To synth, cross-synthesis + physical modeling (both playable), offline Fast render (widened to Sequencer/Chain/rack/Device/modulation), Bus/Macro XY + macro knobs, Live Input (Mic/Line raw + Tab audio, silent capture), Moments panel, compatibility cleanup (writer always format 106, loader 1–106 shape/value validation, legacy migrations deleted), known-BPM filename/metadata import, knob right-click automation/bookmark everywhere, per-pad piano rolls synced FL-style with steps, embedded Sequences, utility FX (Saturate/Modulation FX/Pitch shifter/Transient/Gate), OTT compressor mode, paired audio+MIDI capture, DJ decks, timing system (meter/tempo ramp/clock rates/latency), linked reversible transforms, Mute replacing Panic, MIDI file import/export + external MIDI output (0.288.0, scope changed by Alex), multi-input routing to separate Live Input cards (inputs 1–8/pairs, shared device stream), and wider Fast render (utility FX/Resonator/Synth notes/decks/static Morph) (0.289.0). Still genuinely open: real-hardware acceptance (mic/interface/MIDI/Firefox), remaining Fast render coverage (Note Player/effect rows/envelope modulation/section-spectral-head/Live Input), and exploration leftovers (granular freeze/live granular, call-and-response, multisample layouts, drifting loop memories).
- **Development workflow:** [Development State Machine Workflow v1.6.0](https://github.com/KRMRGold/Meta-Modules/blob/main/workflows/Development-State-Machine-Workflow.md)
- **Workflow adoption:** Soundthing initially adopted workflow v1.6.0. It follows the current canonical version by default; this records the starting point, not a permanent version pin.
- **Collaboration guidance:** The applicable [Meta-Modules](https://github.com/KRMRGold/Meta-Modules) are summarized in Section 11.

## 1. Vision

Soundthing is an instrument-centered music creation environment built around an infinite spatial canvas rather than a conventional timeline-first DAW.

Sound things are self-contained, independently playable musical objects. Each sound thing is its own instrument or sound-making unit, with its own playback behavior, controls, and optional processing. Users can play them individually or in combination.

The canvas is the shared spatial workspace where sound things live. It provides a place to create, arrange, select, inspect, and interact with them; it is not itself the instrument, and it is not a conventional timeline. A sound thing remains an independent playable object wherever it is positioned on the canvas.

The goal is not to recreate an existing DAW feature for feature. Soundthing draws inspiration from the immediacy of DJ stations and instruments, the creative depth and routing of Ableton Live and Reason, the sample-focused workflows of Renoise, and the sequencing and production flexibility of FL Studio. It should bring these ideas together in a spatial, approachable interface that is easy to begin using and reveals deeper capabilities as users need them.

SoundThing prioritizes creative capabilities the user finds missing, awkward, or financially inaccessible in existing DAWs and hardware loopers. It is a personal experimental musical playground as well as a practical instrument; playful features are welcome for their own creative value. Conventional DAW feature parity is not a goal.

### Capabilities over card types

Explore freely through concrete, playable experiments; let actual use reveal useful interactions, redundancy and missing capabilities. A new card is not a permanent commitment to a new product concept. Consolidate overlapping cards and controls when that makes the instrument easier to understand and use. Preserve valuable musical behavior and saved projects; discard experimental interfaces that no longer serve a distinct purpose. Use the developer Playground and progressive disclosure to test increasingly capable cards without crowding common performance controls. Revisit card boundaries after substantial exploration, without forcing consolidation or a predetermined architecture.

### Live-looping workflow

SoundThing should feel like an instrument you can sit down and play. The core experience is a flexible multilooper. Record or bring in a sound, loop it, and build new layers while the rest keep playing. Let each loop use its own length and choose whether it plays freely or follows the shared clock. Add loops as the performance needs them, with practical limits guided by audio stability and available resources.

Use DAW-style waveform editing, slicing, and effects when they help shape a loop during a session. Use the canvas to keep loops, instruments, and their connections within reach. Keep the basic record, play, and layer workflow quick, with deeper controls available as the session grows.

The [KeyStep Pro](https://www.arturia.com/products/hybrid-synths/keystep-pro/overview) is a reference for hands-on sequencing. Independent MIDI and drum patterns, quick pattern changes, and scenes are directions to explore alongside audio looping.

A good design check is whether a player can lay down a rhythm, bring in a second loop of a different length, play a part over both, and change one layer while the others keep going.

## 2. Workstation and Infinite Canvas

- The canvas is the shared spatial workspace in which sound things live.
- Each sound thing is an independent, playable entity with its own controls and playback behavior.
- A sound thing can be played, stopped, and configured on its own, and multiple sound things can play simultaneously.
- The canvas provides the context for creating, arranging, selecting, inspecting, and accessing sound things.
- Moving or arranging a sound thing on the canvas does not, by itself, change its musical behavior.
- Related sound things remain visually independent by default; users can inspect relationships and navigate between related objects when needed.
- Sound things can be connected with visible wires to establish relationships such as synchronization, audio routing, sidechains, or control/parameter links.
- Connections should communicate what they carry; audio, sync, and modulation/control links should be distinguishable rather than treated as one ambiguous kind of wire.
- Workstation-level controls may coordinate multiple sound things without replacing their individual controls or settings.
- Processing and routing relationships should be visible on the canvas while remaining understandable at a glance.

The canvas is not a timeline and is not itself the instrument. Musical sound is produced by the sound things and their connected processing/modulation components; the canvas is the spatial environment that holds and organizes them.

### Collapsible workspace panels

Small **Files** and **Settings** buttons in the toolbar open panels from the left and right edges, respectively. Each panel opens independently and takes zero canvas width when closed.

- **Files (left)** is a sample browser inspired by Renoise and F-2. Choose a folder or drop one into the panel. Browse with a visible path and a filter. The parent control moves up inside the chosen folder and opens the chooser at its root. Drag a sample onto the canvas to make a sound card, or audition it from the list. Browsing uses local file references and reads bytes on preview or import. Drop selected waveform audio or a drum pad into Files to save a WAV with its fades. Ask for folder write access when saving, and offer a save dialog or download when direct writes are unavailable.
- **Settings (right)** holds project actions, storage, theme controls and device setup. Open, save or restore a workspace from Project. Choose a MIDI controller and test it with visible input feedback. Choose a microphone or audio input and check its signal with a level meter.

### Canvas interaction refinements

- Adding, importing, duplicating or dropping a card must leave all existing card positions, group offsets and canvas viewport unchanged. Place the new card at the intended position if free; otherwise find nearby free space for the new card only. Explicit Arrange and user-driven movement remain separate actions. Do not use global overlap resolution as a side effect of insertion.

- Box-select multiple cards and delete them together with Delete or Backspace, without triggering deletion while editing a control or text field. Preserve undo and unaffected cards.
- Make selected audio regions, pads and compatible sound things transferable between cards using consistent drag-and-drop behavior. Preserve the source by default; explicit move behavior can be discussed.

### Spatial organization and connection visibility

- Allow named, optionally colored collapsible groups of cards. Grouping should preserve musical behavior and internal spatial layout. Keep grouping reversible and allow users to move, select, expand or collapse a group without interrupting playback.
- Provide optional wire visibility filters by connection type (audio, synchronization, sidechain, modulation and future musical events). Selecting a card should make its connected objects easy to identify; support navigating to a connected card or exact target parameter even when its group is collapsed. Hiding a wire is visual only and must never disconnect it.
- Duplicate a selected connected group as an independent variation, remapping internal connections to the new cards and preserving shared audio assets. Make the policy for external links explicit; do not silently modify the original graph. Discuss nested groups, external connections and selection boundaries before implementation.

## 3. Sound Things

A sound thing is a playable sound object with its own configuration and behavior. It is created by dragging an audio file from a folder or file manager onto the canvas. The file can be dragged in from outside the visible application/canvas; dropping it creates a sound thing on the canvas.

Sample cards expose an independent semitone Pitch knob alongside Rate/BPM. Pitch shifts the audible signal without changing the transport rate, loop duration, or synchronization settings. The initial range is ±12 semitones; zero bypasses pitch processing. Both sample and instrument Pitch controls support saved knob positions.

A newly created sound thing can be used as an instrument, a loop, or another kind of sound-making object. The imported audio is the starting material, not a fixed instrument category. Its playback mode and configuration determine how it is used.

Examples include a looping sample, a sample played as a pitched instrument through MIDI, a sliced sample mapped to drum pads, a waveform-based instrument, or a recorded/live-looped sound.

A sound thing has its own identity, playback behavior, controls, and configuration. Multiple sound things can reference one shared audio source while keeping their own independent settings.

### Unified audio instrument and playhead controls

**Direction confirmed 2026-12-22; Playhead knob + Recorder retirement shipped 0.232.0.** Keep the existing Sound card as the primary sampler, pitched instrument and live looper. Explore extending its existing recording and overdub workflow rather than introducing a separate Looper card. Consider flexible recording length (first take or specified bars), variable-speed recording, feedback overdubbing and independent loop layers using multiple Sound cards. Preserve existing extraction, routing, editing and multi-playhead behavior; do not require all advanced controls to be visible at once.

- **Shipped (0.233.0):** Playhead phase (0 at Start, 1 at End) is a modulation source — sound cards expose a modulation-out port and wiring it to a knob sweeps that knob each loop cycle (strength/invert per mapping, format 83).
- **Shipped (0.232.0):** Playhead knob after End on Sound cards, plus H2–H4 playhead % knobs after each extra head's End (phase, format 82). Start and End define the region; Playhead seeks within it without changing those boundaries. Keep the waveform marker and knob consistent, and distinguish the editable position from the running playback readout.
- Explore MIDI Learn, parameter bookmarks, automation and LFO modulation for position. Define behavior under continuous modulation, tempo sync, reverse, pause and repeated triggering; avoid clicks or uncontrolled voice restarts. Scrubbing, granular reads and ordinary seeking may require distinct playback behavior.
- Explore independent head speed, direction, position and pitch where musically meaningful; use common control semantics and progressively reveal per-head detail.
- **Shipped (0.232.0):** standalone Recorder card retired, no replacement Looper; old decks migrate each recorded track to a sound card on load (empty decks removed).
- Expose a running playback head's normalized phase (0–100% of its selected region) as an optional modulation **source**, separate from its editable Playhead destination. Map it to filter cutoff, granular density, crossfade, another head's position or automation phase through the existing parameter mapping infrastructure. Define direction, wrap, pause, discontinuity and sync semantics; avoid instantaneous cycles and distinguish continuous phase tracking from seek commands.

### Future instrument-style card presentation

- Favor compact, approximately square sound cards that feel like playable hardware instruments or modular rack units rather than long forms.
- Keep important performance controls visible and directly accessible; use rotary knobs instead of sliders where they suit the parameter, while retaining readable values, precise input and accessible keyboard operation. Keep waveform editing and other controls in the form best suited to their purpose.
- Aim for consistent visual and interaction conventions across sample cards, instruments, drum racks and effects. Use expandable detail for secondary or advanced controls rather than crowding the main surface.
- Functionality and reliable audio behavior come first. Defer the comprehensive card redesign until the main instrument capabilities and controls are sufficiently mature. Keep parameter values, ranges, units and audio behavior independent of their presentation so the later redesign can reuse existing functionality without rewriting the audio engine.
- Exact dimensions, appearance, and control arrangements remain open for experimentation. [VCV Rack](https://vcvrack.com/Rack), [Reason Rack](https://www.reasonstudios.com/reason-rack) and physical samplers are visual/interaction references for distinct, playable front panels, tactile knobs, faders, meters and ports. Explore real card variants in the appearance playground before adopting defaults; retain SoundThing's free spatial canvas rather than requiring a rack grid.

**Adopted appearance baseline (user-confirmed playground export, 2026-12-15):** Desktop card width 530 px, minimum height 100 px, padding 9 px, square card corners, 34 px rotary controls, 28 px buttons, 80 px normal waveforms, 11 px labels, four effect knob columns, 50 px drum pads with zero gap, 35% card shadow, gradient enabled, and labels above knobs. Retain the exported original palette and existing newer color/filter-graph preferences. Playground arrangement defaults: 20 px spacing, five columns, grid and wires enabled. The exported sample card coordinates are playground-only and must not replace a saved project's positions. Keep the existing narrow-screen width adaptation and functional interaction states. Store the baseline in shared defaults used by the playground and live UI; playground experimentation remains reversible and isolated.

**Theme and shared control contract (user-confirmed 2026-12-15):** Equivalent controls use the same component and theme tokens by default; card-specific differences must be intentional. Start, End, Fade In and Fade Out support the shared knob's adjustment/reset and position bookmarks while retaining valid sample boundaries. Visible sliders share a fitted handle, track and active fill, with vertical orientation for automation steps rather than a separate style. The workspace Settings theme editor owns color and gradient preferences (including waveform background, knob gradient endpoints, slider and wire colors). Named themes can be created from the editor or playground and selected in Settings. Persist the active theme, unsaved color edits and named themes locally in the browser; do not modify the audio project or transfer preview geometry when saving a color theme. The playground retains isolated experimental settings, individual reset buttons, and Original / Reset appearance in its main toolbar, using current workspace colors and adopted geometry as the baseline. Browser clearing or a different origin/profile may remove or separate these preferences.

**Portable themes (approved 2026-12-15; shipped 0.226.0):** Settings → Theme exports/imports standalone theme JSON (strict bounded validation, duplicate names import as “Name 2”), and saved projects embed a theme snapshot by default (include-theme preference in Settings). Opening a themed project offers Use for this project / Save to my themes / Keep mine; the snapshot is preserved across re-save and reload, and is advisory metadata with no format bump so older builds open the project and ignore it. Original plan: Keep the browser's named theme library and active appearance as the everyday default. Add an optional project-level embedded snapshot of the selected theme (name, versioned color/gradient values), so saving and sharing a `.soundthing` project can carry its appearance without requiring a separate upload. On open, offer to use the embedded theme for the project or import it as a reusable local theme; never silently replace the recipient's active global theme or existing named themes. Preserve the embedded snapshot across save/open even if the local theme is renamed or removed. Projects without a theme continue using local appearance. Also support lightweight standalone theme JSON import/export for backup and transfer, with validation and explicit name-conflict handling. Do not embed the entire local theme library, audio, or playground layout in theme data; do not require accounts, cloud sync, or repeated uploads.

### Discoverability through use

User feedback: the current overdub and region controls are difficult to understand from seeing and using the cards. Treat usability and discoverability as ongoing functional requirements, not as visual polish deferred until the hardware-inspired redesign. A user should be able to learn the core workflow by interacting with it, without reading a manual.

- Make overdubbing visibly mean adding audio over an existing recording. Identify the destination and recording source, indicate ready, armed, recording, and completed states, and make the latest layer reversible. Preserve loop-boundary recording behavior in Loop mode; support One-Shot overdubbing over one playback pass as a future enhancement, with clear start/end behavior. Verify both modes and cancellation/undo.
- Distinguish the selected waveform range from the sequential clips of a combined sound card and from simultaneous overdub layers. Prefer concrete labels such as “Zoom to selection”, “Drag audio”, “3 clips”, “Record from”, and “Undo last layer” where they accurately describe the action. These are provisional UI labels, not persisted-schema changes.
- Keep the main controls understandable at a glance. Use concise contextual help, accessible tooltips or focusable explanations, and feedback at the point of interaction; do not add permanent instructional clutter. A user should not need to guess why an action is unavailable or whether a recording has started.
- Check the interface by attempting realistic tasks without reading documentation: select and play part of a waveform, combine clips sequentially, add an overdub layer from another card, undo it, and export audio. Confirm that the controls and outcomes are recognizable with minimal explanation. Automated state/behavior checks complement rather than replace normal-use feedback.

### Performance controls and parameter bookmarks

- Use rotary controls for Rate and per-pad Level, retaining precise values and keyboard access. Double-click every knob to restore its documented parameter-specific default; do not clear saved positions when resetting.
- Allow several saved positions per knob, with an accessible save, recall and remove interaction and compact visual marks showing the saved positions. Persist them with the card, keep duplicates independent, and support undo where appropriate. Exact marker layout and gestures remain open for discussion.
- Drum pad Level, Pitch, Fade In and Fade Out keep bookmarks on the pad sound so moving it also moves its bookmarks.
- Keep BPM and timing controls readily discoverable during play, including a direct way to establish Original BPM and see why a control is unavailable. Retain the existing relationship between rate and BPM; avoid a separate competing speed control.
- Align disclosure arrows and labels consistently across cards, particularly Silence. Make unfamiliar nodes and their role understandable through concise labels and contextual feedback.
- Improvisation first: keep frequently used controls at hand and progressively reveal deeper editing; do not wait for the final hardware-style redesign to repair interaction friction.

### Live performance controls and reusable configurations

- Provide direct Mute and Solo controls for applicable sound-producing cards, racks and their channels. Make their scope and active state clear; discuss whether muting retains a running pattern's phase and how solo interacts with shared effects and other soloed objects.
- Give sound cards a stereo Width knob with 100% as the reset value, 0% as mono and 200% as the upper limit. Apply width before panning. A mono source retains its center level at any width.
- Support MIDI Learn for all applicable performance controls, including knobs, transport, pad and pattern controls, effects and modulation parameters. Reuse the parameter registry and existing MIDI mappings where appropriate. Show mappings and provide learn, remove and conflict handling. Support soft takeover (pickup) for absolute hardware knobs so touching a mismatched control does not abruptly change its value; handle relative encoders appropriately. Retain mappings through project save/open and define duplication behavior.
- Provide a clearly reachable Panic / All Notes Off action to release stuck voices and clear held-note state without deleting patterns, audio, or parameter settings. Define the treatment of running transports and effect tails separately.
- Explore a performance mode that reduces visible editing controls while keeping playing, transport, critical controls, and a clear way to exit available.
- Save an editable single-card preset through Files, including required audio. A `.soundthing-card` loads as an independent editable card with its own settings. Projects preserve cross-card connections and workspace MIDI assignments.

### Reusable custom instruments built from cards

**Shipped as Dream Synth devices (0.219.0, panel slots 0.221.0).** Original direction: let musicians assemble their own devices by grouping existing sound things, effects, sequencers and modulators. For example, select a sampler, filter, delay, reverb and LFOs, group them as a named instrument, and expose a small set of chosen performance controls on its collapsed front panel.

- Expanded view preserves the constituent cards, their independent controls, internal wires and relative layout. Collapsed view presents the group's name, meaningful playback/trigger controls and user-selected parameters or macros; hiding the internals must not change the sound.
- Group, ungroup, edit, duplicate and save the resulting device as a reusable preset through Files. Loading a device creates independent settings, events, mappings and internal graph identities while sharing managed audio assets where practical. Preserve required assets and verify portability on save/open.
- Keep ordinary organizational grouping available without forcing every group to become an instrument. A reusable device adds an explicit front panel and, where needed, exposed audio/event/control ports. Define the external input/output contract, MIDI targeting, nested-group behavior, and treatment of external dependencies before implementation.
- Acceptance scenario: assemble a playable connected instrument, expose four chosen controls, collapse it and play, expand and edit a component, save and reload as a second independent instrument, then adjust the second without modifying the first. Confirm internal routing, modulation, event behavior, assets and mappings survive these transitions.

#### Dream Synth and nested devices

**Shipped in 0.219.0** (Alex approved the mock 2026-12-21): create device from selected patch, four assignable front-panel macros with range/invert, exposed audio/note/modulation ports, inside edit with breadcrumb, Files → Devices library, nesting and independent copies, portable device presets, format 76. Scope limits: modulation-in drives all macros (since 0.247.0; originally the first macro); saved-device library is browser-local (portable path is the `.soundthing-card` export); drag-from-Files is click-to-insert.

Confirmed design direction for future development. When someone asks for a new instrument or effect, first try building it from the existing cards. Add a built-in processor when the patch needs a capability the engine lacks. Ship useful patches as editable examples so players can open them, learn the wiring and save their own variations. References include [FL Studio Patcher](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/plugins/Patcher.htm) and [Ableton Instrument and Effect Racks](https://www.ableton.com/en/manual/instrument-drum-and-effect-racks/).

1. Select a connected patch and choose **Create Device**. Give it a name and choose which audio, MIDI, note and modulation connections appear on the outer card. Preview any external dependencies before saving.
2. Drag existing controls onto the front panel. Rename, resize, arrange and style them. Offer knobs, buttons, XY pads, waveform displays and a playable keyboard. Let a macro drive multiple targets with independent ranges and directions. For example, Blend turns one oscillator down as the other comes up.
3. Play the collapsed device as one card. Double-click its header to reopen the internal canvas. Both views address the same parameters and running voices. Allow hidden editors and visualizers to unmount without rebuilding the audio graph. Measure rendering and audio costs separately.
4. Save under **Files → Devices**. Drag an instrument into a new project or inside another device. Expose a child macro on its parent's panel. Reject recursive containment and show a clear path back to the outer canvas.

**Nested acceptance scenario.** Build Dream Synth from saw and triangle sources, a filter, LFO and reverb. Put two independent copies alongside a Sequencer and effects inside one groovebox. Play it from one MIDI controller, open one synth while holding a note, edit its filter and return to the groovebox. Verify uninterrupted sound, correct note release, independent copies, undo and a portable save/reopen with both levels intact.

#### Resonator card (shipped 0.198.0)

Add **Resonator** as a dedicated card in **Add → Effect** (Instruments & texture). Route audio into it and play tuned resonances with the on-card keyboard or MIDI. Each transient excites the selected notes, which ring out according to decay and damping. Reuse existing filter or comb processing where practical. MIDI key tracking for the ordinary Filter remains a separate idea. Compare [Ableton Resonators](https://www.ableton.com/en/manual/live-audio-effect-reference/).

- Support single-note, fixed chord, harmonic series and live MIDI chord modes. Expose tuning, decay, damping and wet/dry first. Explore spread, detune, brightness and output trim as secondary controls.
- Feed rain, taps or a drum loop into the card. Hold a chord, change voicings, then release the keys. Check pitch accuracy, smooth retuning, bounded feedback, predictable tails and Panic. Verify bypass, modulation, duplication and project save/reopen.

### Momentary performance effects and transitions

- Provide beat repeat, rolls, stutters and momentary reverse/gate performance actions for applicable sounds and groups. Choose rhythmic divisions and hold/release the action while the underlying transport continues. On release, resume the expected phase of the original pattern or loop. Support MIDI mapping and optional quantized triggering; discuss capture source, repeat boundaries and transitions before implementation.
- Provide a standalone crossfader card for DJ-style transitions between assignable A/B sounds, racks, groups or scene combinations. Let both sides continue playing; expose crossfade position as a MIDI-learnable and automatable parameter. Evaluate linear/equal-power curves, signal ownership and routing so a sound is not unintentionally doubled or muted.
- Provide preset morphing between saved compatible parameter configurations of a card or reusable instrument. Interpolate supported continuous parameters, respect meaningful units/scales and allow MIDI Learn, bookmarks and modulation of the morph amount. Preserve both endpoint configurations; discuss discrete parameters, graph-changing settings and live overrides separately.
- Extend the preset morphing experiment to a captured set of knobs across cards or within a Device: one control interpolates two named states, with an optional XY control blending four compatible states. Reuse bookmarks, macros, Crossfader and modulation where useful; preview the affected parameters, preserve endpoints, allow cancellation/reset and avoid changing routing or discrete settings unexpectedly.
- **Shipped 0.237.0:** the Morph card captures four states (A/B/C/D) of selected cards (or all eligible on the level) and an XY pad blends their continuous knobs in each knob's own scale; routing/discrete settings are untouched. Seeded musical mutation (Amount/Seed/generation, downbeats protected, Return original) shipped with it. Still future: MIDI/modulation of the XY position, Device-macro and envelope/pattern capture, automatic loop-boundary mutation.

## 4. Audio Sources and Sampler Foundation

The sampler is the initial foundation for loading, recording, and manipulating audio.

An audio source is the underlying audio asset; it is distinct from the sound things that use it. Importing an audio file creates or registers a managed source that sound things can reference. If the original file is later moved or deleted from its folder, the imported source must remain available to sound things that already use it. A source must also remain available while it is actively in use. Removing one sound thing must not invalidate other sound things that reference the same source.

Multiple sound things can therefore share one underlying audio source without duplicating the audio unnecessarily. Their playback modes, slice maps, controls, and processing configurations remain independent.

A sound source can be used in different ways:
- Normal sample playback and looping.
- Pitched playback controlled by MIDI.
- Slicing and triggering individual regions.
- Mapping slices to a drum rack.
- Using waveform data as the basis of an instrument.

These are different uses of audio, not necessarily separate foundational instrument types. Optional effects, plugins, and specialized processing can extend them.

The initial design should establish a useful sampler and source-management foundation before expanding into more complex instrument types.

### Reverse playback

**Shipped (0.247.0):** non-destructive Reverse toggle on sound cards — selection plays End → Start for loops, one-shots and notes, extra heads flip direction, audio never rewritten, format 93. Drum-pad Reverse pad remains a destructive undoable edit; Tape and Slicer Shuffle also play backwards. Original proposal: provide a directly accessible Reverse toggle on applicable sound cards, initially sample cards, for non-destructive backward playback of the selected audio region in both One-Shot and Loop modes. Evaluate support for note-triggered instruments and individual drum pads as their playback models permit.

Playback direction belongs to the individual card or pad, not the shared audio source. Preserve independent forward/reverse variants, correct region boundaries and playhead direction, and direction settings across undo/redo and project save/open. Older projects default to forward playback. Evaluate direction changes during playback for predictable behavior and audible discontinuities; do not require the later hardware-style UI redesign before implementing reverse playback.

### Waveform editing refinements

- Ensure Start and End can reach the exact source boundaries, including in the compact waveform and zoomed views. Support selections shorter than the present 10 ms limit; choose a sample-accurate minimum that stays valid across playback, storage, rendering and the waveform UI. Verify tiny selections and safe looping.
- Add normalization of quiet selected audio for sample cards, instruments and individual pads. Prefer peak normalization with a suitable configurable target/headroom; handle silence safely, preserve the original shared source, avoid clipping the normalized selection and support undo. Waveform display should reflect the edited audio rather than merely visual zoom. Exact target and treatment of unselected audio remain open.
- Provide DAW-style waveform fade controls using the selected audio region as the clip, with no timeline requirement. Use distinct upper-edge handles for fade-in and fade-out length (horizontal drag inward/outward), and a separate visible curve/tension handle on each nonzero fade (vertical drag). Show the actual gain-envelope curve while editing, including in compact and zoomed views. Keep trim handles, beat markers and selected-audio drag targets distinguishable and independently usable; reveal or separate overlapping controls even at zero fade and short selections.
- Existing fade-length knobs and direct handles must edit the same settings. Provide a discoverable reset to zero length and a neutral/default curve; retain exact numeric and keyboard access. Keep the four existing curve choices (smooth, linear, slow, fast) compatible with older projects; evaluate continuous tension as an extension of the shared gain model rather than a display-only approximation. If continuous tension is added, version and validate persistence, preserve legacy curves, and use the identical envelope for playback, preview, rendered audio, transferred regions and convolution impulses where applicable. A fade edit must be non-destructive, independent of other cards using the same source, and undoable as one gesture. Do not introduce a separate gain fader merely to implement fades.
- Verify both directions at zero and maximum length, waveform edges, zoom/pan, selection trimming, adjacent fade handles, compact/expanded layouts, live playback and looping, instruments and selected drum pads, save/open, undo and export or region transfer. Keep loop-boundary crossfade separate from ordinary clip fades.
- Interaction references: [FL Studio Audio Clip fade and gain controls](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/playlist_audioclip.htm) and [Ableton Live audio clip fades and crossfades](https://www.ableton.com/en/manual/arrangement-view/). Adapt their separate length and shape gestures to SoundThing's standalone cards.
- When selecting a drum pad or slice, navigate the waveform to its region while respecting the current zoom amount. Retain manual zoom, Full and Zoom to slice controls; discuss the precise follow/pan behavior for slices wider than the view.

### Additional sampler and instrument capabilities

- **Image-to-sound (shipped 0.161.0):** drop a PNG/JPG/WebP/GIF to generate audio in Spectrogram (default), Brightness scan or Raw bytes mode; picture and mode save with the project (format 56). Original exploration: drag and drop a picture onto the canvas or a compatible card to generate editable audio with a waveform, preserving the picture/source and using the existing managed audio pipeline. Explore spectrogram synthesis (horizontal time, vertical frequency, brightness as energy) and direct pixel-to-waveform/wavetable mapping as distinct modes rather than committing to one interpretation. [ARSS / Photosounder](https://photosounder.com/arss/) is established prior art. Prototype duration, frequency range, level bounds, predictable rendering, large-image limits, undo and portable project saving before adoption.

- **Shipped:** adjustable loop-boundary crossfade (Auto default, up to 250 ms, blends the seam without changing loop length). Original proposal: provide an adjustable loop-boundary crossfade to smooth audible transitions between the end and beginning of a loop without altering the source. Distinguish it from playback fade-in/out and verify short selections, reverse and sync.
- Explore granular sampling as a playable sound mode or device that uses managed audio regions. Provide position, grain size, density, position variation (spray), pitch and scan speed controls where practical. Make compatible parameters automatable and MIDI-learnable. Evaluate voice/resource limits, overlap windows, stereo behavior and stable live playback.
- Explore automatic root-note detection for pitched samples with a visible manual root-note override and clear uncertainty for ambiguous or percussive material.
- Support optional musical scale and tuning controls, including alternate scales and microtonal tuning, without imposing a global key or tuning on independent instruments. Discuss how tuning relates to MIDI note identity, note effects and shared musical events.

## 5. Transformations, Variations, and Independent Objects

Modifying or transforming a sound thing can create a new sound thing while preserving the original. This is a central iteration workflow: users can branch into different sounds, settings, or instrument treatments without losing the earlier version.

For example, a user can create a loop from an imported sound, make a pitched instrument from the same source, and then create a sliced/drum-rack version. Each resulting sound thing remains independently configurable, while all can reference the same underlying audio source where appropriate.

Creating a variation should not automatically duplicate the underlying audio data. It creates a new sound thing/configuration that can continue referencing the shared source. A transformation that genuinely renders or edits audio may create a new audio source, but should preserve the source and sound thing it came from.

The system should distinguish between:
- Creating a new sound thing or variation.
- Creating or rendering a new audio source.
- Editing the underlying audio data.
- Editing an object's playback, slice, or processing configuration.

The default iteration behavior is non-destructive: create a new sound thing and keep the original. The exact UI for choosing other behaviors can be designed later.

## 6. Slicing and Drum Racks

Slicing and drum racks should follow the established interaction concepts and expected behavior of their Ableton Live and Bitwig Studio counterparts, rather than introducing unfamiliar alternatives without a clear reason.

- A sample can be sliced into regions and used as individually playable triggers.
- A sliced/drum-rack result is its own sound thing, separate from the original.
- The rack exposes slices as pads/triggers that can be played and configured independently.
- Slice definitions should reference the shared audio source where practical, rather than destructively cutting or unnecessarily duplicating the audio.
- The original sound thing and source remain available for further iteration.

The exact feature parity, controls, and mapping details should be investigated against the relevant Ableton and Bitwig workflows before implementation.

### Drum Rack: playable percussion and event looper

Keep the Drum Rack as a distinct playable card focused on pads and sample slicing, not a general-purpose Pattern Rack.

- Rack defaults and individual pads support Trigger (play through), Gate (release on key-up), and Loop while held (repeat the selected region until release). Retain pad pitch, fades, envelope, mute group and individually accessible volume control. Verify note release from mouse, keyboard and MIDI.
- Drag a populated pad directly out onto the canvas to create an independent sample or instrument, or into a compatible card. Retain the pad by default and preserve the selected region and applicable pitch, level, fades and voice settings. Accept audio dragged back into pads. Design a gesture that does not interfere with live pad triggering.
- Provide Record directly on the Drum Rack to capture pad events (timing, velocity and duration where relevant) as an editable repeating pattern. Finish recording and immediately loop it while other cards continue playing; support playing over it, optional overdubbing, undo and independent free or synchronized timing. Audio rendering remains a separate option.
- The existing + duplication gesture should copy the rack, sounds and recorded pattern so the copy can independently vary pitch, timing, tempo, swing, pad sounds and loop length. Preserve the original and its ongoing playback. Exact launch behavior, quantization, transport and pattern-edit controls remain discussion topics.
- Prior-art reference: Arturia BeatStep Pro and existing pad/sampler workflows; use them for hands-on play and recording without requiring a global arrangement timeline.

### Sequencer card (shipped; formerly Pattern Rack): connected instruments and pattern sequencing

**Shipped as the Sequencer card (0.121.0, effect rows 0.199.0, Euclidean 0.212.0).** Original proposal: introduce a separate Pattern Rack card inspired by the FL Studio Channel Rack and the Arturia BeatStep Pro's hands-on sequencing. Its purpose is to combine multiple independently configurable sound channels with a compact pattern sequencer. The Drum Rack remains a separate playable instrument. A workspace can contain many independent Pattern Racks, each with its own channels, recorded parts, playback, BPM, swing and loop length. No single global channel collection or arrangement timeline is required. Racks may play together freely or synchronize when desired.

- **Connected cards are the primary Pattern Rack workflow (user-confirmed 2026-12-14; supersedes the earlier copy-first rack design).** Connect the rack's musical event output to an existing sample, instrument or compatible Drum Rack without moving or copying that card. Connecting a new destination creates a named channel row in the FL Studio-style editor; each row has its own note/trigger output and can be wired to additional compatible destinations for layering. A linked destination retains its own sound settings, position, playback controls and audio/effect routing; edits to it immediately affect sequenced playback. The Pattern Rack owns pattern/event data and sends musical events, not audio. Multiple racks may address the same destination independently; define event ownership so stopping one rack does not release another rack's notes. Disconnecting a destination retains the channel/pattern, releases only its outstanding notes, and allows reconnection. Deleting a destination leaves an identifiable unassigned channel rather than losing musical data.
- Independent copies remain an optional explicit variation workflow: create independent sound cards/configurations sharing managed audio assets where practical, and wire the copied channels to them. Ordinary card duplication remains independent; do not silently link or duplicate destinations. When duplicating a Pattern Rack, copy its patterns independently and make retaining versus remapping destination references explicit. Nested racks remain open.
- Provide a compact FL Studio-style step/pattern editor, optional per-channel piano-roll editing, live event recording, looping playback and independent transport, tempo, length and optional synchronization. Keep detailed editing within the rack's context rather than requiring a separate global MIDI editor. Support multiple channels playing together while the rest of the SoundThing canvas remains usable.
- Each recorded channel/part has its own directly accessible Pitch, Level, Timing, Tightness and Swing controls where applicable. Adjust one part while the others continue playing; use the shared timing semantics in Section 9. For common timing corrections, no piano roll or note-by-note editing should be required. Detailed editing remains available for precision.
- Duplicate the Pattern Rack and its pattern/settings for independent variations. Preserve editable event data rather than requiring audio bounce. Allow independent loop lengths per recorded channel, including different beat counts at the same BPM (polymetric patterns). Each part wraps at its own boundary and retains its own phase; rack playback must not truncate longer parts at another channel's loop boundary. Prefer a common rack tempo initially, with independent rack tempos and optional synchronization. Exact per-channel tempo behavior, routing, quantization, and how instruments receive notes remain open.
- Both racks should remain independently playable, editable, transferable, duplicable and connectable without a global timeline. Share event timing and parameter infrastructure where useful; keep their UI and roles distinct.

Prior-art references: [FL Studio Channel Rack](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/channelrack.htm) for compact channel sequencing and [VCV Rack](https://vcvrack.com/manual/) for patchable sequencers and independently positioned instruments. Combine these interaction patterns without imposing a global channel rack or moving cards into a container.

### Shared event recording and musical variation

Use a common reusable event-recording and scheduling foundation for playable instruments, Drum Racks and Pattern Racks. Record note/pad identity, onset, duration, velocity and appropriate release information from both MIDI and computer/pointer performance. Preserve original event data and apply timing controls non-destructively. Support optional metronome and count-in; free improvisation should not require either. Provide step/note probability as an optional creative control while retaining deterministic playback when probability is 100%. Consider reproducible randomness for save/open and rendering. Support differing channel loop lengths and uninterrupted looping while recording other parts. Reuse existing voice and clock infrastructure where appropriate; verify note-on/off handling, held notes across loop boundaries, overdub, undo and scheduling before acceptance.

**Musical mutation (shipped 0.237.0 as Morph-card mutation; loop-boundary automation still future):** Extend seeded randomization and Euclidean patterns with gradual changes at selected loop boundaries. Explore mutation amount, frequency, probability, protected steps/parameters, seed, and return to original. Apply first to Sequencer steps, then evaluate Chains, sample-region settings and effects. Keep the original pattern recoverable; distinguish temporary evolving state from saved edits and support deterministic replay when desired. Test several repetitions while unrelated parts continue.

### Chain card (shipped; formerly Pattern Card): modular arrangement and pattern chains

**Shipped as the Chain card (Pattern prototype 0.76.0; renamed Chain with nesting/repeats/lanes in 0.193.0).** User-approved for exploration on 2026-12-15. Inspired by the [Renoise Pattern Sequencer](https://tutorials.renoise.com/wiki/Pattern_Sequencer) and [Ableton Live Follow Actions](https://www.ableton.com/en/live-manual/12/launching-clips/), provide an independently playable card containing an ordered sequence of musical objects rather than imposing a project-wide timeline.

- Drag existing patterns, connected Pattern Racks, or audio/waveform regions into a sequence of entries. Reorder, duplicate, remove, repeat, and choose the duration of entries without moving their source cards. Show the current entry and provide direct entry launch, skip, play, stop, loop, local BPM and optional clock synchronization. Explore automatic advancement at the configured beat/bar or clip boundary.
- Prefer explicit references to existing objects for the first prototype, preserving source editability, routing and positions. Explore explicit independent copies for variations. A reference to a waveform must identify the intended region or audio object; distinguish event playback from audio playback and avoid accidentally doubling audio.
- Pattern Racks sequence simultaneous instrument channels; Pattern Cards sequence musical objects over time; scenes recall combinations of objects. Keep these responsibilities distinct and reuse the existing transport, clock and event ownership infrastructure where practical. Multiple Pattern Cards should be independently playable.
- Explore nested Pattern Cards later for reusable sections or recursive arrangements. Require cycle detection and bounded nesting before permitting this. Define timing, repeat and stop behavior for shared targets and nested sequences so one sequence cannot unintentionally stop another object's playback or leave held notes behind.
- Preserve sequence order, repeats, durations, references and required assets in projects. Missing targets should remain identifiable and reconnectable; no silent destruction of arrangement data. Exact interaction model, boundary policy for overlapping entries, copies, and archive compatibility remain open for prototyping.

**Next exploration (2026-12-22):** Evolve Chain as a local arrangement of playable objects rather than adding a separate arrangement card by default. Compare the existing ordered parallel lanes with a clip-launch view, direct launch/queue actions and independent lane looping. Shipped 0.249.0: per-step Chance/Every (conditional)/Gate knobs with badges and duration preview bars, selected-step Beats/Repeats knobs, launch-from-step, and Chain-level Speed/Chance/Swing/Gate knobs with Reverse and Loop (play-once) toggles (format 95). Remaining: per-step region/position, parameter p-locks beyond gate, wait-for-cue, phase-preserving restart, Chain Start/End/Playhead. seeking or reversing musical events requires different semantics from seeking audio. Keep nested Chains independently playable, and preserve the ownership rules for shared targets. Test a composition with independent rhythmic, melodic and free-running parts, including manual intervention while other parts continue. Retain the free canvas, and consolidate or discard experimental views based on actual use. No global timeline or new card type is required.

### Scenes and musical combinations

Provide an optional way to remember and recall combinations of existing cards and patterns (working concept: scenes). Capture which objects are playing and optionally their parameter settings, including independent rack patterns and timing. Recall and launch combinations without introducing an arrangement timeline or compulsory global clip grid. Explore a small scene card or another compact accessible representation. Keep scenes, individual knob bookmarks and reusable card presets distinct. Discuss which states to capture, references versus snapshots, handling deleted cards, start/stop scope, quantized recall and preservation of other currently playing sounds before implementation.

## 7. Modular Effects, Routing, Automation, and LFOs

Effects are modular components that can be connected beneath a sound thing, forming a visible processing rack. The rack belongs to that sound thing's signal path and can be expanded as needed. Effects such as reverb, delay, distortion, filtering, and dynamics are examples; they should not be permanently built into every sound thing.

The modular approach should also allow sound things to be wired to one another. Connections can support different purposes, including:
- **Audio routing:** sending one sound thing's output into another path or destination.
- **Sidechains:** using one sound thing's signal to influence processing on another, such as a compressor.
- **Synchronization:** sharing timing or transport-related signals.
- **Control links:** allowing one sound thing or control to influence another sound thing's volume or other parameters.

These connection types should have clear visual identities and understandable behavior. A wire should make it apparent what is connected and what kind of relationship it creates. The exact routing model, connection rules, and signal-flow representation remain to be designed.

Automation and LFOs are also part of the creative system:
- **Automation** allows parameter values to change over time according to an editable pattern or recorded movement.
- **LFOs** provide repeating modulation that can influence parameters such as volume, filter cutoff, pitch, pan, or effect settings.
- Modulation sources should be connectable to compatible controls on sound things and effect modules, rather than being limited to one fixed destination.

The aim is to make these capabilities composable and visually understandable without forcing new users to confront a complex modular system immediately. Basic sound things should work on their own; racks, wires, automation, and modulation can be introduced progressively when the user wants more control.

Third-party plugin support, including VST compatibility, is a possible future capability. Its feasibility depends on the selected runtime and audio architecture, so it is not an established requirement for the first prototype.

### Gain staging, limiter and master output protection

User-approved future additions (2026-12-14):

- Every audio-processing effect card should inherit a common **Gain** output knob in dB (0 dB unity by default), applied after its wet/dry processing. Reuse existing Distortion output level rather than stacking redundant controls; Compressor makeup gain remains a distinct dynamics parameter where needed. Control-only cards such as LFO and Automation do not inherit an audio gain knob.
- Add a standalone **Gain** effect card to boost or attenuate the summed input anywhere in an audio chain, including shared buses. It is a non-destructive level adjustment, separate from waveform normalization. Add a standalone **Limiter** effect card with Gain (input drive), Ceiling and Release plus a gain-reduction indicator. Its shared output gain must not silently invalidate the advertised limiting ceiling: account for it before the final ceiling enforcement or explicitly define and communicate any post-limiter gain behavior.
- Use the existing rotary controls, exact dB labels, double-click reset, bookmarks and compatible LFO/automation mapping. Use click-free gain changes; bypass passes dry audio at unity. Save settings with the project and compatible presets; existing cards default to unity. Optional compact signal metering should fit existing card layouts without clutter.
- Add a compact **Master volume** control and integrated optional final master limiter in the existing master section. Proposed default: limiter enabled, ceiling −1 dBFS, with adjustable ceiling, on/off and gain-reduction indication. Signal flow: combined canvas mix → master gain → final limiter → output peak meter → audio output. Preserve headroom and avoid gain stages after the final ceiling. Keep master settings independent of individual card routing; use the existing clip indicator to make overloads visible, with clear meter tap semantics. Master protection concerns digital peaks, not guaranteed safe listening volume.
- Use established gain-staging and dynamics-processing patterns (Ableton Live Utility and Limiter are interaction references). Evaluate limiter latency, peak/true-peak behavior, release, bypass and compatibility with recording/export before choosing the implementation. Ensure that the final output protection covers any separately routed audible paths, including preview/metronome where applicable, without inadvertently recording those signals into internal mix recordings.

#### Audio safety and DSP stability (proposed 2026-12-22; shipped 0.234.0: true-peak lookahead ceiling, emergency mute incl. monitor paths, runaway/invalid auto-mute with deliberate recovery, peak/RMS/LUFS-M meters)

Preserve creative distortion, feedback and extreme modulation while independently protecting the final audible output. Digital peak levels (dBFS), relative gain (dB), digital loudness (LUFS) and acoustic exposure (dB SPL/dBA) are different quantities. A digital limiter cannot guarantee hearing safety; actual exposure depends on playback hardware, volume and duration. Explain this in the master controls or help, without presenting digital meters as acoustic dose measurements.

- Retain the default-enabled final limiter proposal above; evaluate true-peak limiting and overshoot, with a proposed ceiling of −1 dBTP if true-peak measurement and enforcement are implemented. Avoid unprotected audible paths and post-limiter amplification.
- Provide an always-accessible emergency mute independent of card state, including previews, metronome, feedback and effect tails. Recovery must be deliberate and must not immediately restore runaway output.
- Detect runaway feedback and unstable DSP; use bounded feedback where appropriate, explicit delayed feedback paths, and protective attenuation or isolation of unstable paths. Do not prohibit intentional feedback solely because it is experimental.
- Validate finite audio samples and DSP parameters; contain NaN/Infinity and unstable processors before propagation. Smooth ordinary gain and routing changes to prevent abrupt jumps and clicks.
- Start and restore projects at a controlled output level; avoid unexpected playback or loud transients during loading, reconnection, device changes and unmute.
- Explore compact peak, RMS and LUFS meters with clearly labeled units and measurement windows. Provide a concise listening-level warning; do not infer acoustic SPL without calibration.
- Expose useful development diagnostics and tunable protection parameters in Playground, without making emergency mute dependent on Playground or silently disabling final safeguards.
- Acceptance exploration: test summed hot signals, recursive routing, extreme modulation, invalid samples, project restore, bypass, preview paths and emergency mute/recovery. Verify digital peak behavior and stability independently of acoustic safety claims. Use controlled low monitoring levels during hardware tests.

### Discoverable modular patching

User-confirmed direction: VCV Rack is relevant prior art for modular freedom, but SoundThing must be understandable through interaction without prior patching knowledge or knowing where a device belongs. Make signal direction, purpose, compatibility and audible consequences apparent at the point of use.

- When starting a wire, highlight compatible ports and destination knobs; dim incompatible targets without making the rest of the canvas unreadable. Explain an invalid connection briefly at the attempted destination. Use labels, shapes and direction in addition to color.
- Let a wire dropped on empty canvas offer compatible next cards, with short purpose descriptions and sensible defaults. Let a user insert an effect into an existing connection, preview the result and undo in one action. Preserve existing direct parameter mapping and basic standalone playback.
- Show the incoming signal, outgoing signal and effective parameter changes with lightweight previews where useful. Make it clear whether a card processes sound, a control signal or musical events. Offer contextual examples (e.g. LFO to filter cutoff) without requiring a tutorial or adding persistent explanatory clutter.
- Extend parallel audio sends and simultaneous control mappings already planned below. Add explicit signal splitters/mixers and control-signal delay, filtering and smoothing, allowing compatible processors to accept control signals as well as audio. Keep musical events distinct. Define fan-out, mix levels, combination rules, timing and bounded feedback before enabling arbitrary connections. A new connection should not silently remove an existing one unless the user explicitly chooses replacement.
- Acceptance: a new user can route a sample through a filter, map an LFO to cutoff, add a second destination and find an appropriate next processor without reading documentation or being told where to connect it. Verify through observation and keyboard interaction as well as regression tests.

### Creative filters

User-approved backlog additions:

- **Resonant comb filter:** tuned feed-forward and feedback comb behavior, Frequency, Resonance/Feedback, Damping, Polarity and Mix; optional note/key tracking. Vital's resonant comb timbres are the listening reference, particularly flute-like and string-like resonances. Compare impulse response, peak spacing, ring-down and audible behavior against a simple comb, and explore filtered feedback/Karplus–Strong as relevant prior art. Bound feedback and output, account for sample rate, avoid abrupt parameter changes, and verify stable modulation and bypass. Do not claim an exact Vital clone.
- **Formant filter:** vowel-like spectral resonances, selectable vowel shapes and continuous morphing where practical; clearly visible response and useful defaults. Evaluate gain and resonance bounds.
- **Freeform filter:** draw/edit a desired gain-versus-frequency curve on a logarithmic axis, with smoothing, reset, presets, keyboard/numeric editing, and actual audible response. Evaluate FIR/convolution versus minimum-phase or parametric approximation before selecting a real-time implementation; document latency and phase trade-offs. Reuse existing convolution infrastructure where suitable without conflating an impulse response and a magnitude curve.
- **Filter curve morphing:** interpolate between two stored compatible curves and map the morph amount to automation, LFO or MIDI. Consider frequency shifting as a later extension; preserve endpoints, bounded gain, undo, preset and project persistence.

Prior-art references: [VCV Rack manual](https://vcvrack.com/manual/), [Vital](https://vital.audio/), [Kilohearts Comb Filter](https://kilohearts.com/products/comb_filter), [MFreeformEqualizer](https://www.meldaproduction.com/MFreeformEqualizer). These are interaction and sound-design references, not adopted code or dependencies. Prioritize the resonant comb as a focused candidate after current verification failures are resolved.

### Convolution reverb
### Routing interaction

- Allow existing wires to be disconnected by dragging an endpoint away from its port and dropping on empty canvas. Preserve unrelated connections, keep the audio route and visual graph consistent, and support undo. For the present single-output model, disconnecting returns the source to Master; revisit the behavior for more complex routing.
- Give effect and other node types recognizable names and concise feedback about their purpose, input, output and state. Investigate the user-reported unclear orange node in the newer local build before deciding its label or behavior; do not infer its identity from color.

### Convolution reverb (shipped)

If SoundThing develops its own reverb device, prefer convolution reverb as the initial reverb approach. An impulse response (IR) is audio used as the convolution kernel; it may represent a real acoustic space or be an arbitrary sound for creative processing.

- Provide a useful bundled collection of impulse responses with appropriate redistribution rights, covering conventional spaces and experimental textures.
- Let users import their own audio as an IR. Aim to support using an existing SoundThing audio source or selected waveform region, including recorded or generated sounds, without requiring external export and reimport.
- Integrate reverb as a modular effect using the existing audio-routing direction rather than hardcoding it into every sound card. Evaluate the native Web Audio `ConvolverNode` ([API reference](https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode)) before considering custom convolution DSP.
- Display the loaded impulse response as a waveform with its name and duration. Accept a file or a directly dragged selected region from a SoundThing card as the IR; use that exact range, preserve the original audio, and update the visible impulse immediately. Reuse the existing audio-transfer interaction.
- Provide independent Wet and Dry knobs, plus bypass. Pre-delay, output level, filtering, IR decay/length shaping, reverse and stretch remain optional extensions to discuss; prioritize the visible impulse and direct drag workflow. Reference: [Fruity Convolver](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/plugins/Fruity%20Convolver.htm).
- Store custom IR assets using the managed-source and portable project model; keep referenced audio available through save/open, recovery and cleanup. Do not modify the original source when shaping an IR.
- Future acceptance checks: built-in and custom IRs produce audible processing; bypass and mix behave predictably; multiple routed sounds work without unexpected clipping or interruption; replacing an IR and saving/reopening a project preserve the intended settings and audio. Evaluate long IR resource usage and audio stability before acceptance.

The 0.40.0 candidate uses Web Audio convolution with six synthesized impulses and custom audio files, waveform regions and pads. Its initial controls are Decay, Pre-delay, Mix and Bypass.

### Automation usability and performed parameter recording

The existing Automation card (0.43.0) provides a fixed eight-step pattern with Step/Ramp curves and clocked parameter mappings. The user reports it is difficult to use; keep the existing implementation as a foundation and revisit the interaction rather than introducing a duplicate automation system. Explore an immediately readable graphical curve/step editor with play-position feedback, accessible mapping and removal, clear parameter units and range, adjustable pattern length/resolution, and predictable bypass. Provide the ability to record actual knob movement (mouse or MIDI) into editable looping automation, then replay, revise and clear it without interrupting other cards. Discuss recording scope, overdub/replace, interpolation, live override, coexistence with LFO and MIDI mappings, and undo/persistence. These UI and behavior choices require hands-on validation; they are not claims about completed functionality.

### Parameter-first automation and modulation

Make the target parameter the natural starting point for automation. Right-click any applicable automatable control on any card and choose **LFO** or **Automation** to create the corresponding independent modulation card, already connected to that exact parameter. Retain the ability to map existing modulators through wires and mapping controls. Provide an equivalent keyboard-accessible context action. Use consistent parameter metadata and identities across knobs, other applicable controls, MIDI Learn, bookmarks and automation; avoid unrelated duplicate mapping systems.

- The new card should appear near its target without replacing or moving the original, with a meaningful target label and visible mapping. The Automation card should immediately show an editable curve/pattern in the target parameter's units, playback position, and a straightforward way to draw/edit or record movements. The LFO should communicate shape, speed, depth and resulting movement directly. Start from a neutral or clearly previewed modulation state to avoid surprise jumps in the sound.
- Make modulated controls visibly distinguish their saved/base value from their effective modulated value. Provide direct access to the controlling card, bypass and removal from the target control as well as from the modulator. Define manual override, mapping conflicts and simultaneous MIDI Learn/automation behavior explicitly. Preserve saved base values, stable mapping identities, undo and project persistence.
- Modulators are themselves sound-thing objects with automatable parameters: allow LFOs and automation to target other LFOs and Automation cards wherever the parameter has meaningful, supported semantics. Examples include modulating an LFO's Rate or Depth with another LFO or recorded automation, and modulating automation playback speed or amount where supported. Discrete selectors, structural edits and event data require separate semantics rather than blindly treating them as continuous knobs.
- Extend the current typed parameter registry and modulation engine to support these destinations and chains. The 0.43.0 registry targets sound, filter, delay, reverb and ducker cards only. Evaluate dependency ordering, stable clock/phase behavior for changing rates, bounded parameter values, and avoiding audio-thread or UI-rate scheduling artifacts. Initial recommendation: support acyclic chains first and reject instantaneous circular/self-referential mappings with clear feedback. Deliberate feedback modulation may be explored separately with explicit delay and bounded behavior; this is a proposed safety/architecture boundary, not a settled product decision.
- Acceptance scenario: right-click a filter cutoff, create an LFO already mapped, hear and see its movement, right-click that LFO's Depth and create a second modulator, then change or bypass either while playback continues. Repeat with Automation and a recorded movement. Verify base-value recovery, independent targets, save/reopen, undo, deletion cleanup and meaningful cycle rejection. No separate global automation timeline should be necessary.

### User-defined macro controls and editable connections

- Provide independent Macro cards with user-created, named knobs. Each knob can map to several supported parameters with independent destination ranges, scaling and direction (including inverse mapping). Expose macros on reusable instrument front panels; support MIDI Learn, automation/LFO modulation, saved positions and reset through the common parameter model.
- Make each modulation connection individually editable, including signed strength, destination range and direction. Allow right-clicking a wire or its mapping entry to edit or remove the mapping; keep the effective movement visible at the destination. A source can affect several destinations with different amounts without changing its global depth.
- Explore several simultaneous modulators on the same parameter. The existing registry and mapping model are a starting point; define combination rules, units, clamping, base-value recovery, automation overrides and dependency ordering before enabling multiple drivers. Preserve mapping identity, independent copies, undo, deletion cleanup and save/open.

### Additional modular control sources

Explore additional sources that reuse the same typed parameter and connection infrastructure, rather than building separate mapping systems:

- Random: generate changing control values with adjustable range/rate.
- Envelope follower: derive a control signal from an audio signal's amplitude, with adjustable response. (Shipped 0.235.0: Envelope card, sidechain input, Attack/Release/Gain, live meter, mapped like other modulators.)
- Sample and hold: capture a control value on a trigger and retain it until the next trigger.
- Triggered envelope: produce an editable control contour in response to a note or trigger.
- XY pad: manipulate two or more mapped parameters with two-dimensional gestures, supporting MIDI and recording where meaningful.
- Step modulator: rhythmic control values; extend the existing Automation step capability where practical instead of duplicating it.
- Smoothing: transform abrupt control changes into gradual transitions.

Treat sources and processors as composable objects. Prefer meaningful defaults, visible signals, bounded output and clear triggering/rate semantics. Exact control sets and order of implementation remain open.

### Musical event connections

Add a typed connection carrying notes and triggers independently of audio, clock, sidechain and continuous modulation. Musical event wiring is the primary Pattern Rack workflow: a rack channel triggers its linked external sound cards. A pad may also trigger an envelope, and one instrument's performance may trigger several compatible instruments. Explicit linking does not change the independent-copy default for ordinary sound-card duplication or presets. See Section 6 for Pattern Rack channel ownership and optional independent variations.

Define event identity, pitch/velocity/duration, note-on/off ownership, fan-out, destination compatibility, clock relationships, loop prevention and safe disconnect/deletion behavior. Ensure held notes are released when links change. Provide clear event-wire identity, inspectable routing and persistence. Investigate acyclic event graphs initially; more complex feedback requires explicit semantics.

**Playback event connections (shipped 0.235.0 in first form: loop-wrap/halfway triggers to play/stop/toggle/bypass/randomize via event ports + connect-menu action rows, format 84; every-N-loops, 25%/75% markers, level-threshold crossings and Chain advance shipped in 0.245.0, format 91):** Extend the existing typed event system to carry playback-start/end, loop-complete, every N loops, and crossing a user-defined playhead marker; optionally detect audio-level threshold crossings with adjustable hysteresis and release/debounce to avoid repeated accidental triggers. Use these events to launch another card, advance a Chain, start/stop recording, trigger an envelope, randomize or recall parameters. Distinguish discrete triggers from note on/off, clocks and continuous modulation; expose compatible destinations and inspectable event identity through the existing wiring UX. Define quantization, event ownership, reverse/seek crossings, loop prevention, bounded fan-out and behavior on stop, Panic, deletion and reload. Test a drum loop advancing a bass Chain on completion and triggering a texture every fourth pass without interrupting other playback. Prior art: [ossia score time model](https://ossia.io/score-docs/examples/basics/timemodel.html) and [nested loops](https://ossia.io/score-docs/common-practices/1-looping.html).

### Note processing and expanded audio routing

- Add composable musical event processors using the typed note/trigger graph: arpeggiator, chord generation, scale quantization, transposition, strumming, note repeat and velocity manipulation. **Shipped (0.214 Note Echo repeat/transpose; 0.230 Arp/Chord/Scale, format 80; Chord/Scale removed 0.238 and Note Player Play/Root/Hold is the surviving card, formats 87/99)** — strumming/velocity manipulation remain open. Support applicable automation/MIDI controls and explicit timing/clock semantics. Verify note-off ownership, repeated notes, polyphony, cancellation and loop prevention.
- Extend audio routing beyond the current single-output chain to optional parallel paths and sends/returns, with independent send levels and clear source/destination identity. Support mixer and bus cards to sum/control multiple signals, and shared effects, parallel compression and layered instruments. Preserve existing simple routing behavior for users who do not need multiple paths.
- Provide stereo pan and width controls where meaningful, with predictable mono/stereo handling. Consider signal gain, clipping, dry/wet duplication, shared-effect behavior, latency compensation and feedback prevention when designing parallel routing. Keep audio routing, event connections and parameter modulation semantically distinct.

## 8. Shared Sources, Relationships, and Provenance

Sound things should appear independent on the canvas unless the user chooses to inspect their relationships. Their shared audio source is a separate managed asset that can be referenced by multiple sound things.

Importing an audio file should make its audio available inside the workspace, so later moving or deleting the original file outside Soundthing does not break existing sound things. The source should remain retained while at least one sound thing references it or an active operation is using it. Source cleanup and deletion rules should avoid dangling references; the precise storage and garbage-collection mechanism remains an implementation decision.

Relationship information belongs primarily in metadata. It can record:
- The shared audio source and its stable identity.
- The sound thing or operation that first imported or used it, where relevant.
- The transformation that created an object.
- Relevant creation and configuration settings.
- Other sound things that reference the same source.
- A way to navigate between related objects.

This provenance should help users understand where a sound came from without cluttering the canvas with permanent connection lines. Sharing an audio source does not mean sharing playback settings or automatically propagating edits between sound things.

## 9. Master Tempo and Synchronization

Master tempo and master synchronization work as their names imply: the workstation provides a shared tempo reference and synchronization behavior for sound things that participate in it. Individual sound things can retain their own original tempo and playback characteristics while being synchronized to the workstation.

Each sound thing should visibly mark its original tempo. This marker preserves the source's tempo as a reference even when the sound thing is currently following master tempo or another synchronized playback rate. The marker is informational; it should not be confused with the current effective playback tempo.

The design should distinguish between:
- **Original tempo:** the tempo associated with the sound thing's source or initial analysis/configuration, shown by a persistent marker.
- **Master tempo:** the workstation-wide tempo reference.
- **Effective playback tempo:** the tempo at which the sound thing is currently playing after synchronization is applied.

Synchronization must account for more than matching BPM. Loop length, start position, rhythmic phase, and playback behavior may also affect alignment.

### DJ-style beatmatching without a timeline

**Design principle: synchronization is a relationship between sound objects, not a constraint imposed by the workspace.** The canvas remains a freeform collection of playable objects. A musical clock provides timing without requiring a visible arrangement timeline, and moving cards does not change their musical timing. A user can experiment with two or more cards independently, bring their beats together while playing, and separate them again.

Build on the existing master BPM, original BPM/manual tap tempo, Repitch, shared phase and Now/Beat/Bar launch controls documented in the README and maintenance guide. The following extensions are future design requirements, not claims of implementation:

- Provide a directly accessible effective BPM control (preferably a rotary knob with precise numeric input) on rhythmic sample cards. BPM and playback rate should be two representations of the same speed relationship in repitch mode: effective BPM = original BPM × playback rate. Do not introduce competing speed controls. Preserve the original BPM as a separate editable reference; allow manual/tap entry, and consider automatic BPM detection later. Non-rhythmic sounds need not have a meaningful BPM.
- Offer freeform loop selection and musical lengths in beats or bars. For a properly trimmed loop with a known beat count, its original BPM can be derived from its duration. Provide an editable beat origin/phase reference or lightweight beatgrid so matching tempo does not mistakenly imply matching beat positions. Preserve freeform selection and intentional rhythmic offsets.
- Use the existing **BPM** field to match another card or the master by hand. Use **Align Beats** for a one-time alignment to a reference while both loops are playing. **Link Sync** maintains their timing relationship as the reference changes. Consider temporary forward/backward nudging and beat/bar-quantized launch or alignment. Avoid unexpected restarts, audible clicks or disruptive changes; evaluate phase-preserving transitions in use.
- Support independent playback, master synchronization and card-to-card synchronization. A card can follow a chosen reference, and independently timed groups can coexist. A persistent link should clearly identify its reference and be easy to remove without stopping other sounds. Prefer a simple selection or card control, with inspectable optional sync wires distinct from audio routing. Keep unlinked cards independent and define safe handling for cycles, reference deletion, pause, stop and relinking.
- Provide selectable playback-rate processing for each audio card: **Repitch** (existing speed and pitch coupling, like a turntable) and **Stretch / Pitch lock** (speed and tempo change while pitch remains fixed). In stretch mode, provide independent pitch transposition without changing duration. This applies to free playback with the Rate control as well as BPM-controlled loops, master sync and card-to-card sync; it must not require a known original BPM to use stretch. Keep the mode choice separate from whether synchronization is enabled. Preserve source audio and save mode, rate and pitch settings per card; evaluate sampler/instrument and pad applicability and polyphony cost separately. A 4-second clip at 2× should play for 2 seconds in either mode, but only Repitch raises it an octave. Use a straightforward mode selector and retain existing Rate/BPM controls rather than introduce conflicting speed settings.
- Prior art: [Ableton Live warp modes](https://www.ableton.com/en/live-manual/12/audio-clips-tempo-and-warping/) and [FL Studio sampler stretch modes](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/chansettings_sampler.htm). Explore material-appropriate algorithms for transient-heavy drums, melodic/vocal material and mixed audio only as justified by listening and measured behavior. Reuse the [existing Signalsmith Stretch research](docs/decisions.md#m7-tempo-sync-and-stretching); its measured timing error currently exceeds the existing sync tolerance. Verify live rate changes, pitch and duration independently, loop seams, synchronization, latency, CPU, save/open and backward compatibility before acceptance. Automatic beat detection and elaborate beatgrids remain separate enhancements.
- Keep these controls discoverable during performance and independent of the later hardware-inspired card redesign. Save persistent tempo/beat metadata and sync relationships with the project, support undo where appropriate, and preserve existing projects and free playback.

**Performance acceptance scenario:** Start two correctly trimmed loops at different tempos and phases. Set the **BPM** field on the second loop to the playback BPM of the first, then align their beats without using a timeline. Verify repeated loop boundaries stay aligned even when loop lengths differ by whole beats; link them and change the reference tempo; unlink and adjust one card without changing the other. Confirm a third independent sound is unaffected, moving cards does not change timing, and existing master sync, quantized starts, save/open and free playback still work. Check audible transition quality and timing stability, not just displayed BPM.

Manual BPM entry, editable Beat 1, Align Beats and persistent Link Sync groups cover the initial beatmatching workflow. Next, use the technical decisions record to evaluate pitch-preserving playback on live loops. Automatic BPM and beat detection remain later enhancements.

### Performance timing controls across cards

Make timing an ordinary hands-on performance parameter, alongside pitch and volume. Let the user record a loose performance and shape its timing by ear while it plays. Use the same conceptual controls across applicable audio and event-based cards:

- **Timing (offset):** shift the entire loop or recorded part earlier/later relative to its chosen clock or reference, preserving the spacing of its events. Reuse the existing Beat Offset model for audio loops rather than adding a competing phase control. Show a meaningful signed value and center/default of zero.
- **Tightness (quantization strength):** move each recorded event's onset partway toward its nearest applicable rhythmic grid position. At 0%, preserve the recorded timing; at 100%, apply full quantization to that grid. Intermediate values retain some of the player's original feel. Provide an appropriate grid selection; note duration, boundary wrapping and tie-breaking are implementation/design details to discuss.
- **Swing:** adjust the groove of eligible event subdivisions independently from timing offset and quantization strength. Preserve the original recording and allow a neutral setting.
- **BPM:** control the playback tempo using the existing rate/tempo model for audio loops, and the relevant event clock for sequenced parts. Distinguish tempo changes from shifting a performance in time.

For sample/audio loops, expose BPM and Timing directly; note-level Tightness and Swing apply to recorded events, not arbitrary rendered waveforms without a separate audio-warping design. For Drum Rack recordings, provide timing, tightness and swing at the recorded-pattern level. For Pattern Racks, expose these controls independently for each recorded channel/part, with overall rack tempo and timing relative to other racks. Discuss per-channel tempo/length independence and how rack and channel timing/groove compose before implementation.

Timing corrections are non-destructive. Preserve original recorded events and timestamps, derive playback timing from the original plus current parameters, and do not accumulate rounding or quantization changes as knobs are adjusted. Apply changes while playback continues, with predictable scheduling at loop boundaries and no duplicated/missed notes or stuck voices. Persist parameters and original events, support undo, copy independently on duplication, and use the common double-click reset and knob bookmark conventions. Exact ranges, grid defaults, scheduling policy and control labels remain subject to hands-on refinement.

**Acceptance scenario:** Record a deliberately imperfect bass or drum part while another part loops. Without opening a MIDI editor, tighten the performance partially, shift it ahead/behind the beat, adjust swing, and return the controls to neutral to recover its original timing. Verify that other channels and racks are unaffected by part-level changes, and that save/reopen, duplication, undo and synchronization retain the intended behavior. Also verify that the existing audio-loop Beat Offset remains compatible.

## 10. Technology Stack

### Initial prototype stack

The first playable-canvas prototype uses this stack as a working candidate. It is a scoped implementation choice, not a permanent commitment for the complete workstation.

- **Web Audio API:** native audio decoding and browser audio foundation.
- **Tone.js:** independent sample players and playback controls. The prototype decodes an imported source once, wraps the decoded buffer in a shared `ToneAudioBuffer`, and creates separate `Tone.Player` instances for sound things that reference it.
- **React + TypeScript:** interface and typed separation between canvas objects, source records, and audio operations.
- **React Flow (`@xyflow/react`):** spatial viewport, pan/zoom, node movement, and custom sound-thing nodes. It owns visual graph state, not audio routing or the audio engine.
- **Vite:** development server and production build.
- **IndexedDB:** local working storage for imported audio blobs and saved workspace configuration.
- **Portable project files:** versioned `.soundthing` ZIP archives containing a manifest, workspace configuration, and the audio assets referenced by that workspace.
- **Tauri:** deferred until desktop-specific capabilities justify it.

The current prototype has been exercised in a browser for core playback, simultaneous playback of multiple sound things, independent settings, local workspace save/restore, and portable project-file save/open. The user confirmed that the `.soundthing` project restores its state and audio in both the original browser and a separate Chrome profile with independent browser storage. They also confirmed that imported audio remains playable after moving or renaming the original external file, that three to five sound things can play simultaneously, and that duplicated sound things sharing a source can play alongside sound things using different sources. These checks pass in the tested browser environment. Opening the project on another device and suitability for the complete routing/modulation architecture remain unverified.

### Audio architecture boundary

- **Multiple audio inputs/interfaces (partially shipped 0.147.0–0.148.0):** Settings → Audio inputs lists inputs with meters; several can be enabled at once and are mixed (1/√n) into mic recording/overdub/New Sound. Routing different devices to *different* destinations simultaneously remains a future feasibility spike. Original text: let independently selected audio input devices or interface channels feed different recording/monitoring destinations simultaneously. Start with concurrent device-specific browser streams and routing via the existing Web Audio graph; references: [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) and [MediaStream source](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/createMediaStreamSource). Verify actual OS/browser/driver support, available channel counts, permissions, unplug/reconnect, clock drift and latency. Avoid silently substituting devices or assuming sample-synchronous hardware; distinguish multiple physical inputs from multiple channels on one interface. Output-device routing remains a separate open scope. Do not require a desktop/native backend until evidence warrants it.

The application owns sound-thing identity, source references, independent sampler configuration, and workspace persistence. The audio layer owns decoded buffers and player instances. Multiple players may reference the same decoded source while retaining independent playback rate, loop mode, sample region, loop boundaries, and level settings. Sample and loop positions are stored in seconds relative to the original source; the source audio itself remains unchanged.

The canvas and audio engine must remain separate. React Flow edges or node state must not become the authority for audio routing, synchronization, or modulation. Those relationships will need an explicit audio/control graph when those capabilities are designed.

### Storage and project-file model

IndexedDB stores the browser's working copy: imported audio blobs and the current workspace configuration. The explicit **Save project** action also downloads a self-contained `.soundthing` archive. The archive is ZIP-based and contains a versioned JSON manifest plus the audio assets referenced by the workspace; it does not depend on the original external files or the browser's local database.

**Open project** validates the archive and asks before replacing unsaved edits. One transaction imports the audio, saves the outgoing canvas in a previous-workspace slot, and makes the new canvas current. **Restore previous workspace** swaps the two workspaces. The downloaded project file remains the portable backup and transfer format. The project manifest has an explicit format version for migrations.

The user confirmed that byte-identical audio should reuse a stored source. New audio gets an opaque source ID, and later matching imports reuse it by SHA-256. Existing references keep their original IDs. Each sound thing retains independent settings. **Save and clean unused audio** protects the current and previous workspace references and asks before removing unused browser audio. OPFS evaluation remains future work.

### Deferred technologies

- **AudioWorklet:** use for custom real-time processing when requirements justify it.
- **PixiJS or another GPU-oriented renderer:** investigate only if the node-based canvas reaches rendering limits or needs substantially richer visual scenes.
- **Tauri:** evaluate for desktop packaging after browser-first behavior is validated.
- **Plugin formats:** remain a future architecture question, not a first-prototype requirement.

### Stack decision principles

- Prefer established audio technologies where they meet the requirements.
- Keep the audio engine conceptually separate from the interface.
- Build custom functionality where Soundthing's interaction model genuinely requires it.
- Validate runtime behavior and performance before treating the stack as accepted.
- Introduce dependencies only when they solve a defined problem.

### Technical validation questions

1. Do the candidate audio libraries support the required playback, routing, modulation, and synchronization behaviors?
2. How can multiple independent sound things play simultaneously without timing drift or unnecessary resource use?
3. What audio graph and parameter-control architecture can support modular effect chains, inter-object routing, sidechains, automation, and LFOs?
3. How should imported audio sources be stored and retained when original external files are moved or deleted?
4. How should source references be tracked so cleanup never removes audio still used by a sound thing or active operation?
5. How should sound thing variations preserve configuration history while sharing source audio?
6. Which canvas rendering approach best supports the expected number of sound things?
7. What is required for reliable recording, persistence, and audio asset management?
8. Which plugin formats, if any, are practical in the browser, desktop wrapper, or both?

### Background MIDI performance and external MIDI

The user wants to leave SoundThing open in a browser, minimize the window, switch tabs or use another application, and continue playing a connected physical MIDI piano/controller through the explicitly armed/selected instrument.

- Decouple physical MIDI performance from browser window focus and document visibility where the browser permits it. The 0.43.0 instrument player rejects note-on while the document is hidden and releases all voices on blur/visibility changes. Review these guards: keep computer-keyboard focus-loss release behavior to avoid stuck keys, but preserve legitimate hardware MIDI note-on/off, sustain and mapped controls for an armed receiver in the background.
- Verify actual minimized-window, background-tab and other-app focus behavior with physical MIDI on supported desktop browsers. Check note release, held notes across focus changes, simultaneous loops, device disconnect/reconnect, disarming and Panic. Avoid global computer-keyboard interception. Keep MIDI permission and receiver choice explicit, and give clear feedback if audio or MIDI is suspended.
- Browser/OS lifecycle, sleep, tab freezing/discarding and audio-context policies may limit background operation. Do not promise operation after the browser/tab is closed or suspended. Evaluate desktop packaging only if browser limitations prevent reliable intended use; do not introduce a hidden service as a prerequisite.
- Add optional MIDI output for explicitly selected external devices or virtual MIDI ports where supported, so SoundThing patterns and note processors can sequence hardware. Provide output/channel selection, note release on stop/disconnect, feedback-loop avoidance, and predictable scheduling. No SysEx requirement for ordinary note output.

### Real-time reliability and optional diagnostics

As the number of connected cards grows, prioritize uninterrupted playback, predictable scheduling, responsive interaction and bounded memory. Investigate browser audio scheduling and voice management, latency from input to sound, worklet processing, decoded buffer sharing, and scaling with many active effects/modulators and event links. Preserve the existing local-first architecture and avoid new network requirements.

Provide an optional lightweight diagnostic panel for active voices, decoded audio memory estimates, scheduling delays/underruns or other observable audio problems, and processing load where measurable. Distinguish actual measurements from estimates and unavailable browser metrics; avoid presenting ordinary JavaScript timing as an exact audio-thread CPU percentage. Diagnostics must be opt-in/nonintrusive and not themselves materially degrade audio. Establish reproducible stress tests and practical user-run scenarios before committing to scale or latency targets.

## 11. Project Workflow and Collaboration Guidance

### Development workflow

Soundthing uses the reusable [Development State Machine Workflow](https://github.com/KRMRGold/Meta-Modules/blob/main/workflows/Development-State-Machine-Workflow.md), initially adopted at v1.6.0. The workflow governs how ideas are refined, scope and acceptance criteria are agreed, implementation candidates are created, and changes are inspected and verified.

The workflow remains canonical in Meta-Modules rather than being copied into this design. Soundthing follows its current version by default. Git history preserves earlier revisions; the initial adoption version above is provenance, not a permanent pin.

Apply the workflow proportionately:
- Keep design decisions, proposals, assumptions, and open questions distinguishable.
- Investigate established solutions before committing to custom technology or architecture.
- Define observable acceptance criteria before treating an implementation candidate as ready.
- Preserve the last accepted working state while evaluating changes.
- Inspect and test actual behavior; report checks as passed, failed, blocked, or not run based on evidence.
- Update project records from verified results, and keep living documents at one stable path.

### Meta-Modules in use

The project uses the following guidance from the [Meta-Modules repository](https://github.com/KRMRGold/Meta-Modules). These are the active collaboration modules for Soundthing; the list is intentionally consolidated here rather than repeating links to each module.

- **PAFC (Prior-Art-First Collaboration):** investigate terminology, existing tools, standards, and established approaches before inventing; recommend reuse or adaptation where appropriate while preserving worthwhile experimentation.
- **Intent & Clarity:** understand the actual goal, make useful recommendations, and ask focused questions only when ambiguity could materially change the result.
- **Discovery & Exploration:** surface relevant concepts, tools, techniques, and possibilities without derailing the project or taking over its direction.
- **Capability & Agency:** make practical progress while keeping the user's goals, creative ownership, and decisions central.
- **Testing & Verification:** derive meaningful tests from acceptance criteria, inspect existing test infrastructure before adding dependencies, and verify behavior at appropriate levels.
- **Tool Use and Consent Boundaries:** respect the project's tool restrictions and obtain any required permission before using a restricted capability.

These modules guide collaboration; they do not replace Soundthing's design decisions or the development workflow. Add other specialized modules only when a concrete project need justifies them.

### Applying the workflow to Soundthing

An initial prototype should validate a small but meaningful part of the interaction model. A useful first slice is:

1. Drag an audio file from a folder/file manager onto the canvas to create a sound thing.
2. Play and stop it using its own controls.
3. Create a second sound thing or variation that references the same managed audio source.
4. Change the second object's playback settings without unintentionally changing the first.
5. Move or delete the original external file and verify that imported sound things still work.
6. Save and reopen the workspace while preserving the shared source, both objects, and their independent configurations.

This validates drag-to-create, managed source retention, independent sound things, and persistence without requiring the full sampler, drum rack, plugin system, or synchronization engine.

Acceptance criteria should be agreed before an implementation candidate is evaluated. Testing should include actual audio playback and persistence where the runtime permits; checks that cannot be run must be identified as unverified rather than assumed to pass.

**Verification prior art (research only):** [Verification Skill Example](https://github.com/poteto/verification-skill-example) documents feature-level test maps with normal user entry points, automation commands, edge cases and observable side effects. Consider adapting this to the existing maintenance/test inventory for card controls, audio playback, drum racks, routing, theme edits and project persistence; verify actual audio and state, not screenshots alone. The fictional sample omits its driver, and no new test framework is adopted.

## 12. Design Principles

- **Instrument-centered:** Sound things are playable objects, not merely clips on a timeline.
- **Spatial:** The canvas is an active workspace for making music.
- **Independent by default:** Related objects do not unexpectedly share behavior or edits.
- **Non-destructive iteration:** Creating a variation preserves the original sound thing; shared audio sources remain available while referenced or actively used.
- **Drag-to-create:** Dropping an audio file onto the canvas creates a sound thing that can be shaped into different kinds of sound-making objects.
- **Inspectable:** Users can discover how an object works and where it came from.
- **Modular:** Effects, routing, automation, and modulation can be connected and combined as needed.
- **Progressive disclosure:** The basic experience stays approachable; advanced routing and modulation are introduced when useful rather than shown all at once.
- **Extensible:** Optional effects and new playback capabilities can be added without making every object needlessly complex.
- **Progressive:** Begin with a useful core and expand as real needs emerge.
- **Validated:** Architecture and implementation choices are tested against the intended musical experience.

**UI and audio-interface references (research only):** [Webamp](https://github.com/captbaritone/webamp) (forked by Lauren Tan) illustrates a customizable browser audio player and visualizations; study the configuration and skin mechanisms without copying its interface or branding. [Make Interfaces Feel Better](https://github.com/poteto/noodle/tree/main/.agents/skills/make-interfaces-feel-better) and [Interaction Design](https://github.com/poteto/noodle/tree/main/.agents/skills/interaction-design) offer practical checks for optical alignment, stable numeric displays, nested controls, hit areas, interruptible motion and reduced-motion preferences. Evaluate against the established SoundThing theme and interaction patterns; no dependency, design replacement or universal styling rule is adopted.

## 13. Initial Scope

The first prototype validates the core interaction model, not a complete DAW.

### Prototype candidate 0.3.0

A first implementation candidate now exists in the repository. It includes:
- A spatial canvas with pan, zoom, and movable sound-thing nodes.
- Audio import through file selection or drag-and-drop onto the canvas.
- Waveform previews derived from decoded audio.
- Individual Play/Pause/Resume/Stop, Loop, playback-rate, and level controls; playback settings can be adjusted while a sound thing is playing.
- Creation of another sound thing that references the same decoded audio source while keeping its own playback settings.
- IndexedDB storage for imported audio blobs and the browser's current workspace.
- Portable `.soundthing` project files: **Save project** downloads a versioned archive containing the workspace and its referenced audio assets; **Open project** imports the archive and restores the workspace.

**Current evidence:** the TypeScript check and Vite production build passed in GitHub Actions for prototype candidate 0.2.0 at commit `11bd49369136bbb453102ad95e65f6021779dfe8`. Candidate 0.3.0 adds portable project archive save/open; its TypeScript check and Vite production build passed in GitHub Actions for commit `30292c3e1931906addb8e274dae7f3307f867b04` (run [42763305503](https://github.com/KRMRGold/soundThing/actions/runs/42763305503)). User-run browser checks confirm Play, Pause, Resume, Stop, and Loop; simultaneous playback and independent settings; local workspace save/restore; `.soundthing` save/open in the original browser and a separate Chrome profile; continued playback after moving or renaming the original external audio file; three to five simultaneous sound things; and concurrent playback of shared-source duplicates alongside sound things using different sources. All listed checks passed in the user's test environment. Cross-device portability and advanced routing/modulation architecture remain unverified.

### Candidate 0.4.1 — Sampler loop simplification

The 0.3.0 implementation remains the accepted baseline. Candidate 0.4.1 retains the sampler foundation and simplifies looping:
- Draggable waveform region selection and movable sample boundaries.
- Precise sample start/end sliders and selected-region length display.
- One-Shot and Loop playback modes.
- Loop mode repeats the complete selected sample region; separate loop-in/loop-out controls are deferred.
- Per-sound-thing sampler settings, with shared source audio left unchanged.
- Persistence of sampler settings in IndexedDB and portable project archives.
- Backward-compatible defaults for 0.3.0 workspaces and project files: the full source is selected and loop boundaries span that source.

**Candidate status:** implementation committed; TypeScript/build and browser acceptance checks are pending. Do not treat 0.4.0 as accepted until verification is complete.

**Acceptance checks for candidate 0.4.1:**
1. Drag across the waveform to select a region; drag either boundary to adjust it.
2. Confirm the selected region and its displayed length update correctly and remain within the source.
3. Play in One-Shot mode and confirm playback begins at sample start and ends at sample end.
4. Play in Loop mode and confirm the selected sample region repeats cleanly from sample start to sample end, without buzzing or unexpected offsets.
5. Pause and resume in both modes; confirm playback continues from the correct position.
6. Change playback rate and level while playing; confirm the controls remain independent.
7. Create two sound things from one source, assign different sample regions, and confirm editing one does not alter the other.
8. Save and reopen in the same browser; confirm all sampler settings persist.
9. Export and reopen a project archive; confirm all sampler settings and audio persist.
10. Open a 0.3.0 project and confirm it loads with the full source selected and existing playback settings intact.
11. Re-run the accepted 0.3.0 playback, simultaneous playback, source-retention, and portability checks as regression tests.

### First-milestone acceptance checks

<badge>PASS — user tested</badge>

1. Run the application in a supported browser.
2. Confirm Play/Pause/Resume/Stop and Loop work.
3. Confirm two sound things can play simultaneously and their settings remain independent.
4. Save the workspace, close and reopen the browser, and confirm sound things, settings, and canvas positions are restored.

<badge>PASS — user tested</badge>

5. Save a `.soundthing` project file, open it, and confirm the workspace, settings, and audio assets are restored.

<badge>PASS — user tested</badge>

6. Open the project file in a separate Chrome profile with independent browser storage; the workspace, settings, and audio restore successfully.
7. Move or rename the original external audio file and confirm the managed import remains playable.
8. Exercise three to five simultaneously playing sound things and inspect responsiveness and audio stability.
9. Test duplicated sound things sharing one source alongside sound things using different sources; playback and independent settings work together.

Independent sample-region editing and simplified One-Shot/Loop modes are introduced in candidates 0.4.0–0.4.1 and remain unverified. Adjustable loop boundaries are deferred. Seeking as a transport control, reverse, independent pitch shifting, envelopes, MIDI input, drum racks, modular effect racks, inter-object routing, automation, LFO modulation, and workstation-wide synchronization remain later capabilities.

After this foundation is verified, those broader features can be developed without cramming them into the first prototype.

## 14. Development Path

The roadmap is ordered by dependency: validate the current foundation, make sound things behave as instruments, then add shared timing and more advanced production capabilities. These are planned stages, not claims that the features already exist. Revisit priorities as real use reveals what matters most.

### Stage 1 — Validate the current foundation

<badge>PASS — user tested</badge>

- Save a `.soundthing` project, then open it in the same browser and confirm the workspace, settings, and audio assets are restored.
- Open the project file in a separate Chrome profile with independent browser storage; the workspace, settings, and audio restore successfully.
- Move or rename the original external audio file and confirm the managed import remains playable.
- Test three to five simultaneous sound things; playback remains responsive and stable.
- Test duplicated sound things sharing one source alongside sound things using different sources; concurrent playback works and settings remain independent.

These foundation checks are complete in the user's tested browser environment. Cross-device portability has not yet been tested.

### Stage 2 — Sampler foundation and playback reliability

**Candidate 0.4.1 scope:** retain sample-region editing and simplify One-Shot/Loop playback so both modes use the selected sample boundaries. Candidate 0.4.1 is implemented but is not accepted until its build and runtime checks pass.

- Treat the imported audio as an immutable, shared source asset.
- Give each sound thing independent sample start/end positions, measured in seconds relative to the source.
- Allow a user to drag across the waveform to select a region and drag either boundary to refine it; provide precise start/end controls as an accessible alternative.
- Display the selected region and its length against the full source waveform.
- Provide One-Shot and Loop modes. One-Shot plays from sample start to sample end. Loop mode repeats the complete selected sample region, from sample start to sample end.
- Preserve sample-region settings in IndexedDB and portable project archives. Legacy loop-boundary fields remain tolerated for compatibility but are no longer used by playback.
- Load older 0.3.0 project/workspace records with the entire source selected and loop boundaries spanning that source.
- Keep shared audio sources and each sound thing's sampler settings independent.
- Verify pause/resume, stop, playback-rate changes, loop boundaries derived from the selected region, and simultaneous players; repair stale callbacks and cleanup issues found during testing.
- Keep React Flow as the visual canvas only; sampler and audio state remain in the audio/application layers.

**Future sampler enhancement (outside candidate 0.4.1):** Add non-destructive reverse playback as described in Section 4, when compatible with the current playback and persistence foundation. Verify one-shot and loop boundaries, playhead direction, shared-source independence and save/open behavior.

### Candidate 0.5.0 — Canvas selection and navigation

**Scope:** make canvas controls easier to distinguish and establish predictable mouse gestures for arranging sound things.

- Give the MiniMap and React Flow zoom/control buttons dark, contrasting backgrounds instead of the default white/light appearance.
- Left-drag on empty canvas space draws a selection rectangle. Sound things intersecting the rectangle are selected.
- Left-drag a selected sound thing to move it; when multiple sound things are selected, move them together.
- Middle-drag pans the canvas without changing the selection.
- Preserve normal interaction with controls inside each sound thing; those controls must not initiate node dragging or box selection.
- Keep React Flow responsible for canvas selection and navigation; do not introduce a separate canvas gesture engine.

**Acceptance checks for candidate 0.5.0:**
1. Confirm MiniMap and zoom/control buttons have visible dark backgrounds and readable icons.
2. Left-drag on empty canvas space and confirm a selection rectangle appears.
3. Select multiple sound things and drag one selected node; confirm the selected group moves together.
4. Click and drag an unselected node; confirm it moves normally.
5. Middle-drag empty canvas space; confirm the viewport pans.
6. Confirm clicking, dragging, and adjusting waveform/transport/settings controls still works without moving nodes or creating a selection rectangle.
7. Confirm zoom controls and MiniMap navigation remain usable.

### Stage 3 — Expand sampler behavior into playable instruments and live MIDI input

- Extend sound things beyond the initial One-Shot/Loop sampler into note-triggered instruments.
- Add independent pitch control, note duration/hold behavior, and envelopes.
- Support polyphonic note playing where the selected instrument allows it.
- Connect a physical MIDI keyboard through the browser's Web MIDI API.
- Provide a clear MIDI input connection/device choice and show which sound thing receives the notes. The initial default can be the selected or explicitly armed sound thing.
- Handle note-on, note-off (including note-on with zero velocity), pitch, velocity, and MIDI channel. Prevent stuck notes when a device disconnects or input focus changes.
- Keep MIDI input separate from the audio engine: MIDI supplies performance events; the selected instrument turns those events into sound.
- Start without requiring MIDI System Exclusive support. Controller mappings such as sustain, pitch bend, modulation, and other CC messages can follow once basic note input is reliable.

The intended first MIDI milestone is live playing from a connected keyboard, not MIDI-file import or MIDI output to external hardware. The Web MIDI API requires a secure context and user permission, and browser support is not universal; detect support and communicate limitations rather than assuming every browser can connect. See the [MDN Web MIDI API reference](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API). Tone.js already provides note-triggered [Sampler](https://tonejs.github.io/docs/Sampler) and polyphonic instrument primitives that can be evaluated before building custom voice handling.

### Stage 4 — Add timing and synchronization

- Introduce a workstation-wide master tempo.
- Preserve each sound thing's original tempo as reference information.
- Add tempo matching and synchronized loops.
- Account for loop length, start position, and rhythmic phase, not only BPM.
- Extend existing master synchronization toward timeline-free DJ-style beatmatching, independent effective BPM control, explicit tempo/phase alignment, and optional card-to-card sync as described in Section 9.

### Stage 5 — Add slicing and drum racks

- Divide samples into editable regions.
- Trigger slices individually.
- Map slices to playable pads/triggers.
- Preserve the original sound thing and shared source.
- Extend the Drum Rack with the pad playback modes, direct extraction and live event looping in Section 6. Develop the separate Pattern Rack as a distinct later sequencing card.

### Stage 6 — Add modular processing and routing

- Add per-sound-thing effect racks.
- Introduce explicit audio connections between sound things.
- Add sidechain and other signal-routing relationships.
- Keep audio routing separate from the canvas's visual edges.
- If implementing a native reverb device, follow the convolution reverb requirements in Section 7, including built-in and user-supplied impulse responses.

### Stage 7 — Add automation and modulation

- Automate sound-thing and effect parameters over time.
- Add LFOs and other modulation sources.
- Allow compatible controls to be linked visually and inspectably.

### Stage 8 — Production, portability, and recovery

- **Implemented in candidate 0.3.0:** portable workspace save/open through self-contained `.soundthing` project archives.
- Support recording and audio export alongside editable `.soundthing` projects and `.soundthing-card` presets. Files exports selected waveform audio and individual drum pads as WAV. For future processed renders of an individual card, selected cards or the full mix, define duration, routing, effects and format-specific settings. Evaluate browser-compatible MP3 and FLAC encoders before adding dependencies.
- Default saved project and audio filenames to a readable local-date suffix in DD MMM YYYY with lowercase month abbreviations (for example, `soundthing 10 nov 2026.soundthing` or `piano 10 nov 2026.wav`). Keep filenames editable where possible and avoid silent overwrites.
- Improve backup/recovery and source cleanup as project size and storage needs grow.
- Evaluate desktop packaging with Tauri when browser limitations or desktop-specific capabilities justify it.

### Live instrument priorities after 0.197

Keep common gestures on existing controls. Put setup in Settings and specialist actions in context menus. Items 1–5 and most of 7 shipped by 0.224.3 (see each item); item 6 remains partly open.

1. **Scene protection and variations — shipped 0.205.0.** Pin a loop, rack, Chain or Sequencer (header/overview Pin) so manual, MIDI and automatic scene changes leave its playback alone; pinned cards are excluded from capture and scene matching; Stop All and Panic still work. Variation loops enter at the outgoing loop's beat position, wrapped by beats for unequal lengths, with a 250 ms crossfade. Project format 69 when a card is pinned.
2. **First take sets tempo — shipped 0.206.0.** A free manual take (no count-in) recorded on an empty transport offers its inferred BPM from onset-envelope autocorrelation snapped to a musical beat count for the loop length. Half, normal and double readings audition as monitor clicks aligned to the take without changing it or the master clock; accepting sets master BPM plus the card's original BPM (equal, so playback rate stays 1). Takes over a playing set never offer it, so a running clock is never silently changed.
3. **Overdub layers — shipped 0.207.0.** Extract layer spawns the last pass as its own looping card while the original retains it (raw layer audio stored per pass; older layers extract as current-minus-previous). Layer combine modes: Add, Multiply ×2 (loop doubles, layer on second copy), Replace, Punch (envelope-gated replace where input plays), Feedback decay (old loop to 70% per pass). Passes align at loop boundaries; Undo last layer preserved, including shrinking a multiplied loop back. Project format 70 when modes/raw layers present.
4. **Record movement and MIDI Learn — shipped 0.214.0.** Right-click a knob to capture one bar of movement into a looping 16-step Automation, or MIDI Learn a CC onto that knob (saved with the project, format 75; duplicates rejected). Remaining from the original item: a Settings-level learn-once surface for common transport/rack controls and pickup/soft-takeover behavior. Original text: capture actual knob or crossfader gestures as editable looping automation, including MIDI input. In Settings, let users learn common controls once for the focused or armed card, including volume, pan, pitch, start/end, play, record and rack controls. Show the current target and conflicts with fixed assignments. Define pickup, override and release behavior before enabling live writes.
5. **Dream Synth — shipped 0.219.0 (custom panel slots 0.221.0, format 77).** Create Device collapses a selected patch into a front-panel card with four assignable macros (Knob/Switch/Pad/Display slots), exposed audio/note/modulation ports, inside edit, nesting, Files → Devices and portable `.soundthing-card` export. Remaining: modulation-in drives only the first macro, saved-device library is browser-local, insert is click not drag. Original text: start from a selection of generators, samplers, effects and modulators. Use the existing device and macro design to expose only chosen controls on a playable front panel. Try two detuned sources, noise, a shared filter and an envelope with a single MIDI input. Map one knob to detune and width, another to filter cutoff and inverse drive. Let users reopen the wiring, duplicate independently and save the instrument in Files. Keep ordinary groups lightweight. Ctrl+D or ⧉ on a selected Sound copies the selection today. A reusable device still needs explicit ports, voice ownership, source packaging and a dependency policy.
6. **Chain and Sequencer.** Explore step waveform previews, duration-scaled rows with draggable edges, repeat counters and per-column loop ranges. Add per-step parameter locks that restore the base value on release. Try probability and conditional playback with a repeatable seed. (Chain probability/conditional shipped 0.249.0, unseeded. Shipped 0.212.0: Euclidean generator on Sequencer rows and rack-groove pads — hits/rotation/seeded probability, deterministic fill, live tweak; conditional playback and step previews remain.)
7. **Timing and sound design.** Shipped in 0.200.0: rational timing links (2/3, 3/4, 1, 4/3, 3/2, 2×; follower = reference × ratio, phase reset on change) kept separate from the Tape effect card, where start/stop/speed glide and affect pitch, reverse and stationary grain hold are on the card, and Wow is bounded-random drift (bounded random per parameter generally is the existing random/sample-and-hold LFO). Remaining: waveform scrubbing on the card itself; results are capturable via Recent audio/master record.

**Open experiments.** Groove extraction could transfer timing and dynamics from an audio performance to a sequence. A temporary sample tray is optional. Compare it with the existing Files and canvas workflow first. Global performance snapshots are lower priority because independent duplication already covers much of that workflow.

### Sound design and live performance references

These are proposed workflows for future prototypes. Keep the canvas as the playing surface. A waveform can show recent time, a Chain can show order, and a Sequencer can show steps without requiring a song timeline. Keep the core workflow usable locally without a subscription or paid service.

#### Three sound design priorities

**Turn a sample into an editable synth.** Shipped in 0.204.0 as **Make synth**: a button on the sound card analyzes the selection (autocorrelation root refined by spectral peak, 16-harmonic additive cycle spectrum, RMS envelope) and spawns an editable synth card beside the untouched original — harmonic bars drag-editable, ADSR/Brightness/Mix/Gain knobs, keys/MIDI/computer keys at any pitch/length, modulation, Sequencer rows, randomize, playground example, project format 68 (parameters only). Uncertain pitch (noise/drums) spawns with a default root and says so. Remaining future work: noise layer, sampled-attack layer, manual root/cycle adjustment UI. The musician already does this by hand. Start with a selection from a recording or Recent audio. Offer a way to hear the original alongside the reconstruction at matched levels. Keep the recording intact. [Synplant 2 Genopatch](https://cdn.soniccharge.com/public/Synplant%20User%20Guide.pdf?dl=20240830T095912&inline=#page=16) is the reference for moving from recorded sound to playable parameters.

- First prototype a pitched sound. Suggest a root note and a stable cycle, let the player adjust both, and open the cycle in the waveform editor. Estimate the amplitude envelope from the wider selection so the attack survives the change of source.
- Later try fitting oscillator mix, noise, filter and envelope settings. Keep each control editable and expose useful ones on the Dream Synth panel. For noisy or polyphonic input, show when pitch is uncertain and offer manual selection or a sampled attack layered with the synth.
- Try a sung note, a struck glass and a noisy drum hit. Play the result across the keyboard, change its tone, save and reopen it, then check that the original and the editable patch both survive.

**Sequence how a sound changes.** Following [Polyend MESS](https://polyend.com/mess/), make effects playable rows in the existing Sequencer. Shipped in 0.199.0 as Gate/Toggle/Lock effect rows with per-step parameter locks and transient overrides that restore on stop/mute/remove (whole effect bus; a true per-input send gate with ringing tails remains future work). Start with a continuously playing drum loop. Drop its delay onto a row and send only the last snare of each bar into it. Let the echoes continue over the next downbeat. Add a second row that drives distortion for two steps while the loop continues.

- Distinguish a momentary gate, a trigger such as freeze, and a parameter lock such as filter cutoff. Show the target and the affected route. For shared effects, make clear whether the whole bus or one input changes.
- Keep processing order in the wiring. Preserve tails where appropriate, smooth transitions, and release temporary changes on stop, mute or deletion. Check that manual knob changes survive release. Capture the result as a fresh Sound.

**Play one waveform from several positions — shipped 0.201.0** as multi-playhead (2–4 heads, own region/speed/direction/pan, foldable controls, format 65). Independent pitch/granular hold/speed envelope per head remain future. Inspired by [Oddment ODD-1](https://www.oddment-audio.com/odd-1), begin with two independent heads sharing one source. Add up to four if performance permits. Keep the ordinary single-head editor unchanged until another head is added.

- Select a colored marker to edit that head's region, speed, direction, level and pan. Try the attack moving forward while the tail plays backwards at half speed. One MIDI note should trigger both.
- Later add independent pitch, granular hold and a speed envelope per head. Try a note that starts forward, freezes during sustain and reverses on release. Check voice limits with chords, clean note release, undo and project recall.

#### Performance and sampling ideas to explore

| Reference | SoundThing experiment |
|---|---|
| [Loopy Pro](https://loopypro.com/manual/) | Build a custom performance page from buttons, knobs, pads and XY controls. Map a footswitch to record, finish and overdub according to loop state. Let a finished take trigger another action. Save the page with the instrument and keep its underlying cards accessible. |
| [Blockhead](https://www.musicradar.com/news/experimental-daw-blockhead) | Keep its quick recovery of recent playing. Drag a moment into a card and close the history drawer. Let the first take suggest tempo. |
| [Bespoke Synth](https://www.bespokesynth.com/docs/) | Pending hands-on review. Compare printing effects to a new card, rewriting a loop with undo, and feeding a controlled amount back into the next pass. Keep feedback opt-in and bounded with a reliable stop. |
| [Torso S-4](https://docs.torsoelectronics.com/s4/changelog/) | Hold a key or pedal to make temporary changes across several knobs. Release to return smoothly while playback continues. Test this before investing in global snapshots. |
| [SOMA Cosmos](https://somasynths.com/cosmos/) | Let several unsynchronized memories of different lengths drift and decay. Freeze a texture or pull a phrase back out of Recent audio. |
| [Mutable Instruments Marbles](https://mutable-instruments.net/modules/marbles/downloads/marbles_quickstart.pdf#page=16) | Give bounded randomness a repeatable memory. Lock a good sequence, mutate a few values per pass or return to the saved seed. |
| [ossia score](https://ossia.io/score-docs/examples/basics/timemodel.html) | Loop a Chain section until a pedal cue, then exit on the next bar. Show the pending exit and let the performer cancel it. |
| [FluCoMa](https://learn.flucoma.org/learn/2d-corpus-explorer/) and [Sononym](https://www.sononym.net/) | In Files, find similar sounds from a dragged selection. Explore a local two-dimensional map with hover audition and drag to pads. Consider a shared index with F-2. |
| [IRCAM Somax2](https://forum.ircam.fr/projects/detail/somax-2/) | Try call and response using the player's own phrases. Start with a simple rule that answers a rest with the previous rhythm on another instrument. |
| [Elektron Tonverk](https://www.elektron.se/explore/tonverk) and [Norns cheat codes 2](https://github.com/dndrks/cheat_codes_2) | Compare multisample keyboard layouts with a bank of playable views into live audio. Test how quickly a single recording can become a playable instrument. |

### Retrospective recording

- Candidate 0.197 adds a selectable, zoomable 60-second master history via Record → Recent audio. The initial selection is the available history. Capture shorter regions with the waveform or the last-30-second action. Preview bypasses the master so it cannot feed back into history.
- Explore paired capture with Audio, Events and Both choices. Store waveform and editable notes or pad hits against one clock, linked by take and aligned to the same selection. Avoid doubling playback on creation. Preserve raw timing before optional quantization. Test sustained notes crossing either edge, controller changes and undo as one operation. This is separate from estimating a groove from recorded audio.

- Keep a bounded rolling buffer of the most recent SoundThing mix, with direct Capture last 30 seconds and Capture last 60 seconds actions that create an ordinary playable audio card without stopping the session. Handle a shorter available history gracefully.
- Keep the capture local and in memory until explicitly saved; avoid recording microphone or external inputs unless deliberately enabled through the existing input flow. Reuse the existing audio capture, managed source and undo paths where practical. Verify correct sample ordering at buffer wrap, playback continuity, memory bounds and project save/open. Individual-card retrospective audio capture remains an extension. Retrospective event capture is a confirmed requirement: preserve a bounded recent history of note/pad performances per applicable instrument/rack, even when not explicitly recording. Let the user recover recent playing as an editable event pattern, choose a useful length or range, and immediately loop or transfer it without interrupting other playback. Preserve velocity, note duration and original timing; use existing timing controls afterward. Discuss history length, inferred tempo/loop boundaries and handling notes crossing the capture boundary. Keep event and audio capture independent.
- Prioritize the live performance workflow rather than adding a conventional global recording timeline.

**Editable performance capture (shipped 0.240.0, merged into Recent actions 0.243.0):** one store remembers the last minute of notes/pads (raw offset, velocity and held duration kept beside the 16th grid, 0.245.0), knob moves, mutes and scene launches; the Actions timeline shifts/deletes actions and Replay actions plays them back without recording itself. No global arrangement timeline was introduced. Extract a selected interval into a reusable local pattern or Chain-compatible performance object. Preserve source identities and user choice of targeted versus global actions, avoid recursive recording of playback, handle held notes crossing selection boundaries, define safe override/release and missing targets, and bound history by time/memory. Test capture, edit, repeat and save/reopen of a live performance while unrelated cards keep playing.

### Freeze / render to audio — shipped as Print to Sound (0.208.0)

**Shipped as Print to Sound (0.208.0):** right-click a card to capture its processed output (downstream effects baked in, warmup cycle + tail) into a new sound card; device prints capture four bars. Export mix/stems as WAV/MP3/FLAC shipped in 0.251.0 (Files → Export, realtime capture); offline faster-than-realtime rendering remains future. Original proposal: provide a direct Freeze to audio (or Render to audio) action for applicable instruments, Drum Racks, Pattern Racks and processed sounds. Create an ordinary independent playable audio card from the chosen object or pattern and preserve the original configuration, event data and source by default. Avoid requiring the user to route manually through a capture card. Allow rendering without interrupting unrelated live playback. Decide render duration for independent loop lengths, dry/wet and effect-tail options, and handling of shared effects/sidechain dependencies; avoid unintentionally capturing other cards. Evaluate offline rendering versus the existing recording path with practical evidence. Verify audio fidelity, boundaries, undo, source retention and project save/open.

### Project snapshots and creative branches — shipped (0.231.0)

**Shipped (0.231.0):** Snapshots panel with named save-points on a branching timeline (parent lineage, indented forks), mini-map preview with add/drop diff, Restore (auto-snapshots current canvas first) and Branch from here; stored beside the workspace in IndexedDB so snapshot audio survives unused-audio cleanup; local to the browser, not inside project files. Groove extraction and the similar-sound map shipped in the same release: right-click a sound → Extract groove to Sequencer (onset detection, 16th quantization keeping early/late offsets + velocities, Amount 0–150%, format 81), and Files → In canvas → Map plots canvas + folder sounds by brightness/length character with nearest-cousin match %. Original proposal: allow a user to save named snapshots of a workspace and explore alternative versions without overwriting the original creative state. Retain independent card settings, positions, patterns, connections and required audio assets; distinguish project snapshots from individual presets, scenes, automatic recovery and ordinary Undo. Make save/recall/branch actions explicit and reversible. Discuss snapshot storage, asset sharing, cleanup and whether playback continues or restarts on recall.

### Later-stage refinement — Hardware-inspired instrument cards

Once the core musical functions and parameter model are stable, refine sound cards toward the compact, squarish, knob-oriented instrument/rack presentation described in Section 3. Preserve established playback, editing, routing and persistence behavior. Schedule the work based on functional maturity rather than a fixed release number.

### Granular and tape manipulation — shipped effects, further exploration

- Retain the existing granular sampling proposal. Explore granular freeze and live-input granular processing as optional extensions, with independent routing and bounded audio buffers. Mutable Instruments Clouds is a candidate prior-art reference.
- Wireable tape-stop effect shipped in 0.200.0 as the Tape card: controllable deceleration to silence and restart/acceleration, reverse, variable speed, wow/flutter (bounded-random drift) and saturation (Warmth), plus grain Hold. Chase Bliss Generation Loss remains a candidate reference for further tape character.
- Preserve uninterrupted unrelated playback, safe feedback behavior, reversible editing and project recall. Exact controls, implementation and priority remain open; these are future feature ideas, not implemented behavior. Prior-art references require further verification before implementation.

### Additional sound-design experiments

Explore these capabilities in existing Sound cards, effects, modulators or editable Device patches first; introduce separate card types only when their musical roles warrant it.

- **Spectral editing:** Shipped in 0.248.0 as the **Spectral** view under the waveform: spectrogram of the selection, Erase/Draw brushes, Freeze rectangle, Tonal/Noisy split, non-destructive ops baked into the playback copy (format 94), original retained, edits reversible (Undo edit/Clear). Remaining future work: stretching harmonic content, morphing compatible spectra, transferring spectral selections into playable sounds or synths.
- **Buffer repeater:** Extend beat repeat/stutter toward capturing tiny live input regions and independently retriggering them. Compare with existing Shuffler, tape and granular buffering. (Shipped 0.236.0 as Repeater; consolidated 0.243.0 into Slicer Stutter mode.)
- **Spectral delay:** Delay frequency regions independently, with bounded feedback and controllable frequency/time resolution. (Shipped 0.236.0 as Spectral; consolidated 0.253.0 into Delay Spectral mode. Granular delay likewise shipped 0.247.0 and is now Delay Granular mode.)
- **Frequency shifter:** Shipped 0.247.0 (Shift ±2000 Hz, Feedback, Mix; Hold freeze 0.253.0, format 97).
- **Cross-synthesis:** Shipped 0.258.0 as its own card (distinct from Vocoder: the input keeps its tone, a shape card's spectral envelope gates it band by band, format 102).
- **Granular delay:** Shipped 0.247.0; now Delay Granular mode (0.253.0).
- **Wavefolder:** Explore nonlinear waveform folding with controllable drive, gain and aliasing management. (Shipped 0.236.0 as Wavefolder; consolidated 0.243.0 into Drive Fold mode.)
- **Physical modeling:** Shipped 0.258.0 as its own card: input excites String/Plate/Tube feedback-comb bodies at a chosen pitch (format 102).
- **Envelope follower:** Shipped 0.235.0 (Attack/Release/Gain, live meter, Map to knob, Invert = ducking, format 84). Envelope → LFO Rate/Depth shipped 0.256.0.

**Exploration priority (updated 0.289.0):** the main list is cleared; remaining is acceptance, remaining Fast render coverage, and exploration leftovers. Earlier (0.260.0): Chain clip-launch (per-lane clip ranges, lane launch, duplicate lane, missing-step reconnect), auto BPM/beat-origin detection on drop, and the Draw freeform filter with curve morphing shipped 0.260.0; acceptance prep is `docs/ACCEPTANCE.md`, the hardware/Firefox passes themselves remain. Earlier: **Exploration priority (2026-12-22, after the 0.255.2 audit):** the items above have largely shipped; offline export rendering shipped 0.259.0 as Fast render (loop cards through supported effects; realtime fallback with a note for the rest), along with port kind labels, bundle splitting, Bus cards, Note Player Strum/velocity, LFO Envelope shape + Smooth, drag-to-insert Devices, and temporary multi-knob hold (Chain p-locks/wait-for-cue, Vocoder external carrier, spectral Stretch/Morph, cross-synthesis and physical modeling shipped 0.256.0–0.258.0). Priorities guide exploration, not implementation commitments. Consider existing capabilities, musical usefulness, audio performance, saved-project compatibility and interface consolidation before introducing additional complexity.

## 15. Open Design Questions

- What are the primary gestures for creating, moving, opening, and playing sound things?
- How should playback modes be presented and changed?
- How should edits to imported source audio be handled when several sound things reference it?
- What is the preferred default for creating new objects versus modifying existing ones, given that iteration normally preserves the original?
- Which Ableton Live and Bitwig Studio slicing/drum-rack behaviors should be matched first?
- How should modular effect racks be laid out and connected beneath sound things?
- Which connection types should be supported between sound things, and how should audio, sidechain, sync, and control wires be distinguished?
- How should automation and LFOs be created, edited, and connected to sound thing/effect parameters?
- How can advanced routing and modulation remain discoverable without overwhelming the basic interface?
- How should original-tempo markers be displayed alongside master tempo and effective playback tempo?
- Which audio and canvas libraries meet the requirements in practice?
- What is the minimum viable recording and persistence workflow?
- Which desktop-specific capabilities justify packaging the web application?
- Which plugin formats, if any, are practical to support?

This is an initial design candidate, not a final technical specification. Stack choices remain provisional until requirements and prototypes have been evaluated.
