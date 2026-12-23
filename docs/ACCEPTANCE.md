# Acceptance checklist (real hardware / real browsers)

Headless tests cannot prove these. Run through on Alex's machine and
the friend's Firefox, ticking date + build version for each pass.
Record failures with exact steps in the main chat / TEST_RECORD.

## Mic / audio interface recording
- [ ] Record a loop from mic/interface: level matches monitor, no
  clipping at normal gain, count-in lands on the bar.
- [ ] Overdub over the loop; undo overdub; extract layer.
- [ ] Two inputs selected at once (Audio inputs panel): both audible,
  level sane (mixed at 1/√n), no device dropout.
- [ ] Record onto a drum-rack pad and onto every pad.
- [ ] Panic during recording/feedback: sound stops, nothing restarts.

## MIDI controller
- [ ] Play an armed Synth/sample card from keys; velocity feels right.
- [ ] MIDI Learn a knob, turn the hardware knob: soft takeover (no
  jump), then follows; Settings → MIDI lists and clears the binding.
- [ ] Note Player Hold latch with real keys; Panic releases it.
- [ ] Scene launch from MIDI; footswitch pads (Perform → Footswitch)
  from keys 1–4.
- [ ] Unplug/replug the controller mid-session: no stuck notes.

## Firefox (friend's machine)
Automated: full e2e suite in headless Firefox 159 (0.261.1) —
334 passed / 34 failed / 3 skipped under parallel load; after solo
reruns and fixes, 3 still fail in Firefox only: drum-rack
slice-marker mouse drag (keyboard Shift+Arrow works), Chain lane
wheel-scroll (wheel zooms canvas instead), demo Randomize Ctrl+Z
undo. Check these three by hand on a real Firefox.
- [ ] Demo loads, Play sounds, Perform tabs work, no overlap/clipping.
- [ ] Zoom in/out then loop a card (the earlier zoom-then-loop bug):
  still plays in time.
- [ ] Files panel, Settings, segmented mode highlights render like Brave.
- [ ] Drop an audio file: card appears, detected BPM toast is sane,
  SYNC audibly locks to master.
- [ ] Export WAV/MP3/FLAC downloads and plays.

## Feel pass (Alex)
- [ ] Chain clip-launch: launch one lane alone, bring another in live,
  per-lane Clip ranges loop what they say.
- [ ] Draw filter: draw curve A/B, Morph knob + LFO on Morph sound
  like the picture.
- [ ] Auto BPM on a few known loops (incl. half/double-time traps);
  Detect button re-runs; beat marker drag fixes origin.
- [ ] Perform Decks grouping, Record loop target, knob-hold (H)
  against piano keys.
- [ ] Overview tiles at full zoom-out: nothing sticks out or clips.
