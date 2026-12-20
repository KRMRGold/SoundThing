---
name: Soundthing Maintenance
type: maintenance
version: 0.8.38
status: current
project_version: 0.190.0
design_document: ../Design-v0.1.0.md
build_specification: ../build-spec.md
workflow: https://github.com/KRMRGold/Meta-Modules/blob/main/workflows/Development-State-Machine-Workflow.md
workflow_adopted_version: 1.6.0
---

# Soundthing — Maintenance

This is the operational record of what is actually in the repository, what has been accepted, what remains a candidate, and where development should resume. It is not a replacement for the design document or the build specification.

- **Design document:** `Design-v0.1.0.md` — product vision, principles, initial scope and long-term design direction.
- **Build specification:** `build-spec.md` — proposed implementation milestones, architecture contracts, risks and detailed acceptance criteria.
- **This document:** current implementation map, persistence and compatibility facts, verification evidence, unresolved decisions and maintenance state.

The code and user-confirmed decisions establish what currently exists and what the project should do. The build spec guides upcoming milestones, but its proposals do not silently override later user decisions or become implemented facts.

## Current project state

| Item | Current state |
|---|---|
| Repository branch | `main` |
| Development base commit | `6da5678` (0.166.0) |
| Maintenance audit commit | `d09837d8c8077cb12c1ce4a6a7bf6956f546553b` |
| App/package candidate | `0.190.0` — Tiles corrected to a theme layer (Alex): theme **Canvas style** is **Canvas** vs **Canvas tiled** (`tiledCanvas` in the theme, Tile dark/Tile light colors unchanged); the checker floor renders behind the Grid/Dots/Poles overlay, and **None** leaves just the tiles. Tiles removed from the background-mode selector in Settings and the playground Theme tab (both now Canvas style + Background overlay). Old saved `background:"tiles"` themes, the legacy `soundthing-canvas-background` choice, and old playground storage migrate to Canvas tiled + None (same look; tile edges still snap). `0.189.0` — Playground drum pad width control (pad columns are exactly the setting, default 86px; rack card width follows the pad width both ways instead of pads overlapping the side panel or leaving a blank gap, mobile pads stay fluid); playground left panel 250→290px; Tiles become a theme thing — Tile dark/Tile light are theme colors (Settings Theme editor + playground Theme tab, app themes/palettes carry their own, old saved themes get the default checker) and the canvas background choice itself is part of the persisted theme (choosing a theme switches background, changing it in Settings edits the theme, legacy soundthing-canvas-background migrates in). `0.188.0` — CI fix for #344–#346: exact-port wire drop no longer falls through to body-drop (audio onto a Ducker control port was rerouting to audio-in and ducking the trigger); stale e2e updated for Sensitivity knob and fit-zoom fade-strip height, footer-shift assertion polls past transient perf-indicator wrap. `0.187.0` — BPM knob affects instrument notes: NoteVoiceBank tempoRate multiplies note playback/loop speed by the card's effective tempo ratio (manual playbackRate, SYNC master/original, linked rate), held notes retune live via setTempoRate; keys/MIDI/note wires/on-card piano/Sequencer root all pass cardTempoRate, Pitch knob/key pitch unchanged on top. `0.186.0` — Wire body-drop: dragging any wire (audio/control/modulation/note/sync, either direction) onto a card body connects to its matching port; accepting card highlights with wire-drop-target outline during drag (onConnectStart/End + pointer tracking, validConnection gates). `0.185.0` — ADSR sliders become knobs: sound card Attack/Decay/Sustain/Release + Velocity knob row under the envelope graph (right-click/wire LFO/Automation modulation targets, live readout in ms/% via CardKnob modulationScale, applies to next notes), rack pad ADSR knobs, drum-rack Sensitivity knob under Slice by (playground catalog too). `0.184.0` — Drum pad height default 75px (Alex: best now; slider step 1 so 75 is reachable), effect knob columns default 5, playground Effect knob columns slider goes up to 10. `0.183.0` — Drum pad height is a real height: rack pad rows use the pad-height setting instead of 1fr rows stretched to the side panel (playground slider was a no-op below ~75px; 28px now visibly shrinks pads, labels fit). `0.182.0` — Playground audit/update: `?preview=true` alias opens it; merged sound cards preview wide (card width + 84px, rack +270 / blank 1.2x follow the width slider); footer mirrors current chrome with real Scenes panel (outside-click close) and Record options popover opening upward; View gains Perform (hides detail controls) and Wires; shortcuts list adds Ctrl/⌘+A; UI catalog adds rack dice, waveform Select all and demo banner. `0.181.0` — Tiles canvas background beside Grid/Dots/Poles/None (Settings, persisted): T1 checker-garage floor, alternating dark/light squares one tile per 84px snap pitch (CanvasTiles conic-gradient checker anchored at flow origin, tile edges on snap intersections at any pan/zoom, colors color-mix tinted from theme canvas so light themes stay readable); drag/Arrange snap to 84px intersections like Grid/Dots; playground preview (pitch follows Grid spacing). |
| Previous candidate | `0.180.0` — CI fix after wide sound cards (placement 614px, demo columns 588). `0.179.0` — rack randomize dice with Knobs/Pads below. `0.178.0` — Record options up, Scenes outside-click close, effect Gain in knob grid, Level after Width. |
| Earlier candidates | `0.177.0` — wider Sound cards, one-click loop layering from stopped, next-bar Scenes and project format 58 (Codex). `0.176.0` — CI fix, e2e only (no app code): Randomize demo dice count 7→9 after the 0.175 demo refresh (pluck + Sequencer cards; rack keeps labeled buttons), canvas Select-all test scoped to the View group so card waveform Select all (0.172) no longer collides, Files preset test gets the 60s long-flow timeout and selects the Reverb card with the overlaying Files panel closed (Fit View can park its heading under the panel), audioSources load waits widened (hear poll 10s, reopen/copy assertions 15s). `0.175.0` — first-run demo refreshed for merged cards: bass/hats/arp loop cards + one-shot Demo pluck keys card (root A3, ADSR shaped, C3–C5 strip true pitches), Pattern polymeter + drum rack (synthesized kick/snare/hat/clap kit slices, 16-step groove) + Sequencer rows triggering pluck root and restarting the rack groove, Filter/Delay wires + LFO→cutoff kept, poles-friendly layout (x on 84px grid, rows toward 336px pole pitch) with named color groups (Bass/Drums/Melody/Keys); banner/README/GUIDE point at bottom transport Play + Arm pluck keys. `0.174.0` — CI fix after merged card: placement height estimate 400→770px (multi-drop side-by-side, Fit of three tall cards stays full-card not overview) and card gap 12→40px (edge ports clear, wires drag between adjacent cards); stale e2e expectations updated (Sound preview rename, merged duplicate/gap sources, C4 readout, card ratio, wire-midpoint/virtualization helpers). `0.173.0` — merged sound card play area moved up: transport strip (Play/Stop/Mode/● Rec/From/SYNC, overdub hint line inside it) now sits above the Start/End/Fade In/Fade Out knob row (was below it), readout IN/OUT/LENGTH stays under the waveform. `0.172.0` — waveform **Select all** button on the sound card (SamplerWaveform tools, left of Zoom to selection; sets region to 0–duration via onRegionChange so it is one undo step, disabled when already full or read-only, works before lazy decode since duration is known; hidden in drum-rack slices view where the region callback only moves a slice end, shown on pad preview). `0.171.0` — Select all button in View beside Zoom selection (selects every card, disabled when empty/all selected, selection-only via setNodes so no undo step); Ctrl/⌘+A does the same outside text fields (typing guard shared with duplicate/zoom handler); shortcuts overlay + GUIDE entry; playground View mirrors the button. `0.170.0` — Pan/Width knobs beside Gate in the merged-card performance row (BPM·Beat Offset·Pitch·Level·Gate·Pan·Width), Mute/Solo stacked at the end of that row; old card-mix row below the envelope removed. `0.169.0` — Merged-card tidy: MIDI text beside Hold removed, root/last-note readout moved up beside Hold, keyboard strip expanded C3–C5 (25 keys, computer-key labels stay on C4 octave), Gate knob beside Level (BPM·Beat Offset·Pitch·Level·Gate, Loop crossfade after Gate when looping). `0.168.0` — Merged sample+instrument card (M3): one sound card with waveform, transport strip (Play/Stop/Mode/● Rec/From/SYNC), Arm, BPM·Beat Offset·Pitch·Level knobs (one Pitch for loop+notes; instrument tune folded into samplePitch), slim keys strip and ADSR always visible; Create instrument removed. Loop play and pitched/MIDI/arm/note-wire play coexist; Sequencer rows trigger root note even in Loop mode, Pattern plays the region/loop segment. Old sample/instrument projects load merged preserving settings; canonical storage downgrades to legacy sample/instrument when possible, format 57 (`mode:"sound"`) only when a card carries both sample-side state (tempo/parts/overdubs/crossfade) and non-default instrument settings. `0.167.0` — Poles spacing wider (pitch 252→336px, 4×84, one less pole between; Arrange/snap/playground follow) and canvas zoom out further (min zoom 0.15→0.1, wheel clamp too). `0.166.1` — docs audit: README/GUIDE/MAINTENANCE corrected vs 0.166 (transport strip/BPM knob order, no Beat 1 flag or Tempo section, waveform scroll-zoom, New/Save/Save As order, toast status, loader formats 1–56, Save-overwrites closed). `0.166.0` — Poles canvas background beside Grid/Dots/None (Settings, persisted localStorage soundthing-canvas-background): thick round horizontal cylinder poles (CanvasPoles gradient shading, theme grid color) every 252px (3×84); cards sit ON a pole like a shelf — drag snap puts the card bottom on a pole top, x snaps 84px (snapToPoles/snapCardsToPoles in cardLayout, group drags keep offsets); Arrange in Poles mode puts each grid row on a pole (row bottoms on pole tops, shorter cards share the row pole, rows pushed to next pole when crowding); playground preview with Poles option (pitch follows Grid spacing ×3). `0.165.0` — Randomize: dice button in every card header (CardIdentity.randomize, src/audio/randomize.ts pure rolls with injectable rng, musical ranges per card type — sample region/rate/pitch/fades/mix with synced loops keeping region+rate, instrument ADSR/tune/gate/hold, effect settings incl. filter type/comb/formant/EQ bands (custom impulse kept, bypass cleared), LFO shape/rate/depth and automation random-walk steps, Pattern cell beats/mutes/column lengths, Sequencer downbeat-biased steps, New Sound tool/shape/pitch/drawing; identity/wiring/root note/choke/mute-solo kept); drum racks get labeled **Randomize knobs** (all occupied pads' level/pitch/gate/fades/ADSR + sensitivity + rack mix) and **Randomize pads** (shuffle sounds among occupied slots only, empty stay empty, groove steps remapped to follow sounds) in the pad-navigation row instead of the header dice; each roll is one editNodes call = one undo step, toast names the card; playground examples roll through the same helper. `0.164.0` — Arrange modulators (right top) and effects (right below) follow the same count-sized grid rule as sound color groups (sqrt columns, shared layoutGrid, snapped to 84px grid). `0.163.0` — canvas grid pitch 56→84px, Dots sit exactly on grid intersections (same 84px spacing/phase switching Grid↔Dots), drag/Arrange snap to same pitch (VCV/Reason feel). `0.162.0` — sample card knob order BPM → Beat Offset → Pitch → Level (Loop crossfade after Level when looping), uniform card-performance gap. `0.161.0` — image-to-sound: drop/import PNG/JPG/WebP/GIF (canvas, Files Add files, New Sound file) creates a sample card, default Spectrogram (rows=sine partials log 60Hz–8kHz, 4s), Brightness scan (columns=time, brightness=pitch/volume, 4s), Raw bytes (file bytes as samples, lightly tamed, 1–6s); all peak-normalized 0.89 with edge fades (src/audio/imageSound.ts); thumbnail + Image sound mode picker on card, mode change regenerates WAV and resets region; picture data URL + mode stored on card, project format 56 when present, older load unchanged, ≤55 rejects. `0.160.0` — Firefox pass: resumeAudioEngine races Tone.start() with a 750ms timeout (Firefox/no-output-device can leave AudioContext.resume() pending forever, hanging Pattern/Sequencer/rack/sample transport UI); drag-paint steps paint from a synchronously updated latest-settings ref in SequencerCard and DrumRack (fast pointer-enter overwrote earlier steps); revealCard measures the actual footer height instead of a fixed 44px margin (footer wraps taller in Firefox, just-added Sequencer steps landed underneath it). `0.159.0` — appearance playground updated with recent UI: Project/Add/View top bar and bottom Transport/BPM-Tap/Master EQ+Limiter chrome (real MasterMeter/EqEditor), status toast, Files panel preview (Recent projects, In canvas, `---`, folder rows, click selects+zooms), Settings preview with multi-select audio-input meters, shortcuts panel, Sequencer example card + rack groove/sensitivity, colored example cards for selected-ring checks, armed state wired through instrumentRouting (exported), overview tiles now trigger in the playground (useOverview accepts .playground-canvas; starts at 0.62 zoom on full cards, Arrange/Fit lands in overview), UI-tab catalog adds transport strip/overview tile/Sensitivity fill-bar/sequencer steps/toast/scrollbar, new Bar padding UI range; Theme colors + UI control/font/radius/barPadding vars drive the chrome. `0.158.0` — Sensitivity slider is its own full-width ADSR-style fill-bar row under Slice by (label left, bar, value right; was squeezed beside Slice by by a competing range width rule). `0.157.0` — per-pad recording: every drum pad incl. empty ones records manually from selected audio inputs / Other cards / a named card (PadRecordControl in rack side panel, reuses loop-capture worklet with padIndex take, rack excluded from other-cards capture, take replaces pad sound keeping voice settings/level/choke, no format change); rack right panel order Pad level → Pad pitch → Gate → Pan/Width/Rack level, Fade In/Out beside Pad start/end, Sensitivity stacked beside Slice by with slider row level with the select. `0.156.0` — layout: Project group top-left, Add centered, View right (shortcuts ? inside View); Transport moved to the bottom panel with new Play all/Stop all (loops/Patterns/Sequencers/rack grooves; Stop leaves effect tails and metronome, Panic still silences everything) beside Metronome/Count-in/Record/Panic, then BPM/Tap and Master EQ/Limiter; status text is a transient auto-dismissing toast (no permanent footer text, no layout shift); Settings and keyboard-shortcuts scrollbars match the Files panel (thin, muted). `0.155.0` — overview tile buttons (Arm/Play/Play groove/Stop) use fixed card-space sizing (36px font, 14px/44px padding, nowrap, 18px gap) instead of container units, so wide/tall drum rack tiles match other cards at the same zoom and Play groove stays one line. `0.154.0` — overview tiles: Arm (red when armed) on instrument/drum rack/Sequencer tiles beside existing Play/Stop/Play groove; zoom hysteresis (overview below 0.38, full above 0.42, state holds in band, zone-only store subscription so wheel frames do not rerender cards); 160ms crossfade for mounted/visible cards only, disabled at adaptive perf tier ≥1 and prefers-reduced-motion. `0.153.0` — card overview threshold lowered 0.48→0.40 zoom (full cards stay until zoomed further out; GUIDE updated) + CI #305/#306 fix: first-import fit targets only the imported card and is skipped if more cards were added before it lands; revealCard pans the minimum needed instead of centering; add-card paths only pan when the new card landed entirely off-screen. `0.152.0` — adaptive performance mode: frame-time monitor (1s windows, >26ms avg steps down, <18ms steps up, hidden/stall windows ignored) throttles visual refresh in tiers Full/Reduced(50ms)/Low(100ms)/Minimal(200ms) for playheads, master/input meters, EQ spectrum, limiter/scope traces, modulation cursors; audio untouched; card shadows dropped only at Minimal (html[data-perf-tier=3]); footer Perf indicator when throttled; Settings → Performance Auto/Off persisted in localStorage soundthing-adaptive-performance. `0.151.0` — performance: lazy audio decode (project open/autosave restore register sources with persisted duration+waveform peaks and decode on first play/select/hover/edit; concurrent ensures share one decode; duplicate/slice cards share sourceId+buffer; identical imports reuse stored source by content hash without re-decode; waveform describe cached per buffer; async parallel unzip, audio entries stored uncompressed in project zip — format unchanged, older files still open; hash backfill off restore path; parallel file import/hash). Bench tests/bench/load50.mjs (50 distinct stereo 10s WAV): open first card 4.5s→1.9s, restore 4.27s→1.4s, decode split ~1.0s, waveform ~0.05s. `0.149.0` — recent projects + Renoise-style Files browser: Files panel lists Recent projects (name/time, File System Access handle stored in IndexedDB soundthing-recent-projects when available so a click reopens directly after a read-permission grant; download/input projects prompt for the file; Clear empties; also in Settings → Project; recorded on every successful save/open, deduped by name, capped at 10, never in project files), then In canvas sounds (sample/instrument/rack/creation cards with color dots, click selects + zooms; Pattern/Sequencer/effects/modulators excluded), then a literal `---` separator, then the existing folder browser (directory picker where supported, webkitdirectory/drop fallbacks) plus Add files… multi-file picker importing in one batch. `0.148.0` — audio inputs multi-select: checkboxes enable several inputs at once (persisted set in localStorage soundthing-audio-input-devices, migrates the 0.147 single choice, never in project files); mic loop capture/overdub/New Sound record and toolbar mic recording open every enabled input exact and mix them summed at 1/√n gain (mix in the recording context for loop capture, private context otherwise, stop() ends underlying streams); missing inputs skipped, none enabled/all missing falls back to system default, permission denial still throws. `0.147.0` — I1 audio inputs panel in Settings: enumerates audioinput devices (labels after one permission grant via Enable inputs, no prompt on open), live peak meter per input while Settings open (streams stop on close/devicechange refresh), radio-select persisted in localStorage (soundthing-audio-input-device, never in project files); mic loop capture/overdub/New Sound record and toolbar mic recording open the selected device exact, falling back to system default if unplugged; denied/no-device/unavailable states. `0.146.0` — tap tempo on master BPM (footer Tap button averages recent tap intervals, pause over 3s resets the series, one grouped undo step per series); easier wire deletion (44px invisible hit area, stronger hover highlight, right-click wire menu with Delete, existing click ×/port menu/Delete key/drag-off kept); Zoom selection button (View) + Shift+F fits selected cards. `0.145.0` — New project button labeled only "New" in the Project toolbar group and Settings Project actions; confirms before discarding, clears to a blank project (default BPM/master EQ/limiter, no file target), previous canvas goes to the Restore previous workspace recovery slot via replaceWorkspace; already-blank is a no-op message. `0.144.0` — WASD reserved for canvas pan only: removed from instrument note keys (E F T G Y H U J K keep their notes, piano strip/MIDI cover the rest) and drum pad keys (pads 5/6/7/10 in each bank have no computer key, others unchanged); pan no longer yields to armed/selected playable cards; labels/shortcut help/GUIDE updated. `0.143.0` — selected card outline/ring uses the card's own color (--card-tint) in workspace and playground preview; uncolored cards keep theme selected-card accent; ring stays shadow/outline-only so selected/unselected geometry identical, no shift. `0.142.0` — slice Sensitivity fill-bar row with value; Pad Start/End knobs with spacing; footer master/limiter dB spacing tightened; Beat 1 box removed from sample cards (dashed line + offset behavior preserved); Sequencer/rack-groove lengths up to 64 steps (format 55 over 32, step grid wraps at 16); FL click-drag paint select/deselect steps on Sequencer + rack groove. `0.141.0` — Protect local storage + status moved from footer to Settings Project section beside Save/Save As (shared useStorageProtection hook); footer only shows a warning button when storage at risk (denied/unavailable/≥90% full) or autosave fails, clicking it opens Settings. `0.140.0` — R3 transport strip on sample cards: Play/Stop/Mode/● Rec (Add layer)/From (Record from)/SYNC Bar −/+ in one row, overdub always visible (disabled until Loop+playing), hint/history on a reserved line below, no layout shift toggling Mode/SYNC. `0.139.0` — sample-card BPM knob (and Beat Offset) always visible without pressing SYNC first; BPM seeded from master/original, turning it while synced frees the loop, no layout shift toggling SYNC; Rate knob replaced by BPM. `0.138.0` — sample card SYNC strip (SYNC/quantize/bend −/+) moves beneath Record from/overdub controls; Tempo section removed from cards (BPM/Free/Original BPM/Region length/Tap/÷2×2/Sync/Start/Align/Link UI gone; underlying tempo/DJ-sync/link behavior, BPM + Beat Offset knobs, Beat 1, sync wires preserved; SYNC seeds original BPM from master, turning SYNC off frees loop with BPM knob). `0.137.0` — Master EQ: footer EQ button opens overlay panel (same 4-band graph/spectrum/band knobs + Gain as EQ card, Bypass gray off/red on), chain volume → master EQ → master limiter wired manually (Destination.chain would connect eq/limiter input→output directly, bypassing bands/compressor in parallel — fixed); format 54 when non-default, autosave/workspace persist; test analyser taps post-limiter. `0.136.0` — Arrange grid: each named-color sound group is a grid sized by count (sqrt columns: 2=2×1, 4=2×2, 6=3×2), groups stacked left in stable palette order; right column modulators on top, effects below them. `0.135.0` — Arrange layout: sound cards grouped by named color left (stable palette order, row-band per group, wrapping), modulators column right, effects row below (wrapping); Pattern/Sequencer/New Sound in sound zone; fit view after. `0.134.0` — 4 beat dots removed from card SYNC strips and footer; card-count text removed from bottom toolbar (other footer controls kept). `0.133.0` — scroll over a waveform zooms the waveform view in/out around the pointer again (canvas wheel handler ignores .waveform-editor, editor is nowheel, no double-zoom fight; canvas wheel zoom elsewhere incl. cards unchanged; zoom-first loop regression plays). `0.132.0` — Make sample card spawns a separate sample card beside the creation card (creation card/drawing/knobs stay, repeatable); dragging creation waveform always draws (switches to Draw, no button press); Alt/Option-drag draws directly on sample/instrument/drum-pad waveforms rewriting samples under stroke (renderDrawnAudio, plain drag keeps region/slice/fade); scroll over waveform zooms canvas only (superseded by 0.133.0); WASD canvas pan is continuous rAF velocity with acceleration/glide/tap impulse. `0.131.0` — same card can be added multiple times to Sequencer rows (picker keeps already-added cards, duplicate rows independent steps/mute, occurrence labels, muting one duplicate does not silence groove while another unmuted row drives it) and Pattern cells/columns (occurrence labels within a column; playback hold-count already handled repeats); persistence/duplicate/delete handle repeats, no format change. `0.130.0` — wheel zoom over cards (inner scrollables respected), Save overwrites current project/no picker when known + Save/Save As labels first in Settings, theme editor closed by default, WASD canvas pan (instrument/pad keys win when armed/selected), Arrange by color/groups, named color groups (workspace + project format 53), demo buffers retained on applyWorkspace (Firefox demo Play silent fix). `0.129.0` — UI fix bundle: Arm red when armed; Bypass gray off/red on (effects+modulators); MIDI label beside instrument Hold; Notes/Output pickers close on outside click; instrument envelope+velocity always visible; Beat Offset display/value rounded to 3 decimals; tempo section flat (no dropdown-arrow collapsible), SYNC nudge arrows removed (Beat Offset/BPM knobs cover phase/tempo), bend kept; shared beat-dot ticker notifying only on beat change (16-card pan/scroll); Settings/Files panels overlay canvas without shifting it; faint original waveform shadow and green fade shade removed. `0.128.0` — waveform rendering matches gate + fade: effective waveform amplitude scaled by fade envelope incl. curve and chopped at gate length (sample/instrument region, rack pad preview, per-slice), original faint behind for editing, red gate line, live while dragging fade handles/gate knob; slice flags/fade handles unchanged. `0.127.0` — D4 full DJ sync: visible SYNC strip on sample loop/Pattern/Sequencer/rack groove (beatmatch repitch to master BPM, quantized launch beat/bar default bar, phase-locked master clock, nudge ◀▶, hold bend −/+, beat phase dots on cards + footer); format 52 when DJ sync used. CI: flake timeouts + GitHub failure annotations folded in. `0.126.0` — drum rack: "Pad sound" header/box/toggle removed, pad controls always visible; MS1 placement — pad Mute/Solo stacked under Pad level, rack Mute/Solo stacked under Rack level (top row Pad level/Pan/Width/Rack level preserved, no extra space). `0.125.0` — drum rack top row reordered: Pad level, Pan, Width, Rack level, then Mute over Solo stacked vertically at the right (non-rack cards unchanged). `0.124.0` — drum rack shows 32 pads (two 16-pad banks stacked 4×8, pages of 32 beyond that, Banks 2/4/6, count rounds to 32/64/96, 32 needs no padCount/format change); slice controls lose the "Slices & pads" heading and light box, controls stay visible; card Mute/Solo + Pan/Width move to the rack top row right of Rack level. `0.123.0` — drum rack Slices & pads section always visible/expanded (plain section, no collapse toggle; A1 layout otherwise unchanged). `0.122.0` — drum rack A1 layout: pads left, ADSR graph+bars and pad controls (fades/pitch/gate/trigger/mute/solo/reverse/normalize/trim, Slices & pads incl choke, pad/rack level, silence) in a right panel, groove sequence strip stays bottom full width; rack card widens by 190px, pads stretch to panel height, selection does not shift layout, narrow screens stack. `0.121.0` — S4 hybrid sequencer: drum rack owns a step groove (per-pad steps edited for selected pad, 4–32 16th steps on master BPM, playhead, pads live over it, pad moves carry steps, sequence edits do not choke voices); Sequencer card FL channel rack (rows = racks/instruments via picker/drag, steps restart rack groove or play instrument root + note wires, row mute silences owned groove, Arm MIDI note 36+row); Pattern unchanged DJ launcher; Panic/delete/history/workspace stop step runs; duplicate remaps rows; format 51 when sequencer/groove used, older load unchanged. `0.120.0` — hands-on fix bundle: Panic stops everything (Pattern runs, players/loops stop not pause, voices choke ~5ms, delay line collapsed + reverb impulse swapped to flush tails, metronome off, playing flags reset); Protect local storage always visibly answers (granted/declined/already protected, button stays with protected state); wires hang with cable sag, self-modulation/self-feedback loops droop below the card (custom hanging edge, unit-tested path); master limiter toggle reserves ceiling/GR space (no footer shift), master volume dB text fixed-width/readable; playground icon centered (toolbar padding squash fixed); ports are 20px ring targets with 38px connection radius, click wire for × remove, click port for wire list/remove, Delete removes selected wire, drag-off still works. `0.119.0` — EQ card: 4-band parametric (low shelf, 2 peaking, high shelf; native biquad chain, shelf Q fixed by WebAudio so Q knob peaking-only/disabled on shelves), hero response graph (filled curve, colored draggable band points, keyboard arrows) with idle-culled live spectrum behind, selected-band Frequency/Band gain/Q knobs, band freq/gain + output Gain modulation targets, format 50 when used (older projects load, EQ in ≤49 rejected). `0.118.0` — fade D4: per-slice fade line/curve circle/shading shown for every drum slice (per-pad fades already persisted/applied per trigger, no format change), wide invisible 26px top grab strip per slice/region drags its nearest fade, RT3 flags and curve circles sit above the strip so hit areas don't fight; sample/instrument region gets the same strip. `0.117.0` — slice flags RT3: small right triangles (18×15, flat top flush with waveform top, vertical edge on slice point, hypotenuse down-left, light theme color, no slice tint; mirrored at right edge so flag never clips away; z-index above fade handles, clip-path hit area keeps fade grabbable below/beside). `0.116.0` — Gate length knob per drum pad + instrument (5–100% of region/slice at playback rate, default 100 omitted; auto-release into envelope release, caps held/loop/Pattern voices, earlier key-up/choke/steal wins; instrument Gate is a modulation target; format 49 when used, older projects load at 100). `0.115.0` — playground Theme/UI tabs (Theme: palettes/colors/gradients/Make theme, labeled saves-to-theme; UI: Canvas/Components/Cards & layout/Export design, labeled UI-only; preview always visible, tab persisted in playground storage, values/exports unchanged). `0.114.0` — note wires link instruments/drum racks (orange dotted wire + Notes picker; keys/MIDI/Pattern root-note play every reachable card, visited-set cycle safety, format 48). `0.113.0` — top bar instrument-panel groups (Transport/Add/Project/View + ?, no text logo; Add spelled out Sound/Effect/Pattern/LFO/Automation; Save/Open in Project; record button red-dot consistent). `0.112.0` — master BPM control moved from top bar to footer, immediately left of Master section (behavior unchanged). `0.111.0` — simple-stuff bundle: CI fix (slice-marker z-index above fade handles; stale canvas/instrument assertions updated for 0.82 header; master-meter clip test disables default-on limiter), first-run demo project (synthesized bass/hats/arp + Pattern polymeter + Filter/Delay + LFO→cutoff, only when no saved workspace record, Clear demo banner, e2e opt-in ?demo=1), keyboard shortcuts overlay (? key + toolbar button), Ctrl/Cmd+D duplicate selected cards with settings (internal references remapped), master volume knob in footer (pre-limiter, -60..+12 dB, format 47 when non-zero), env-gated screenshot spec (SCREENSHOT=1). `0.110.0` — performance future-proofing: viewport virtualization (onlyRenderVisibleElements; minimap/selection/wires keep all cards; new off-screen cards auto-center), idle culling of limiter/scope analysers + master meter silence, JS modulation/pattern tick no longer reconciles/re-renders whole canvas, restore decodes 4 sources at a time, buffers shared per distinct source; bench `tests/bench/performance.mjs` (100 cards: rendered 100→24, DOM 32k→8k). `0.109.0` — autosave canvas ~600ms after every change + flush on hide/close, un-made New Sound state preserved (format 46), count-in/click/Perform prefs persist, storage usage in Settings. `0.108.0` — New Sound creation card A2a/F4 (wider, drawable canvas, Draw/Record/Tone/Noise/File SVG icon tools, Make sample card carries knobs; creation Pitch/Width format 45). `0.107.0` — expanded modulation: multi-target (already) + multi-source per knob (offsets sum, exact-duplicate routes rejected), LFO self/other-LFO Rate+Depth (bounded fixed-point effectiveModulators, rate 0.05–20Hz, depth 0–100, worklet phase integration), new targets ADSR/Start/End (JS-sampled 33ms, applied at trigger, live readouts), filterGain/comb/formant, delayTime, reverb dry, dynamics controls, outputGain on all effects; format 44 when used, legacy rejects. `0.106.0` — multi-connect + feedback wiring: outputEffectIds[] + masterOutput per card, OutputPicker checklist (Master + any effects incl. itself), routes may fan out/in and cycle; feedback routes protected in cardMixer (tanh clip → 15Hz DC block → 0.85 gain → 1ms delay; loop gain <1, decays), cycle-closing wire auto-keeps Master send, format 43 when multi/feedback/masterSends used, legacy formats reject them. `0.105.0` — knob arc shows filled part only (no empty track); 0.104.0 B4 knobs: flat face, accent arc; bipolar (symmetric, reset 0) arcs from top center, others from min; modulation tick unchanged. `0.103.0` — ADSR C1: 52px envelope graph (sqrt-time segments, slider-fill color) above slim 13px fill bars in EnvelopeControls (instrument + drum pads). `0.102.0` — Limiter V3 UI: live waveform, ceiling lines, vertical GR meter. `0.101.0` — Limiter card + master limiter (default on -1dB, format 42). `0.100.0` — all sliders fill-bar no thumb incl ADSR (EnvelopeControls uses RangeSlider). `0.99.0` — output Gain knob on all effect cards (outputGainDb, -24..+24 dB, bypass unity, format 41). `0.98.0` — Pattern cells drag by name within/across columns, drop indicator, Alt+arrow keyboard move. `0.97.0` — Pattern add selects have no native chevron. `0.96.0` — Pattern cell arrows removed. `0.95.0` — slice triangles centered on point, edge clip allowed. `0.94.0` — waveform viewers square corners. `0.93.0` — waveform corner radius 3px, triangles unclipped. `0.92.0` — slice triangle corner clamp. `0.91.0` — fade triangle clamp keeps it inside rounded corners. `0.90.0` — curve handle is a circle following the fade line. `0.89.0` — fade handle outline none (earlier fix landed on slice marker). `0.88.0` — fade triangles flush top in slice/beat views too. `0.87.0` — fade line climbs to top edge, outward triangle at peak, all curve types. `0.86.0` — slice markers are wide shallow triangles, no numbers. `0.85.0` — start/end boundary drag bars aligned, duplicate hover line removed. `0.84.0` — fade/curve handles have no focus-ring box; curve handle is a small square. `0.83.0` — fade in/out handles are small DAW-style triangles at the top of each ramp (mirrored per side). `0.82.0` — split-row card header on all cards (filled color dot + title left, Arm/Bypass mode separated by a divider, bare-glyph collapse/lock/+/duplicate/delete right, no boxed pills); header identical selected/unselected (MIDI/Keys + Arm always present, selection is accent border only); color dot opens a swatch popover (no-color ∅ + palette, current marked, closes on pick/outside/Escape) replacing the invisible native select; square numbered slice flags restored. Verification pending. `0.81.0` — waveform selectors plain lines only (design A): selector pill/circle and region grab bar removed, 16px invisible hit area with ew-resize and hover-brightened line, slice markers plain number+line, fade handle plain bar, curve handle square bar. Verification pending. `0.80.0` — drum-rack slice-start selector drags from the waveform body (was top-marker only), fade-curve grip circle removed, card header controls one shared 20px style (color/collapse/lock/Arm/duplicate/delete, drum rack top included), card colors carry to minimap/wires/Pattern cells, Pattern columns soft-limit six fitting the card with ghost add controls, per-column stop and per-cell mute (live, persisted in format 40 shape), one-beat default cells, Beats edits grow Length; playground Components catalog. Verification pending. `0.79.0` — Pattern Card becomes tracker columns: each column loops over its own beat Length independently (polymeter), squarish cells, explicit Pause cells, seamless cell-to-cell flow with no stop/retrigger unless a Pause says so; format 40, legacy rows/flat entries migrate. Playground and Settings color rows aligned in a clean column. Verification pending. `0.78.0` — Pattern Card rows play entries beside each other simultaneously, card BPM with Sync-to-master toggle, rack Pad/Rack levels pinned in place across pad sound/slices views, giant letter card badges removed, card header controls (color/collapse/lock/duplicate/delete) restyled subtle and uniform, Step Sequencer naming for the FL-style step editor concept; verification pending. `0.77.0` — canvas grid pitch 56px, visible 4px dots centered on snap intersections, theme border color; verification pending. `0.76.0` — Pattern Card prototype (ordered looping sequence of card references, format 38); verification pending. `0.75.0` — drum-rack play-all-pads sequence, pads-to-waveform render (button + drag to canvas), trim-silence edit; verification pending. `0.74.0` — app themes registry (Original/Midnight/Forest/Paper) vs user-saved my themes, copy-as-app-theme-code; verification pending. 0.73.0 canvas background/grid snap/watermark also pending. | `0.150.0` fits the first single import, adds a playable overview below 48% zoom, and damps feedback near the DC blocker cutoff. See [local checks](TEST_RECORD.md). |
| Last accepted baseline | `0.3.0` |
| Sampler candidate | `0.5.2` — automated M2 checks passed locally. Listening, normal use and exact hosted CI remain open. |
| Canvas candidate | `0.6.1` — automated checks passed locally. Physical-mouse feel and exact hosted CI remain open. |
| Project archive format | `soundthing-project` version `1` for samplers, `2` for instruments, `3` for tempo data, `4` for basic racks, `5` for blank cards, region lists or expanded rack data, `6` for filter cards and routing, `7` for overdub history, `8` for loop MIDI mappings and saved overdub inputs, `9` for blank-card recording settings and MIDI Record, `10` for sample fades, `11` for instrument fades, Gate, per-pad sound settings, or a moved first slice, `12` for instrument pitch, rack defaults and six full banks, `13` for nonzero beat offsets, `14` for loop sync pairs, `15` for custom Beat 1 markers, `16` for sync groups with shared references, `17` for filter chains, `18` for independent drum-pad ranges, `19` for Delay cards, `20` for convolution Reverb cards and custom impulses, `21` for Duckers and control routes, `22` for LFOs, automation patterns, and parameter mappings, `23` for held drum loops, `24` for non-eight-step automation patterns, `25` for card colors and sound mix, `26` for independent reverb gains, `27` for knob bookmarks, `28` for modulation strength/inversion, `29` for editable fade curves, `30` for independent sampler pitch, `31` for stereo width or drum pad bookmarks, `32` for Distortion and Compressor, `33` for loop crossfade, `34` for Pan/Width modulation, `35` for per-pad mute/solo, `36` for extended filters and random LFOs, `37` for comb/formant filters, `38` for Pattern Cards, `39` for Pattern Card simultaneous rows or card BPM, `40` for Pattern Card tracker columns, `41` for effect output Gain, `42` for limiter/master limiter, `43` for multi-connect/feedback routing, `44` for expanded modulation, `45` for blank-card creation Pitch/Width, `46` for un-made New Sound state, `47` for master volume, `48` for note wires, `49` for gate length, `50` for EQ, `51` for Sequencer, `52` for DJ sync, `53` for color groups, `54` for master EQ `55` for sequences longer than 32 steps, `56` for image sounds, `57` for merged sounds and `58` for scenes |
| Current automated checks | TypeScript, Vitest, Vite production build and Playwright |
| Behavioral test evidence | See [the latest test record](TEST_RECORD.md) |
| CI for 0.5.1 | PASS — [Build run 47268944211](https://github.com/KRMRGold/soundThing/actions/runs/47268944211), exact commit `d08490f` |
| CI for maintenance audit | PASS — workflow run [#54](https://github.com/KRMRGold/soundThing/actions/runs/43149850894), exact documentation commit `d09837d` |
| Browser/runtime acceptance | User-run checks for 0.3.0. Sampler listening and canvas acceptance remain open. |

The accepted `0.3.0` baseline has recorded successful CI typecheck/build and user-run checks for playback, simultaneous sound things, independent settings, local workspace persistence, portable project save/open, separate Chrome-profile import, managed audio after moving the original file, and shared-source duplicates. The evidence is summarized in the design document.

The 0.5.1 CI run exercised the expanded test pipeline. See the test record for the later local candidates.

## Candidate history (moved from README 2026-12-16)

`0.149.0` — recent projects + Renoise-style Files browser: Files panel lists Recent projects (name/time, File System Access handle stored in IndexedDB soundthing-recent-projects when available so a click reopens directly after a read-permission grant; download/input projects prompt for the file; Clear empties; also in Settings → Project; recorded on every successful save/open, deduped by name, capped at 10, never in project files), then In canvas sounds (sample/instrument/rack/creation cards with color dots, click selects + zooms; Pattern/Sequencer/effects/modulators excluded), then a literal `---` separator, then the existing folder browser (directory picker where supported, webkitdirectory/drop fallbacks) plus Add files… multi-file picker importing in one batch.

`0.148.0` — audio inputs multi-select: checkboxes enable several inputs at once (persisted set in localStorage soundthing-audio-input-devices, migrates the 0.147 single choice, never in project files); mic loop capture/overdub/New Sound record and toolbar mic recording open every enabled input exact and mix them summed at 1/√n gain (mix in the recording context for loop capture, private context otherwise, stop() ends underlying streams); missing inputs skipped, none enabled/all missing falls back to system default, permission denial still throws.

`0.147.0` — I1 audio inputs panel in Settings: enumerates audioinput devices (labels after one permission grant via Enable inputs, no prompt on open), live peak meter per input while Settings open (streams stop on close/devicechange refresh), radio-select persisted in localStorage (soundthing-audio-input-device, never in project files); mic loop capture/overdub/New Sound record and toolbar mic recording open the selected device exact, falling back to system default if unplugged; denied/no-device/unavailable states.

`0.146.0` — tap tempo on master BPM (footer Tap button averages recent tap intervals, pause over 3s resets the series, one grouped undo step per series); easier wire deletion (44px invisible hit area, stronger hover highlight, right-click wire menu with Delete, existing click ×/port menu/Delete key/drag-off kept); Zoom selection button (View) + Shift+F fits selected cards.

`0.145.0` — New project button labeled only "New" in the Project toolbar group and Settings Project actions; confirms before discarding, clears to a blank project (default BPM/master EQ/limiter, no file target), previous canvas goes to the Restore previous workspace recovery slot via replaceWorkspace; already-blank is a no-op message.

`0.144.0` — WASD reserved for canvas pan only: removed from instrument note keys (E F T G Y H U J K keep their notes, piano strip/MIDI cover the rest) and drum pad keys (pads 5/6/7/10 in each bank have no computer key, others unchanged); pan no longer yields to armed/selected playable cards; labels/shortcut help/GUIDE updated.

`0.143.0` — selected card outline/ring uses the card's own color (--card-tint) in workspace and playground preview; uncolored cards keep theme selected-card accent; ring stays shadow/outline-only so selected/unselected geometry identical, no shift.

`0.142.0` — slice Sensitivity fill-bar row with value; Pad Start/End knobs with spacing; footer master/limiter dB spacing tightened; Beat 1 box removed from sample cards (dashed line + offset behavior preserved); Sequencer/rack-groove lengths up to 64 steps (format 55 over 32, step grid wraps at 16); FL click-drag paint select/deselect steps on Sequencer + rack groove.

`0.141.0` — Protect local storage + status moved from footer to Settings Project section beside Save/Save As (shared useStorageProtection hook); footer only shows a warning button when storage at risk (denied/unavailable/≥90% full) or autosave fails, clicking it opens Settings.

`0.140.0` — R3 transport strip on sample cards: Play/Stop/Mode/● Rec (Add layer)/From (Record from)/SYNC Bar −/+ in one row, overdub always visible (disabled until Loop+playing), hint/history on a reserved line below, no layout shift toggling Mode/SYNC.

`0.139.0` — sample-card BPM knob (and Beat Offset) always visible without pressing SYNC first; BPM seeded from master/original, turning it while synced frees the loop, no layout shift toggling SYNC; Rate knob replaced by BPM.

`0.138.0` — sample card SYNC strip (SYNC/quantize/bend −/+) moves beneath Record from/overdub controls; Tempo section removed from cards (BPM/Free/Original BPM/Region length/Tap/÷2×2/Sync/Start/Align/Link UI gone; underlying tempo/DJ-sync/link behavior, BPM + Beat Offset knobs, Beat 1, sync wires preserved; SYNC seeds original BPM from master, turning SYNC off frees loop with BPM knob).

`0.137.0` — Master EQ: footer EQ button opens overlay panel (same 4-band graph/spectrum/band knobs + Gain as EQ card, Bypass gray off/red on), chain volume → master EQ → master limiter wired manually (Destination.chain would connect eq/limiter input→output directly, bypassing bands/compressor in parallel — fixed); format 54 when non-default, autosave/workspace persist; test analyser taps post-limiter.

`0.136.0` — Arrange grid: each named-color sound group is a grid sized by count (sqrt columns: 2=2×1, 4=2×2, 6=3×2), groups stacked left in stable palette order; right column modulators on top, effects below them.

`0.135.0` — Arrange layout: sound cards grouped by named color left (stable palette order, row-band per group, wrapping), modulators column right, effects row below (wrapping); Pattern/Sequencer/New Sound in sound zone; fit view after.

`0.134.0` — 4 beat dots removed from card SYNC strips and footer; card-count text removed from bottom toolbar (other footer controls kept).

`0.133.0` — scroll over a waveform zooms the waveform view in/out around the pointer again (canvas wheel handler ignores .waveform-editor, editor is nowheel, no double-zoom fight; canvas wheel zoom elsewhere incl. cards unchanged; zoom-first loop regression plays).

`0.132.0` — Make sample card spawns a separate sample card beside the creation card (creation card/drawing/knobs stay, repeatable); dragging creation waveform always draws (switches to Draw, no button press); Alt/Option-drag draws directly on sample/instrument/drum-pad waveforms rewriting samples under stroke (renderDrawnAudio, plain drag keeps region/slice/fade); scroll over waveform zooms canvas only (superseded by 0.133.0); WASD canvas pan is continuous rAF velocity with acceleration/glide/tap impulse.

`0.131.0` — same card can be added multiple times to Sequencer rows (picker keeps already-added cards, duplicate rows independent steps/mute, occurrence labels, muting one duplicate does not silence groove while another unmuted row drives it) and Pattern cells/columns (occurrence labels within a column; playback hold-count already handled repeats); persistence/duplicate/delete handle repeats, no format change.

`0.130.0` — wheel zoom over cards (inner scrollables respected), Save overwrites current project/no picker when known + Save/Save As labels first in Settings, theme editor closed by default, WASD canvas pan (instrument/pad keys win when armed/selected), Arrange by color/groups, named color groups (workspace + project format 53), demo buffers retained on applyWorkspace (Firefox demo Play silent fix).

`0.129.0` — UI fix bundle: Arm red when armed; Bypass gray off/red on (effects+modulators); MIDI label beside instrument Hold; Notes/Output pickers close on outside click; instrument envelope+velocity always visible; Beat Offset display/value rounded to 3 decimals; tempo section flat (no dropdown-arrow collapsible), SYNC nudge arrows removed (Beat Offset/BPM knobs cover phase/tempo), bend kept; shared beat-dot ticker notifying only on beat change (16-card pan/scroll); Settings/Files panels overlay canvas without shifting it; faint original waveform shadow and green fade shade removed.

`0.128.0` — waveform rendering matches gate + fade: effective waveform amplitude scaled by fade envelope incl. curve and chopped at gate length (sample/instrument region, rack pad preview, per-slice), original faint behind for editing, red gate line, live while dragging fade handles/gate knob; slice flags/fade handles unchanged.

`0.127.0` — D4 full DJ sync: visible SYNC strip on sample loop/Pattern/Sequencer/rack groove (beatmatch repitch to master BPM, quantized launch beat/bar default bar, phase-locked master clock, nudge ◀▶, hold bend −/+, beat phase dots on cards + footer); format 52 when DJ sync used. CI: flake timeouts + GitHub failure annotations folded in.

`0.126.0` — drum rack: "Pad sound" header/box/toggle removed, pad controls always visible; MS1 placement — pad Mute/Solo stacked under Pad level, rack Mute/Solo stacked under Rack level (top row Pad level/Pan/Width/Rack level preserved, no extra space).

`0.125.0` — drum rack top row reordered: Pad level, Pan, Width, Rack level, then Mute over Solo stacked vertically at the right (non-rack cards unchanged).

`0.124.0` — drum rack shows 32 pads (two 16-pad banks stacked 4×8, pages of 32 beyond that, Banks 2/4/6, count rounds to 32/64/96, 32 needs no padCount/format change); slice controls lose the "Slices & pads" heading and light box, controls stay visible; card Mute/Solo + Pan/Width move to the rack top row right of Rack level.

`0.123.0` — drum rack Slices & pads section always visible/expanded (plain section, no collapse toggle; A1 layout otherwise unchanged).

`0.122.0` — drum rack A1 layout: pads left, ADSR graph+bars and pad controls (fades/pitch/gate/trigger/mute/solo/reverse/normalize/trim, Slices & pads incl choke, pad/rack level, silence) in a right panel, groove sequence strip stays bottom full width; rack card widens by 190px, pads stretch to panel height, selection does not shift layout, narrow screens stack.

`0.121.0` — S4 hybrid sequencer: drum rack owns a step groove (per-pad steps edited for selected pad, 4–32 16th steps on master BPM, playhead, pads live over it, pad moves carry steps, sequence edits do not choke voices); Sequencer card FL channel rack (rows = racks/instruments via picker/drag, steps restart rack groove or play instrument root + note wires, row mute silences owned groove, Arm MIDI note 36+row); Pattern unchanged DJ launcher; Panic/delete/history/workspace stop step runs; duplicate remaps rows; format 51 when sequencer/groove used, older load unchanged.

`0.120.0` — hands-on fix bundle: Panic stops everything (Pattern runs, players/loops stop not pause, voices choke ~5ms, delay line collapsed + reverb impulse swapped to flush tails, metronome off, playing flags reset); Protect local storage always visibly answers (granted/declined/already protected, button stays with protected state); wires hang with cable sag, self-modulation/self-feedback loops droop below the card (custom hanging edge, unit-tested path); master limiter toggle reserves ceiling/GR space (no footer shift), master volume dB text fixed-width/readable; playground icon centered (toolbar padding squash fixed); ports are 20px ring targets with 38px connection radius, click wire for × remove, click port for wire list/remove, Delete removes selected wire, drag-off still works.

`0.119.0` — EQ card: 4-band parametric (low shelf, 2 peaking, high shelf; native biquad chain, shelf Q fixed by WebAudio so Q knob peaking-only/disabled on shelves), hero response graph (filled curve, colored draggable band points, keyboard arrows) with idle-culled live spectrum behind, selected-band Frequency/Band gain/Q knobs, band freq/gain + output Gain modulation targets, format 50 when used (older projects load, EQ in ≤49 rejected).

`0.118.0` — fade D4: per-slice fade line/curve circle/shading shown for every drum slice (per-pad fades already persisted/applied per trigger, no format change), wide invisible 26px top grab strip per slice/region drags its nearest fade, RT3 flags and curve circles sit above the strip so hit areas don't fight; sample/instrument region gets the same strip.

`0.117.0` — slice flags RT3: small right triangles (18×15, flat top flush with waveform top, vertical edge on slice point, hypotenuse down-left, light theme color, no slice tint; mirrored at right edge so flag never clips away; z-index above fade handles, clip-path hit area keeps fade grabbable below/beside).

`0.116.0` — Gate length knob per drum pad + instrument (5–100% of region/slice at playback rate, default 100 omitted; auto-release into envelope release, caps held/loop/Pattern voices, earlier key-up/choke/steal wins; instrument Gate is a modulation target; format 49 when used, older projects load at 100).

`0.115.0` — playground Theme/UI tabs (Theme: palettes/colors/gradients/Make theme, labeled saves-to-theme; UI: Canvas/Components/Cards & layout/Export design, labeled UI-only; preview always visible, tab persisted in playground storage, values/exports unchanged).

`0.114.0` — note wires link instruments/drum racks (orange dotted wire + Notes picker; keys/MIDI/Pattern root-note play every reachable card, visited-set cycle safety, format 48).

`0.113.0` — top bar instrument-panel groups (Transport/Add/Project/View + ?, no text logo; Add spelled out Sound/Effect/Pattern/LFO/Automation; Save/Open in Project; record button red-dot consistent).

`0.112.0` — master BPM control moved from top bar to footer, immediately left of Master section (behavior unchanged).

`0.111.0` — simple-stuff bundle: CI fix (slice-marker z-index above fade handles; stale canvas/instrument assertions updated for 0.82 header; master-meter clip test disables default-on limiter), first-run demo project (synthesized bass/hats/arp + Pattern polymeter + Filter/Delay + LFO→cutoff, only when no saved workspace record, Clear demo banner, e2e opt-in ?demo=1), keyboard shortcuts overlay (? key + toolbar button), Ctrl/Cmd+D duplicate selected cards with settings (internal references remapped), master volume knob in footer (pre-limiter, -60..+12 dB, format 47 when non-zero), env-gated screenshot spec (SCREENSHOT=1).

`0.110.0` — performance future-proofing: viewport virtualization (onlyRenderVisibleElements; minimap/selection/wires keep all cards; new off-screen cards auto-center), idle culling of limiter/scope analysers + master meter silence, JS modulation/pattern tick no longer reconciles/re-renders whole canvas, restore decodes 4 sources at a time, buffers shared per distinct source; bench `tests/bench/performance.mjs` (100 cards: rendered 100→24, DOM 32k→8k).

`0.109.0` — autosave canvas ~600ms after every change + flush on hide/close, un-made New Sound state preserved (format 46), count-in/click/Perform prefs persist, storage usage in Settings.

`0.108.0` — New Sound creation card A2a/F4 (wider, drawable canvas, Draw/Record/Tone/Noise/File SVG icon tools, Make sample card carries knobs; creation Pitch/Width format 45).

`0.107.0` — expanded modulation: multi-target (already) + multi-source per knob (offsets sum, exact-duplicate routes rejected), LFO self/other-LFO Rate+Depth (bounded fixed-point effectiveModulators, rate 0.05–20Hz, depth 0–100, worklet phase integration), new targets ADSR/Start/End (JS-sampled 33ms, applied at trigger, live readouts), filterGain/comb/formant, delayTime, reverb dry, dynamics controls, outputGain on all effects; format 44 when used, legacy rejects.

`0.106.0` — multi-connect + feedback wiring: outputEffectIds[] + masterOutput per card, OutputPicker checklist (Master + any effects incl. itself), routes may fan out/in and cycle; feedback routes protected in cardMixer (tanh clip → 15Hz DC block → 0.85 gain → 1ms delay; loop gain <1, decays), cycle-closing wire auto-keeps Master send, format 43 when multi/feedback/masterSends used, legacy formats reject them.

`0.105.0` — knob arc shows filled part only (no empty track); 0.104.0 B4 knobs: flat face, accent arc; bipolar (symmetric, reset 0) arcs from top center, others from min; modulation tick unchanged.

`0.103.0` — ADSR C1: 52px envelope graph (sqrt-time segments, slider-fill color) above slim 13px fill bars in EnvelopeControls (instrument + drum pads).

`0.102.0` — Limiter V3 UI: live waveform, ceiling lines, vertical GR meter.

`0.101.0` — Limiter card + master limiter (default on -1dB, format 42).

`0.100.0` — all sliders fill-bar no thumb incl ADSR (EnvelopeControls uses RangeSlider).

`0.99.0` — output Gain knob on all effect cards (outputGainDb, -24..+24 dB, bypass unity, format 41).

`0.98.0` — Pattern cells drag by name within/across columns, drop indicator, Alt+arrow keyboard move.

`0.97.0` — Pattern add selects have no native chevron.

`0.96.0` — Pattern cell arrows removed.

`0.95.0` — slice triangles centered on point, edge clip allowed.

`0.94.0` — waveform viewers square corners.

`0.93.0` — waveform corner radius 3px, triangles unclipped.

`0.92.0` — slice triangle corner clamp.

`0.91.0` — fade triangle clamp keeps it inside rounded corners.

`0.90.0` — curve handle is a circle following the fade line.

`0.89.0` — fade handle outline none (earlier fix landed on slice marker).

`0.88.0` — fade triangles flush top in slice/beat views too.

`0.87.0` — fade line climbs to top edge, outward triangle at peak, all curve types.

`0.86.0` — slice markers are wide shallow triangles, no numbers.

`0.85.0` — start/end boundary drag bars aligned, duplicate hover line removed.

`0.84.0` — fade/curve handles have no focus-ring box; curve handle is a small square.

`0.83.0` — fade in/out handles are small DAW-style triangles at the top of each ramp (mirrored per side).

`0.82.0` — split-row card header on all cards (filled color dot + title left, Arm/Bypass mode separated by a divider, bare-glyph collapse/lock/+/duplicate/delete right, no boxed pills); header identical selected/unselected (MIDI/Keys + Arm always present, selection is accent border only); color dot opens a swatch popover (no-color ∅ + palette, current marked, closes on pick/outside/Escape) replacing the invisible native select; square numbered slice flags restored. Verification pending.

`0.81.0` — waveform selectors plain lines only (design A): selector pill/circle and region grab bar removed, 16px invisible hit area with ew-resize and hover-brightened line, slice markers plain number+line, fade handle plain bar, curve handle square bar. Verification pending.

`0.80.0` — drum-rack slice-start selector drags from the waveform body (was top-marker only), fade-curve grip circle removed, card header controls one shared 20px style (color/collapse/lock/Arm/duplicate/delete, drum rack top included), card colors carry to minimap/wires/Pattern cells, Pattern columns soft-limit six fitting the card with ghost add controls, per-column stop and per-cell mute (live, persisted in format 40 shape), one-beat default cells, Beats edits grow Length; playground Components catalog. Verification pending.

`0.79.0` — Pattern Card becomes tracker columns: each column loops over its own beat Length independently (polymeter), squarish cells, explicit Pause cells, seamless cell-to-cell flow with no stop/retrigger unless a Pause says so; format 40, legacy rows/flat entries migrate. Playground and Settings color rows aligned in a clean column. Verification pending.

`0.78.0` — Pattern Card rows play entries beside each other simultaneously, card BPM with Sync-to-master toggle, rack Pad/Rack levels pinned in place across pad sound/slices views, giant letter card badges removed, card header controls (color/collapse/lock/duplicate/delete) restyled subtle and uniform, Step Sequencer naming for the FL-style step editor concept; verification pending.

`0.77.0` — canvas grid pitch 56px, visible 4px dots centered on snap intersections, theme border color; verification pending.

`0.76.0` — Pattern Card prototype (ordered looping sequence of card references, format 38); verification pending.

`0.75.0` — drum-rack play-all-pads sequence, pads-to-waveform render (button + drag to canvas), trim-silence edit; verification pending.

`0.74.0` — app themes registry (Original/Midnight/Forest/Paper) vs user-saved my themes, copy-as-app-theme-code; verification pending. 0.73.0 canvas background/grid snap/watermark also pending.

candidate 0.110.0 future-proofs performance for big canvases: only cards near the viewport render (minimap/selection/wires keep every card), limiter/scope analysers and animation stop off-screen or in a hidden tab, the master meter stays silent while the mix is silent, pattern steps and plain JS modulation targets no longer re-render/reconcile the whole canvas per tick, and workspace restore decodes sources four at a time (decoded buffers are shared per distinct source, so memory scales with distinct audio, not card count; measured with `tests/bench/performance.mjs` on 100 cards). Candidate 0.109.0 makes saving cover everything: the canvas autosaves to the local workspace shortly after every change (cards, positions, routing, modulation, master BPM/limiter) and flushes on tab hide/close, so a reload or crash restores the canvas as left; un-made New Sound state (drawing, tool, tone/noise settings, staged file audio) now saves too, in the workspace and as project format 46, older projects load unchanged; count-in/click-volume/Perform prefs persist; Settings → Storage shows browser storage usage. Saving a project file stays explicit. Candidate 0.108.0 redesigns the New Sound card (design A2a/F4): wider creation card, no "drag audio" text box, drawable waveform canvas from the start, Draw/Record/Tone/Noise/File icon tools (drawn SVG icons, active tool highlighted), Pitch/Level/Pan/Width knobs, and a Make sample card button — draw/tone/noise/file are staged and previewed on the card, then convert in place carrying the knob settings (dropped files stage too; record keep-take converts directly as before). Creation Pitch/Width on a blank card save as project format 45, older projects load unchanged. Candidate 0.107.0 expands modulation: one modulator drives many targets and several modulators can share a knob (offsets sum, exact duplicates prevented); LFOs can modulate themselves/other LFOs (Rate/Depth, clamped, phase-integrated); new targets include instrument ADSR, sample Start/End, shelf/peak gain, comb/formant controls, delay time, reverb Dry, distortion/compressor/limiter controls and every effect's Gain (project format 44 when used, older projects load unchanged; ADSR/Start/End apply at note/play trigger). Candidate 0.106.0 adds multi-connect wiring: a card can fan out to several effects (and Master) at once, many cards can feed one effect, and effects can wire into themselves or each other for feedback (protected: soft clip, DC block, capped 0.85 loop gain, 1 ms delay, master limiter; project format 43 when used, older projects load unchanged). Output picker is now a checklist (Master + effects, itself included). Candidate 0.105.0 drops the knob arc's empty track so only the filled value arc shows. Candidate 0.104.0 redesigns every knob flat with an accent arc (design B4; center-zero knobs like Gain/Pan/Pitch arc out from top center, others arc from min). Candidate 0.103.0 gives the ADSR a short envelope graph above slim fill bars (design C1; instrument and drum pads, updates live). Candidate 0.102.0 gives the Limiter card a tall live waveform with red ceiling lines and a vertical GR meter. Candidate 0.101.0 adds a Limiter effect card (Ceiling/Release/Gain) and a master limiter (on by default, -1 dB ceiling, toggle + ceiling + gain-reduction readout in the master bar; native compressor, no lookahead). Candidate 0.100.0 makes every slider a fill bar with no thumb (drag anywhere, bright edge), ADSR included. Candidate 0.99.0 gives every effect card (filter incl. comb/formant, delay, reverb, ducker, distortion, compressor) an output Gain knob (-24..+24 dB, default 0, bypass is unity; project format 41 when set). Candidate 0.98.0 lets you drag Pattern cells by name to reorder or move between columns (Alt+arrows too). Candidate 0.97.0 removes native dropdown chevrons from Pattern add cell/column. Candidate 0.96.0 removes Pattern cell up/down arrows. Candidate 0.95.0 centers slice triangles on their slice point, clipping at the edges for first/last. Candidate 0.94.0 makes waveform viewers square-cornered. Candidate 0.93.0 squares waveform corners so top triangles are not clipped. Candidate 0.92.0 keeps slice triangles inside waveform corners too. Candidate 0.91.0 keeps fade triangles inside the waveform corners. Candidate 0.90.0 makes the fade curve handle a small FL-style circle riding the fade line. Candidate 0.89.0 removes the focus box on fade triangles for real. Candidate 0.88.0 puts fade triangles flush at the top edge in every view. Candidate 0.87.0 makes fade lines climb to the top edge FL-style with outward triangles at the peak, for straight and curved fades alike. Candidate 0.86.0 makes slice markers wide shallow Ableton-style triangles with no numbers. Candidate 0.85.0 aligns start/end drag bars (one line, no double hover line, slice lane matched). Candidate 0.84.0 removes focus-ring boxes from fade handles and shrinks the curve handle to a small square on the curve. Candidate 0.83.0 gives fade in/out handles the little DAW triangle (fade-in triangle at the top of the ramp, fade-out mirrored). Candidate 0.82.0 gives every card the split-row header (color dot + title left, Arm/Bypass mode, divider, bare-glyph actions right), identical selected or unselected (MIDI/Arm never disappears; selection is border only), fixes the color dot to open a swatch popover (no-color plus palette), and restores small square numbered slice flags. Candidate 0.81.0 makes waveform selectors plain lines only (no circle/pill grip, no grab bar; wide invisible hit area, hover brightens the line) and removes flag/pill shapes from slice, fade and curve handles. Candidate 0.80.0 fixes the drum-rack first selector (the slice start now drags from the waveform body like the end selector, not only its top marker), removes the fade-curve grip circle, shrinks all card header controls (color, collapse, lock, Arm, duplicate, delete) to one shared 20px style, and makes card colors carry into the minimap, wires from the card, and Pattern Card cells. Pattern columns are narrower with a soft limit of six fitting the card (ghost + Column / + Cell, no horizontal scroll), each column can stop on its own and each cell can mute, new cells are one beat so columns visibly advance, and editing Beats grows Length so a cell cannot silently clip. Candidate 0.79.0 makes the Pattern Card tracker columns: each column loops over its own beat Length independently (polymeter), squarish cells with explicit Pause cells, seamless flow between cells with no stop unless a Pause says so, and aligned color rows in the playground/Settings. Candidate 0.78.0 makes Pattern Card rows play entries beside each other at the same time (Add row / + beside), gives the card its own editable BPM with a Sync toggle to follow the master, pins drum-rack Pad/Rack levels in place across pad sound and slices views, removes the giant letter badges from card headers, and restyles the color/collapse/lock/duplicate/delete header controls subtle and uniform. The FL-style step editor concept is now called the Step Sequencer to distinguish it from the Pattern Card. 0.77.0 enlarges the canvas grid to a 56px pitch with visible 4px dots centered exactly on the intersections cards snap to (theme border color; grid lines at the same pitch). 0.76.0 adds the **Pattern** card: an ordered, looping sequence of entries that reference sound, instrument and drum-rack cards in place. Add one with the **Pattern** toolbar button, drag a card's audio in or choose it from **Add row**, set each row's beats and repeats, reorder with the arrows, and Play advances through the rows at the card BPM (Sync follows the master by default), highlighting the current row. A sample card the pattern started is stopped when the sequence moves on; a card already playing on its own is left alone. Instruments play their root note and racks play their pads in order. Projects with pattern cards save as format 38 (39 with simultaneous rows or a card BPM); older projects still open. 0.75.0 added drum-rack **Play all pads** (every audible pad in order, back to back like one line, stoppable, pad highlighted as it plays), **Pads to waveform** (button or drag onto the canvas renders all audible pads in order into one editable waveform card with its clip list), and **Trim silence** waveform editing. 0.74.0 separates app themes (built in: Original, Midnight, Forest, Paper — add more with one entry in the `appThemes` registry in `src/themes.ts`) from my themes (saved in your browser from Settings → Theme editor, deletable/renamable); "Copy as app theme code" turns current colors into a paste-ready registry entry. 0.73.0 added the canvas background choice, grid-intersection card snapping, and title/version watermark. Verification pending.

## Repository map

The inspected default-branch tree contains these project files:

| Path | Responsibility |
|---|---|
| `src/main.tsx` | React application entry point; mounts `App`, global CSS and React Flow CSS |
| `src/App.tsx` | Main UI, React Flow canvas, sound-thing node component, React node state, import/export orchestration, playback callbacks and conversion between UI nodes and persisted sound things |
| `src/editHistory.ts` | Bounded history for the open project, with grouped drag edits and redo invalidation after a new edit |
| `src/cardLayout.ts` | Edge snapping, non-overlapping placement, and preserving offsets during group drags |
| `src/components/SamplerWaveform.tsx` | Waveform zoom, pan, height, region selection, handles, playback highlights and playhead |
| `src/audio/loopBuffer.ts` | Prepares a private playback buffer for sample fades or sharp loop seams |
| `src/audio/waveform.ts` | Draws signed PCM ranges or individual samples from existing decoded audio, with cached extrema for wide views |
| `src/audio/routing.ts`, `src/audio/cardMixer.ts` | Routing validation and Web Audio card outputs, including filters, beat-synced delays and bypass |
| `src/audio/masterMeter.ts`, `src/components/MasterMeter.tsx` | Stereo master sample peaks and latched clip indicator |
| `src/audio/loopCapture.ts`, `src/audio/loopCapture.worklet.js`, `src/audio/overdub.ts` | PCM capture, frame-exact fixed takes, loop overdub mixing, and stream release on cancel |
| `src/audio/engine.ts` | Decoded buffer registry, Tone.js transport for sound cards, note-voice factory, master output and disposal |
| `src/audio/noteVoices.ts` | Native Web Audio voices with pitch, region, loop, gain envelope and polyphony control |
| `src/audio/drumRack.ts`, `src/components/DrumRack.tsx` | Onset detection, slice markers and banked pads with dropped audio |
| `src/audio/sampleEditing.ts`, `src/components/EmptySound.tsx` | Waveform generation and drawing, plus offline rendering of combined regions and interior gaps |
| `src/components/RecordingControl.tsx` | Master capture and optional browser-provided input, with recorded takes imported directly as sample cards |
| `src/storage/sourceReferences.ts` | Source retention and remapping for cards, pad overrides and combined regions |
| `src/audio/tempo.ts`, `src/audio/syncedLoop.ts` | Shared phase and quantized launch math, plus native repitched loops and rate automation |
| `src/components/TempoControls.tsx` | Master and original tempo fields, tap tempo, sync mode and quantized start |
| `src/audio/useInstrumentPlayer.ts` | Routes computer keys and parsed MIDI notes to the current instrument and manages held notes |
| `src/components/CardKnob.tsx` | Rotary control used for card level, filter cutoff, and resonance. A native range input provides keyboard operation. |
| `src/audio/loopMidi.ts`, `src/components/LoopMidiControl.tsx` | Loop transport and overdub bindings for a MIDI note or momentary CC input |
| `src/audio/useMidiInput.ts`, `src/audio/midiMessages.ts` | Permission, input selection, device events, channel filtering and note-message decoding |
| `src/components/InstrumentControls.tsx` | Root note, voice count, hold mode and collapsible envelope and velocity controls |
| `src/audio/playback.ts` | Pure playback start, duration, and playhead calculations |
| `src/audio/loopBuffer.ts` | Loop seam detection and private playback buffers for regions with an abrupt wrap |
| `src/audio/testHooks.ts` | Opt-in development hook for master-signal analysis, engine snapshots and offline rendering |
| `src/storage/workspace.ts` | IndexedDB database, audio-source records, workspace records, persisted sound-thing shape and normalization |
| `src/storage/projectFile.ts` | ZIP-based `.soundthing` archive creation, manifest validation, audio asset extraction and project format version check |
| `src/styles.css` | Application, sound-thing, waveform and React Flow styling |
| `index.html` | HTML document entry point |
| `vite.config.ts` | Vite and React build configuration |
| `tsconfig.json` | TypeScript compiler configuration |
| `package.json` / `package-lock.json` | App version, scripts, dependencies, runtime requirements and locked dependency tree |
| `tests/`, `playwright.config.ts` | Unit and browser tests, deterministic audio generators and the 0.3.0 export fixture |
| `.github/workflows/build.yml` | CI locked install, typecheck, unit tests, production build and Chromium tests |
| `README.md` | Visitor-first overview, basics, local run instructions and documentation links |
| `docs/GUIDE.md` | Detailed user how-to for every feature (moved from README) |
| `Design-v0.1.0.md` | Product design and development path |
| `build-spec.md` | Detailed implementation roadmap and acceptance tests |
| `docs/MAINTENANCE.md` | This living maintenance document |

The [test record](TEST_RECORD.md) records the current sampler checks, M1 results and golden fixture provenance.

### Current architecture (as implemented)

- **UI/canvas:** React and React Flow. `App.tsx` owns the React Flow node state and renders each sound thing as a custom node.
- **Application state:** sound-thing data currently lives inside React Flow node data and is converted to/from `StoredSoundThing` when persisted. A distinct application-owned model layer has not yet been implemented.
- **Audio** — `engine.ts` manages decoded buffers by source ID, per-card `Tone.Player` instances and paused offsets. Instruments use the native note engine and share the decoded sources and Tone master output with sampler cards.
- **Sampler math:** the engine normalizes settings and uses the pure `planPlayback` and `playheadAt` functions for source offsets, timing and loop wraps.
- **Storage:** IndexedDB stores imported audio blobs and the current workspace. The portable project file is a ZIP archive containing `manifest.json` and referenced audio assets.
- **Canvas/audio boundary:** A sound or effect card sends to one downstream effect or the master. Effects sum their inputs and apply bypass before sending their output. Card state owns the routes and effect settings, and React Flow edges render them. Connection checks reject cycles between cards. Deleting an effect reconnects upstream cards to its surviving downstream effect or the master. Routing edits apply to the mixer while playback continues.
- A Delay card uses a Web Audio delay line with an internal feedback gain. Time follows the master BPM from a sixteenth note to a half note, including a dotted eighth. Feedback is capped at 85%. The mixer smooths live Time, Feedback, Mix and Bypass changes. [Web Audio DelayNode](https://www.w3.org/TR/webaudio/#DelayNode)
- A Reverb card uses Web Audio convolution with six original synthesized responses and managed custom impulses. It limits the processing kernel to eight seconds. Decay applies a short taper to the private kernel, and the mixer protects the wet path against high resonant gain from custom impulses. The dry signal and original source stay intact. [Web Audio ConvolverNode](https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode/buffer)
- Purple sync wires show stored Link Sync relationships and create the same reference-to-follower link. Orange control wires feed a Ducker's separate sidechain input. Audio and control routes share cycle checks. Format 21 stores Ducker settings and each Ducker's optional trigger source.
- The Ducker uses an AudioWorklet to read the trigger's peak envelope and modulate program gain. Its controls set the amount of attenuation and release time. The audio output stays audible at unity when the worklet is unavailable.
- M10 registers modulatable knobs with stable parameter IDs, compatible card types, ranges, scales, and units. A target knob accepts one modulation source, and a source can drive several knobs. Format 22 stores the LFO and Automation cards and their mapped parameter IDs.
- The modulation AudioWorklet adds an offset to each target's existing audio parameter, preserving its saved setting for bypass and disconnect. Level modulation runs before capture and effect routing. Beat-synced LFOs and eight-step patterns read the engine's master clock and preserve its phase as the BPM changes. Free-rate LFOs read audio-context time. Unsupported worklets leave the saved values in effect.
- **Dependency direction:** the intended long-term separation is UI → application state → audio engine. The current implementation has not completed that separation; refactor incrementally and preserve behavior and persisted data.

### Direct dependencies

The current `package.json` lists:

- Runtime: `react` 19.3.1, `react-dom` 19.3.1, `@xyflow/react` ^12.12.0, `tone` ^15.1.22, `fflate` ^0.8.2.
- Build/development: `vite` ^8.3.6, `@vitejs/plugin-react` ^6.0.1, `typescript` ^5.9.3, React type packages.
- Node.js engine: `^20.19.0 || >=22.12.0`.

No additional runtime or test framework should be introduced without a concrete milestone need.

## Implemented behavior

### Sound things and playback

- Add audio from Files or by dropping audio onto the canvas.
- Supported extensions in the import filter include WAV, MP3, OGG/OGA, FLAC, M4A, AAC and AIFF. Actual decoding depends on browser codec support.
- Batch imports place each card in the nearest free space as it is added.
- Each import creates a managed audio-source record with a generated ID, original file name and type, copied audio bytes, decoded duration and waveform peaks. As of 0.5.1, decoding and persistence both use a materialized blob so reopening or exporting the sound thing can survive moving the original. Older path-backed records may require the original files to be restored to their prior locations.
- A sound thing references a source and has its own canvas position and playback settings.
- Duplicating a sound thing creates a new sound-thing ID while reusing the same source ID; the duplicate starts with default rate/level/loop settings, independent of the original.
- Playback supports Play, Pause, Resume, Stop, One-Shot and Loop, plus playback rate and level.
- Sample start/end are per sound thing. Loop mode repeats the selected sample region; separate loop-in/loop-out controls were removed from the UI.
- The original imported audio is treated as immutable; region edits change playback configuration, not the stored source bytes.
- Saving writes a portable project archive to a chosen file or download and also saves the current workspace in IndexedDB.

### Sampler interaction and playback details

- `SamplerWaveform.tsx` keeps a draft selection while dragging and commits the selected region on pointer-up.
- The waveform uses decoded samples for all channels. Wide views draw the true minimum and maximum in each column. At close zoom the display draws the sample points and the lines between them. Archived preview peaks provide a fallback if decoded audio is unavailable.
- Scroll to zoom at the pointer, then middle-drag, Shift-scroll or use the pan slider to navigate, and use Region, Full and the expand control to change the view. View position and height are per card for the session. Region handles snap their pointer positions to decoded sample frames, subject to the existing minimum region length.
- Each playing or paused sound has its own waveform playhead. It follows the source position, wraps within the selected loop, holds on Pause, and clears on Stop or One-Shot completion. Visible playheads share an animation frame and move by transform. Offscreen markers skip frame updates and catch up when they reappear.
- The Start and End range sliders update settings on each input change and expose their values in seconds to assistive technology.
- One-Shot passes the selected duration in source seconds to Tone.js, which handles the playback-rate conversion. A loop with a sharp boundary jump uses a per-voice copy of the selected region with a taper of up to 3 ms of source audio at each end. This keeps the stored source intact and requires an extra in-memory buffer for those active loops.
- Start and End handle drags leave the active region playing while the selection is drafted. On release the new region takes over with a short crossfade. The new player preserves the source position when it falls inside the updated region and starts from the new boundary otherwise. This works for one-shots, regular loops and tempo-synced loops.
- **Fade In** and **Fade Out** apply smooth volume curves to the selected sample region. They use source seconds, so a faster playback rate shortens their audible duration. If the region is shorter than the combined fades, playback and the waveform shorten both proportionally while retaining the settings. The bottom handles preview edits locally. The player prepares the new fade on release of a handle or knob and switches over at the current position. A moving slice flag and the fade overlay use the same draft start and end. The handles stop at the opposite fade. Double-click resets one fade.
- Playback-rate or loop-mode changes recreate the active player at the calculated current position. Volume changes update the existing player.

### Instruments and MIDI

- **Instrument** creates a selected card with the original source ID and region. Root note, voice count, hold mode, volume, envelope and velocity are independent per card.
- One armed card takes priority. With no arm, one selected instrument receives notes. Changing receiver clears its predecessor's voices. Disarm, active-device disconnect, window blur and page hide clear held notes.
- **Enable MIDI** in Settings requests input access on a click with SysEx disabled. The same panel lists connected inputs, defaults to Omni and allows one-channel filtering. Per-card MIDI Learn links to this panel for connection setup. Computer keys cover C4–C5 and are ignored while editing fields or using modifier shortcuts. [Web MIDI API](https://www.w3.org/TR/webmidi/)
- Loop cards learn **Play / Stop**, **Overdub**, and **Undo overdub** from the selected MIDI input. Note-on triggers reserve that note on its learned channel. Momentary CC triggers fire once as the value crosses into 64–127 and rearm below 64. The performance-note channel filter remains independent. SoundThing rejects conflicting loop assignments and leaves loop MIDI bindings off of duplicated cards. [MIDI Association message summary](https://midi.org/summary-of-midi-1-0-messages)
- On reload SoundThing queries the browser's saved permission and reconnects only if it is granted. Audio resumes on an eligible page interaction. [Web Audio autoplay](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices#autoplay_policy)
- The keyboard strip marks the root note and tracks held notes from the computer keyboard or MIDI. The **Pitch** knob saves an offset of up to 24 semitones in either direction and retunes held notes. MIDI pitch bend adds up to two semitones to that offset.
- **Play through** lets the selected region finish when the player releases a key. **Gate** releases the note early if the key is lifted before the end. **Loop held** repeats the region and uses the configured envelope release on key-up.

### Master tempo and sync

- Master BPM lives in the bottom transport (type it or **Tap**; taps averaged, pause resets). Sample cards have no Tempo section (removed 0.138): the one-row transport strip is Play/Stop/Mode/● Rec/From/SYNC/Beat-Bar/−/+, and knobs are **BPM → Beat Offset → Pitch → Level** (BPM knob + exact field always visible; turning BPM while SYNC is on frees the loop). SYNC beatmatches by repitch, launches Beat/Bar-quantized, phase-locks; hold −/+ to bend. Pattern/Sequencer/rack-groove SYNC launch quantized to the master clock.
- Beat Offset shifts an independent or master-synced loop by up to half a beat either way. Ctrl-drag gives 0.001-beat steps. The user offset saves separately from the captured master phase. Running loops crossfade to their new position at the same rate, and Undo restores the prior offset while playback continues.
- No Beat 1 box/flag (removed 0.142): a dashed beat line shows on the waveform and Beat Offset sets phase. Link Sync wires (purple) store one reference card ID per follower; followers match BPM/phase, removing the wire unlinks at current BPM.
- Link Sync stores one reference card ID in each follower's tempo settings. A reference can serve several followers and run independently or follow the master. Each follower crossfades to the reference's tempo and phase after timing changes. A stopped reference leaves followers at their last rates and their links resume when they play together. Deleting the reference or leaving Loop mode releases its followers. If a follower falls outside its playable rate range, its own link is released. Linked playback works across repeats for loops trimmed to whole beats.
- A shared 4/4 phase begins with the first synchronized loop. Later loops enter at the appropriate source offset. A tempo change preserves the grid phase, updates running rates in place and retimes queued starts. Resume rejoins the current grid. Trim regions to an exact whole number of beats for repeating beat alignment.
- The [benchmark and licensing record](decisions.md#m7-tempo-sync-and-stretching) covers pitch-preserving options for a later mode.

### Canvas

- Sound cards use a shared, approximately square footprint at rest and grow when details or the expanded waveform are open. Start, End, Level, filter cutoff, and resonance use vertical-drag knobs with displayed values and native keyboard adjustment.
- **Zoom to selection**, **Drag audio**, and the grip on the selected waveform act on the waveform selection. Copies to an empty card, the canvas or a pad share the source and carry fade settings. When a region with fades is appended to a sample, the clip keeps those fades in its audio so they follow it through reordering. A combined card lists sequential clips. The **Record from** field and layer count belong to overdub, with **Undo last layer** on the card.
- Left-drag on empty canvas space selects intersecting sound things (`selectionOnDrag`, partial selection).
- Dragging selected sound things moves the selection; ordinary node dragging remains available.
- Middle-drag pans the canvas background. Over a zoomed waveform, it pans that waveform.
- **×** deletes one card. Backspace and Delete remove a selection in one history step. Focused form fields keep both keys. Deleting a card stops its playback and preserves audio still used by other cards. Surviving cards follow the removed effects’ outputs to the next remaining effect or Master.
- Dragging a card near another snaps adjacent edges with a 12 canvas-unit gap. Group drags preserve spacing. Restored layouts are not reflowed on load, so cards saved at a narrower width may overlap until rearranged; when a card grows into another, the layout separates the overlapping cards using their measured bounds.
- React Flow MiniMap and zoom controls use dark styling.
- The waveform, transport, duplicate button and setting controls use React Flow's `nodrag`, `nopan` and `nowheel` interaction classes. The waveform starts region edits on primary-button input.
- The upper-left canvas is clear of status overlays. Project operations and errors appear as a transient toast above the bottom panel; no permanent footer status text. Automatic workspace restore has no success message.

### Drum racks

- **Create drum rack** makes a new card from the selected region of a sampler. Each rack references the original source ID. Deleting the sample card preserves audio while a rack still references it.
- Transient, beat and equal-region modes generate source slices within the selected range. A pad can trim either end independently using the waveform or the slice Start/End fields. Double-clicking inside a slice splits it and assigns the new piece to the first free slot. The other pad assignments retain their notes.
- Within a rack, dragging a populated pad moves or swaps its slice, loaded audio and settings. Slots own the MIDI notes. The rack preserves the source used by each pad and the underlying slice of a loaded override.
- A rack shares one waveform viewport between slices and loaded audio. Selecting a pad centers a short region or shows the start of a longer region. The viewport retains its duration in seconds, showing all available audio for a shorter source. **Full** clears that zoom. The selection does not recenter on manual pan or trim.
- Each rack has up to six complete banks of 16 pads. Slicing expands the bank count to fit the detected or requested slices. The **Banks** selector sets the count manually. Drag a selected waveform region or audio file onto any slot. The overview switches banks by click, arrow key, or drag hover.
- The rack **Default** offers Trigger, Gate and Loop while held. Trigger plays once. Gate releases a one-shot early. Loop while held repeats the pad range using the note voice bank and its seam treatment. Both held modes use the pad envelope on computer-key up, MIDI note off or pointer release. Dragging a held pad releases the pointer voice. The always-visible pad controls can override the rack mode and edit the fades, pitch and ADSR.
- **Play all pads** plays the audible pads in order as one line; **Pads to waveform** (or dragging it to the canvas) renders them in order into one editable waveform card.
- Click pads directly, or select or arm the rack for the printed computer keys and MIDI. Pads 1–92 retain notes 36–127 and the last four use notes 32–35. The pad lights follow active voices, separately from the edit selection. Playing a pad in a **Mute group** releases the other pads in that group in the same rack.

## Persisted data and compatibility

### IndexedDB schema

- Database: `soundthing-workspace`
- Database version: `1`
- Object stores: `audio-sources` (keyed by `id`) and `workspaces` (keyed by `id`)
- Workspace record IDs are `current` and `previous`. Each includes the sound things and an unsaved-changes flag. Earlier records without the flag load as saved.

Audio-source record fields, defined in `src/storage/workspace.ts`:

- `id`
- `name`
- `mimeType`
- `size`
- `blob`
- `duration`
- `waveform`
- `contentHash` when computed

Stored sound-thing fields, defined in `src/storage/workspace.ts` and assembled from React Flow node data in `src/App.tsx`:

- `id`
- `sourceId`
- `sourceName`
- `duration`
- `waveform`
- `position: { x, y }`
- `playbackRate`
- `volumeDb`
- `loop`
- `sampleStart`
- `sampleEnd`
- `loopStart`
- `loopEnd`
- Merged sound cards (0.168): live cards always carry instrument settings; storage canonicalizes — default instrument settings store as legacy sampler (missing mode), instrument-only non-default as `mode: "instrument"`, and only cards with both sample-side state and non-default instrument settings store as `mode: "sound"` at format 57. Legacy sample/instrument cards load merged; instrument `tune` folds into the one Pitch (`samplePitch`).

### Sampler settings and invariants

`PlaybackSettings` is defined in `src/audio/playback.ts` and includes these fields.

- `playbackRate`
- `volumeDb`
- `loop`
- `sampleStart`
- `sampleEnd`
- `loopStart` and `loopEnd` (legacy-compatible persisted fields; the current playback loop uses the selected sample region instead)
- Optional `fadeIn` and `fadeOut` in source seconds for sample cards and instruments. Pads hold their own fades and may also store an envelope, gate mode, and pitch offset.

The workspace and project-file modules normalize sample boundaries. The minimum selected region is up to 10 ms, limited by source duration. The intended invariant is `0 <= sampleStart < sampleEnd <= duration`. Sample-region positions are measured in seconds relative to the original source; future tempo values are planned in BPM and beat positions. Do not rename or remove persisted fields without a migration or compatibility mapping.

Instrument settings persist the root note, polyphony, hold mode, attack, decay, sustain, release and velocity sensitivity. Device, channel, arm state and held notes belong to the live session. A sampler's `tempo` stores original BPM, sync mode and quantization. The workspace snapshot stores master BPM and restores it in both current and previous workspaces.

### Portable project format

- Format identifier: `soundthing-project`
- Version `1` for sample-only exports, `2` when an instrument is present, `3` when the master BPM differs from the default or a sampler has tempo settings, and `4` when a basic drum rack is present. Version `5` preserves blank cards, combined region lists, and rack pad counts and external sample overrides.
- ZIP archive contains `manifest.json` and audio data under `audio/`.
- Manifest contains `format`, `version`, `createdAt`, `soundThings` and `audioSources`.
- Each project audio-source entry includes source metadata and an `archivePath`; the audio bytes are stored at that path.
- The loader validates the archive, manifest, sound-thing fields, source metadata, archive paths, byte lengths and source references before returning an imported project.
- Legacy sound things without sampler boundary fields default to the full source on load.
- The loader reads versions 1–56 (50 EQ, 51 Sequencer/groove, 52 DJ sync, 53 color groups, 54 master EQ, 55 sequences over 32 steps, 56 image sound). A missing master tempo in older files defaults to 120 BPM. Versions 4 and up validate rack settings and pad lists. Versions 5 and up validate dropped pad and composite region sources. Versions 6 and up validate stored filter settings and single-output routes with existing destinations. Versions 7 and up carry overdub checkpoints and their audio. Versions 8 and up validate loop MIDI bindings and retain the selected overdub input. Versions 9 and up store blank-card MIDI Record bindings and valid input and length settings. Version 10 adds sample fades, version 11 adds note and pad voice settings, and version 12 adds instrument tuning, rack trigger defaults and pads 93–96. Version 17 allows filter-to-filter routes and rejects cycles. Version 18 stores independent slice ranges by pad slot. Version 19 stores Delay cards and validates mixed effect routes. Version 20 adds Reverb settings and includes any managed impulse audio, even when it has no sampler or rack using it. Version 21 stores Ducker cards and their separate control connections. Version 22 stores modulation cards and compatible parameter mappings. Version 23 supports rack `triggerMode: "loop"` and per-pad `gate: "loop"`. Inherited, explicit Trigger and Gate are still encoded as omitted, false and true respectively. Version 30 stores independent sampler pitch. Version 31 stores stereo width and pad knob bookmarks. Version 32 stores Distortion and Compressor cards. Version 33 stores adjustable loop crossfades. Version 34 stores Pan/Width modulation mappings. Version 35 stores per-pad mute and solo. Version 36 stores extended filter modes/gain and random LFO shapes. Version 37 stores comb/formant modes and their saved settings. Older racks derive each slice end from the next stored start until an edit stores independent ranges. Partial banks in older projects round up to a full bank. Exports use the earliest version that can represent their settings.

### Current project-open and storage behavior

- On open, the app validates the archive and prepares audio before replacing either workspace record. One IndexedDB transaction writes imported sources, the previous snapshot and the new current snapshot. A failed decode or write leaves the existing workspace and recovery slot available.
- The current canvas prompts before replacing unsaved edits. **Restore previous workspace** swaps it with the saved previous canvas. Playback stops on a successful switch, and the restored canvas keeps its sound settings and positions.
- Identical imports reuse a stored source ID by SHA-256. The app backfills hashes and materializes readable legacy File-backed audio. File names remain per card.
- **Protect browser storage** requests browser persistence. The app warns before retaining audio with at least 100 MB of decoded samples or ten minutes of stereo audio. These thresholds are set in `src/audio/importSize.ts`.
- With browser file picker support, **Save** writes to the current file. **Save As** in Settings chooses a new file and makes it current. The current and recovery workspace slots retain their own file handles through reload. The browser may ask to renew write access. Picker cancellation and failed writes preserve the current target.
- **Settings → Project** starts with **New**, **Save**, **Save As** (New confirms, previous canvas kept under Restore previous workspace). If the native save picker is unavailable or blocked, SoundThing asks for the download name. New project names use the local date. Each workspace slot remembers its download name for later saves. Only the browser workspace stores this information and file handles.
- **Save overwrites (fixed 0.130):** Save/Ctrl+S overwrites the known target without a picker; Save As chooses a new named copy. The 2026-12-14 regression report is closed.
- **Settings → Storage → Clean unused audio** is independent of project saving and downloading. The panel reports encoded audio bytes by current project, additional protected sources, and unused sources. Collection confirms the count and protects the live canvas, the current and previous saved snapshots, and open edit history. The deletion transaction rechecks these references and limits deletion to the approved set. The estimate cannot guarantee other tabs are closed; cleanup retains exclusive workspace-lock checks.
- Current tabs hold shared Web Locks while their canvases are open. Cleanup uses an exclusive lock after checking for active, paused, or pending playback. Users should close older tabs because they do not participate in the lock.
- Archive-wide decompression limits remain open.

## Build, CI and verification

Available scripts:

```sh
npm install
npm run dev
npm run typecheck
npm test
npm run build
npm run preview
npx playwright install chromium
npm run test:e2e
```

`npm run build` runs `npm run typecheck` followed by `vite build`.

The updated GitHub Actions workflow targets pushes and pull requests on `main`. It uses Node 24 and runs `npm ci`, typecheck, Vitest, the production build and Playwright Chromium. The browser suite checks the built assets, so build before running it.

### Test infrastructure

- Vitest checks WAV generation and the archive read/write contract. Playwright exercises signal analysis, transport, simultaneous playback, disk-file retention, IndexedDB restoration and portable archives in fresh browser storage.
- The fixture generators create segmented tones and impulses. The golden archive was exported through the accepted 0.3.0 application using synthetic audio.
- The analyser, engine snapshots and offline render helper are available to the browser suite through `window.__soundthingTest`. Vite loads the hook only in development when `VITE_TEST_HOOKS=1`. The production bundle test also runs after a build with the flag set.
- The sampler and canvas acceptance inventories below cover the remaining automated and human checks.

### Verification evidence labels

Use these distinctions in future updates:

- **PASS:** a check actually ran or trustworthy results exist for the exact candidate.
- **FAIL:** a check ran and did not meet its expectation.
- **BLOCKED:** a concrete environment, permission, dependency or platform limitation prevented execution.
- **NOT RUN:** the check was not attempted.
- **Implemented:** code exists, but behavior may not have been tested.
- **User-confirmed:** the user reports the behavior works in their environment.
- **Accepted:** required acceptance gate has been met, or a specific blocked limitation has been explicitly accepted by the user.

A source inspection, test plan, successful build, or test file existing is not behavioral execution evidence.

## Development workflow and documentation

Soundthing initially adopted the [Development State Machine Workflow](https://github.com/KRMRGold/Meta-Modules/blob/main/workflows/Development-State-Machine-Workflow.md) at internal version **1.6.0** and follows the current canonical workflow.

The project design also records these applicable Meta-Modules: PAFC, Intent & Clarity, Discovery & Exploration, Capability & Agency, Testing & Verification, and Tool Use and Consent Boundaries.

Use the workflow proportionately:

- Preserve the last accepted code version and identify each candidate by exact SemVer version and commit.
- Implement one milestone at a time; do not begin the next milestone while required acceptance checks remain unresolved.
- Inspect the candidate, run available checks, repair failures and rerun affected regression tests.
- Update this document from actual evidence, not planned behavior.
- Keep one current file per living document; Git history is the revision archive.
- The user prefers direct commits to `main` for this solo project, no unnecessary PR workflow, and no proliferation of versioned document copies.

### Documentation roles

| Document | Role | Current state |
|---|---|---|
| `Design-v0.1.0.md` | Product vision, principles, scope, product decisions and open design questions | Exists; v0.1.4 |
| `build-spec.md` | Detailed milestone plan, architecture contracts, test plan, risks, non-goals and milestone acceptance criteria | Exists; v0.1.0 |
| `docs/MAINTENANCE.md` | Current implementation map, accepted/candidate state, persistence, evidence, known risks and next work | This file |
| `docs/TEST_RECORD.md` | Latest candidate test run with commands and evidence | Exists |
| `docs/decisions.md` | Evidence-backed records for significant technical spikes and deviations | M5 voice engine decision and measurements |
| Milestone document | Reconciled reconstruction-quality specification for a declared complete milestone | Create only when the user declares the app complete to the desired scope |

Do not create the test record or decisions log just to populate the folder. Create them when M1/M5 or later work makes their distinct purpose useful. This maintenance file remains the one current operational document.

## Roadmap and milestone state

The build spec maps its milestones to the design document's stages. The sequence below is the current proposed order; it is not a claim that future features are approved in every detail.

| Milestone | Purpose | Current state / gate |
|---|---|---|
| M1 | Baseline, code map, candidate/tag inventory, automated test harness, deterministic fixtures, golden 0.3.0 project and CI expansion | Harness implemented and 0.5.1 hosted CI passed. No local or hosted tags were present when checked. |
| M2 | Verify the sampler introduced in 0.4.1 | 0.5.2 fixes One-Shot duration, sharp loop transitions and slider units. Local automated checks passed. Listening, normal use and exact hosted CI remain open. |
| M3 | Verify the canvas interactions introduced in 0.5.0 | Automated checks passed in 0.6.1 after fixing pan, zoom and region-edit conflicts inside cards. Physical-mouse feel and exact hosted CI remain open. |
| M4 | Source retention, deduplication, storage safety and recoverable project opening | 0.8.0 adds reference-aware cleanup to the source reuse, recovery and storage safeguards in 0.7.0. Hosted CI remains open. |
| M5 | Research and prototype the note-triggered voice engine | 0.9.0 implements a native voice bank behind the engine API. The [decision record](decisions.md) compares both Tone.js alternatives. The [test record](TEST_RECORD.md) covers local acceptance. |
| M6 | Sample-based instruments and live MIDI input | Implemented in 0.10.0 with computer-keyboard fallback and version 2 archives. Physical MIDI acceptance and hosted CI remain open. |
| M7 | Master tempo and synchronization | 0.12.0 implements the shared grid, manual and tapped source BPM, quantized starts and repitch. Pitch-preserving stretch remains research. |
| M8 | Slicing and drum racks | Racks support up to 96 pads in banks of 16. 0.38.0 adds independent pad ranges and drag-to-move or swap. Real-loop and physical MIDI acceptance remain open. |
| M9 | Audio/control graph, effects racks and routing | 0.15.0 adds the master peak meter and filter routing. 0.37.0 adds live filter chains with wires, bypass, Undo and archive persistence. 0.39.0 adds tempo-synced Delay cards and mixed effect chains. 0.40.0 adds convolution Reverb. 0.41.0 adds the live scope. 0.42.0 adds sync wires and separate control wiring for a sidechain Ducker. 0.64.0 adds routable Distortion and Compressor cards with bypass, independent settings and project persistence. |
| M10 | Automation and LFOs | 0.43.0 implements the parameter registry, typed mappings for sound and effect controls, Hz and tempo-synced LFOs, and looping eight-step automation with Step and Ramp curves. |
| M11 | Recording, export, recovery and desktop evaluation | 0.16.0 adds manual and fixed-bar live loop capture on blank cards. 0.17.0 adds one-pass overdubs with undo on playing loops. 0.18.0 adds single-card overdub inputs. 0.19.0 adds MIDI Learn for loop transport and overdubbing. Offline graph export, recovery snapshots, individual card outputs for the general recorder, and desktop evaluation remain open. |

## Recording and sample editing

- **Silence selection** and **Keep selection** are visible on the sampler and instrument. **Silence pad** is visible on a rack with a populated pad selected. **Add a gap** retains its expandable controls for entering a time or position and duration. Optional 3 ms fades smooth the edit.
- **Keep selection** trims a sample or instrument to its playback range. **Reverse** flips the full waveform and mirrors the playback region. Combined cards retain their clip list in the new order or range. **Reverse pad** edits the selected slot's audio independently. The edits use managed audio sources and the existing archive format and Undo history.
- The open canvas holds 200 undo steps. History covers card layout, creation, deletion, playback settings, audio edits, pad assignments, and project tempo. A pointer drag is one step. Playback, selection, viewport changes and bank browsing are session controls. Saving keeps history available. Closing, reloading, or switching workspaces clears it.

- Blank-card **Record loop** captures PCM from the master mix or a browser audio input. The input is left out of speaker monitoring during capture. One take can be active at a time. Manual recording stops on command or at two minutes. Fixed capture starts at the next bar and uses the chosen number of audio frames for 1, 2, 4 or 8 bars. Master BPM stays fixed during a fixed take. Playback joins the current clock phase once the sound is ready. The optional phase marker is saved with existing tempo settings. Older versions can still play the WAV.
- Blank cards can learn **Record**. A second press finishes a running manual take. Fixed takes finish after the chosen length. Since 0.21.0, completing the first take moves the learned trigger to the same card's **Overdub** action. A mapped mic take keeps the mic as its overdub input. A mapped mix take uses the default **Other cards** input. Undoing the initial take restores the blank card's Record binding and recording settings. The completed card uses the existing sample MIDI settings in the project format.
- **Overdub** starts at the playing region's next wrap and captures a single cycle from the microphone or the sum of other cards before filter routing. The rendered mix keeps the base region, rate, and tempo. A short phase-preserving crossfade swaps it into playback. **Undo overdub** swaps back to the previous mix. The workspace and archive retain up to 200 checkpoints per card. Each checkpoint uses a full audio source and counts toward storage. Destructive region edits such as combining or inserting silence operate on the current mix and clear its overdub stack as part of that undoable edit.
- The overdub input picker also accepts a single named sample, instrument, or drum rack. It taps that card's audio before filter routing and supports cards that begin playing after the overdub is armed. If the input card is deleted during a take, capture is cancelled and the user chooses another input before starting again.
- Toolbar recording taps the live master output. The browser provides audio input and shared audio after the user chooses a source. The app can include those inputs in the take without sending them to the speakers.
- The recording monitor reads peaks from each channel of the recorder's own feed. The toolbar and card previews show a rolling waveform and elapsed audio-clock time only during active capture. Fixed lengths show progress along the bottom of the waveform. The display keeps a fixed-size history and releases its frame callback when the take ends or is cancelled.
- A combined card plays a rendered WAV with regions placed sequentially. Its ordered region list retains source IDs and sample times so editing and reopening work with the original audio. The render accepts up to 64 regions and ten minutes of total duration.
- Confirm physical input and a browser-provided shared audio source during acceptance. Use the live-looping design to prioritize future routing, capture, and performance work.

### Waveform performance backlog

- Position, size and selection updates keep the card data used by the mixer, tempo and recording controls stable. Audio and routing edits still refresh those controls. Project saves use the latest canvas positions. See the [card drag profile](TEST_RECORD.md#card-drag-and-filter-chain-candidate-0371) for the results with 20 and 50 playing loops.
- Run `node tests/bench/waveforms.mjs` with Playwright Chromium or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an installed browser. The benchmark exercises 20 and 50 cards with one shared stereo source or distinct stereo files, both idle and playing. It captures open and restore time, decoded audio and canvas memory estimates, frame timing, canvas paints, and silent blocks at the browser audio graph.
- Compare future changes against the [local benchmark](TEST_RECORD.md#live-trim-and-waveform-load-candidate-0142) on the same hardware and browser. Continue profiling long sources and denser projects before changing waveform caching or offscreen playhead updates.

### Waveform feedback

- The [moving playhead](../build-spec.md#sampler-waveform-playhead) is implemented in 0.6.0. The sampler listening and normal-use checks remain open.
- The **Scope** control beside the Master meter opens a single live trace. Select **Master** for the post-effects mix or **Selected card** for the selected audio or effect card's current output. The scope reads left and right channels independently, keeps its display state in the session, and releases its analyser and animation callback when closed. Route changes keep the selected output tap connected.

### M1 baseline and test-harness tasks

- The baseline and candidate commits are present locally. Both `git tag --list` and the hosted tag inventory were empty. The tag operation requires explicit authorization under the current workflow.
- GitHub reported a successful Build run for 0.5.1 commit `d08490f`.

### Candidate acceptance inventories

**0.4.1 sampler:** verify region bounds and displayed duration (including dragging past source edges); One-Shot starts/ends exactly at selected boundaries; Loop repeats only the selected region and remains clean across multiple loops; pause/resume position; rate/level changes; independence of two sound things sharing a source; workspace and project persistence; 0.3.0 compatibility; keyboard-accessible start/end sliders with values exposed in seconds. Human checks include listening for buzzing/clicks and one normal-use session.

**0.5.0 canvas:** MiniMap/control contrast; selection rectangle; group movement; ordinary single-node movement; middle-mouse pan without changing selection; controls inside nodes do not trigger drag/selection; zoom and MiniMap navigation. Human check: gestures feel right with a real mouse.

Detailed step-by-step criteria remain in the design document and build spec; this list is the maintenance test inventory summary.

## Storage and project safety work (M4)

The build spec identifies these concrete improvements:

- SHA-256 content hashes on import; reuse matching sources and remap references rather than storing duplicates. Keep existing opaque source IDs stable for existing data and backfill hashes on first load.
- Reference-aware cleanup: delete a source only when no sound thing references it and no active operation uses it; never clean up during playback.
- Import warning for long or memory-heavy audio (proposed defaults: 10 minutes of stereo audio or approximately 100 MB decoded).
- Request persistent browser storage with `navigator.storage.persist()`; show whether the request was granted and warn if denied.
- Before replacing a workspace on project open, retain one recoverable previous-workspace slot and prompt for unsaved changes.
- Validate the complete archive before touching the current workspace; apply an open atomically so a failed import cannot leave a half-replaced workspace.
- Test repeated project opens, shared-source deletion, randomized reference lifecycles, restore-previous-workspace, large-file warnings, golden fixtures and browser restart/site-data behavior.

### Decisions and remaining work

The user approved reusing byte-identical audio on December 4, 2026. Existing source IDs remain stable and cards keep independent settings. Cleanup runs only from the explicit Settings storage cleanup action, with the confirmation and workspace checks above.

## Architecture contracts for future work

These are target contracts, not current implementation facts:

1. The audio engine should expose a small framework-independent API for loading sources, creating voices, applying settings, playing/stopping, reading playhead state, disposal and events.
2. Sampler calculations should be pure and independent of Tone.js and wall-clock APIs.
3. Application state should own sound things, sources, project data and (from M9) the typed audio/sync/control graph.
4. React Flow renders the graph and handles spatial interaction; it must not become the authority for audio routing, synchronization or modulation.
5. The application owns source retention/reference counting; the audio engine owns decoded buffers/voices only while the application says they are live.
6. Every player, voice and analyser needs an explicit disposal path; callbacks must not fire after disposal.
7. The future audio graph uses typed `audio`, `sync` and `control` ports. Connections must be validated; audio cycles are rejected unless an explicit delay makes them safe. The application graph is authoritative and is compiled into Web Audio nodes.
8. Project format changes require migrations. Accept older supported versions through a migration chain, reject newer versions with a clear version-specific error, validate before modifying the workspace, and never partially apply a failed open.
9. Keep audio source bytes immutable; transformations create new source assets and preserve provenance.

## Risks and non-goals

### Known project risks

| Risk | Current mitigation / required response |
|---|---|
| 0.4.1 and 0.5.0 may contain regressions | Verify before feature expansion; do not infer acceptance from user saying an interaction is pretty good |
| Project format changes could break saved work | Golden fixtures and explicit migrations are not implemented yet |
| Unreferenced audio can accumulate | Content-hash reuse limits duplicates. Settings storage cleanup collects unreferenced browser audio on request. |
| Browser storage can be evicted; decoded audio can consume substantial memory | Browser storage protection and a decoded-size warning are implemented. Keep portable project files for recovery. |
| Opening a project replaces the current workspace | Recoverable previous-workspace slot and unsaved-change prompt planned |
| Voice architecture may constrain instruments/drum racks | M5 verified the native voice bank. M6 checks MIDI hardware, envelopes and playback feel. |
| MIDI support and latency vary by browser/device | Feature detection, clear unsupported-browser message and human hardware tests |
| Time-stretch libraries may have restrictive licenses | M7 records the MIT-licensed Signalsmith and Tone candidates and the GPL/commercial Rubber Band options. |
| An AudioWorklet can be unavailable or fail to load | The Ducker keeps its program signal at unity and shows that the sidechain is unavailable. |
| Automated checks cannot judge sound quality | Combine signal/analyser/offline-render checks with human listening |
| Canvas and audio graph can drift apart | Application graph is authoritative; generate canvas edges from it and test consistency |

### Non-goals from the current build spec

Do not build these unless the user deliberately changes scope:

- VST or other third-party plugin support.
- MIDI-file import, MIDI output to hardware, or MIDI System Exclusive support.
- A conventional timeline/arrangement view; automation is currently planned as looping patterns locked to master tempo, keeping the canvas non-timeline.
- Cloud sync, accounts, collaboration, telemetry, backend services or network requirements.
- Mobile-first layout or Safari support.
- A rewrite of existing canvas/audio code purely for style.
- Changes to accepted 0.3.0 behavior outside a recorded milestone.

The build spec proposes current Chrome and Edge as supported targets, Firefox as best-effort for playback, and Safari as unsupported. This browser policy is marked **proposed / not yet confirmed by the user**. M6 detects Web MIDI availability and requests permission from the **Enable MIDI** button.

## Performance workflow and interaction backlog (2026-12-13)

User requests from the latest playing sessions; detailed product requirements belong in the [living design](../Design-v0.1.0.md), especially Sections 2–7, 9 and 14. The following is an actionable work inventory, not an implementation or acceptance record. Initial audit used `b86d30b` (0.34.0); refreshed source inspection at `7687ff9` (0.43.0). See the [test record](TEST_RECORD.md) for local candidate checks. Hands-on acceptance remains separate.

| Item | Evidence / next work |
|---|---|
| Waveform end and smaller selections | 0.45.0 aligns the visible trim line with the actual edge and scales its snap distance with the canvas zoom. Shared 10 ms minimum still applies to trim length. |
| Knobs and disclosure alignment | 0.44.0 candidate implements explicit per-parameter reset defaults for all CardKnob instances, double-click and focused 0 reset, Rate and selected-pad Level rotary controls, and a Silence summary text-alignment rule. Browser suite and local layout/normal-use verification pending; envelope sliders remain separate controls. |
| BPM controls | 0.55.0 candidate simplifies tempo summary to effective BPM and sync status; unset tempo reads Set BPM. Adds explicit Use master BPM source metadata action. Existing tap, region calculation, beat alignment and persistent sync retained. Further hands-on improvement remains open. |
| Knob bookmarks | Up to eight positions per supported knob. Alt-click or Alt+B adds, clicking a dot recalls, and Shift-click or Delete removes. Reset keeps bookmarks. As of 0.63.0, a pad sound carries its Level, Pitch and fade bookmarks through moves and project or preset saves. |
| Waveform fades | 0.56.0 candidate adds smooth/linear/slow/fast fade curves via Shift-click, right-click or focused C on existing waveform handles. Shared taper and waveform overlay use the same gain function. Sample, instrument, pad and impulse settings persist in archive 29; older projects retain smooth fades. Verify rendering, drag transfers and normal-use behavior. |
| Pad extraction | The user reports that whole-pad dragging mostly works. Keep the existing copy and move behavior. Check pad-to-canvas, blank-card, rack and convolution targets when changing gestures. Direct instrument conversion remains separate. |
| Pad playback | 0.47.0 adds Loop while held with rack defaults and per-pad overrides in format 23. Real controller feel remains to be checked. |
| Visible MIDI note on each pad | 0.44.0 candidate renders pitch names on every pad using the shared midiNoteName convention (C4 = MIDI 60), with distinct computer-key shortcut. Added a browser regression for C2/C♯2 and Pad level reset; all-bank appearance and physical-controller correspondence remain to be verified. |
| Files and Settings panels | 0.62.0 adds root chooser access from Up, selected waveform and pad WAV exports, and editable single-card presets. Files supports direct folder access, folder input snapshots, folder drops, filtering, preview and import. Exports request write access only when saving. Save As or download is available for read-only folders. Project actions are in Settings. Either panel can open independently and takes no width while closed. Theme controls and device test UI remain open. |
| Slice zoom | 0.47.0 follows the selected pad across slices and loaded samples while retaining the visible time span, manual pan and Full. |
| Normalize | 0.45.0 peak-normalizes selected samples, instruments, and pads to −1 dBFS using a private source. It applies one gain across channels, preserves the rest of the source and supports Undo. Card Level exposes the existing +6 dB playback range. |
| Multi-card delete | 0.47.0 enables Delete and Backspace for the current selection. Regression coverage includes focused controls, grouped undo/redo and deleting two routed effects. |
| Disconnect wires | 0.51.0 candidate lets users drag a wire's target end onto empty canvas to disconnect; audio returns to Master, control and sync links are cleared, and all mappings represented by a modulation wire are removed together. Verify graph/audio consistency, pointer behavior and undo. |
| Convolution reverb | 0.43.0 USER-REPORTED NOT WORKING. 0.44.0 candidate has a separate labeled Load file action and visible Drop audio here waveform target with drag highlight. The preview renders a reduced-rate version of the impulse kernel. Waveform-region and populated-pad drops target the dedicated area, preserving region/fades. Browser regression and real pointer/listening verification pending; 0.53.0 candidate adds independent Wet/Dry knobs and preserves legacy linked Mix until either gain is edited. |
| Orange node | 0.43.0 source identifies orange ports/wires as Ducker sidechain triggers. Improve discoverability of purpose and connection types; confirm this is the specific UI element the user meant if still unclear. |
| Drum Rack event looper | Record pad events directly on rack, immediately loop, play/overdub while other cards run, duplicate pattern and settings with + for independent pitch/timing variations. Keep separate from Step Sequencer. |
| Step Sequencer (formerly Pattern Rack) | User-confirmed 2026-12-14: connected-card workflow supersedes copy-first design. Each musical event connection creates a channel row controlling existing sample/instrument/compatible drum cards without changing their positions, settings or audio routing. FL Studio-style step editor, optional piano roll, independent transport/BPM/length, polymeter and sync. Allow channel fan-out/layering and several racks targeting the same sound, with event ownership and safe release; preserve patterns on disconnect/deletion. Independent sound copies remain optional for variations. See design Section 6; not implemented. |
| Performance timing knobs | Expose existing audio-loop BPM and Beat Offset as consistent performance controls; add independent per-recorded-part Timing (whole-pattern offset), Tightness (0–100% non-destructive quantization strength), and Swing for event-based Drum Rack and Step Sequencer recordings, plus rack-level tempo/timing. Keep pitch and level accessible. Preserve original event timestamps; adjust while playing without requiring a MIDI editor. Verify independent channels, neutral/reset behavior, persistence, duplication, undo and loop-boundary scheduling. See design Section 9; exact grid, ranges and scheduling remain open. |
| Retrospective audio recording | Capture previous 30 or 60 seconds of the app mix into a new playable card; bounded local rolling buffer, no interruption of playback. |

### 0.61.0 waveform and Files candidate

- 0.60.0 CI [run 49122324582](https://github.com/KRMRGold/soundThing/actions/runs/49122324582): typecheck, unit tests and build passed; 146 browser tests passed and six failed (obsolete folder-upload baseline, canvas group drag, pitch frequency, two storage cases and Beat Offset drag). The independent pitch frequency failure remains unresolved and must retain its existing assertion.
- Candidate adds upper fade-length handles, visible shared gain curves and separate vertical curve handles selecting existing four shapes with keyboard reset. No archive change; continuous tension is still pending. Files previews one lazy-read audio file at a time using temporary object URLs and a separate HTML audio element at 35% volume, not the routed master mix. Closing Files, changing folders, or starting a different preview releases the prior audio.
- Updated the baseline test to use a read-only directory handle and remove the original folder entry, widened layout fixtures to avoid unintended overlap with 420px cards, adjusted performance row sizing, and added fade and audition browser checks. These are unverified candidates; storage/canvas/tempo failures require rerun and investigation if still present. Remaining approved tasks are pending.

### Next approved implementation queue (2026-12-13)

The first five items have local candidates. The waveform handles support four curve shapes. Continuous tension remains open. The detailed fade interaction and compatibility requirements are in the living design under Waveform editing refinements.

1. Waveform fade handles and visible curve/tension controls; verify against existing trim and fade behaviors.
2. Sample audition in Files; lazy-read only the selected audio, stop previous audition when another begins, and leave active cards unchanged.
3. Stereo width knob with a 100% default and 0–200% range (0.63.0).
4. Pad-specific knob bookmarks for Level, Pitch, Fade In and Fade Out (0.63.0).
5. Wire tooltips with signal type, connected cards and modulation parameters (0.63.0).

### Effects and editing queue

1. Distortion card with Drive, Tone, Output level and Wet / dry (0.64.0).
2. Compressor card with Threshold, Ratio, Attack, Release and Makeup gain (0.64.0).
3. Loop crossfade with an adjustable blend between the loop end and beginning (0.64.0).
4. Crossfader card with independent A/B playback for sounds, racks and groups.
5. Continuous fade curves shared by waveform previews, playback and rendered audio, with compatibility for the four existing shapes.
6. Sample-accurate trimming that allows selections under 10 ms and reaches the original audio boundaries.
7. Modulation of an LFO's rate or depth from another LFO or automation card. Preserve timing and reject control cycles.

**Approved follow-up (2026-12-14; planned, not implemented):** shared output Gain on every audio-processing effect card; standalone Gain and Limiter cards; compact Master volume and optional final limiter with adjustable ceiling, peak/gain-reduction indications and proposed enabled/−1 dBFS defaults. See [gain staging design](../Design-v0.1.0.md#gain-staging-limiter-and-master-output-protection) and [M9 acceptance checks](../build-spec.md#m9-audiocontrol-graph-effects-racks-and-routing-design-stage-6). Preserve existing effect controls, routing, recording semantics and project compatibility. Implementation remains subject to the existing verification gate.

See the test record for local verification.

### 0.65.0 preview and stereo modulation candidate

- Files preview volume is adjustable from 0–100%, initially 35%, independent of the master mix. It applies to an active audition and subsequent previews in the current session. Closing Files still stops audition.
- Pan and Width are registered modulation targets. Existing bookmark keys and saved base values are retained; width uses the same mid/side gain paths. Format 34 is used only for projects with these mappings. Source changes and regression tests prepared; local runtime verification not available in the GitHub-only session.

### 0.65.1 repair candidate

- [CI run 49240931894](https://github.com/KRMRGold/soundThing/actions/runs/49240931894), exact 0.65.0 commit `39652d2`: typecheck, 65 unit tests and build passed; 154 browser checks passed and five failed. The prior scrollbar-only run also failed the two slice-marker and shared sampler region cases.
- Repair: separate slice-marker and fade-handle hit areas, avoid an extra implicit status region in Files preview volume, group identical modulation output factors and handle empty worklet channels. Add modulation failure diagnostics and isolate Pan before Width in the regression. Add immediate sampler region assertions to localize the unresolved shared-region failure. The modulation failure's cause and the sampler region failure are not confirmed. Do not mark accepted until rerun.
- Keep new feature implementation behind the regression gate. No local runtime available in this session.

### 0.65.2 repair candidate

- [CI run 49242355187](https://github.com/KRMRGold/soundThing/actions/runs/49242355187), exact 0.65.1 commit `c4d3d9e`: typecheck, unit tests and build passed; 157 of 159 browser checks passed. Both prior slice-marker failures, Files export and shared sampler region regression passed on this run.
- Two failures remained: drum pad end drag received 2s instead of 1.4s; the new fade lane overlaps the old trim handle hit region. Stereo modulation test could not locate its Pan output because the filter used a locator already scoped to the containing article.
- 0.65.2 places the slice-end drag handle below the fade lane while keeping the visible boundary line. Added a pointer hit-test assertion before the existing trim gesture. Corrected the relative Playwright locator for both live stereo readouts and retained all original value and bypass assertions.
- These repairs are source-backed candidates, not verified until CI reruns. No new feature implementation before the regression gate clears.

### 0.66.0 compact performance batch

- Toolbar Metronome and Count-in toggles are session controls. The metronome follows the existing TempoClock, accents beat one, and routes low-level clicks directly to the audio output outside the internal master mix. The optional one-bar count-in applies to new blank-card loop recordings (manual and fixed; including MIDI Record). It starts after input preparation and ends on the recording boundary; cancel stops pending clicks. Overdub timing and separate toolbar MediaRecorder workflow remain unchanged. The click is not included in internal mix recordings; microphone bleed is possible.
- Selected-pad M/S controls affect only that rack, including other banks and held voices. Mute wins over solo; multiple solos are allowed. Settings follow pad moves, normalize and persist in format 35. Mix-only edits preserve the voice banks; muted pads can still trigger silently but do not choke other pads.
- 0.65.2 CI completed successfully (run 49244195672). No additional audio graph/filter changes made. Added tests; full 0.66.0 verification remains pending.

### 0.67.0 small sound-design and recording batch

- Existing Filter card adds notch, all-pass, low-shelf, high-shelf and peaking EQ modes. Shelf/peaking gain is adjustable ±18 dB; shelf modes hide the inapplicable resonance knob. Existing resonance mappings are retained but inactive for shelves. The native biquad base magnitude response is drawn on a compact logarithmic graph (20 Hz–20 kHz at reference 48 kHz, excludes live modulation; all-pass has flat magnitude but changes phase).
- Existing LFO card adds smooth random and sample-and-hold shapes, seeded per card so all mapped parameters share the same random stream. Rate, sync, depth and bypass follow existing LFO behavior. The preview is illustrative for random modes. Extended types/gain use archive format 36; older archives remain readable and legacy-only exports retain their prior format.
- Settings adds metronome volume (0–100%, relative to prior click level) and one-, two- or four-bar count-in. Toolbar toggles remain. Both are session settings. Stabilized the capture callback so changing count-in does not trigger workspace restoration.
- Prior pad-only commit `5e4ce49` passed CI run 49245615122. The full 0.66.0 commit `e4a02bd` passed typecheck, unit tests and production build; 160/161 browser checks passed, with count-in test timing out before locating the blank-card recording controls. New candidate includes a targeted fix and regression checks. Full CI, listening and layout acceptance remain pending.

### 0.68.0 creative filter candidate

- Existing Filter card adds Resonant comb and Formant modes; keep independent settings when switching between modes, route through existing audio connections and bypass. Project format 37 preserves the modes/settings; older formats remain readable.
- Comb: sample-rate-aware fractional delay in a stereo AudioWorklet, avoiding the native graph-cycle minimum delay; 20–4000 Hz nominal spacing, feedback 0–96%, damping, positive/negative polarity, wet/dry mix, and resonant feedback or feed-forward mode. Positive polarity emphasizes multiples of the nominal frequency; negative polarity shifts the resonance grid. Damping and fractional interpolation affect the exact tuning. Gain is normalized and feedback state bounded. Unavailable worklet passes dry audio. This is an original candidate informed by the Vital/comb and filtered-delay research, not a Vital reproduction.
- Formant: three weighted parallel native band-pass filters, A/E/I/O/U presets, continuous logarithmic frequency interpolation, ±12 semitone shift, focus and mix. Approximate vowel model rather than vocal synthesis.
- Base frequency-response graphs show the modeled magnitude at reference 48 kHz (not live modulation or phase); prior cutoff/resonance mappings are preserved but inactive in these modes. New mappings to the inactive controls are blocked. Custom parameter modulation, MIDI key tracking, listening comparisons and improved mode-transition smoothing remain follow-up work.
- Added archive validation, parameter range/interpolation unit checks, live routing UI and direct offline comb impulse-response tests. No new candidate runtime tests executed locally. Previous 0.67.0 latest CI passed typecheck, unit tests and build, browser run still in progress at inspection. Earlier filter/LFO-only commit passed 162/163 browser checks; count-in test was still failing before the later callback repair. Verify exact candidate CI and listening before acceptance.

### 0.69.0 appearance playground candidate

- Small layout icon beside SoundThing opens a separate tab at `?playground=1`. Query route supports static hosting under the same app path without a new server route. The real Canvas component and workspace persistence do not mount in the playground.
- Reuses actual CanvasCard rendering with synthetic waveform fixtures and local preview-only callbacks. Includes sampler, instrument, rack, blank, LFO, automation and effect examples including comb/formant. Cards can move, be added, duplicated, renamed, recolored, collapsed, deleted or arranged; real audio playback, recording and project changes are excluded.
- Controls theme palettes/colors, card width/height/padding/radius, knob/button sizes, waveform height, label size, pad dimensions, effect knob columns, card spacing/arrangement, gradient, shadow, grid and wire visibility. Scope overrides to preview; some hardcoded details retain original styling. Layout spacing applies via Arrange. Appearance preferences persist under a separate localStorage key. Export JSON captures appearance and current positions; it is not an audio project or importable production theme.
- Regression added for entry, isolated preview, sizing, palette, persistence and reset. No project archive schema change. Exact candidate CI and manual visual acceptance pending. 0.67.0 full version commit CI passed at inspection; 0.68.0 CI still running.

**Approved playground follow-up (2026-12-14; 0.70.0 implementation candidate, verification pending):** Add a dedicated waveform color picker in the appearance playground, independent of card accent and background colors. Apply the selected color live to waveform previews using a shared theme property across waveform-bearing card types (sample, instrument, drum rack and effect impulse where applicable). Preserve selection, fade, trim and playhead readability; reuse existing color picker, reset, preview-only persistence and JSON export behavior. Also expose slider colors in the playground, including the Automation and LFO card controls: independent color selectors for the active fill/value and inactive track, and thumb/handle color where applicable. Reuse shared slider theme properties across equivalent controls, with live preview and readable contrast; include these properties in playground reset, persistence and design JSON export. Add an independent waveform fade/fader color selector for fade handles, curves and associated shading, separate from the waveform and general slider colors; retain visible trim and selection boundaries and include it in the same live preview, reset, persistence and JSON export. Add independent wire color selectors for each existing connection type (audio, modulation/control, sync and sidechain), including matching port colors where appropriate; preserve type-specific visual distinctions and hover/selection readability. Reuse shared theme properties and include wire colors in live previews, reset, persistence and JSON export. Add an independent selected-card highlight color selector for the existing selection border/outline and any associated highlight, separate from the card's ordinary accent color. Preview single and multiple selections across card types, preserve keyboard-focus visibility, and include the shared theme property in reset, persistence and JSON export. Verify live updates, reset, reload and export without changing the real audio workspace.

**Filter response graph playground follow-up (2026-12-14; 0.70.0 candidate):** Make the Filter card's frequency-response display fit its usable card area better. Expose independent graph width/height or responsive fit, internal padding and graph placement controls in the playground using the real Filter card. Verify axes, labels and response curve remain readable without clipping or horizontal overflow at different card sizes, collapsed states and representative filter modes. Include settings in reset, preview persistence and design JSON export. Candidate prepared; no production graph layout defaults changed.

### 0.70.0 expanded appearance playground candidate

- 0.69.0 exact source commit [c3f0f32](https://github.com/KRMRGold/SoundThing/commit/c3f0f32090f7a54098364db54ebd81c5bbaff2d7) passed [CI 49249367221](https://github.com/KRMRGold/SoundThing/actions/runs/49249367221). The preceding 0.68.0 source candidate CI failed; 0.69.0 is the later passing source candidate.
- New isolated preview settings: waveform, fade handles/curves, active/inactive slider and handle colors, audio/modulation/sync/sidechain wire and port colors, selected-card outline; filter graph width/height/padding/top spacing. The shared canvas waveform drawing reads the playground CSS variable with existing production fallback and repaints when playground appearance changes. Added sync and sidechain preview examples. Settings use existing reset, persistence and JSON export.
- New preview insertion and duplication use available-space placement without moving pre-existing nodes. Actual workspace placement and its measured-size collision resolver are a separate outstanding task; measured-size preview fit and manual visual acceptance remain unverified.
- Package and lock versions updated. Added browser checks for rendered colors, graph dimensions, selection, persistence/export/reset and stable preview insertion. Source changes inspected via GitHub; local runtime and user working tree unavailable. Candidate CI [49463039538](https://github.com/KRMRGold/SoundThing/actions/runs/49463039538) for code/test commit `a9ecbf9` was in progress at inspection. Do not mark accepted until exact code checks and visual review.

### 0.71.0 adopted card appearance candidate

- Prior 0.70.0 code/test commit [a9ecbf9](https://github.com/KRMRGold/SoundThing/commit/a9ecbf9af700226e1a2d6a8563deb39cfd0107a7) passed [CI 49463039538](https://github.com/KRMRGold/SoundThing/actions/runs/49463039538); its documentation head also passed CI 49463101399.
- User approved applying the exported design: 530 px desktop width, 100 px minimum height, 9 px padding, 0 px corner radius, 34 px knobs, 28 px buttons, 80 px waveform, 11 px labels, five effect knob columns (playground slider up to 10), 75 px drum pads / 0 px gap, 35% shadow, stacked labels and the original palette. `src/appearanceDefaults.ts` supplies both the live CSS defaults and playground reset. Keep responsive narrow-screen behavior, functional control states, existing newer preview colors and filter graph settings. Playground arrangement defaults are 20 px spacing / five columns; actual workspace snap gap remains independent.
- Do not import the exported example coordinates. The default width used by placement now follows the shared baseline. Skip automatic overlap resolution for restored cards' initial measurement so changing the appearance does not itself migrate saved layouts; subsequent explicit resizing/movement follows existing behavior. Wider cards may overlap until manually rearranged. Production insertion stability is still a separate backlog item.
- Package and lock version 0.71.0. Added a browser test for the live and playground defaults and updated reset assertions. Candidate code/test commit `5ed53bd`; exact CI and manual layout acceptance pending at documentation time. Local working tree and runtime not accessible.

### 0.72.0 theme editor and shared controls candidate

- Prior 0.71.0 documentation head [CI 49468383724](https://github.com/KRMRGold/SoundThing/actions/runs/49468383724): typecheck, unit tests and build passed, browser tests 166 passed / 4 failed (live Filter name locator, canvas undo/delete, canvas control interaction layout, shared sampler region). Do not treat 0.71.0 as accepted; corrected the Filter locator, other previous failures need exact rerun/diagnosis.
- Shared visible native RangeSlider across automation steps, mapping strength, waveform pan, rack sensitivity, preview volume, metronome volume and playground ranges; vertical thumb matches track width. Rotary inputs remain CardKnob. Start/End/Fade In/Fade Out have regular bookmark controls. Trim/fade constraints retained; no new audio modulation parameter or audio engine changes.
- Individual reset controls for all playground color, range and boolean settings; main toolbar Original and Reset appearance restore adopted geometry/current workspace colors. Added waveform background and knob gradient colors/toggle. Playground state remains isolated and persisted under existing `soundthing-appearance-playground-v1` storage key.
- Workspace Settings Theme Editor: live color/gradient edits, Original, named theme selector, Make theme, deletion of selected saved theme, per-property and global reset. Playground Make theme saves color/gradient settings only without applying them to workspace. Active theme/draft/saved themes persist under `soundthing-themes-v1` in localStorage; same-origin tab changes synchronize, no project schema changes, no account/cloud sync. Storage errors reported. Existing functional-state colors are retained where not yet tokenized.
- Added browser tests for individual reset, gradient/background, theme creation, selection, reload persistence, and trim/fade bookmarks. Code/test commit `2a5dc82` [CI 49475775629](https://github.com/KRMRGold/SoundThing/actions/runs/49475775629) passed typecheck/unit/build; browser tests in progress at inspection. Final candidate includes zero-range knob guard and package version bump after that commit; exact CI and visual acceptance pending. Local runtime and working tree inaccessible.
- Browser-test repair (2026-12-15): the canvas fixture still spaced restored cards for the pre-0.71 card width, so adopted 530px cards overlapped and the canvas undo/delete and interaction cases failed deterministically; fixture respaced (also clear of edge-snapping distance), canvas spec 12/12. Load-sensitive timeouts in playground separation, silent overdub and Link Sync given suite-precedent timeouts; MIDI Learn test waits for the waiting prompt; stereo Width RMS measured over an 8192-sample window. Local full suite went 168/173 → 171/173 with the last two flakes then passing 3/3 repeats each; exact CI Build #204 for repair commit `92e5af1` passed. See test record. Listening/visual acceptance still pending.
- Header version is injected from `package.json` at build time (`__APP_VERSION__` in `vite.config.ts`), so version bumps no longer leave the header behind; the branding browser test asserts the header matches `package.json`.

### 0.80.0 Selector fix, header D, color carry-over, Pattern column stop/cell mute candidate

- **Selector root cause**: in the drum-rack slices view the first (start) selector was only the 14px top marker; dragging the start line in the waveform body did nothing, while the end selector had a full lower-lane handle. The start boundary now renders the same lower-lane handle (`Drag slice start`) wired to move the active slice, so both selectors grab at any height. The fade-curve grip circle is now a clean bar handle.
- **Header D**: color dot, collapse, lock, Arm, Instrument, duplicate and delete are one shared 20px header style on every card (drum rack top included; its color picker was also being stretched to 28px by the generic select rule). Playground gains a Components catalog (header buttons, slider, fields, actions) using the same classes — one shared style each for knobs/sliders/fields/actions.
- **Color carry-over**: `cardColorHex` in `src/audio/cardPresentation.ts` is the single tint map; a card's color shows on its border, its minimap block (`MiniMap nodeColor`), wires leaving it (inline stroke, dash pattern still encodes wire kind), and Pattern Card cells referencing it (dot + left border).
- **Pattern Card**: columns are a six-across grid fitting the card exactly (no horizontal scroll); soft limit six new columns (legacy projects with more still load), ghost **+ Column** beside the last column (one ghost when empty), ghost **+ Cell** at each column's bottom, no arrows on add controls, column reorder by dragging its number. Per-column stop (■/▶) and per-cell mute (M) persist as optional `stopped`/`muted` flags inside the format-40 shape and apply live during playback without restarting it (structural edits still stop). New column/cell defaults are one beat so columns visibly advance cell to cell; editing a cell's Beats grows Length to fit (shorten Length afterwards to clip on purpose; clipped cells render dashed/dimmed and silent remainders are labelled).

### 0.79.0 Pattern Card tracker columns candidate

Alex feedback (2026-12-16): each column can have its own beat length so it can keep going, new rows can be added, Renoise prior art but more tracker-like and squarish; playback must not stop awkwardly between rows unless a pause is put there; playground colors aligned in a column.

- **Tracker columns**: the Pattern Card is now columns side by side (Renoise tracks), each a vertical sequence of squarish cells. Settings are `{columns: [{cells: [{cardId | null, beats}], lengthBeats}], bpm?, sync?}`. **Add column** starts a column, **+ cell** (or dropping a card's audio onto a column) adds a row below in that column, **+ Pause** adds an explicit silence cell. Cells show name, Beats, up/down reorder and remove; columns reorder left/right and can be removed; the sounding cell in each column is highlighted independently. Up to 16 columns / 128 cells.
- **Independent column lengths (polymeter)**: each column loops over its own **Length** in beats at the card BPM, on its own timer chain, so a 3-beat column keeps going against a 4-beat column and phases drift/realign. Cells play in order for their Beats; silence fills any remainder of the Length, and cells past the Length are clipped. Adding a cell grows the Length to fit unless a longer Length was set on purpose.
- **Seamless flow**: advance triggers the next cell before releasing the previous, and the same card in consecutive cells (including across the loop boundary) merges into one segment — never stopped or retriggered between cells. Only a **Pause** cell, the silent remainder, or Stop silences a column. The same sample in several columns is held by count and rings until the last column lets go; independently playing cards are still left alone.
- **Migration**: format 39 rows transpose into columns (entry j of every row becomes column j, missing slots become Pauses, every column Length is the old total — playback timing preserved exactly); format 38 flat entries become one column. Projects with pattern columns write format `40`; older projects load unchanged.
- **Toggle interactivity fixed**: the Controls lock button appeared to do nothing because per-node `draggable` overrode the global toggle. It now drives canvas state: off freezes card dragging, selection and wire connecting (pan/zoom still work), on restores them; e2e drags a card in both states.
- **Protect local storage explained**: the Settings button (beside Save/Save As; footer warns only at risk/autosave failure) is `navigator.storage.persist()` — asks the browser not to auto-clear local projects/samples when storage runs low, uploads nothing. Label/tooltip now say so plainly, with honest protected/declined/unavailable states.
- **Color rows aligned**: playground Theme colors and Settings theme-editor colors are fixed grid rows — label left, swatches in one aligned column, hex/reset aligned after — including the Grid / dots color. No color values changed.

### 0.78.0 Pattern Card rows, card BPM, rack levels and header cleanup candidate

Alex feedback (2026-12-16), four parts:

- **Pattern Card rows**: entries beside each other in one row trigger at the same time (Renoise tracks-in-a-pattern feel); rows advance in sequence and loop. Settings are now `{rows: [{entries: [{cardId}], beats, repeats}], bpm?, sync?}`; beats/repeats belong to the row. **Add row** starts a new row, **+ beside** (or dropping a card's audio onto a row) adds an entry beside the row's entries; entries are chips with left/right reorder and remove (removing a row's last entry removes the row), rows reorder up/down, current row highlighted. Ownership/stop semantics unchanged per triggered card; the same card twice in a row triggers once. Legacy flat `{entries}` data migrates to one-entry rows; projects write format `38` with the legacy shape unless a row is simultaneous or a card BPM is set, which needs format `39`. Older projects load unchanged.
- **Pattern BPM**: the card has an editable **BPM** field and a **Sync** toggle. Sync on (default) follows the master BPM; editing the BPM turns Sync off and playback uses the card BPM from the next step without stopping. Persisted and undoable like other pattern edits.
- **Rack levels stay put**: Pad level and Rack level now sit in their own fixed column beside the Pad sound / Slices & pads sections instead of floating over whichever section is open, so opening/closing those views never moves them.
- **Header cleanup**: the giant letter badges (S/I/D/P/L/A/effect initials) are removed from all card headers. Card color (now a small dot), collapse, lock, duplicate and delete are uniform 22px muted icon buttons that brighten on hover/focus; locked and collapsed states stay accent-highlighted. Functionality and labels unchanged.
- **Playground canvas + color alignment**: the appearance playground gains a Canvas section (Background Dots/Grid/None, Grid spacing preview slider) and a **Grid / dots** theme color; the workspace canvas, Settings theme editor and playground all use the same `grid` theme token (per-theme values tuned for contrast in Original/Midnight/Forest/Paper), with dot size/offset matching the workspace. Spacing is preview-only — workspace snap pitch remains the single 56px constant. Pattern Card and header-control colors now derive from theme tokens (no hardcoded dark boxes in Paper), and preview cards match the app (no letter badges, cleaned header controls).
- **Naming**: the FL Studio channel-rack-style step editor concept formerly called Pattern Rack is now **Step Sequencer** throughout these docs (not yet implemented). **Pattern Card** keeps its name: arrangement rows, entries beside each other playing simultaneously. The two are distinct features.

### 0.77.0 canvas grid scale and dot alignment candidate

Alex feedback (2026-12-16): the grid was imagined bigger, the dots were not visible, and dots should sit where the grid intersects. Pitch doubled 28px → **56px** (rack-module scale against ~530px cards; snap pitch and visual pitch are the same `canvasGridPitch`), dots enlarged 1px → **4px** and colored with the theme border color (`var(--design-border)`, was hardcoded near-invisible `#34302c`), grid lines 1.5px in the same color. Alignment: React Flow's dot pattern centers dots half a tile from the tile origin, so dots previously sat between intersections; `canvasDotOffset = -(pitch - dotSize) / 2` shifts them so dot centers land exactly on snap intersections (card top-left corners). Grid lines already crossed at intersections and take no offset. Screenshot-verified at 100% and zoomed with a card corner on a dot.

### 0.76.0 Pattern Card prototype candidate

Approved 2026-12-16 as the smallest playable slice of the Renoise-inspired arrangement concept below. Scope and limits versus the full concept:

- **Pattern** toolbar button adds a pattern card (`mode: "pattern"`, settings in `src/audio/patternCard.ts`, UI in `src/components/PatternCard.tsx`, playback in `App.tsx`). Entries are `{cardId, beats, repeats}` references; source cards stay in place. Add entries by dragging a card's audio onto the pattern card or via the **Add entry** selector (sound, instrument and drum-rack cards only). Entries show the card name, Beats (0.25–64) and Repeats (1–64) number fields, up/down reorder and remove; up to 64 entries.
- **Play** walks the expanded steps on a timer chain timed from the master BPM when each step starts (`beats * 60 / bpm` per repeat), loops the sequence, highlights the current entry, and **Stop** releases what it started. Timing is not sample-accurate and background-tab timer throttling can stretch steps; a BPM change applies from the next step. Editing entries stops playback. Undo/redo cover pattern edits; undoing a pattern change (or deleting the card, or opening another workspace) stops its playback.
- Triggering: a sample card plays its selected region/loop through the normal Play path and is stopped on advance/stop **only if the pattern started it** — a sample already playing independently (or for another pattern) is neither restarted nor stopped. A paused sample is resumed and then owned (stopping clears its pause point). A sound-card entry plays its selected region/loop segment through the normal Play path. Sequencer rows trigger the root note instead. A drum-rack entry plays its audible pads in order back-to-back (like Play all pads), cut off or left silent to fill the entry's beats; only voices the pattern started are released, so independently ringing trigger-mode pads are untouched, but a pad already looping on its own can be retriggered/stopped by the entry. Manually stopping/restarting a pattern-owned sample mid-entry makes ownership ambiguous until the next advance.
- Persistence is additive: project format `38` only when a pattern card is present; older projects load unchanged, and projects without pattern cards keep their older format. Entries reference card ids, which project open does not remap (only audio source ids are remapped), so references survive save/open. An entry whose card was deleted stays as **Missing card** and plays through its beats silently. A single-card preset export clears entries, since references cannot travel alone. Self- and pattern-to-pattern references are rejected on save/open (no nesting).
- Not in the prototype (still future concept): nested Pattern Cards, piano-roll/per-step editing inside an entry, waveform-region entries distinct from the card's current selection, scene recall, sync/quantized launch, and shared transport ownership between multiple pattern cards referencing the same sample (the first pattern to start it owns it; others leave it alone).

### 0.75.0 drum-rack sequence, pads-to-waveform and trim-silence candidate

- **Play all pads** on the rack card plays every populated, audible pad in slot order back-to-back like one line. Timing is each pad's own slice length adjusted by its pitch offset (no master-BPM quantization), so slices cut from a loop reconstruct that loop; muted pads and pads silenced by another pad's solo are skipped, empty slots are skipped rather than padded with silence. The playing pad is selected/highlighted (bank follows), Gate/Loop voices are released at each step, and the button becomes **Stop**.
- **Pads to waveform** renders the same sequence offline into one new waveform card (button beside Play all pads, or drag the button onto the canvas to place it). The render honors pad level, pitch, fades and mute/solo; pad ADSR envelopes are not baked in. The card keeps its clip list (up to the 64-clip limit) so clips can be reordered/removed and all normal waveform editing applies; creation is one Undo step.
- **Trim silence** joins the existing waveform edits (silence selection, keep selection, reverse, normalize, fades, gaps): on sampler/instrument cards it trims silent head/tail inside the selection at −60 dBFS with a 2 ms guard; on a rack it trims the selected pad. Undoable, no project schema change.

### 0.74.0 app themes vs my themes candidate

- Settings Theme Editor (open by default) separates **App themes** (built into the app, grouped first in the selector, cannot be deleted or overwritten — editing one becomes an unsaved custom copy) from **My themes** (saved by the user in this browser under the existing `soundthing-themes-v1` key, deletable and renamable). Built-ins now live in the `appThemes` registry in `src/themes.ts`: Original plus Midnight, Forest and Paper. Adding an app theme is one declarative `appTheme(id, name, {color overrides})` entry; omitted colors inherit Original.
- "Copy as app theme code" in the editor copies the current colors as a paste-ready registry entry, bridging a user-saved theme into a shipped app theme. This overlaps the portable-theme follow-up below only as a developer export; standalone theme JSON import/export and embedded project themes remain planned separately, not implemented here.
- No project schema change; tab sync and storage key unchanged.

**Approved portable theme follow-up (2026-12-15; planned):** Optional embedded color/gradient theme snapshot in project data, with a simple include-theme preference and choice on open to use it for that project or save it to the browser theme library. Continue to remember global themes and active appearance locally; do not silently overwrite them. Add standalone theme JSON import/export for optional backups and sharing, validate supported fields and handle name collisions explicitly. Keep old project compatibility, preserve embedded snapshots on round-trip, and never include unrelated themes or playground geometry. Project archive version/compatibility handling to be decided during implementation. See design and build-spec acceptance. No code or schema changes yet.

### Approved creative filters and routing usability backlog

**Approved interaction backlog (2026-12-14): Multi-card bypass.** Reuse the existing multi-selection (including box selection) to expose a group Bypass action for selected bypass-capable cards. Provide explicit Bypass selected and Enable selected actions (or an equivalent mixed-state control that bypasses all when any selected eligible card is enabled, and enables all when all are bypassed). Apply only to selected cards that already support bypass, including audio effects and modulation cards; skip ordinary sound cards without changing their mute, playback or selection state. Preserve routing, parameter values and mappings, and use the existing click-free bypass behavior during playback. Apply the group edit as one Undo/Redo step and persist each card's resulting bypass state normally. Verify mixed/all-enabled/all-bypassed selections, ineligible cards, unaffected unselected cards, live audio and modulation behavior, undo/redo and save/open. Planned, not implemented.

| Task | Scope / acceptance direction |
|---|---|
| Resonant comb filter | 0.68.0 implementation candidate; verify tuning/ring-down, listening, add optional key tracking and modulation. |
| Formant filter | 0.68.0 implementation candidate; verify vowel morphing and listening; modulation follow-up. |
| Freeform filter | Draw desired frequency-response curve; compare real-time DSP approaches; actual audio, reset, edit and presets. |
| Filter curve morphing | Modulate between two saved compatible curves with stable endpoints. |
| Discoverable patching | Highlight compatible destinations, explain rejected connections, contextual add/insert menu on wire or empty drop, visible input/output purpose and lightweight previews. Learn through use without prior modular synthesis knowledge. |
| Control-signal processors | Delay, filtering, smoothing, splitter and mixer for compatible control signals. Explicit signal identity, timing, safe bounds and fan-out. |
| Parallel audio and multi-driver modulation | Existing backlog expanded with visible independent connections and send levels; explicit combination and feedback rules; no silent replacement. |

See living design Section 7 for details. Prioritize the resonant comb and contextual patching after verification. These are approved future tasks, not implemented features.

**Pattern Card concept (2026-12-15; prototype implemented in 0.76.0, see above):** Renoise-inspired modular arrangement card containing an ordered, independently playable sequence of patterns, Step Sequencers and waveform/audio regions. Drag in references, reorder, repeat, set entry durations, advance and loop; keep source cards in place and optionally synchronize the card. Distinct from simultaneous-channel Step Sequencers and scene recall. Explore nested Pattern Cards only after shared event/transport ownership and cycle-safe references are established. See design Section 6 and build-spec follow-up. The 0.76.0 prototype covers ordered references, reorder, repeat, entry durations, advance and loop; nesting and the rest remain deferred.

### Additional confirmed performance features

**New approved backlog (2026-12-14; not implemented):**

- **Stable placement on insertion:** Adding/importing/duplicating cards leaves every existing card coordinate and viewport unchanged; locate free space for only the new card. Reconcile the current overlap resolver with this rule. Test dense layouts, grouped/locked cards, repeated imports, drop locations, undo/redo and explicit Arrange separately.
- **Multi-interface audio input:** Feasibility spike for simultaneous independent audio sources from multiple interfaces/devices and channels; verify permissions, routing, synchronization, latency, disconnects and resource cleanup on real hardware. Output routing scope not yet specified. See design Section 10.
- **Picture drag-and-drop to sound:** Explore image sonification and image-to-waveform generation; use managed audio and reversible edits. Compare spectrogram synthesis and pixel/wavetable approaches before choosing a default. See design Section 4.
- **Instrument-style cards:** Continue the later-stage VCV Rack / Reason-inspired front-panel direction using actual playground variants and shared theme/parameter controls. See design Section 3. Do not force a rack layout or rewrite the audio engine.


These are user-approved future requirements, not accepted implementations. See living design Sections 3, 6, 7 and 14.

| Item | Next work / acceptance direction |
|---|---|
| Retrospective MIDI/event recording | Bounded recent note/pad event history; capture without having pressed Record, choose a useful recent range and loop as editable events. Preserve velocity, duration and timing; keep independent from retrospective audio. |
| Independent channel lengths | Step Sequencer channels can loop over different beat counts at the same rack BPM; verify phase and wrap independently, including recording another channel while others run. |
| Shared event engine | Reuse recording/scheduling for instruments, Drum Racks and Step Sequencers; avoid three independent implementations. Verify held notes, event boundaries, release, overdub, velocity and non-destructive timing. |
| Scenes / musical combinations | Implemented in 0.177.0 as transport Scenes. Save playing card references, skip deleted cards and switch on the master bar. No parameter snapshots. Scheduling follows the existing JS transport with audio-clock checks, so heavy UI load can delay a switch. |
| Universal MIDI Learn | Extend existing loop transport MIDI mapping to all applicable performance controls using shared parameter metadata; clear mapping/removal, soft takeover, relative encoders, persistence and conflict handling. |
| Freeze / render to audio | One action creates an independent audio card from a pattern, instrument, rack or processed sound; preserve original editable material and avoid manual recorder routing. Decide render length, effect tails, dry/wet and shared routing behavior; verify no unrelated audio captured or playback interrupted. |
| Mute / Solo | 0.51.0 candidate adds mute and multi-solo to source cards, including instrument and drum rack outputs, preserving transport. Muted/unsoloed signals also stop feeding their effects and sidechains; existing tails continue. Individual pad/channel solo remains future work. |
| Automation card usability | USER-REPORTED DIFFICULT TO USE: user cannot readily tell how the current card works. 0.49.0 candidate adds direct graph editing, Step/Ramp rendering, mapped active playheads, parameter ranges and selectable 4/8/16/32-step resolution with archive format 24 for non-eight-step patterns. LFO previews show signed depth and cycle duration. User and CI verification pending. 0.50.0 adds direct drag mapping and worklet-reported live target feedback while preserving saved values. Modulating modulators remains separate. |
| Parameter-first automation | 0.44.0 candidate adds right-click / Shift+F10 menu for currently registered sound/effect knobs; creates a mapped LFO or Automation in a single undoable edit, initially bypassed, and can remove an existing mapping. Existing wire mapping remains. Browser regression pending. Base/effective-value display, navigation to controlling card, broader parameters, MIDI Learn/bookmarks and modulating modulators remain open. |
| Modulating modulators | Extend typed parameter registry and engine beyond current sound/filter/delay/reverb/ducker targets to meaningful LFO and Automation parameters (e.g. LFO Rate/Depth). Support chains of modulators; start with acyclic dependencies as proposed, reject cycles clearly, and investigate deliberately delayed feedback separately. Verify rate changes, phase, bounded values, scheduling, bypass, undo, deletion and save/open. See design Section 7. |
| Record knob movements | Capture mouse/MIDI control movements into editable looping automation; discuss live override, overdub, interpolation and interactions with LFOs. |
| Metronome and count-in | Optional helpers for live recording; preserve immediate free recording. |
| Velocity sensitivity | Preserve note velocity in event recording and playback; verify consistent response on applicable inputs and voices. |
| Note / step probability | Optional creative variation, 100% plays deterministically; discuss repeatable randomness and export. |
| Reusable presets | 0.62.0 saves and loads independent single-card presets with required assets, including custom Reverb impulses. Cross-card connections and MIDI assignments belong to projects. Reusable groups with internal routing remain planned. |
| Performance mode | 0.55.0 candidate adds reversible Perform toolbar toggle; hides detailed edit panels while leaving playing, transports, essential knobs and graph previews intact. Verify layout and live usability. |
| Panic / All Notes Off | 0.120.0: Panic stops Pattern runs, players/synced loops, held notes/pads (choke), metronome, and flushes delay/reverb/feedback tails; playing flags reset. (0.52.0 originally released notes only.) |

### Modular instrument construction and graph expansion

User approved these directions, with particular enthusiasm for building reusable custom instruments from connected cards. These remain future requirements, not implemented or accepted features. See living design Sections 2, 3, 7 and 10.

| Item | Next work / acceptance direction |
|---|---|
| Reusable custom instruments | Group samples, instruments, sequencers, effects and modulators into named reusable devices. Preserve internal layout and connections; collapsed front panel exposes selected controls/macros, expand to edit internals. Group/ungroup, save/load through Files, duplicate independent graph and settings while sharing audio assets. Prioritize this as a design exploration; define exposed ports, MIDI targeting and external dependencies before implementation. |
| Macro controls | Independent custom-named knobs mapped to multiple parameters with per-destination ranges and inverse direction; expose macros on device front panels, MIDI Learn, automate/modulate, bookmark and reset. Reuse typed parameter metadata. |
| Editable modulation connections | 0.55.0 candidate adds per-target 0–100% strength and inversion to mapping rows, persisted in format 28. Custom endpoints and wire-based editing remain open. Existing single-driver constraints remain. |
| Additional control sources | Explore Random, envelope follower, sample and hold, triggered envelope, XY pad, step modulation and smoothing. Reuse the existing Automation step capability and shared mapping engine; prioritize clear signals, defaults and bounded outputs. |
| Musical event wires | Primary Step Sequencer connection type; per-channel note/trigger outputs to existing cards, also useful for pad-to-envelope and other compatible links. Distinct from audio/sync/continuous modulation; preserve independent ordinary card duplication. Define note ownership, release/disconnect, fan-out, compatibility and cycle behavior. |
| Spatial organization | 0.57.0 candidate adds session-only per-card editor collapse and manual drag lock, hover highlighting of wire endpoints, and click-to-center modulation targets. Wire-type visibility exists. Named/colored collapsible groups and independent duplication of connected groups with remapped internal links remain open. Preserve playback and original relationships; define external link policy and nesting. |
| Real-time performance and diagnostics | Evaluate audio scheduling, input latency, active voices, audio memory and graph scaling. Optional diagnostic panel with measured or clearly labeled estimated metrics; stress-test uninterrupted playback, avoid misleading audio CPU readings and diagnostic overhead. |

### Further confirmed musical performance and sound design features

User-approved future work; these are not implemented or accepted features. See the living design Sections 3, 4, 7, 10 and 14.

| Item | Next work / acceptance direction |
|---|---|
| Background MIDI performance | 0.44.0 candidate removes visibility restriction for hardware MIDI note-on and separates keyboard-only focus/visibility release from hardware MIDI. Page hide, device changes and disarming retain full release behavior. Mock MIDI test exercises blur, hidden note-on/off and page hide. Test physical MIDI on minimized browser, background tab and another app; browser suspension limits remain. No support for closed/discarded page claimed. |
| Beat repeat / rolls / stutters | Momentary rhythmic repeat, reverse and gate effects on sounds/groups, with selectable divisions, MIDI mapping and return to normal playback phase after release. |
| Crossfader card | Assign independent sounds, racks or groups to A/B, adjust live blend while both continue playing. MIDI Learn and automation; evaluate gain law and signal routing. |
| Musical note effects | Arpeggiator, chord generator, scale quantizer, transpose, strum, note repeat and velocity processing through typed event connections. Preserve note release, timing and compatibility; make appropriate parameters automatable. |
| Granular sampling | Play and transform managed audio regions with grain position, size, density, spray, pitch and scan speed controls. Evaluate stable live performance, overlap and resource bounds. |
| Parallel routing | Multiple audio destinations, independent sends/returns, shared effects and parallel processing; retain simple single-output workflow. |
| Mixer and bus cards | Combine and control signals with clear routing, gain, clipping and latency behavior. |
| Preset morph | Interpolate supported parameters between saved compatible configurations; automate and MIDI-map morph amount, preserve endpoints. |
| Pitch-preserving stretch | User explicitly requests selectable Repitch versus Stretch/Pitch lock for Rate changes, including free playback without BPM metadata and synced loops. Independent pitch transposition in Stretch mode. Keep processing mode separate from sync choice. Evaluate material-appropriate algorithms, live timing, sound quality, CPU, latency and licensing using existing decision record; preserve settings and old projects. |
| Loop crossfade | 0.64.0 adds non-destructive seam blending on sample loops. Auto retains the legacy de-click, 0 ms bypasses seam processing, and 1–250 ms blends the two boundaries without shortening the loop. The blend is limited to half the selected duration on each side. |
| Stereo pan and width | 0.51.0 candidate adds sound-card stereo pan with unity center and a separate mute/solo gain stage. 0.63.0 adds stereo width; 0.65.0 adds Pan/Width modulation (candidate, tests pending). |
| Root-note detection | Detect likely sample pitch with manual root-note override and ambiguity feedback. |
| Scales and tuning | Optional per-instrument scale constraints, alternate scales and microtonal tuning; preserve independent musical objects. |
| MIDI output | Explicit external/virtual device and channel selection for patterns and note processors; scheduling, release/disconnect and feedback avoidance. |
| Project snapshots | Named workspace versions and independent creative branches; preserve graph, patterns and audio assets, distinguish from recovery, scenes, presets and undo. |

### 0.44.4 storage and endpoint follow-up

- User approved separating cleanup from project saving and moving it into Settings. New collapsible right panel reports project, additionally protected and unused encoded audio bytes. Cleanup leaves the saved project untouched and does not download a file; normal Save remains explicit. Protected workspace/history references, confirmation, playback/recording guards, exclusive cross-tab locking and transactional rollback are retained. Updated storage regression cases for the separate action and zero unused bytes after cleanup.
- 0.44.3 CI [#94](https://github.com/KRMRGold/soundThing/actions/runs/49086335097): 53 unit passed, typecheck/build passed, 124 browser passed, one failed. The instrument zoomed source-end selection expected 3.1370068027210882 s and received 3.133174603174603 s. Candidate normalizes near-end pan positions within half a source frame, handles Home/End explicitly, and allows a four-pixel source-edge snap; original exact endpoint regression remains unchanged. 
- Code commit `127afcd`, [CI #95](https://github.com/KRMRGold/soundThing/actions/runs/49087026256), pending at record time. UI and local acceptance remain open.

### 0.44.3 gap-edit view follow-up

- User reports gap insertion always goes to Full view. Candidate removes source-ID remount of sampler waveform (stable card key), retaining zoom/expansion and clamping view to current duration on source edits. Selection and loop boundaries are remapped around the inserted gap rather than reset to the whole clip: insert before shifts the range, inside or at edges extends it, after leaves it unchanged. Beat-origin adjustment remains in place. Added boundary unit test and updated browser regression to verify retained zoom, selection and full source duration.
- 0.44.2 CI [#91](https://github.com/KRMRGold/soundThing/actions/runs/49084929817): typecheck/build and all 52 unit tests passed; 124 browser passed, one failed (zoomed waveform exact-source-end selection). All earlier gap-rendering and stale grip failures passed. 0.44.3 code commit `30db02e`, [CI #93](https://github.com/KRMRGold/soundThing/actions/runs/49086272737), pending at record time. Exact source-end failure remains separately open.
- Rate processing requirements clarified in design section 9; no time-stretch implementation in this candidate.

### 0.44.2 audio-editing and knob follow-up

- User still finds Add a gap confusing and wants Keep selection alongside it. The candidate moves Keep selection into Silence, retaining undo and independent source editing. Gap UI states that audio is inserted rather than replaced and previews insertion time, duration and new length. Position choices retain their existing semantics.
- Gap generation and region rendering now use decoded source sample rate rather than always rendering at 48 kHz, to avoid a second resampling step that caused duration drift and nonzero boundary samples in CI. Region offsets are aligned to source frames. Verify actual silence, preserved neighboring audio, duration, crop, undo and reopen; no claim of listening acceptance.
- Fixed readout column widths in performance and trim knobs, including Level and Pad level, to prevent changing digits shifting controls. Added a knob-position regression. Check compact layouts in actual use.
- 0.44.1 CI [#89](https://github.com/KRMRGold/soundThing/actions/runs/49083989643): typecheck/build/52 unit pass; 119 browser pass, five fail. Rate gesture failure resolved; pad regression contained an obsolete grip reference (fixed in 0.44.2). Three gap-related cases and zoomed instrument endpoint remained failing. Candidate code `7762b5d`, [CI #91](https://github.com/KRMRGold/soundThing/actions/runs/49084929817), pending at record time.

### 0.44.1 follow-up from user testing

- User reports 0.44.0 generally works well enough and likes parameter-first right-click creation. Automation/LFO cards themselves remain insufficiently useful: control destinations and modulating modulators, discoverability and editing behavior remain backlog work. Do not interpret the menu improvement as acceptance of the automation system.
- User wants whole-pad dragging, not six-dot handles. Candidate `f38654e` makes populated pads draggable, keeps click/hold playback and keyboard triggering, releases gated pointer voices when native drag begins or pointer ends/cancels, and retains existing same-rack move/swap versus external copy behavior. Removed grip and associated spacing. Regression tests now drag pad buttons directly.
- Desktop cards widened from 360 to 380 px, with corresponding layout fallback and approximately unchanged minimum height. Header retains name/version only; removed S mark and playable-canvas text. Silence/MIDI Learn summaries share font size, line height and flex alignment. Exact visual alignment and whole-pad mouse behavior need normal-use confirmation.
- 0.44.0 runs [#87](https://github.com/KRMRGold/soundThing/actions/runs/49082720613) and [#88](https://github.com/KRMRGold/soundThing/actions/runs/49082870607): TypeScript/build pass, 52 unit pass, 119 browser pass and 5 fail. Three silence/gap/reversal assertions, one Rate gesture assertion (old horizontal slider test), one zoomed waveform endpoint assertion. Updated Rate test to vertical drag without reducing its behavioral threshold. Other failures remain open. Candidate [#89](https://github.com/KRMRGold/soundThing/actions/runs/49083989643) pending at record time.

### 0.44.0 browser implementation candidate

- Code commits: `7285d62` controls/MIDI/fixture work, `d11b875` resets, `c85f43c` drag targets, `aa14fd4` parameter context menu, `afd28c2` fixture-rate test correction and version. No archive format change. No local checkout or hardware verification.
- Baseline CI [#82](https://github.com/KRMRGold/soundThing/actions/runs/49081414496) (0.43.0): 51 unit pass; typecheck/build pass; 111 browser pass, 9 fail. Most failures showed one/two audio-sample duration differences or exact numeric/CSS serialization differences. Default test WAV fixtures now match the observed CI context rate of 44.1 kHz, with explicit 24 kHz fixture support retained in unit tests. Exact source-end tests compare the authored value attribute rather than the browser range input's decimal serialization.
- First candidate runs #83–86: typecheck passed, two fixture unit assertions failed because their assumed 24 kHz rate changed; subsequent commit made the rate explicit and added a default fixture frame-count test. Exact code candidate [CI #87](https://github.com/KRMRGold/soundThing/actions/runs/49082720613) typecheck/unit/build steps passed as inspected; full browser results not yet available at documentation time. See test record.
- Remaining scope: confirm browser suite and user acceptance, investigate any remaining failures without weakening behavioral assertions, validate physical MIDI and pointer feel, then continue with the other backlog items.

### Requirements reconciliation and verification follow-up

- Audit prior chat/design requests against the actual local/remote implementation, maintenance notes and tests; report implemented, partial, missing, changed, deferred and unverified items with evidence. Preserve the distinction between documented intentions and accepted functionality.
- Remote inspection at `b86d30b`: reverse is an audio edit although design calls for a non-destructive playback toggle; individual card audio is available for overdubbing but standalone single-card capture needs verification; one-shot overdubbing, WAV/MP3/FLAC export, custom reverb and hardware-style card refinement are documented requirements to reconcile with the newer local build. Date-based filenames need verification. Do not silently close these items.
- Correct documentation drift: README contains conflicting current-version statements; maintenance has stale sample-boundary editing descriptions and inconsistent archive compatibility statements. Reconcile against current source and history, rather than guessing.
- Latest inspected [Build run #66](https://github.com/KRMRGold/soundThing/actions/runs/48931952653) at `b86d30b`: TypeScript, production build and 43 unit tests passed; browser tests 98 passed, 8 failed. Investigate exact numeric/waveform assertions and timing failures before accepting the candidate; do not weaken assertions without behavioral evidence. Recheck the latest CI/local candidate before starting new implementation.
- Suggested order, subject to discussion: verification and documentation reconciliation; waveform and existing control fixes; pad and routing interactions; convolver refinements and bookmarks; Drum Rack event recording; retrospective capture and separate Step Sequencer design. No fixed release commitments.

## Open decisions and deferred UX questions

- **Live sample-boundary editing:** should playback continue while dragging start/end? If yes, should changes affect the current voice immediately, only the next trigger, or be selectable? Current behavior stops playback on boundary changes.
- **Large-file warnings:** confirm practical warning thresholds and user-facing behavior before implementation.
- **Browser support:** Chrome/Edge target and Firefox best-effort remain proposed, not confirmed.
- **Canvas gestures:** selection/move/pan are implemented and user-reported as pretty good; opening and playing gestures remain open.
- **Source retention/provenance:** future transformations should preserve source lineage and never silently mutate a shared source.
- **Audio architecture choices:** voice engine, time-stretch, transient detection, sidechain and desktop packaging each require the research/spikes described in the build spec.
- **Effects, connection types, automation, LFOs, original-tempo markers, recording and desktop capabilities:** use the build spec's milestone spikes and acceptance criteria rather than deciding them prematurely.

## Maintenance rules

- Keep this as the single current maintenance document; update it in place. Git history is the archive.
- Keep the design document focused on vision, principles and product decisions; keep the build spec focused on milestone plans and detailed acceptance criteria.
- Update the current state and code map when implementation changes. Distinguish designed, implemented, source-checked, runtime-tested, user-confirmed, accepted and deferred work.
- Preserve persisted field names and project compatibility. Any data-shape change needs an explicit migration/compatibility plan.
- Do one milestone at a time. Inspect the existing code before editing; do not implement a roadmap item merely because it appears in the build spec.
- Verify against the exact commit. Report PASS, FAIL, BLOCKED or NOT RUN honestly. User-run checks and automated checks are different evidence.
- Prefer the existing stack and dependencies. Justify new dependencies by a concrete need.
- Do not add backend services, analytics or network requirements; the project is browser-first and local.
- The user prefers direct commits to `main` for this solo project, one living document per purpose, and Git history for provenance. Avoid unnecessary versioned document copies or PR overhead.
