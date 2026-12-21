# SoundThing test record

## Candidate 0.221.0

- Canvas rendering follow-up in headless Brave with the development server and a 1440 × 1000 viewport. The benchmark now waits between zoom steps and reports zoom, card size in DOM elements and closed-menu descendants. With 100 distinct sources and 36 rendered cards at zoom 0.446, the full page went from 26,796 to 15,636 elements, one sample card from 723 to 413 descendants, closed menus from 218 to 8. The measured pan decoded five sources before and zero afterward. Pan p95 went from 42.4 to 24.3 ms. Timings varied across runs. The shared-source case rendered different numbers of cards across runs, so its timings are not directly comparable. This benchmark measures navigation without playback. TypeScript, production build, 266 unit tests and ten focused headless Brave checks passed, including the 20-card menu regression, panning, layout, first playback, MIDI, recording and note/audio routing.

- Architecture follow-up passed TypeScript, production build, 266 unit tests and eight focused Brave cases. Verified audible macro inversion and one-step undo, nested save/reopen, live device printing, appearance playground, automation, Recorder, live crossfade, effect overrides and the mixed session. The single headless development stress run averaged 46.4 FPS with a 202 ms worst frame and no silent readings in 232 samples. Results vary with host load and do not establish a speedup. The full browser suite and hardware inputs were not tested.

- The development 100-card benchmark now waits for imported card IDs instead of requiring a decoded buffer. With 100 distinct sources, open took 8.54 s and restore 3.33 s. At working zoom 36 cards rendered, with zero decoded sources initially and five after panning. Pan p95 was 48.5 ms. With one shared source open took 3.88 s and restore 3.68 s. These are idle canvas tests, not simultaneous playback.
- Performance follow-up passed TypeScript, production build, 261 unit tests and eight focused headless Brave scenarios covering device restore, mixed playback, overview, Recorder, offscreen playheads, crossfader, meters and linked-loop timing. Large bundle, ResizeObserver and React Flow warnings remain.
- Run `npm run build` then `node tests/productionPerformance.mjs` with PLAYWRIGHT_CHROMIUM_EXECUTABLE set as needed. This uses the production preview, a fresh browser profile, demo playback and two six-second windows at 1440 × 1000. Headless frame rates measure browser throughput and do not predict display refresh or audio continuity.

| Production view | Script ms before → two runs | Frame p95 ms before → two runs | Worst frame ms before → two runs |
| --- | --- | --- | --- |
| Fit | 1346 → 801, 771 | 14 → 9, 8 | 31 → 40, 46 |
| Detail | 1384 → 1067, 1064 | 17 → 13, 12 | 40 → 47, 63 |

- In the separate development mixed recording test, the same nested workload averaged 18.2 FPS after the changes, with 0 silent readings in 91 samples and one 429 ms frame. Average throughput rose and worst-frame time regressed in this run. Profile the stalls before assuming real-time reliability.

- Headless Brave passed both device scenarios, including grouping from inside an open device, printing a playing loop, clearing the canvas, reopening the portable project and checking the switch position, pad, display and two levels of child cards. Browser logs still include ResizeObserver and React Flow warnings.
- The mixed performance test now nests Dream Pluck in a customized parent alongside the demo effects, two recorders and a six-note synth chord. Save, fresh-context reopen, repeated deletion and undo/redo, and final playback passed. A five-second development-server run measured 10.9 FPS, a 281 ms worst frame and zero silent master readings in 55 samples. These samples cannot exclude short dropouts. The fixture changed, so results do not establish a speedup.
- Device unit tests cover panel normalization, ID remapping and portable format 77. Ordinary devices retain format 76.

## Candidate 0.207.2

- Follow-up in headless Brave caught an InvalidAccessError when removing Tape and Recorder. After fixing worklet teardown, three delete/undo/redo/undo cycles cleared all tracked mixer counts on deletion, restored the effect count on undo and played audio after recovery. This checks mixer ownership only, not heap retention.
- Set PROFILE_MIX=1 for Chromium profiling. The development server run averaged 8.3 FPS with a 372 ms worst frame and 0 silent readings in 42 samples. Including stop, script took 4.49 s, style recalculation 0.85 s and layout 0.024 s. Compare production rendering before changing the audio engine.
- Six more Brave checks passed covering zoom, overview playback, offscreen playheads, card history, overdub history and demo clearing. Headless Firefox 159 with autoplay allowed produced master signal and stopped with zero active voices. The shortened demo banner measured 52 px high without horizontal overflow.

- TypeScript, 214 unit tests and production build passed. Vite warns about chunk size. Eleven focused Brave checks passed, including Multiply, extraction, Recorder playback and erasure, pinning after capture, effect locks, synth, Resonator, playheads, first-take tempo, tape and timing links.
- The mixed test first exposed missing decoded Recorder tracks after reopening. A stronger archive check exposed missing playheads. After both fixes the mixed test passed with immediate Save after Stop, distinct recorded sources, a fresh browser context, restored deck samples, saved pins, overdub metadata and four active arp heads.
- Run `npx playwright test mixedPerformance.spec --workers=1` with the configured Chromium executable. The five-second headless Brave measurement used two decks, a six-note synth chord, the demo arrangement and effects. Earlier run averaged 9.0 FPS with a 340 ms worst frame and no silent master readings in 45 samples. Frame sampling cannot rule out short audio glitches. Profile rendering separately on real hardware. No browser matrix, physical inputs or full E2E run in this pass. Browser warnings included ResizeObserver and React Flow attribution.

## Candidate 0.197.0

- TypeScript, 173 unit tests and production build passed. Synthetic history tests cover ordering, stereo, rests, expiry and reset. The large bundle warning remains.
- Focused Brave tests passed for single copy, Ctrl+D, selection recovery by dragging, audible replay, group copy via ⧉ and undo. The first drag test needed Fit View to reach the new card. Browser logs included ResizeObserver and React Flow warnings.
- Still to verify under load: 60 seconds of continuous input, Preview, project round trip for a recovered take, mixed patch remapping and Firefox.

## Candidate 0.196.0

- TypeScript, the production build and 172 unit tests passed. Format 61 coverage includes a 72-beat repeated step and a saved scene loop.
- All 27 focused Brave cases in patternCard, scenes and overdub passed across runs. The first pass had three failures. The scene rename/advance check passed on retry. Repeat counts were capped by the old total limit. After a page reload interrupted the mute test, a separate run revealed a finished one-shot could remain held across a lane wrap. Five focused playback checks passed after the fix, including seamless continuation and live stop/rejoin.
- Verified the open Record menu by hit-testing with Scenes expanded. Measured audio for named overdub input isolation. Checked the production demo layout in Brave. Vite still reports a large bundle and browser logs include ResizeObserver and React Flow warnings. No full browser matrix or physical input tests in this pass.

## Candidate 0.195.0

- Six focused Brave checks passed. The crossfader test measures output while the pointer is still held in both views, checks one-step undo, and exercises overview Mute and Bypass. The zoom tests cover playback continuity, fit and the 38–42% band.
- The prior Brave build also passed a held-pointer check, so the original delay was not reproduced locally. The new code skips the full routing update during a drag. A headless Firefox test measured bass RMS around 0.037 at center, below 0.00001 at B and 0.053 at A before release.
- Browser logs included ResizeObserver and React Flow warnings. Full browser suite and loaded-session latency benchmarking were not run.


## Candidate 0.193.0

- Firefox 159 headless smoke test passed for demo loading, Play all, scene capture, Stop all, recall and zooming into the running Chain. [Native arrows crowded the Chain inputs](firefox193.png). Audio quality and timing were not tested.

- TypeScript, 170 unit tests and the production build passed. The bundle size warning remains.
- Ran the Chain and Scenes suites together in Brave. All 18 checks passed. The checks include actual audio through two nested Chains and a Sequencer, shared child release, cycle prevention, scene capture without child duplication, MIDI launch, queued cancellation, automatic advance, keyboard pad reordering and dragging steps across lanes.
- Updated the drag test to target the right side of horizontal steps and save its screenshot in Playwright output. The scene keyboard test now focuses the pad button.
- The full browser suite, physical MIDI controllers and a long performance session were outside this pass. Browser logs included ResizeObserver and React Flow warnings.


## Candidate 0.192.0

- Local TypeScript check, 169 unit tests and production build. The project test round-trips format 59 with scene options, crossfader membership, a one-frame region, Stretch and a numeric fade.
- Focused Brave runs covered scene queue/cancel, simulated MIDI launch, group membership and measured crossfader silence/recovery, resampled WAV playback, trim endpoints, running fade edits and undo, rack flags and non-active slice fades.
- The first scene MIDI run hit the demo banner. Opening Scenes now hides it. An inactive rack strip measured just under 18 screen pixels at fit zoom, so that target was enlarged.
- A repeated run exposed an intermittent pitch measurement timeout and a drag before layout settled. The pitch taps now share one control source. The gesture test waits for the handle to settle. Three runs each of the continuous drag/one-frame/Stretch test and Pitch test passed afterward.
- No full browser matrix, hardware MIDI or subjective listening pass. Vite still warns about bundle size. Some browser runs logged ResizeObserver and React Flow attribution warnings.


## Candidate 0.188.0 — CI #344-#346 fix (exact-port drop, stale e2e)

Hosted CI #344 (0.185.0), #345 (0.186.0), #346 (0.187.0) all failed in e2e. Three deterministic failures reproduced locally on 4c9a79e: sequencer sensitivity-row (stale `.sensitivity-control output` after the Sensitivity knob), drumRack fade-strip height 19.8px < 20 (26px strip scaled by smaller fit zoom after rack grew), routing Ducker (real 0.186 bug: audio wire dropped exactly on the control port fell through to body-drop and connected to audio-in, ducking the trigger -18 -> -31 dB). simpleStuff footer-shift was flaky (passes locally; perf indicator transiently wraps the footer under CI load, toast is fixed). Fix: exact-port drops no longer body-drop/highlight, stale assertions updated, footer assertion polls. After: typecheck pass; the four named tests plus both wire body-drop tests pass locally. Full e2e not run locally; hosted CI is that proof.

## Candidate 0.180.0 — CI #335 fix (wide-card placement, demo fit)

Local worktree based on `4a604a9`. The six #335 failures reproduced locally on current main (40 passed / 6 failed across the six files). Root cause: 0.177 wide sound cards (614px) with placement math still assuming 530px, plus demo columns widened to 672px pushing the demo fit zoom to 0.376 (overview tiles) at 1440x1000. After the fix: typecheck, 166 unit tests, production build, the six named e2e tests, and overview/scenes/arrangeLayout/recentFiles/fixBundle/bundle0146 (23 tests) pass locally. Full e2e suite not run locally; hosted CI is that proof.

## Candidate 0.177.0 — scenes, Sound layout and loop recording

Local Windows checkout based on `6f157d0`. TypeScript, 166 unit tests and the Vite build passed. Vite warned that the main bundle exceeded 500 kB. Production Brave smoke at 1366 × 768 showed the Scenes panel and a 614 × 728 demo bass card with no horizontal overflow. Older projects with closely spaced cards can retain the narrower layout.

Fourteen distinct focused Playwright cases passed in Brave across runs. The combined run passed 13 of 14. The cancellation test missed its bar under load. The test now reads the app's own master clock to time the click, waits four beats after cancellation and checks that the next recall does not stop a loop before the bar. All three scene-file tests then passed twice serially. The earlier merged layout check now waits for initial viewport movement before comparing coordinates.

- Captured and saved a scene, read its references back from the downloaded project and verified it survived reload. Checked cancellation, continued playback, audio output, and simultaneous Pattern and Sequencer recall with a driven rack.
- Verified stopped-loop Rec, cancellation, source isolation, stacked passes, undo/redo, repitched overdub reopen and silent input handling.
- Verified merged playback, simulated MIDI, old projects, waveform Select all, overview playback, Arm and Fit View. Development browser logs included ResizeObserver notifications and React Flow's attribution warning.

No full browser suite, physical MIDI or microphone, long live session, hosted CI or sample-level scene timing measurement. The scene scheduler follows the master bar with main-thread timers and may start late under load. No new loading benchmark was run.


## Candidate 0.150.0 — playable overview and feedback checks

Local Windows checkout based on `5b01aca`, 2026-12-18. TypeScript, 144 Vitest tests and the production Vite build passed. Vite warned about the 1.12 MB minified main chunk. Twelve focused Playwright checks passed in headless Brave. The dev server also logged ResizeObserver notifications and a React Flow attribution warning.

- Both sequencer tests previously timed out clicking Create drum rack. They now pass with ordinary clicks, including groove playback, live pads, mute, restore, drag painting and pad controls. A new 1366 × 768 regression checks that the entire action fits on the first drop.
- The demo overview test checks audible Pattern output via the master analyser, zoom to the Pattern, Stop, return to Fit View and unchanged node geometry. Also passed demo clear/reload, waveform zoom, offscreen playhead recovery and simultaneous playheads.
- Passed live LFO level, multi-target/self-modulation, delay self-feedback decay and the two-filter feedback chain with bypass, undo and save/reopen. Earlier runs found a peak near 18 Hz and a 61 px filter move on restore. The feedback high-pass now uses a non-resonant response. Duplicate measurements no longer trigger layout changes. No confirmation bypass was added.

### Waveform stress run

Ran `node tests/bench/waveforms.mjs --quick` with PLAYWRIGHT_CHROMIUM_EXECUTABLE pointing at Brave. One pass per case at 1440 × 1000. The default three-pass run stalled on an earlier build and was stopped. Build or test work overlapped parts of the quick run. These are observations, not a controlled comparison.

| Loops | Sources | Open / restore (ms) | Decoded MiB | Playing p95 frame (ms) | Monitored mix (ms) | Longest quiet block (ms) |
| --- | --- | --- | --- | --- | --- | --- |
| 50 | 50 | 5950 / 6023 | 54.93 | 12.2 | 4168 | 0 |
| 50 | 1 | 2428 / 3693 | 1.10 | 12.3 | 2101 | 0 |
| 20 | 20 | 2219 / 2637 | 21.97 | 6.2 | 1389 | 0 |
| 20 | 1 | 1843 / 4950 | 1.10 | 12.2 | 1971 | 0 |

The 50-source case routes all loops through a self-connected delay with a master send and maps one LFO to all 50 pans. A scrolling destination list keeps Fit View usable. The benchmark pans and zooms, checks active voice counts and measures the master signal in an AudioWorklet. It cannot detect every individual voice dropout, device underrun or audible artifact. Full browser suite, hosted CI, extended live sessions, physical MIDI, microphone and listening checks remain unverified.

## Candidate 0.72.0 — themes and shared controls

0.71.0 [CI 49468383724](https://github.com/KRMRGold/SoundThing/actions/runs/49468383724) passed typecheck/unit/build but failed four browser cases (166 passed). New candidate code/test commit `2a5dc82` [CI 49475775629](https://github.com/KRMRGold/SoundThing/actions/runs/49475775629) passed typecheck/unit/build; browser suite running at inspection. Added tests for local theme persistence, creation in both surfaces, theme switching, individual reset, waveform background, knob gradient and trim/fade bookmark recall; corrected prior live filter locator. Final guard/version changes after this commit require exact CI. No local tests or manual visual review performed. Previous canvas and sampler browser regressions remain unverified.

Browser-test repair (2026-12-15, local checkout at `f32da49`): full suite 168 passed / 5 failed. The two canvas failures were deterministic — the fixture still spaced restored cards for the pre-0.71 ~420px width, so 530px cards overlapped (delete button covered; overlap resolver moved a card during transport interactions). Fixture respaced for 530px cards and clear of edge-snapping distance; canvas spec then passed 12/12. Playground separation, silent overdub and Link Sync passed individually and only timed out under full-suite load; the two long workflows now set 60s timeouts (existing suite precedent) and the silent-overdub message wait widened 6s → 10s for boundary wait plus a full 2s pass. Rerun of the full suite: 171 passed / 2 failed, both new timing/measurement flakes that passed individually (MIDI Learn message sent before the waiting state was confirmed; stereo Width mono RMS compared over a phase-sensitive 1024-sample window). The test now waits for the MIDI waiting prompt, and Width measurement uses an 8192-sample window; both cases then passed 3/3 repeats. Typecheck, 73 unit tests and production build passed. Exact CI for the repair commit and listening/visual acceptance remain pending; 0.72.0 is not accepted yet.

## Candidate 0.71.0 — adopted card appearance

Prior 0.70.0 code/test commit `a9ecbf9` passed [CI 49463039538](https://github.com/KRMRGold/SoundThing/actions/runs/49463039538). Candidate `5ed53bd` adds a browser test comparing live card geometry, rotary sizes, effect columns and playground reset values; retains earlier preview regression coverage. Local typecheck, unit, build and browser execution NOT RUN in this GitHub-only session. Exact CI, visual review at different zoom/viewport sizes, and preservation of saved positions during actual reopen remain pending. No project archive schema or audio engine changes.

## Candidate 0.70.0 — expanded appearance playground

Prior 0.69.0 exact code commit `c3f0f32` [CI 49249367221](https://github.com/KRMRGold/SoundThing/actions/runs/49249367221) completed successfully. Added two Playwright tests covering waveform pixel repaint, fade/slider/wire/selection styles, filter graph geometry, persistence/export/reset and unchanged existing preview coordinates on insertion. Code/test commit `a9ecbf9` [CI 49463039538](https://github.com/KRMRGold/SoundThing/actions/runs/49463039538) in progress at inspection. Local TypeScript, unit, production build and browser checks NOT RUN; exact CI and manual visual review pending. Production canvas insertion and audio architecture backlog remain unchanged.

## Candidate 0.69.0 — appearance playground

Added a dedicated Playwright regression for the small toolbar link, separate appearance page, actual card sizing, theme colors, setting persistence and reset. No new candidate tests executed locally. Verify isolated project behavior, card rendering and layout across viewport sizes in CI/manual use. Prior 0.67.0 exact candidate CI completed successfully; 0.68.0 verification was still running at inspection.

## Candidate 0.68.0 — resonant comb and formant

Added creative-filter settings validation, archive format 37 regression, vowel interpolation checks, a live routed mode-switch regression, and offline fractional-delay impulse-response checks for 440 Hz comb spacing, positive/negative polarity, feed-forward versus feedback, finite bounded output and decay. No new candidate tests executed locally. Exact CI, response preview/actual behavior comparisons and listening acceptance pending. 0.67.0 latest CI passed typecheck, unit tests and production build at inspection; browser verification was still running. Filter/LFO-only commit `7494944` passed 162/163 browser tests; the pre-repair count-in regression remained.

## Candidate 0.67.0 — extended filters, random LFOs and click settings

0.66.0 full commit `e4a02bd` [CI 49245978785](https://github.com/KRMRGold/soundThing/actions/runs/49245978785): typecheck, unit tests and production build passed; 160/161 browser tests passed. Count-in test timed out locating the blank-card loop length control after changing the toggle. Pad-only commit `5e4ce49` passed CI 49245615122. Candidate 0.67.0 stabilizes the capture callback to avoid workspace reload when toggling count-in. Adds archive compatibility, random waveform bounds/continuity, live modulation, filter control and count-in timing/settings tests. New candidate not yet verified at record time. Actual frequency response, audible random modulation, click volume and physical UI behavior require browser/listening acceptance.

## Performance candidate 0.66.0

Added unit checks for count-in timing, per-pad mix semantics and archive format 35; Playwright cases for selected-pad mute/solo and loop count-in/metronome. Prior 0.65.2 CI completed successfully (run 49244195672). New candidate is unverified at record time; audible click, capture exclusion, held-voice behavior and full CI still require verification.

## Repair candidate 0.65.2

0.65.1 exact commit `c4d3d9e`, [CI 49242355187](https://github.com/KRMRGold/soundThing/actions/runs/49242355187): typecheck, unit tests and build passed; 157 of 159 browser tests passed. The prior two slice-marker cases, Files export case and shared sampler region case passed. Remaining failures: pad trim end pointer gesture (2s instead of 1.4s) and stereo modulation test locator resolving no element. The 0.65.2 candidate separates the end-handle hit region from the middle fade lane and asserts pointer targeting, corrects the article-scoped inner Playwright locators, and preserves value assertions. Runtime verification of the new candidate, including live stereo modulation, remains pending; no local checkout or browser run available in this session.

## Repair candidate 0.65.1

0.65.0 exact commit `39652d2`, [CI 49240931894](https://github.com/KRMRGold/soundThing/actions/runs/49240931894): typecheck, production build and 65 unit tests passed; 154 browser tests passed, 5 failed (two slice marker drags, Files save status selector matched the new preview output, stereo modulation live Pan timeout, shared sampler region independence). Prior scrollbar commit [CI 49239358854](https://github.com/KRMRGold/soundThing/actions/runs/49239358854) had the same three waveform failures. Repair candidate separates overlapping slice/fade controls, replaces preview readout's implicit status role, groups equal worklet factors and tolerates missing output channels, records audio-worklet failure diagnostics, and strengthens the Pan/Width and shared-region regressions. Root cause of stereo modulation timeout and sampler-region failure remains provisional/unresolved. New candidate checks not yet run at record time; full CI and listening acceptance pending.

## Preview volume and stereo modulation candidate 0.65.0

Added unit archive compatibility and Playwright UI regressions for Files preview volume and Pan/Width modulation. The sound-card wire now offers a parameter choice; updated the Level regression to select Level. No new tests executed locally in the GitHub-only session. CI and audible stereo/preview acceptance remain unverified.

## Distortion, Compressor and loop crossfade 0.64.0

TypeScript, the production build and 64 unit checks passed on Windows. Ten focused Chrome cases and four focused Brave cases passed after targeted reruns. These checked distortion harmonics and wet/dry, compressor gain reduction and manual makeup, project reopen, and loop crossfade for a short, reversed stereo selection. The sync test measured two loops over eight bars with crossfade enabled. A separate production Brave smoke check reopened a Distortion preset and added a Compressor.

The compressor compensates for the browser node's built-in makeup gain. The loop test covers a setting changed while playback is starting. The sync check measures pulse peaks because the blend can expose part of an attack before the wrap. The Brave PCM checks account for small audio-readback perturbations with default browser protections. [Web Audio compressor specification](https://www.w3.org/TR/webaudio-1.1/#DynamicsCompressorNode), [Brave audio readback protections](https://brave.com/privacy-updates/4-fingerprinting-defenses-2.0/).

## Stereo width, pad bookmarks and wire tooltips 0.63.0

On Windows, the 0.62.0 baseline passed eight of ten focused Chrome checks. The sampler missed 880 Hz at +12 semitones, and the Beat Offset pointer check timed out. In the 0.63.0 regression run, 20 Chrome checks passed and the same timing check initially failed. The trace showed the second card extended below the viewport after the overdub controls opened. The test now fits both playing cards before dragging. It passed twice in parallel with its original timing and gesture assertions.

0.63.0 uses two overlapping delay taps for sampler pitch. Chrome verified 440 Hz at reset, 880 Hz at +12, and 220 Hz at −12 with Rate still at 1×. The width check measured the stereo channels at 100%, 0%, and 200%, checked unity for mono, and reopened the saved width. A pad test moved bookmarked sounds between slots and verified recall and removal after reopening. The modulation test checked the tooltip and its list of mapped parameters. TypeScript, the production build and 64 unit tests passed.

Installed Brave with default settings exercised the production build. It opened and browsed a real folder, imported a sample, downloaded the selected waveform as a WAV, and downloaded and reopened an editable card preset with its Width setting intact.

## Folder navigation, WAV exports and card presets 0.62.0

TypeScript, the production build, 64 unit checks, eight focused Chrome checks and three focused Brave checks passed on Windows. The folder tests exercised Up inside the folder and at its root, on-demand write permission, filename collisions, the exported WAV duration and fades, and independent preset reloads for a sample and a Reverb card with a custom impulse. The write test used real browser storage with a simulated native picker and permission response.

In the production build, installed Brave with default settings opened a real folder from the chooser and from a folder drop. It imported a sample by dragging from Files, downloaded a WAV dragged back to Files, and let the user choose the parent from Up. The operating system's direct folder write permission prompt was outside these checks.

## Brave folder browser 0.61.1

Verified the production folder chooser and folder drop in installed Brave with default settings, where the direct directory picker was unavailable. Browser automation selected and dropped a real test directory, opened subfolders, and dragged a WAV from Files onto the canvas. Three targeted Brave checks and five Chrome checks also passed, including audition, no exports from Files, and playback after the source file moved. TypeScript, the production build and 64 unit checks passed locally.

## Read-only Files and compact toolbar 0.59.0

Files requests read access, lists folders and samples, and accepts no exports. Chrome verified the access mode, navigation, filtering, import by drag and keyboard, the folder input fallback, and a waveform drop with no folder write or download.

The toolbar groups effects and modulators in one menu. Settings holds Open, Save, Save As and Restore, and a successful open or restore closes the panel to give the workspace its full width. Verified title alignment, card creation and project open/save in the production build at 1440 px and 390 px.

TypeScript, the production build and 63 unit checks passed on Windows. The first full Chrome run passed 147 of 149 checks. A folder test selector also matched a hidden browser entry, and the overdub test still tried the old toolbar Save button through a helper. Both checks passed on rerun after updating their selectors. Native folder permission prompts and physical devices were outside these checks.

## Sample folders and WAV export 0.58.0

TypeScript, the production build, 63 unit checks and 22 focused Chrome checks passed on Windows. Browser coverage includes folder navigation, filtering, drag import, filename collisions, clip and pad export, ongoing playback, and the read-only folder chooser with WAV download. The clip test verified the exported 400 ms duration, center tone, and linear fade in the saved audio. Project saving, portable reopen, deduplication, storage cleanup, routing, and live trimming also passed.

Checked the built Files panel at 1440 px and 390 px. Closing it returns the full canvas width and restores focus to Files. The directory picker in the writable path was simulated with real browser storage handles. The read-only test used actual files chosen through the folder input. The OS directory permission prompt remains unverified.

## Local verification and repairs 0.57.1

Reviewed the local 0.57.0 baseline at `1821267` on Windows. TypeScript, the production build and 63 unit checks passed. The full Chrome run passed 134 of 147 checks. The 13 failures traced to sample card height, the new compact card wrapper and test setup, stale tempo selectors, a wrongly scoped modulation selector, and an LFO test that could measure before playback started.

The repair puts the mixer on the sample performance row and the compact state on the card itself. Pointer checks exposed an additional issue in 0.57.0. React Flow skipped hover on inactive wires, so the wire hit area now accepts pointer events. The wire endpoints highlight without turning the wire into a selectable item.

TypeScript, the production build and 63 unit checks passed on 0.57.1. The focused Chrome run passed 14 of 16 checks. The two remaining checks passed after correcting the live readout and effective tempo selectors. Every failed check from the original run passed in a targeted rerun. A separate production Chrome check passed collapse during playback, drag lock, BPM half/double, wire hover, navigation to a modulation target, fullscreen and fade curve save/reopen in a fresh browser context. The microphone and MIDI tests use simulated inputs. Hosted CI and physical devices were outside local verification.

## Canvas polish candidate 0.57.0

Adds session-only individual card collapse and manual dragging locks (automatic layout may still reposition cards), connected endpoint highlighting, jump to modulation destination, source BPM half/double correction, and browser fullscreen. No archive format changes. Added a browser state regression for independent collapse and lock. Exact pointer, fullscreen and live-use behavior remain unverified; prior browser verification and new CI pending. Existing feedback/proportion regressions not declared resolved. No local checkout.


## UI polish candidate 0.56.2

Settings close button reuses the standard icon-button/delete-card styling. Capitalized the visible SoundThing brand and browser title; corrected the stale header version (0.47.0). Package identifiers and project extensions unchanged. Added a browser regression for branding and the close button. Prior 0.56.1 typecheck, unit suite and build passed; browser checks still running when prepared. New CI pending.


## Candidate 0.56.1 verification repair

0.54.0 CI (49113371852) passed typecheck/build/60 unit tests and 142 browser tests; two browser failures remain: card height/width 1.20263 versus maximum 1.2, and live modulation feedback timeout. 0.55.0 CI (49113867970) stopped on a missing closing JSX brace in TempoControls. Corrected this syntax error in 0.56.1. The fade curve and performance additions remain unverified in a running browser. No local checkout.


## Waveform fade curves candidate 0.56.0 (2026-12-13)

Adds smooth (legacy cosine), linear, slow and fast curves to existing waveform fade handles. Shift-click, right-click or focused C cycles the shape; dragging still changes length. Shared playback taper and custom impulse processing use the same gain function as the waveform envelope. Added gain-function and archive version 29 tests. Sample, synced sample, instrument and pad playback paths updated. No runtime/browser checks locally; hosted CI pending. Full audio transfer and visual acceptance remain open.


## Mapping and performance candidate 0.55.0 (2026-12-13)

Adds per-destination strength and inversion (worklet processing, archive format 28, legacy defaults unchanged), compact tempo summary and master-BPM assignment, and reversible visual Performance view. Added archive and browser state regressions. 0.54.0 browser verification was still running during preparation; existing card-proportion and live-feedback failures remain open. No local runtime verification. Fade curve editing remains separate.


## Knob bookmarks candidate 0.54.0 (2026-12-13)

Adds per-card bookmarks to stable card-wide controls, including mapped parameters, Rate, Pan, Depth, Dry and Decay. Bookmarks save base values (not transient modulation), persist in format 27, survive reset and are copied with settings. Added archive and browser regressions. No local runtime checks; CI and hands-on verification pending. Slot-specific pad and region controls remain outside this implementation.


## Independent reverb candidate 0.53.0 (2026-12-13)

Separate Dry and Wet controls preserve legacy linked Mix until either control is edited. Legacy mapped Mix remains complementary until independent gains are enabled. Added archive format 26 round-trip/rejection coverage and updated convolution browser checks to set dry and wet explicitly. Runtime and CI pending; no local checkout used.


## Quick performance controls candidate 0.52.0 (2026-12-13)

0.51.0 typecheck, unit tests and production build passed; browser checks were still running. Added wire visibility (visual only), duplicate sound card with settings, and Panic. Added duplicate regression. Hands-on verification and candidate CI pending. No local checkout used.


## Card usability candidate 0.51.0 (2026-12-13)

0.50.0 hosted CI [run 49111510480](https://github.com/KRMRGold/soundThing/actions/runs/49111510480): typecheck/build/57 unit tests passed; 139 browser passed and 2 failed. The graph cursor was moving but the zero-width SVG line failed Playwright visibility; changed to a filled rect. The new live-cutoff test did not route the signal through the target; now it exercises an active filter. The feedback failure still requires exact CI verification.

Added card naming/color, source-card mute/solo and pan (preserves transport and pre-mix capture taps), target-end drag to disconnect wires, and format 25 for nondefault mix/color. Existing default projects retain their earliest compatible format. Added archive and sound-card UI/mixer regressions; physical wire dragging, stereo output and normal-use checks remain unverified. New CI pending; no local checkout.


## Direct modulation mapping candidate 0.50.0 (2026-12-13)

0.48.1 [CI](https://github.com/KRMRGold/soundThing/actions/runs/49105101517) completed successfully. 0.49.0 [CI](https://github.com/KRMRGold/soundThing/actions/runs/49105385658) failed typecheck on an unused callback argument in ModulationCard; the later steps were skipped. Candidate 0.50.0 fixes that argument, adds direct pointer drag from Map to onto compatible controls (or a card with one free parameter), and reports smoothed modulation values from the audio worklet at 30 Hz. The readout and secondary indicator follow these values without changing the saved setting. Added a browser test for exact knob targeting, bypass and removal. No local checkout/runtime verification; new CI pending. Modulating modulators and precise per-target graph scaling remain open.

## Graphical modulation candidate 0.49.0 (2026-12-13)

Graph editor and preview use the existing audio-worklet modulation engine and the shared audio clock. Pattern edits commit once per pointer gesture; resolution changes resample the existing cyclic curve. Existing eight-step archives retain format 22 (or 23 with held pads); non-eight-step patterns require format 24. Added archive/resize and graphical editor regression tests. Previous 0.48.1 verification was still running at preparation time; no passing result is claimed. No local checkout or browser execution available. New CI and hands-on verification pending. Modulating modulators remains deferred to a separate graph-engine candidate.

## Verification repair candidate 0.48.1 (2026-12-13)

0.48.0 hosted CI [run 49103764042](https://github.com/KRMRGold/soundThing/actions/runs/49103764042): typecheck, build and 56 unit checks passed; 137 browser checks passed and two failed. The sampler test still expected separate stereo lanes after the requested visual change. The Ducker test measured a 0.776 dB difference in the key tone against a 0.5 dB tolerance. Candidate 0.48.1 checks the combined center-axis envelope with separate left/right-only input segments and uses a windowed exact-frequency measurement plus settled baseline for Ducker. The original dB tolerance and attenuation requirements remain unchanged. No Ducker production code change; a runtime cause has not been ruled out. New CI pending.

## Waveform and rack usability candidate 0.48.0 (2026-12-13)

Candidate changes: combined stereo peak display, fixed-rate drum playback cursor, stable repeated-pad audition viewport, exact slice start lines, visible pad sound controls, and clearer rack level naming. Added focused waveform and browser regression checks and adapted old tests to the open-by-default controls. Remote GitHub source inspected; local checkout and test execution not verified at commit time. The existing push CI runs typecheck, unit tests, production build and Playwright. Acceptance remains pending.

## Waveform editing, pad loops and deletion candidate 0.47.0 (2026-12-13)

The production build and 55 unit checks passed. The first Windows Chrome run passed 82 of 86 checks across audio sources, canvas, sampler, rack, instrument and routing. A focused rerun passed all 11 checks including all four earlier failures. Precise fade knobs now retain the previous Page Up and Page Down interval. Older tests were updated for +6 dB maximum Level, separate Settings cleanup and fitting an expanded rack into view before clicking Slice.

- Dragged both waveform fades while playing and verified knob values, reset and Undo. Checked the draft slice position against its fade guide. After committing a trim and undoing it, the scheduled audio lasted about 1.2 s and 2 s respectively. In both hits the peak was below 0.01 near 25 ms and above 0.2 near 600 ms.
- Switched between slices and loaded pad audio at a one-second visible span, manually panned and returned to Full. Checked a held pad past the end of a 150 ms slice with mouse, computer keys and simulated MIDI, including per-pad overrides and release. Dragging the held pad to the canvas released the voice and kept the slice range and fade on the copy. Dragging onto Reverb assigned the impulse without a picker.
- Verified Delete and Backspace on a box selection, focused input protection, one-step Undo and Redo. Removing two filters sent a playing loop to Master. Undo restored both wires and the filtered output.
- Saved and reopened a format 23 project in a new Chrome context using the production build. Both fades, the rack loop and a Gate override survived. Unit tests cover all three pad storage forms, the rack default and rejection of held loops in older formats.

The waveform benchmark used headless Chrome 158.0.8127.108 at 1440 × 1000 with three idle and three playing runs per scenario. Frame times are the median of the three runs’ 95th percentiles while panning and zooming. The audio monitor ran inside Chrome. All loops stayed active. Physical audio output and MIDI hardware remain unverified.

| Cards | Stereo sources | Idle p95 (ms) | Playing p95 (ms) | Longest silent block sequence (ms) |
|---:|---:|---:|---:|---:|
| 20 | 1 | 12.1 | 12.2 | 0 |
| 20 | 20 | 6.2 | 12.2 | 0 |
| 50 | 1 | 18.2 | 30.3 | 0 |
| 50 | 50 | 24.2 | 42.5 | 0 |

Giving the browser a transform hint for moving playheads reduced playing p95 from 24.3 and 18.3 ms at 20 cards and from 48.5 and 48.4 ms at 50 cards, in the source order above. The 50-distinct-source case still showed uneven motion. Idle results varied between runs. These measurements are specific to this machine and workload.

## Save project as in download mode 0.46.1

Reproduced the hidden Project section in 0.46.0 with the native picker disabled. The new Chrome regression passed in 0.46.1, covering an editable filename, a single .soundthing extension, cancellation, keyboard shortcuts, and name reuse after reload. The direct-write regression also passed with browser file handles and a simulated picker.

The production build, 54 unit tests and 20 focused browser tests passed. At 1440 px with an unavailable picker and 390 px with a simulated blocked picker, the built app downloaded a named archive containing the imported audio. The OS file dialog was simulated.

## Save to the current project and settings candidate 0.46.0

54 unit tests and 49 focused Chrome browser tests passed. Repeat Save updated the chosen archive after reload. The tests verified Save As, canceled Save As, denied write access, opening an existing file, and restoring the previous workspace with its own save location. The browser tests replaced the OS dialogs and used real browser file handles and ZIP archives. The file-input and download fallback also passed, including opening a legacy archive.

The browser tests verified that global MIDI controls are in Settings and MIDI Learn still works on cards. Silence selection and Keep selection worked directly on the card. Gap insertion, undo, and the visible Silence pad control passed. MIDI was simulated. The built app passed the repeat-save, Settings, and Keep selection smoke checks at 1440 and 390 pixel widths.

## Waveform endpoints and Normalize candidate 0.45.0

Reproduced a visible edge trim stopping at 3.075667 s on a 3.137 s source in 0.44.4. In 0.45.0 the same gesture reaches the exact endpoint. The visible handle line reaches the edge, and the existing compact and zoomed endpoint check passes.

The production build and 54 unit tests passed. Browser checks measured the +6 dB playback boost, normalization of a selected sample, Undo, and isolation of a normalized pad. Unit checks verified a shared stereo gain, unchanged samples outside the edit, and an all-silent input. The 1440 and 390 pixel production previews saved a normalized instrument with an unchanged selection, an independent source, a −1.00 dBFS sample peak, and the +6 dB setting.

The rack Level knobs stay beside the settings header when the panel opens. All 10 drum rack browser tests passed after the layout change. At both preview widths, Slice, Pad level reset, and Normalize pad worked with pointer input.

## Independent cleanup and endpoint candidate 0.44.4 (2026-12-13)

Code commit `127afcd10e9dfb6653371ddee3f495517a53b3e5`, [CI #95](https://github.com/KRMRGold/soundThing/actions/runs/49087026256), pending at record time. Storage regression cases now open Settings and clean independently of Save, retaining protected-source, cancellation, concurrent-tab, playback and rollback checks. Added checks for no download and zero unused bytes after confirmed cleanup. Exact endpoint regression is unchanged; code corrects fractional pan endpoint rounding and source-edge snapping. No local visual test.

0.44.3 CI [#94](https://github.com/KRMRGold/soundThing/actions/runs/49086335097): typecheck/build and 53 unit tests passed, 124 browser passed and one failed (zoomed instrument waveform exact end).

## Gap selection and view candidate 0.44.3 (2026-12-13)

Code commit `30db02e36c14a02ae66db038ae4ec59b0c0d0a69`, [CI #93](https://github.com/KRMRGold/soundThing/actions/runs/49086272737), pending at record time. Added gap-range mapping unit test and browser checks for retained zoom/selection and preserved source content. No local visual/listening verification.

0.44.2 CI [#91](https://github.com/KRMRGold/soundThing/actions/runs/49084929817): typecheck/build passed, 52 unit passed, 124 browser passed and one failed (exact zoomed instrument waveform source end). Previous gap-related, Rate and pad test failures resolved in this run.

## Gap editing and stable controls candidate 0.44.2 (2026-12-13)

Code commit `7762b5d2e111cab42db9c1f0bcc74dbb4910b48c`, [CI #91](https://github.com/KRMRGold/soundThing/actions/runs/49084929817), pending at record time. Gap rendering now uses decoded source sample rate and aligned source offsets; Keep selection is located inside Silence. Updated crop test, fixed stale pad test reference, and added fixed-position Level knob regression. User listening and layout verification not performed.

0.44.1 CI [#89](https://github.com/KRMRGold/soundThing/actions/runs/49083989643): typecheck and build passed, 52 unit tests passed, 119 browser tests passed and 5 failed. The vertical Rate test passed; whole-pad move/swap test encountered a stale grip variable during the bank transfer step. Three audio gap cases and the zoomed waveform exact-end case remained failing.

## Whole-pad drag and UI polish candidate 0.44.1 (2026-12-13)

Code commit `f38654e0f4385edef149fdd70d123ae70a71078b`, [CI #89](https://github.com/KRMRGold/soundThing/actions/runs/49083989643), pending at record time. Updated tests exercise native whole-pad dragging and the rotary Rate gesture. No local pointer, physical MIDI or visual verification of this candidate.

0.44.0 completed CI [#87](https://github.com/KRMRGold/soundThing/actions/runs/49082720613) and [#88](https://github.com/KRMRGold/soundThing/actions/runs/49082870607): 52/52 unit, typecheck and build passed; 119/124 browser passed. The five failures were silence gap sample content, gap duration after selection, instrument reversal/gap duration, obsolete horizontal Rate gesture, and the zoomed instrument waveform missing its exact end. The new pad-note, background MIDI simulation, modulation-menu and pad-to-convolver tests passed. User reported most interactions good enough, with the above UI refinements requested and automation cards still lacking functionality.

## Browser interaction candidate 0.44.0 (2026-12-13)

Candidate code commit `afd28c2699605d206bd102127f697c95c7eaa6f2`; [GitHub Actions #87](https://github.com/KRMRGold/soundThing/actions/runs/49082720613). Observed completed successful TypeScript, unit and production build steps; Playwright result pending at time of recording. No physical MIDI, normal-use pointer or listening tests performed in this chat.

0.43.0 comparison: [run #82](https://github.com/KRMRGold/soundThing/actions/runs/49081414496), 51 unit passed, 111 browser passed, 9 browser failed. Failures clustered in audio-source duration/gap boundaries, drum-rack slice timing/width, source-end serialization and tempo trim values. The fixture default rate was aligned to the observed 44.1 kHz context; 24 kHz-specific generator unit assertions now explicitly request that rate. Source-end regression retains exact authored-value equality. Runs #83–86 stopped at two unit assertions on the changed fixture rate; #87 cleared that step. This is a candidate correction, not proof of all nine browser failures being resolved.

Added/updated Playwright cases for displayed pad notes and Pad level reset, Rate reset, hardware MIDI preserving notes across simulated blur/hidden document with release on page hide, dragging a populated pad into a dedicated Reverb impulse target (no file chooser), existing region-to-Reverb persistence, and direct right-click/keyboard modulation creation and removal. Tests are authored but their successful execution must be confirmed separately.

## LFOs and looping automation candidate 0.43.0

The production build and 51 unit tests passed. Format 22 stores modulators, editable steps, and parameter links. Archive checks reject older formats carrying modulators, invalid steps, incompatible targets, and duplicate mappings for the same knob.

The 48 kHz offline render measured a 1.000-second period and a −9.9 to +9.9 dB Level swing for a 1 Hz LFO at 30% depth. Pattern steps grew from 250 to 501 ms when the master tempo changed from 120 to 60 BPM. The tempo-synced LFO and pattern kept their phase across the change. Removing modulation restored the static gain.

Chrome measured the live Level change from a drawn wire, Filter Cutoff automation, restoration on bypass and disconnect, incompatible wire rejection, and pattern and mapping persistence. The desktop and narrow production previews exercised the modulator controls at 1440 and 390 pixels. A project-open regression now waits for the restored card measurements before fitting the viewport.

## Sync wires and sidechain Ducker candidate 0.42.0

The production build and 50 unit tests passed. Format 21 round-trips Ducker cards and their trigger links. Archive checks reject older formats carrying Duckers, incompatible targets, duplicate keys, and mixed audio/control cycles.

Chrome drew a sync wire between two playing loops, measured the follower's tempo and phase, and verified Undo, Redo, reopening, and Unlink. It rejected an audio wire at the control input and accepted the separate control wire. The Ducker reduced the program while the trigger stayed at its previous level. Bypass, release, reopening, and removal of the trigger restored the expected program level. An intentionally unavailable worklet passed program audio through.

The production preview exercised Ducker routing at 1440 and 390 pixels. The [48 kHz offline measurements](decisions.md#m9-sync-wiring-and-sidechain-ducker) verified gain reduction, release timing, and silence when only the trigger sounded.

## Live waveform scope candidate 0.41.0

The production build and 49 unit tests passed. Chrome measured the canvas trace for the Master mix, a silent card while another card kept playing, and the selected outputs before and after routing through a low-pass filter. The scope kept working after rewiring and went flat when the monitored effect was deleted. Its passive audio tap left playback and the measured Master level intact.

A one-shot finished before its delayed reverb reached the Master scope. The scope drew that tail and then returned to a flat line. The production preview verified the open and closed states at 1440 and 390 pixels. Moving the scope clear of the canvas controls kept Fit View usable while it was open.

## Convolution Reverb candidate 0.40.0

The production build and 49 unit tests passed. Format 20 includes audio referenced only by a Reverb card and rejects missing sources, invalid impulse ranges, and reverb settings in older formats.

Chrome captured two sounds routed to the same Reverb. It measured both reflections from an imported WAV, verified that Decay removed the later reflection, and checked that Mix at zero and Bypass passed the same dry signal. A ten-second tonal impulse used an eight-second kernel and stayed below clipping in the two-source test.

A waveform region with a fade survived deletion of its original sampler, cleanup, Undo, and a fresh-browser project open with audible processing. Workspace recovery restored the same region and routing. The production preview exercised a playing loop through Delay and Reverb, preset selection and custom file import at 1440 and 390 pixels.

The first broader Chrome run caught the toolbar wrapping and the drum rack's controls extending beneath the canvas footer. The effect buttons now share a compact group, and Fit View leaves zoom headroom for racks with expanded controls.

## Beat-synced Delay candidate 0.39.0

Built locally on `main` from the 0.38.0 working tree at `b86d30b`. The production build and 48 unit tests passed. Format 19 stores Delay settings and mixed effect routes. Archive checks reject invalid feedback, cycles between effects, and a Delay in an older format.

Chrome captured output from a sound routed through a filter and Delay. At 120 BPM the eighth-note repeats landed 250 ms apart. At 100 BPM their interval was 300 ms. The test measured 50% feedback, verified a single dry pulse in bypass, and measured 450 ms repeats after reopening a saved dotted-eighth Delay at 100 BPM. It also checked Undo after deleting a Delay.

All 41 Chrome regression checks passed. The production preview exercised routing, Time and Bypass on a playing loop at 1440 and 390 pixels.

## Independent drum pads candidate 0.38.0

Built locally on `main` from the 0.37.1 working tree at `b86d30b`. The production build and 47 unit tests passed. Archive checks cover older rack layouts, format 18 pad moves and swaps, and rejection of a trim that extends beyond its source.

Chrome verified independent waveform and numeric trims, moving a pad to an empty slot, swapping two sounds, dragging across banks, and reopening the project with the same ranges and MIDI slot assignments. It also checked that pad pitch and Trigger/Gate settings follow the sound, and that a split at full-bank capacity adds a pad in the next bank.

## Card drag and filter chain candidate 0.37.1

Compared with the 0.37.0 working tree at `b86d30b` in headless Chrome 158.0.8127.108 on Windows. The local development profile loaded a project with all synthetic loops playing through one filter chain. Each trial dragged a filter card with 48 pointer moves. The frame result is the median of the three trials' 95th-percentile frame intervals.

| Playing loops | Filters | Frame interval before | Frame interval after | Median mixer updates before → after |
|---:|---:|---:|---:|---:|
| 20 | 8 | 48.6 ms | 18.2 ms | 48 → 0 |
| 50 | 12 | 157.5 ms | 36.5 ms | 48 → 0 |

Every loop was still active and the master output carried audio at the end of each drag. Frame pacing at 50 loops still showed slow frames. The production build and 46 unit tests passed.

## Live filter chains candidate 0.37.0

Built locally on `main` from the 0.36.0 working tree at `b86d30b`. The production build and 46 unit tests passed. Archive coverage verifies format 17 chains, rejects routing cycles, and loads earlier single-stage routing projects.

Chrome measured the output of two filters in series during playback. The routing check covered mouse wiring, cycle rejection, individual bypass, deletion with downstream reconnection, Undo, workspace reload and portable reopen. Production checks at 1440 and 390 pixels exercised the filter output menus and deletion while a source played.

## Link Sync groups candidate 0.36.0

Built locally on `main` from the 0.35.0 working tree at `b86d30b`. The production build and 45 unit tests passed. Archive coverage verified that groups save with their Beat 1 markers, earlier pairs reopen, and a follower cannot become another follower's reference.

In Chrome, two followers with different Original BPM values stayed aligned when the reference's BPM and Beat 1 changed. The group check exercised Undo and Redo, portable save and reopen, independent unlinking, and deleting the reference while both followers kept playing. The production preview verified grouping and independent unlinking at 1440 and 390 pixels.

## Movable Beat 1 candidate 0.35.0

Built locally from `main` at `b86d30b`. The production build and 44 unit tests passed, including portable storage of a custom Beat 1 alongside a captured phase and a Beat Offset. The nine tempo browser checks passed. Chrome measured the phase change after dragging Beat 1 on a playing master-synced loop, checked that Align Beats uses a marker inside the trim, and verified that Link Sync follows a live marker edit and restores it from a saved project.

The production preview at 1440 and 390 pixels verified dragging Beat 1 while keeping the trim, plus Undo, Redo, zoom, and reset.

## Original BPM from region length candidate 0.34.0

Built locally from `main` at `666ce03`. The focused Chrome check calculated 100 BPM from four beats in a trimmed 2.4-second region, verified the equivalent bar entry, rejected a count outside the supported BPM range, and checked that an edit to the selection updates the preview before the BPM is applied. Undo restored the prior Original BPM. The unit tests cover exact BPM limits, fractional results, and invalid counts or duration.

## Link Sync candidate 0.33.0

Built locally from `main` at `666ce03`. The production build and 42 unit tests passed. Chrome measured a follower matching changes to its reference's playback tempo and phase, holding tempo during a pause, and realigning on resume. It verified portable reopen of a saved link, a master-synced reference, and live playback at the last tempo after unlink or reference deletion.

At desktop and 390-pixel widths, the production preview linked a 100 BPM follower to a 120 BPM reference, followed a change to 110 BPM, and kept the follower playing at 110 BPM after unlinking.

## Align Beats candidate 0.32.0

Built locally from `main` at `666ce03`. The production build and 41 unit tests passed. Seven focused Chrome checks covered playback BPM, beat offsets, and alignment. The alignment check used a master-synced reference and a free-running target. It measured their phases before and after alignment and Undo, confirmed that both kept playing at the same BPM, and verified that a later adjustment to the reference left the target unchanged.

## Beat Offset candidate 0.31.0

Built locally from `main` at `666ce03`. The production build and 40 unit tests passed. Six focused Chrome checks covered playback tempo and beat offset. The new checks measured the expected phase shift on one running loop while another stayed at its own timing, verified Ctrl-drag at one tenth the normal movement, and covered reset, playing Undo, paused adjustment, and portable reopen. Master-synced playback kept its expected pitch while shifting position.

The production preview showed the same Ctrl-drag adjustment and unchanged BPM at desktop and 390-pixel widths. Projects with a nonzero offset use format 13 and preserve the captured phase separately.

## Per-card playback BPM candidate 0.30.0

Built locally from `main` at `666ce03`. The production build and 39 unit tests passed. Chrome checked that setting a running bass loop to 120.25 BPM kept its position, left the drum loop at its own speed, and preserved the setting through Undo and portable reopen. An audio capture measured the expected pitch before and after a live speed change and found no gap longer than 5 ms around the transition.

The production preview verified exact BPM entry, dragging the BPM knob, and continued playback at desktop and 390-pixel viewport widths. Master-synced loops continue to use the project tempo.

## Waveform selection and slicing candidate 0.29.1

Reproduced three failures in Windows Chrome on local `main` at `666ce03`. A selection ending a pixel inside the waveform stopped short of the source start. Double-click slicing failed with 16 filled slots and after switching from a loaded pad's waveform to Slices.

The production build, 39 unit tests, and eight focused Chrome checks passed. The checks verified exact source boundaries, including a fractional duration and a zoomed instrument waveform. They also covered opening a second bank on insertion, keeping the slice view open after editing a loaded pad, and keeping One-Shot, Loop, and tempo-synced playback running during trim drags.

## Playable piano and waveform controls candidate 0.29.0

The production build and 39 unit tests passed. Focused Chrome checks covered rack waveform highlights from pad clicks, computer keys, and simulated MIDI while a different slice was selected. They verified that Full restored the entire source during playback and kept both trim boundaries. The on-card piano played its own instrument while another card was armed, and releasing the pointer outside the key stopped the held note.

Production previews checked card layouts at 1,440- and 390-pixel viewport widths and played the piano with a mouse and emulated touch. The rack retained double-click slicing and the Banks selector after removing the two extra buttons.

The full Chrome run passed 96 of 97 tests. The instrument and rack routing test found a missing visual wire after adding a filter. After updating the connection points when an audio output appears or disappears, all eight focused Chrome checks passed, including the failed routing case. MIDI verification used simulated input.

## Live recording preview candidate 0.28.0

The production build and 39 unit tests passed from the local 0.27.0 working tree based on `9c874fb`. Six focused Chrome tests covered toolbar capture, manual and fixed loops, one-pass overdubs, cancellation, and simulated mic input. The waveform showed signal from the recorded feed and cleared after capture. The mic capture still kept the input out of the speaker mix. Production previews showed the card and toolbar controls at desktop and 390-pixel widths.

## Drum banks and instrument pitch candidate 0.27.0

The production build and all 39 unit tests passed from the local 0.26.0 working tree based on `9c874fb`. Unit coverage includes full banks generated by slicing, existing MIDI note assignments, a legacy 92-pad project, and archive restoration of rack defaults, pad overrides, and instrument tuning.

All six focused Windows Chrome tests passed. They covered native waveform drag into an empty bank, a dropped file on pad 96 after reopen, rack Gate and per-pad Trigger on key release, and pitch changes during a held note with simulated MIDI bend applied on top. The production preview showed the controls at desktop and 390-pixel widths and confirmed that the drag edge renders without dots.

## Gap insertion and reverse candidate 0.26.0

The production build, all 35 unit tests and four focused Windows Chrome tests passed from the local 0.25.0 working tree based on `9c874fb`. The browser checks measured silence at the inserted gap and signal on both sides, verified that Keep selection crops independently, and played reversed audio on a sample, instrument, and individual drum pad. Undo restored the sample's original trim and the pad's prior audio.

## Region dragging and note controls candidate 0.25.0

Verified in Windows Chrome from the local 0.24.0 working tree based on `9c874fb`.

- The production build and all 33 unit tests passed. Archive tests reopened instrument fades and Gate, a first slice moved before the original trim, and independent sound settings for sliced and loaded pads.
- The broader Chrome run passed 58 of 59 checks. The remaining rack test attempted to reload before saving the workspace. After adding the explicit Save project step, that check passed on rerun and restored the pad's fades, pitch and Gate setting.
- Browser checks covered native region dragging to pads and blank cards, audio analysis of a fade after appending a region, note and pad feedback, MIDI pitch bend on a held note, independent pad settings, Gate release, and moving the first marker forward and back. The production preview fit the controls at desktop and 390-pixel viewports. MIDI inputs were simulated.

## Sample fades candidate 0.24.0

Tested December 10, 2026 in Windows Chrome from the local 0.23.0 working tree based on `9c874fb`.

- The production build and all 32 unit tests passed. The project archive test verified independent fades on cards with shared audio, unchanged audio bytes and rejection of invalid fade values.
- All 27 focused Playwright tests passed across the sampler, tempo and overdub suites. Offline renders verified quiet edges and full-volume interiors on One-Shot playback and on consecutive Loop and tempo-synced Loop passes. Browser interactions verified a knob edit and Undo during playback, waveform fade guides, local workspace restoration and portable project reopen.
- The production preview confirmed the four knobs fit on one row at desktop and at a 390-pixel viewport. An initial browser run timed out in the zoom case after Vite reloaded the app during the run. The unchanged zoom check passed in the final run. Listening through physical speakers or headphones remains unverified.

## Sampler and rack controls candidate 0.23.0

Tested December 10, 2026 in Windows Chrome from the local 0.22.0 working tree based on `9c874fb`.

- The production build and all 31 unit tests passed. The production preview showed the new knobs, overdub panel, and slice flags on desktop and at a 390-pixel viewport without card overflow.
- The full browser run passed 81 of 83 tests. One canvas drag ran into a neighboring card and one MIDI Learn button was intercepted after its panel expanded. Both checks passed on rerun after using a clear drag path and keyboard activation.
- Browser coverage included trimming with the new controls, silencing an interior range without changing the source duration, undo, and recording layers from selected inputs. Rack coverage included selecting the full slice from the waveform, placing and moving markers, lighting pads from clicks, letter and number keys, and simulated MIDI. Matching mute groups released the previous pad and its light. Physical MIDI hardware remains unverified.

## Compact card layout candidate 0.22.0

Tested December 10, 2026 in Windows Chrome from local `main` at `9c874fb`.

- The production build, typecheck, and all 31 unit tests passed.
- All 82 tests passed in the final Windows Chrome run, including waveform trimming during playback, card snapping, knob input, MIDI, recording, and archive reopen.
- The production preview showed all five card types with compact closed layouts. Sample and instrument cards measured about 360 × 380 CSS pixels. The rack measured 360 × 402. Blank and filter cards measured 360 × 313. A loop card at a 390-pixel viewport had no horizontal overflow.
- The initial focused browser run exposed clipped waveform handles at the edges, two controls behind canvas panels, and an ambiguous tempo selector in tests. Handles now stay inside the waveform. The affected browser checks refit the canvas or use keyboard activation after expanding a card.

## Shared MIDI Record and Overdub button candidate 0.21.0

Tested December 6, 2026 in Windows Chrome from the local 0.20.0 working tree based on `4eb227e`.

- The build, all 31 unit tests, and all 18 focused instrument, recording, and overdub browser tests passed.
- One simulated CC button recorded a manual loop and overdubbed a held instrument note on the next press. The original audio kept playing. Undo removed the instrument layer, and undoing the first take restored the blank card and its Record binding.
- A saved blank-card note binding started a fixed-bar take with simulated microphone input, carried over as the completed loop's Overdub binding, and recorded a second pass from the same input. Existing dedicated Play / Stop and Undo overdub mappings passed their browser checks. Physical controllers and microphones remain unverified.

## Blank-card MIDI Record candidate 0.20.0

Tested December 6, 2026 in Windows Chrome from the local 0.19.0 working tree based on `4eb227e`.

- `npm run build` and all 31 unit tests passed. The archive test verified blank-card recording settings and binding restoration and rejected an invalid length and a record binding on a sample card.
- A simulated CC button started and finished a manual take while its backing loop kept playing. The new loop played on its own and Undo restored the original blank card and binding. A saved MIDI note mapping, microphone input, and one-bar length reopened in a fresh browser profile. The take ran for exactly one second at 240 BPM and played the captured 660 Hz signal. Another press during the fixed take left the scheduled end in place.
- The focused group passed 17 of 18 browser checks. The manual check timed out when clicking the nested MIDI disclosure after Undo left the card near the viewport edge. Keyboard activation verified the restored settings. Both MIDI recording checks passed twice in the targeted rerun. Physical MIDI and microphone hardware remain unverified.

## Loop MIDI Learn candidate 0.19.0

Tested December 6, 2026 in Windows Chrome from the local 0.18.0 working tree based on `4eb227e`.

- `npm run build` and all 30 unit tests passed. The format 8 test verified saved MIDI and overdub inputs, and rejected invalid and duplicate bindings.
- All 21 focused Chrome tests passed across instruments, racks, recording, overdub, and routing. The first run's new MIDI test sent its first command after reopen before the listener was ready. The rerun waited for the selected input to connect.
- The simulated MIDI controller started and stopped a loop, captured a layer from a playing instrument, and removed it while playback continued. Held CC messages fired once per press. A mapped note was reserved on its learned channel while unmapped notes still played the instrument. The bindings and the overdub input worked in a fresh browser profile after opening the exported project.
- Physical MIDI hardware and the full browser suite were outside the focused verification.

## Single-card overdub input candidate 0.18.0

Tested December 6, 2026 in Windows Chrome from the local 0.17.0 working tree based on `4eb227e`.

- `npm run build` and all 29 unit tests passed. The focused Chrome run passed all 11 overdub, loop recording, and routing tests. In the first run, four tests matched source names in the new menu as well as on the cards. The rerun identified cards by their accessible names.
- The selected lead started playing after the overdub was armed. Playback of the finished loop contained the base and lead frequencies, with the separate backing card's frequency absent after its transport stopped. Deleting the selected input cancelled a pending take, required a new selection, and left the existing loop and its undo history playable.
- Physical input and the full browser suite were not part of this candidate's focused verification.

## One-pass overdub candidate 0.17.0

Tested December 6, 2026 in Windows Chrome from the local 0.16.0 working tree based on `4eb227e`.

- `npm run build` and `npm test` passed, including 29 unit tests. The format 7 test checked filter routing and all audio needed to undo a layer, including the base card's combined regions.
- The full Chrome run passed 76 of 78 tests. The two failures sampled audio during a handoff or before the first analyser window filled. After adjusting those checks to measure the settled signal, both repetitions of all six overdub and routing tests passed on the same runtime build.
- Chrome verified stacked overdubs, exclusion of the base loop from the other-card input, live undo and redo, silence rejection, and cancellation on stop. A generated mic stream overdubbed onto a repitched loop while remaining unmonitored. The stream closed after capture, and the mix and its undo history worked in a fresh browser profile after opening the archive.
- A separate production preview smoke check passed overdub and undo with the bundled capture worklet and zero page errors. Physical microphone, sustained sessions with many overdub layers, and other browsers remain unverified.

## Blank-card live loop capture candidate 0.16.0

Tested December 6, 2026 in Windows Chrome from the local 0.15.0 working tree.

- The production build and 28 unit tests passed. Chrome passed 74 of 75 tests in the full run, including all four new capture checks. The existing grouped undo test missed its initial box selection once and passed all three targeted reruns.
- Manual mix capture filled the armed blank card and started playing without stopping its backing loop. Undo restored the blank card and stopped its voice. Cancelling left the backing loop playing.
- A fixed recording at 240 BPM captured exactly two seconds for two bars. It played at the expected synced rate and reopened from a portable project with the captured audio and tempo.
- A generated 660 Hz audio-input stream remained silent on the master during capture. The recorded card then played the 660 Hz signal, and the browser ended the media track. A physical microphone remains unverified.
- The production preview loaded the capture processor and played the recorded loop without page errors. The development server logged ResizeObserver notices when cards changed size.

## Master meter and filter routing candidate 0.15.0

Tested December 6, 2026 from the local 0.14.3 baseline at `4eb227e` on Windows using packaged Chrome and isolated browser profiles.

- The production build and 28 unit tests passed. Archive tests covered version 6 round trips and rejected missing destinations and duplicate routes.
- A playing sampler could be wired to a filter without stopping transport. The filtered level fell, bypass restored the dry level, and deleting the filter returned the source to the master. Undo restored the filter and its wiring. Reload and portable reopen restored filter settings and audible routing.
- Instrument notes and drum pad hits passed through a shared filter. The clip indicator latched at 0 dBFS, stayed lit after playback stopped, and reset on click.
- A production preview served the meter worklet and showed a live level and an audio wire on a 390-pixel viewport with no horizontal overflow.
- The full Chrome run passed 70 of 71 tests. The clip test originally relied on four oscillating signals starting close enough in phase. A fixed-signed synthetic fixture makes the overload independent of start phase. The updated check passed three consecutive reruns.
- Human listening, physical controllers, and other browsers remain unverified.

## Canvas edit history and silence insertion candidate 0.14.3

Tested December 6, 2026 on Windows from the local 0.14.2 working tree using generated audio and isolated Chrome profiles.

- The production build, 27 unit tests and all 68 Chrome tests passed. The history checks covered 200 undo/redo steps, grouped changes and redo invalidation.
- A grouped canvas drag undid in one step. Redo restored the same positions. A deleted card returned on undo, and a new edit cleared the redo stack.
- Cleanup preserved audio still referenced by edit history. After reopening the saved workspace, unused audio could be removed through the existing confirmation and recovery checks.
- The rendered sample contained the requested 250 ms interior gap, optional fades at its edges, and signal on both sides. Instrument and pad gaps were also exercised. A gap between two existing regions reopened in a portable project and could still be removed.
- History belongs to the open editing session. Loading a project or reloading starts a fresh history. Project archives continue to carry the edited audio and region references.

## Live trim and waveform load candidate 0.14.2

Tested December 6, 2026 against the local working tree on Windows using Chrome 158.0.8127.108 in a 1440 × 1000 headless viewport.

Start and End drags kept One-Shot, Loop, and tempo-synced playback running. The tests checked that playback preserves the active position inside the edited range and moves to the new start when the trim excludes that position.

The production build and all 25 unit tests passed. Chrome passed 66 of 67 checks in the full run. The existing tone-detector check missed its first tone on that run and passed all three targeted reruns. The offscreen playhead check confirmed that the marker stops drawing outside the viewport and catches up when the card returns.

### Waveform benchmark

The baseline uses the same live trim engine with the prior per-card playhead updates. The optimized candidate shares one animation frame for visible markers and moves them with transforms. Each row uses three idle and three playing runs. Frame intervals are the median of each run’s 95th percentile during the same canvas pan, canvas zoom, and waveform-zoom gestures.

| Cards | Stereo sources | Idle p95 before → after | Playing p95 before → after | Playing frames over 33.3 ms before → after | Decoded audio | Canvas RGBA estimate |
|---:|---:|---:|---:|---:|---:|---:|
| 20 | 1 | 6.2 → 6.2 ms | 12.3 → 12.3 ms | 0 → 0 | 1.10 MiB | 1.66 MiB |
| 20 | 20 | 6.2 → 6.2 ms | 12.2 → 12.1 ms | 0 → 0 | 21.97 MiB | 1.66 MiB |
| 50 | 1 | 18.2 → 18.3 ms | 36.3 → 36.2 ms | 11 → 8 | 1.10 MiB | 4.15 MiB |
| 50 | 50 | 18.2 → 18.2 ms | 36.4 → 36.3 ms | 20 → 7 | 54.93 MiB | 4.15 MiB |

The 50-source project opened in 3.65 s and restored from browser storage in 2.09 s on the optimized run. The browser audio monitor found no fully silent blocks in any playing scenario. Memory figures count decoded source PCM and estimated canvas backing pixels. Physical output, longer project files, and whole-browser memory remain unmeasured.

## Canvas, pads and silence candidate 0.14.1

Tested December 6, 2026 from the local 0.14.0 working tree on `main` with generated audio and isolated Chrome profiles.

| Result | Check | Evidence |
|---|---|---|
| PASS | Build and unit checks | TypeScript, Vite and all 25 unit tests passed. Vite reported its bundle-size warning. |
| PASS | Chrome regression coverage | 62 browser checks passed on the full run. The instrument test passed on a targeted rerun after its assertion was updated to cover both collapsed panels. |
| PASS | Canvas and waveforms | Middle-drag scrolled a zoomed waveform without changing its sample region or moving the canvas. Cards snapped to a 12-unit gap and stayed separate during dragging, batch import and waveform expansion. Group dragging still worked. |
| PASS | Pad banks and deletion | Six banks appeared for 92 pads. Click and arrow keys switched banks, and a filled pad was marked in the overview. The **×** button removed a sample card while its rack remained playable. |
| PASS | Silence and smoothing | The rendered audio contained the expected silent samples, signal and faded edges. The UI padded a sample, an instrument and a rack pad. The edited pad reopened and played from a portable project. |
| NOT RUN | Load and playback performance | Many-waveform profiling is in the maintenance backlog. Browser correctness tests did not measure performance. |

## Sample sources and recording candidate 0.14.0

Tested December 6, 2026 from the local 0.13.0 working tree on `main` using generated tones and isolated Chrome profiles.

| Result | Check | Evidence |
|---|---|---|
| PASS | Unit tests and production build | 25 unit tests passed. TypeScript and Vite passed. Vite reported its bundle-size warning. |
| PASS | Chrome regression suite | All 60 Playwright tests passed. |
| PASS | Slice editing and pad import | Dragging the second slice changed its start to 1.4 seconds. A WAV dropped onto pad 92 played at the expected frequency after portable reopen. |
| PASS | Waveform generation and combining samples | A drawn waveform and a generated triangle both produced audio. A selected region could be dropped onto the canvas or into a card. A combined card played the expected tone after reopening in fresh storage and could still edit its region list. |
| PASS | Master recording | Recording started during playback and produced a new card. After the original stopped, the recorded take played back at 440 Hz. |
| PASS | Narrow layout | At 390 px, the recording menu remained inside the viewport while the blank card's drawing controls were visible. |
| NOT RUN | Physical recording inputs and hosted CI | A physical microphone and the browser's shared audio picker still need a hands-on check. |

## M8 sample slicing and drum racks candidate 0.13.0

Tested December 5, 2026 from the local 0.12.0 working tree on `main` at `d08490f337be415d9a5c7eb032212cfa7add6017`. Used generated audio and isolated browser profiles with simulated MIDI.

| Result | Check | Evidence |
|---|---|---|
| PASS | Unit tests and production build | 25 unit tests passed. TypeScript and Vite passed. Generated stereo click detection stayed within 10 ms at 24, 44.1 and 48 kHz. Silence produced no markers. Sensitivity, slice bounds, sorting and the rack capacity were exercised. |
| PASS | Chrome 158.0.8127.108 | All 57 browser tests passed. The waveform zoom regression uses actual slider coordinates to avoid rounding the visible time labels. |
| PASS | Edge 158.0.4370.61 | All nine rack and instrument tests passed. |
| PASS | Rack playback | Clicking, the computer keyboard and simulated MIDI fired the expected tone slices. Two pads assigned to the same choke group left one playing voice. The parent and rack played simultaneously with one source. After deleting the parent, the rack still played. |
| PASS | Persistence and compatibility | Version 4 retained the rack, pad level, manual marker and source in IndexedDB and in a portable archive opened in a fresh profile. Golden sampler and earlier project-format tests passed. |
| PASS | Desktop and narrow layout | Inspected generated stereo percussion and its detected slice markers on desktop and at 390 px. The narrow layout had no horizontal overflow. |
| NOT RUN | Physical MIDI, real drum-loop listening and hosted CI | Tests used synthetic audio and simulated devices. The candidate is local. |

## M7 master tempo and MIDI reconnect candidate 0.12.0

Tested December 5, 2026 from the local 0.11.0 working tree on `main` at `d08490f337be415d9a5c7eb032212cfa7add6017`. Used generated audio, isolated browser profiles and simulated MIDI devices and permission states.

| Result | Check | Evidence |
|---|---|---|
| PASS | Unit tests and production build | All 21 unit tests passed. TypeScript and Vite passed. Covered beat and bar scheduling, phase-preserving tempo changes and archive version 3. |
| PASS | Playwright in Chrome 158.0.8127.108 | All 55 tests passed. |
| PASS | Playwright in Edge 158.0.4370.61 | All 10 tempo and instrument tests passed. |
| PASS | MIDI reconnect | A persisted browser grant reconnected after reload without the Enable MIDI button. A page interaction unlocked audio and a simulated MIDI note sounded and released. The prompt-permission, unsupported-browser and disconnect paths continued to pass. |
| PASS | Loop sync | The 120 BPM loop followed 90 BPM at 0.75×. Two loops entered on different beats and stayed within 3 ms of the test grid and each other across eight bars. A change to 150 BPM kept the active source and its phase, with no gap over 5 ms in the sustained-tone test. The original marker and sync settings survived IndexedDB and portable reopen. |
| PASS | Stretch comparison | Ran native repitch, Tone.js GrainPlayer and Signalsmith Stretch with the same browser fixtures. See the [measurements and licenses](decisions.md#m7-tempo-sync-and-stretching). |
| NOT RUN | Listening, physical MIDI and hosted CI | Stretch quality on real material and physical-controller behavior remain open. The tested candidate is local. |

## Waveform editor candidate 0.11.0

Tested December 5, 2026 from the local 0.10.0 working tree on `main` at `d08490f337be415d9a5c7eb032212cfa7add6017` using generated audio and isolated browser profiles.

| Result | Check | Evidence |
|---|---|---|
| PASS | Unit tests and production build | All 18 unit tests passed. Cached waveform extrema matched the decoded samples. TypeScript and Vite passed. |
| PASS | Playwright in Chrome 158.0.8127.108 | All 51 tests passed. |
| PASS | Playwright in Edge 158.0.4370.61 | All 17 sampler and canvas tests passed. |
| PASS | Waveform detail and navigation | Different signals in the two stereo channels appeared in separate lanes. Wheel zoom kept the pointer's time in place. Shift-scroll panned, and the region edges and playhead used the visible time window. Close zoom revealed the sample trace. Region zoom, full reset and expanded height passed. |
| PASS | Restored canvas and layout | The canvas recovered the saved cards without a status overlay. Inspected full and zoomed stereo screenshots and a 390-pixel layout without horizontal overflow. |
| NOT RUN | Hosted CI | Local candidate. |

## M6 instruments and MIDI candidate 0.10.0

Tested December 5, 2026 from the local 0.9.0 working tree on `main` at `d08490f337be415d9a5c7eb032212cfa7add6017`. Tests used generated audio, isolated browser profiles and simulated MIDI devices.

| Result | Check | Evidence |
|---|---|---|
| PASS | Unit tests and production build | All 17 unit tests passed. TypeScript and Vite passed. Tests checked note-on, explicit and velocity-zero note-off, all 16 channels, malformed input, both archive versions and rejection of invalid instrument settings. |
| PASS | Playwright in Chrome 158.0.8127.108 | All 49 tests passed, including the existing sampler, canvas and storage regressions. |
| PASS | Playwright in Edge 158.0.4370.61 | All 16 instrument and note-voice tests passed. |
| PASS | Playing and routing | Computer keys played the selected instrument. The armed card took precedence, and MIDI ignored events with no receiver or on a filtered channel. The playback policy sentence was absent while the sampler played. |
| PASS | Envelope, chord limit and note release | The rendered envelope reached its sustain level and released from its current level. MIDI velocity changed the signal level. Two overlapping chords respected the four-voice test limit. Disarm, device disconnect, blur and page hide cleared voices. Reconnecting an input preserved the active device choice. |
| PASS | Project compatibility | The old golden project opened. A sampler and its derived instrument shared one source. Instrument settings survived browser reload and portable reopen. |
| PASS | Layout | The toolbar fit at 390, 760 and 1440 pixels. Inspected desktop and narrow screenshots with the instrument controls open. |
| NOT RUN | Physical MIDI, latency and hosted CI | The automated tests provided MIDI events in the browser without a physical device. Controller feel, hardware disconnect and the exact hosted candidate remain to be verified. |

## M5 note-triggered playback candidate 0.9.0

Tested December 5, 2026 from the local 0.8.0 working tree on `main` at `d08490f337be415d9a5c7eb032212cfa7add6017`. Checks used generated audio and isolated browser profiles.

| Result | Check | Evidence |
|---|---|---|
| PASS | Unit tests and production build | All 13 unit tests passed. TypeScript and Vite passed. The browser suite confirmed the production bundle excludes the test hooks. |
| PASS | Playwright in Chrome 158.0.8127.108 | All 42 tests passed, including sampler, canvas and storage regressions. |
| PASS | Playwright in Edge 158.0.4370.61 | All nine note-voice tests passed. |
| PASS | Pitched regions and held loops | MIDI 48, 67 and 72 produced the expected dominant frequencies and source-region durations. The held 880 Hz tone wrapped before a 1,320 Hz segment at the next boundary. Two presses of the same pitch released separately. |
| PASS | Polyphony, scheduling and lifecycle | The render contained all 16 pitches and the seventeenth note replaced the oldest. Release interrupted an attack cleanly, silenced a voice before a future handoff, and canceled the scheduled replacement. All voices disconnected. Evicting one decoded source preserved the bank attached to another. |
| PASS | Live output | A note triggered on the immediate audio clock reached the master analyser and returned to silence after release. |
| PASS | Source review and comparison | Self-reviewed the voice allocator, engine lifetime and render fixtures. Corrected the future handoff release case. The three playback paths and benchmark results are in the [voice engine decision](decisions.md#m5-voice-engine). |
| NOT RUN | Physical MIDI and hosted CI | Physical-controller behavior and device latency are M6 checks. Verify hosted CI on the exact published candidate. |

## M4 unused-audio cleanup candidate 0.8.0

Tested December 4–5, 2026 from the local 0.7.0 working tree on `main` at `d08490f337be415d9a5c7eb032212cfa7add6017`. Checks used generated audio and isolated browser storage.

| Result | Check | Evidence |
|---|---|---|
| PASS | `npm test` | All 13 unit tests passed. The reference model matched independent reference counts across 400 generated create/delete operations. |
| PASS | `npm run build` with `VITE_TEST_HOOKS=1` | TypeScript and Vite passed. |
| PASS | Playwright in Chrome 158.0.8127.108 | All 33 browser tests passed. The simultaneous cleanup case also passed six consecutive runs with two workers. |
| PASS | Playwright in Edge 158.0.4370.61 | All 13 storage tests passed. |
| PASS | Shared sources and workspace recovery | Removing one shared card preserved its source. Collection removed the approved orphan and kept sources referenced only by the previous workspace. Restored audio played successfully. |
| PASS | Cleanup confirmation and browser coordination | Standard Save and a dismissed cleanup prompt kept the source inventory intact. Two simultaneous save-and-clean requests deferred cleanup until the other tab closed. A browser without Web Locks could still save its project. |
| PASS | Playback and transaction safety | Cleanup deferred for both playing and paused sounds. Deleting a playing card stopped its voice. A simulated interruption on the second deletion rolled back the first, and retry removed both orphans. |
| NOT RUN | Hosted CI | Verify the exact 0.8.0 candidate when it reaches GitHub. |

## M4 storage and recovery candidate 0.7.0

Tested December 4, 2026 from the local 0.6.1 working tree on `main` at `d08490f337be415d9a5c7eb032212cfa7add6017`. Checks used generated audio, disposable browser storage and loopback servers.

| Result | Check | Evidence |
|---|---|---|
| PASS | `npm test` | All 11 unit tests passed, including the decoded-audio warning thresholds. |
| PASS | `npm run build` with `VITE_TEST_HOOKS=1` | TypeScript and Vite passed. |
| PASS | Playwright in Chrome 158.0.8127.89 | All 28 browser tests passed, including the earlier sampler, canvas and project compatibility checks. |
| PASS | Playwright in Edge 158.0.4370.61 | All 8 storage tests passed. |
| PASS | Repeated project opening and concurrent imports | Five opens kept two stored sources for two distinct payloads. Two simultaneous tabs importing identical audio wrote one source record. |
| PASS | Legacy IDs and independent cards | First load hashed and materialized a legacy File-backed source without changing its ID. A matching WAV with a different filename reused that ID, while the cards kept independent rates and names. |
| PASS | Unsaved changes and recovery | Dismissing the prompt kept the current workspace in use. Accepting retained its unsaved layout and settings, and Restore previous workspace brought them back after reload. |
| PASS | Failed opens and transaction rollback | Invalid audio and a simulated quota failure left both workspace records and the source inventory intact, including after reload. |
| PASS | Browser storage and size prompts | Both browser permission outcomes were exercised with controlled responses. Declining a generated ten-minute stereo WAV left the source inventory empty. |
| PASS | Browser restart and clearing site data | A fresh Chrome process using the same disposable profile recovered the previous canvas and an unsaved rate change. Clearing IndexedDB for that test origin removed the two slots. The portable archive reopened afterward. |
| NOT RUN | Source collection and hosted CI | Automatic collection is still open. Verify hosted CI on the exact candidate when it reaches GitHub. |

## M3 canvas candidate 0.6.1

Tested December 4, 2026 from the local 0.6.0 working tree on `main` at `d08490f337be415d9a5c7eb032212cfa7add6017`. The browser fixture opens a portable project with three cards and a shared synthetic WAV.

| Result | Check | Evidence |
|---|---|---|
| PASS | `npm test` | All 8 unit tests passed. |
| PASS | `npm run build` with `VITE_TEST_HOOKS=1` | TypeScript and Vite passed. The Chrome suite checked that the production bundle excludes the hooks. |
| PASS | Playwright in Chrome 158.0.8127.89 | All 20 browser tests passed, including the sampler, playhead and project compatibility regressions. |
| PASS | Playwright in Edge 158.0.4370.61 | All 5 canvas tests passed. |
| PASS | Canvas symbol contrast | The visible controls and MiniMap met the 3:1 threshold using their computed foreground and background colors. |
| PASS | Selection and movement | A left-drag on the empty canvas drew the rectangle and selected partially intersecting cards. Selected cards moved by the same delta, and dragging the unselected card moved it independently. |
| PASS | Viewport movement and navigation | A middle drag on open canvas panned without changing selection. The zoom controls, Fit View and MiniMap pan and zoom responded. |
| FAIL on 0.6.0, PASS on 0.6.1 | Card controls versus canvas gestures | In 0.6.0 a middle drag on Rate panned the canvas, a middle drag on the waveform changed the selected region, and the wheel over the waveform zoomed the canvas. All three stopped in 0.6.1. Left-button waveform edits, sliders and transport continued to work. |
| NOT RUN | Physical-mouse feel and hosted CI | Try the canvas gestures with a real mouse. Verify GitHub Actions for the exact candidate when a hosted run is available. |

React Flow 12.12.1 uses `selectionOnDrag`, numbered `panOnDrag` buttons and the `nodrag`, `nopan` and `nowheel` classes. Its middle-button handler for canvas nodes runs ahead of the `nopan` filter, so this candidate also intercepts middle-button pointer-down on the card’s controls.

## Waveform playhead candidate 0.6.0

Tested December 4, 2026 from the local 0.5.2 working tree on `main` at `d08490f337be415d9a5c7eb032212cfa7add6017`. This candidate adds the waveform playhead during the current development work. Listening and normal-use acceptance for the sampler are still open.

| Result | Check | Evidence |
|---|---|---|
| PASS | `npm test` | All 8 unit tests passed. |
| PASS | `npm run build` with `VITE_TEST_HOOKS=1` | TypeScript and Vite passed. The production check confirmed the bundle excludes the hooks. |
| PASS | Playwright in Chrome 158.0.8127.89 | All 15 browser tests passed, including the 0.3.0 baseline regressions and the new playhead checks. |
| PASS | Playwright in Edge 158.0.4370.61 | All 10 sampler tests passed. |
| PASS | Visual playback state | The position advanced on Play, stayed put over multiple frames on Pause, resumed and cleared on Stop and natural One-Shot completion. The marker left pointer events to the waveform controls. |
| PASS | Two simultaneous playheads | Both stayed within their own regions. The faster cursor wrapped repeatedly, and the measured cursor rates tracked 2× and 0.5×. |
| NOT RUN | Human listening and hosted CI | Human listening and normal use need confirmation with representative audio. Track CI on the exact candidate once it reaches GitHub. |

## M2 sampler candidate 0.5.2

Tested December 4, 2026 against the working-tree candidate based on `d08490f337be415d9a5c7eb032212cfa7add6017` on `main`. The test environment was Windows with Node 24.15.0, Vite 8.3.7, Playwright 1.65.2 and isolated local browser storage. The test audio came from the generated three-tone WAV.

| Result | Check | Evidence |
|---|---|---|
| PASS | `npm test` | 8 tests passed, including source-time playback planning and playhead wrapping. |
| PASS | `npm run build` with `VITE_TEST_HOOKS=1` | TypeScript and Vite passed. The Chrome production-asset check confirmed the hook stayed out of the bundle. |
| PASS | Playwright in Chrome 158.0.8127.89 | All 13 browser tests passed, including the 0.3.0 baseline regressions and 8 sampler tests. |
| PASS | Playwright in Edge 158.0.4370.61 | All 8 sampler tests passed. |
| PASS | Region interaction and accessibility | Drag selection, both handles, clamping outside the waveform, minimum length, readout and keyboard changes passed. Start and End report seconds through `aria-valuetext`. |
| PASS | Selected One-Shot and Loop audio | One-Shot played only the middle tone at 0.5×, 1× and 2×. Its last signal was within 3 ms of the expected endpoint. Four loop wraps passed the offline threshold of 0.09 for adjacent-sample jumps near each seam. The largest jump in the repaired listening sample was 0.00123 at unity gain. |
| PASS | Transport, independent instances and persistence | Both modes resumed at the held playhead. Two cards played different regions of one source. Live rate and level changes stayed independent. Both regions and their settings survived reload and portable reopen in fresh storage. |
| NOT RUN | Human listening and normal use | Listen for clicks or buzz on representative audio during One-Shot and Loop, then try editing, playing and saving a project in one normal session. |
| NOT RUN | Hosted CI for 0.5.2 | The candidate is local. Verify the exact commit when a hosted run is available. |

Before the repair, 0.5.1 played past the region at 0.5× and stopped early at 2× because both Soundthing and Tone.js scaled the duration. The test loop jumped by 0.2491 at its first wrap. The sliders lacked accessible units. The 0.5.2 repair passes the corresponding regression checks. The current automated seam test uses a generated mono tone, so listening on real material remains part of the acceptance gate.

## M1 baseline and 0.5.1 repair

Tested December 3, 2026 against the 0.5.1 working-tree candidate based on `ea55f059b288fdca3c2f5474561761548f4835d6` on `main`. The accepted baseline is 0.3.0 at `30292c3e1931906addb8e274dae7f3307f867b04`.

Local environment was Windows, Node 24.15.0, npm 11.12.1, Vite 8.3.7, and Chrome 158.0.8127.89 headless via Playwright 1.65.2. Tests ran on loopback from temporary copies using synthetic audio and isolated browser storage. Dependency installation used the npm registry and skipped package lifecycle scripts locally.

| Result | Check | Evidence |
|---|---|---|
| PASS | `npm run typecheck` | The application and test hook typechecked. |
| PASS | `npm test` | All 5 unit tests passed. They cover tone and click fixture generation, archive round-trip, shared audio deduplication within the archive, missing sources, and malformed archives. |
| PASS | `npm run build` with `VITE_TEST_HOOKS=1` | Production build succeeded. Vite reported its asset-size warning for the main JavaScript chunk. |
| PASS | `npm run test:e2e` with `PLAYWRIGHT_CHROMIUM_EXECUTABLE` set to installed Chrome | All 5 browser tests passed. They checked the three generated tones and silence after playback, offline audio rendering, the 0.3.0 archive and legacy defaults, three concurrent voices, local restore with settings and positions, portable reopen in new browser storage, and the absence of hooks from production assets. |
| FAIL on 0.5.0, PASS on 0.5.1 | Rename a disk-backed WAV after import, then save, reload and reopen | With 0.5.0 playback continued from the decoded buffer, but Save project failed because Chrome could no longer read the original file. 0.5.1 persists a blob made from copied bytes. The same regression flow then saved a playable archive and restored it in fresh browser storage. Existing path-backed storage records are outside this repair. |
| PASS | Hosted GitHub Actions for 0.5.1 | [Build run 47268944211](https://github.com/KRMRGold/soundThing/actions/runs/47268944211) succeeded for `d08490f337be415d9a5c7eb032212cfa7add6017`. |
| NOT RUN | Full sampler/canvas acceptance and human checks | M2/M3 still cover region playback, gestures, physical mouse feel and subjective listening. Separate Chrome storage was exercised locally. Edge, another device and a clean-machine browser run remain open. |

## Golden 0.3.0 archive

`tests/fixtures/baseline-0.3.0.soundthing` was generated by building the accepted source commit and downloading the project from its **Save project** button in Chrome. That commit has no lockfile. The build used the dependency versions locked by the current checkout, which has the same original dependency declarations.

The input was a generated 2-second 440 Hz mono WAV. The app exported two sound things sharing that one source. The original has rate `1.25`, level `-9 dB` and Loop on. The duplicate keeps the default settings. The archive includes the embedded WAV and the original 0.3.0 manifest shape with no sample-region fields.

SHA-256 `3f7f8d35d5ceb433c3b2bf4f8f894ad5aaf65ee0f870d45fad3c2a9b4cfe80dc`

## Local performance baseline

In headless Chrome at 1440 × 1000, a scripted middle-button pan yielded a median frame interval of 6.1 ms for both 20 and 50 cards. The 95th percentile was 6.2 ms at 20 cards and 18.2 ms at 50 cards in the recorded run. The cards shared one audio source. These host-specific figures are starting measurements for comparison.

Three direct Web Audio decode runs on a 60-second mono PCM WAV took 92, 112 and 119 ms. The input file was 2.88 MB and the decoded mono sample payload was 11.52 MB at 48 kHz. Total browser memory and app import and storage overhead were outside the measurement.

## Milestone status

The local M1 checks and hosted CI passed for 0.5.1. The local and hosted tag inventories were empty on December 4. For M2, the automated sampler checks passed locally for 0.5.2. Listening, normal use and hosted CI for that candidate still need evidence before canvas acceptance work starts.
