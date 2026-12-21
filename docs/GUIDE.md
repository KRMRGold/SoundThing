# SoundThing — user guide

Detailed how-to for every feature. For the short version, see the [README](../README.md).

## Play from the canvas

Drop a single sample onto a blank canvas and the whole card comes into view. Later drops keep your current view unless the new card lands off screen.

Zoom out below about 38% to see large names, source waveform previews and transport buttons; full cards return above about 42%, and in between whichever view you are in stays, so the tiles do not flicker near the boundary. Click **Play** on a sound card, Chain or Sequencer, or **Play groove** on a drum rack. Click **Stop** on that card to end playback. Sound, drum rack and Sequencer tiles also have **Arm** (red while armed), so MIDI/keys can be aimed without zooming in. Use **M** to mute a sound or rack while its transport continues. **Bypass** toggles an effect. The overview Crossfader has the same controls as the full card. A blank Chain or Sequencer needs a step or row first.

Click a card's **name** in this overview to zoom in and edit while the music keeps playing. Use **Fit View** to see the patch again. The overview follows the zoom level automatically. **Perform** still hides detailed controls when you zoom back in.

## Switch scenes while playing

1. Start any mix of loops, Chains, Sequencers and independent rack grooves. Open **Scenes** beside Stop in the bottom transport. Enter a name if you like and click **Capture playing**.
2. Change what's playing and capture another combination. The number beside each name counts the captured cards. Parts triggered by a Chain or Sequencer stay under its control.
3. Click a scene to queue it. By default the switch happens on the next four-beat master bar after the audio is ready. Open **…** beside the scene to choose **Next beat** or **Now**, or assign a color. Click the queued scene again to cancel, or choose another to replace it. Stop all and Panic cancel the queue.
4. Shared parts continue. Other loops and sequences stop, leaving effect tails. One-shots and manually played notes aren't captured. The scene uses your current sounds, tempo settings, effects and knob positions. Missing cards are skipped. Use **×** to remove a scene without deleting any cards.

Enable MIDI in Settings. Open **…** beside the scene, choose **Learn MIDI** and press a key, pad or controller button. Release and press again to launch. Clear the binding before reusing it.

The strip stays open while you play. Click **Scenes** again to collapse it. The lit pad matches the current combination. A pulsing pad with a progress line is queued. Drag pads into order, or focus a pad and use Alt + Left/Right. Right-click a pad or choose **…** to rename it, change color or timing, learn MIDI, update it from the currently playing cards, or delete it.

**Advance** is manual by default. Set a number of bars on a scene to queue the next pad automatically each time you launch it. For example, put Intro, Groove and Chorus in order. Set Intro to two bars and Groove to four. Launch Intro once. Chorus will keep playing until you switch again. Each bar is four master beats. The advance timing takes priority over the next pad’s normal click timing. Click a different pad to take over, or click the queued pad to cancel. Reordering or editing pads cancels pending transitions.

Turn on **Loop** in Scenes and drag the two arrows above the pads. With the range on Groove and Chorus, Intro plays once if launched with Advance enabled, then Groove and Chorus alternate. A pad with manual Advance inside a multi-pad loop plays for one bar. Put both ends on one pad to hold it. Use Left or Right on a focused handle for precise changes. Turn Loop off to restore normal Advance behavior. Master Record stays accessible with the strip open.

**Pin** a loop, rack, Chain or Sequencer (Pin in its header or overview tile) to protect it from scenes: manual, MIDI and automatic scene launches neither start nor stop a pinned card, capture and the lit-pad match ignore it, and Stop all / Panic still stop it. When a scene switch replaces a playing loop with another loop, the incoming loop enters at the outgoing loop's beat position — wrapped by beats when lengths differ, so a 6-beat variation entered at beat 7 starts at its beat 1 — and the two crossfade over 250 ms, so related variations swap mid-phrase instead of restarting.

Scenes save with the workspace and portable project. Pinned cards use format 69. Color, MIDI and click timing use format 59. Automatic advances use format 60. Loop ranges and Chain lengths over 64 beats use format 61. Finish recording before switching. For rehearsing a transition, sync your loops to the master tempo first. A free-running loop can drift from the bar.

## First prototype

- Add samples from **Files** or drop audio files straight onto the canvas. Drop a picture (PNG, JPG, WebP, or GIF) to turn it into sound: the card shows a thumbnail and an **Image sound** mode picker — **Spectrogram** (rows become sine partials, default), **Brightness scan** (left to right, brightness becomes pitch/volume), or **Raw bytes** (Audacity-style glitch). Changing the mode regenerates the sound; mode and picture save with the project (format 56).
- Drag across the waveform to select a region, or drag its Start and End handles. Playback continues while you drag. On release it keeps its place if it falls inside the new region, or picks up from the new start.
- Scroll on the waveform to zoom around the pointer. Middle-drag the zoomed waveform to pan, or use Shift-scroll or the bar under the time range. **Select all** (beside **Zoom to selection**) selects the whole waveform in one undoable step; **Zoom to selection** fits the selected region, **Full** fits the entire source while keeping the selection, and **↕** makes the waveform taller.
- Play the selected region in One-Shot or Loop mode.
- Drag a top corner **sideways** to set fade length. Hold Ctrl before dragging for fine control. Drag the round point on the ramp **up or down** to bend the curve. Zoom in if the fade is too short to show the point. Double-click the circle to reset the shape or the corner to remove the fade.
- Use **Ctrl + arrow keys** on the Start and End knobs to trim one decoded frame at a time. You can keep just one frame.
- Drag anywhere along the top of a sample/instrument region — or along the top of any drum slice — to set that region's or slice's nearest fade (in or out). Every slice shows its own fade line and curve circle; the small top triangles and the **Fade In**/**Fade Out** knobs still work for the selected pad, and double-clicking a triangle resets it. Slice flags still drag slice points. The shaded area previews the fade while you drag; release to apply it in one edit. Arrow keys on a focused handle move it in 5 ms steps, or 1 ms with Ctrl.
- Drag from the bottom edge of a selected region or slice to copy it to the canvas, another card, or a drum pad. The copy carries its fades. When appended to another sample, the fades stay with that clip.
- Follow each playing sound on its own waveform. The playhead wraps in Loop mode and holds on Pause.
- **Multi-playhead:** head 1 is the card region/tempo/pan. **+ Head** (under Start/End, up to **Heads 4/4**) adds extra heads H2–H4, each looping its own slice of the same audio: **start/end** (% of source), **speed** (0.25–2× on top of the card tempo, so SYNC/BPM still drives every head), **pan**, and **Rev** for backwards. Colored bands on the waveform show each head's region and colored markers track them live; heads feed the same card output, so wires, effects, mute/solo and the Crossfader treat the card as one. Editing or removing a head while playing applies immediately. Heads save with the project (format 65, only when present); Randomize rolls existing heads. The demo arp card ships with head 2 looping its second half backwards at half speed, panned right.
- Adjust **BPM**, **Beat Offset**, **Pitch**, **Gate**, **Pan**, **Width** and **Level** with the card knobs (in that order; **Level** last, after Width).
- Drag on empty canvas space with the left mouse button to box-select sound things; drag a selected sound thing to move the selection together. A selected card's outline ring uses that card's own color; cards with no color use the theme accent.
- Middle-drag the canvas background to pan around the canvas.
- Canvas overlay (Settings): **Grid** draws lines at every 120px intersection, **Dots** (default) shows dots exactly on those intersections, **Poles** draws thick round horizontal rails every 480px — cards sit on a pole like a shelf (bottom edge snaps to the pole top, x still snaps to 120px), and Arrange puts each row on a pole. **None** hides the overlay. Tiles are not an overlay mode: the theme **Canvas style** (Settings → Theme, or the playground Theme tab) is either **Canvas** or **Canvas tiled** — a checker-garage floor in the theme **Tile dark** / **Tile light** colors sitting *behind* the grid, dots or poles, so with **None** you get just the tiles. The canvas style, overlay and tile colors are all part of the theme, so picking a theme switches them together. Cards snap to the grid/tile intersections when dragged or Arranged in Grid/Dots or on a tiled canvas (plain Canvas + None turns snapping off); drag cards near one another to snap their edges together. Cards make room when imported, opened or expanded.
- Click the **dice** in a card header to **Randomize** it: settings roll in musical ranges (pitch near the original, levels tame, a synced loop keeps its region and rate), bypassed effects/modulators switch back on, and the whole roll is one **Undo** step. Drum racks instead have dice buttons labeled **Knobs** (Randomize knobs) (every pad's level/pitch/gate/fades/envelope) and **Pads** (Randomize pads) (shuffles which sound sits on which occupied pad; empty pads stay empty and the groove follows each sound).
- Use **+** to duplicate a card or **×** to delete it. Drag a box around several cards and press **Delete** or **Backspace**. One Undo brings the group and its connections back.
- Use **Undo** and **Redo** in the toolbar or press Ctrl/Command+Z and Ctrl/Command+Shift+Z. Ctrl+Y also redoes an edit. History holds 200 edits for the open project. Reloading or switching projects starts a fresh history.
- **New** (Project toolbar group and Settings) starts a blank project after confirming; the current canvas is kept under **Restore previous workspace** in Settings. Settings → Project starts with **New**, **Save**, **Save As**. **Save** (Ctrl/Command+S) overwrites the current project — no picker when the file/name is known (download browsers re-download the same name). **Save As** (Ctrl/Command+Shift+S) makes a new named copy.
- Mouse wheel zooms the canvas even hovering a card; over a waveform it zooms the waveform instead (inner lists still scroll). **W A S D** always pans (Shift: fast) — those keys are reserved for the canvas and never play notes or pads. **Arrange** (View) lays sound cards out grouped by named color on the left (stable color order every time), each group a grid sized by its count (2 cards = 2×1, 4 = 2×2, 6 = 3×2), modulators in a count-sized grid to the right (same column/row rule) with an effects grid below them; Chain/Sequencer/New Sound sit in the sound zone. Name a color in the card color popover to make it a group (e.g. blue = Drums). **Select all** (View, or **Ctrl/⌘+A** outside text fields) selects every card; **Zoom selection** (View, or **Shift+F**) fits the selected card(s) in view.

## Card names

A **sound card** is any tile on the canvas. A sound card with audio does both jobs at once: it plays/loops its waveform from the transport strip and plays pitched notes from the slim keys and ADSR below — no converting. A **drum rack** holds pads, and a **blank card** has no audio yet. A **pad** is one slot in a drum rack and a **bank** is one group of up to 16 pads.

## Play a sound card as an instrument

1. Every sound card already has keys: waveform on top, then the transport strip (Play/Stop/Mode/**● Rec**/**From**/SYNC) above the **Start**/**End**/fade knobs, then **BPM · Beat Offset · Pitch · Gate · Pan · Width · Level** knobs with **M**/**S** (mute/solo) stacked at the end of the row, then the slim keys strip and ADSR knobs — all visible, nothing to convert.
2. Select the card or use **Arm** to keep sending notes to it while you work on other cards. Loop playback and pitched notes work on the same card at the same time.
3. Click or tap the card's piano keys to play it directly. You can also use computer keys `E F T G Y H U J K` for D♯4 through C5 (W A S D pans the canvas instead; lower notes are on the piano strip and MIDI), or open **Settings**, choose **Enable MIDI**, and select a connected keyboard.

**Root note** is marked on the keyboard strip. The one **Pitch** knob transposes both loop playback and notes in semitones and saves with the card. The **BPM** knob is one tempo for the whole card: notes play and loop at the same speed ratio as the loop side (manual BPM, SYNC repitch, or a sync link), so turning it speeds/slows held and new notes too — key pitch and the Pitch knob ride on top. A MIDI pitch wheel adds up to two semitones of bend. **Hold** offers Play through, Gate, or Loop held. Gate releases the note when you let go of the key. The keyboard strip spans C3 to C5, and the root/last-note readout (for example **C4 · Root note**) sits beside Hold. Envelope graph plus **Attack · Decay · Sustain · Release · Velocity** knobs are always visible below the keyboard; right-click an ADSR knob (or wire an LFO/Automation to it) to modulate it — the live value rides the knob readout and applies to the next notes. The **Gate** knob sits after **Pitch**, then **Pan**, **Width** and **Level** last, in the BPM · Beat Offset · Pitch · Gate · Pan · Width · Level knob row (Mute/Solo stacked at its end) and caps how long a note holds, as a percent of the sample region (100% = full, default); at the gate point the envelope release stage starts, even if you keep holding. Gate can be modulated like the ADSR. The waveform itself follows the fades and gate: the bright waveform shrinks with fade in/out (curve included) and chops at the gate point (red line) — on sample/instrument regions and per drum slice.

SoundThing reconnects MIDI automatically when the browser has saved permission for this site. A click in the app may be needed to start browser audio after reload.

## Sync a loop to master tempo

1. Set master **BPM** in the footer (type it, or press **Tap** in time — taps are averaged, a pause resets) and choose **Loop** on the sound card.
2. Press **SYNC** (in the transport strip: Play/Stop/Mode/**● Rec**/**From**/SYNC) to beatmatch to master BPM; pick **Beat** or **Bar** launch quantize, hold **− / +** to bend tempo temporarily.
3. Press **Play**. Trim rhythmic regions to whole beats for consistent repeats.

Repitch changes the loop's speed and pitch together, and instrument notes on the same card follow the same ratio. The card's **BPM** knob (or exact playback BPM field) is always visible; turning it while SYNC is on frees the loop, and it sets speed manually, keeping position while pitch follows speed.

Turn **Beat Offset** up to move a loop later or down to move it earlier by up to half a beat. Hold **Ctrl** while dragging for finer adjustments. Double-click the knob or press **0** while focused to reset it.

Once a loop has tempo (SYNC pressed, or BPM/Beat Offset adjusted), a dashed beat line shows on the waveform (no Beat 1 box/flag to drag); **Beat Offset** shifts phase against the master/linked grid.

For an ongoing link, drag the purple **Sync** output on a reference loop to the purple input on a follower loop (SYNC off on the follower). Followers match its BPM and phase; remove the wire to unlink at the current BPM. Projects save the group.

## Turn a loop into drum pads

1. Select a region on a sound card and choose **Create drum rack**. SoundThing places detected hits on pads in a new card.
2. The rack shows **32 pads** at once (two banks of 16 stacked). Set the bank count with **Banks** (2, 4 or 6) and switch between pages of 32 pads. Slicing opens more banks when needed. Select or arm the rack for keyboard or MIDI playback. The first 92 pads use MIDI notes 36–127, and pads 93–96 use MIDI notes 32–35.
3. Click a slice to select its pad. Drag the flag to trim its start and the right edge of the selection to trim its end. The slice controls in the right panel have exact **Start** and **End** fields. Double-click inside a slice to split it and put the new part in the first free slot. A split can open another bank. Existing pad assignments stay in place.
4. Drag a filled pad to move or swap it. Hover over another page while dragging to reach its pads. Drop a pad on empty canvas to copy its audio to a sample card. While zoomed in, selecting a pad brings its audio into view at the same time scale. **Full** returns to the entire waveform.
5. Set the rack's **Default** to **Trigger** to play through once, **Gate** to release early when you let go, or **Loop while held** to repeat until you release the pad, key or MIDI note. Pads sit on the left of the card; the panel on their right holds the selected pad's controls — fades, pitch, ADSR, **Gate** length (percent of the slice the pad holds before its release stage; 100% = full) and trigger-mode override, always visible with no heading or box — and the slice controls, also always visible with no heading or box (including **Mute group**, to make pads stop one another, such as open and closed hi-hats). Top row is **Pad level**, **Pad pitch**, **Gate**, **Pan**, **Width**, **Rack level**; **Fade In**/**Fade Out** sit beside **Pad start**/**Pad end** below it, pad ADSR are knobs under the envelope graph, and **Sensitivity** is a knob under **Slice by** (Transients mode). pad **M** over **S** stacks under Pad level and rack **M** over **S** stacks under Rack level, so placement tells pad from rack. The waveform shows one signed envelope across all source channels without altering stereo playback.
6. Drop an audio file or a selected waveform region onto any pad. **Clear sound** removes the dropped audio and restores the underlying slice if there is one. Or record onto any pad — empty ones included: select the pad, choose **From** (Mic / audio input uses the inputs enabled in Settings, **Other cards**, or one named card), press **● Rec pad**, then **Stop and save pad**. The take replaces that pad's sound and keeps its level/pitch/gate/fade settings.
7. **Rack sequence**: select a pad, click steps in the **Sequence** strip along the bottom of the card to put that pad on those steps (16th notes, 4–64 steps; click-drag paints steps on/off), then **Play**. The groove loops at the master BPM and pads stay playable live over it, like a sampler with a loop inside. A step with another pad shows a mark underneath. Moving a pad carries its steps with it.

## DJ sync

Every playable loop surface has a **SYNC** strip; on sound cards it is part of the one-row transport strip (Play/Stop/Mode/● Rec/From/SYNC Bar −/+, overdub hint below). On a sound card in Loop mode, SYNC beatmatches playback to the master BPM (repitch from Original BPM), launches quantized to the next **Bar** (or **Beat**), and phase-locks to the master beatgrid (Beat Offset sets phase). Hold **− / +** to bend tempo temporarily and release to return to beatmatch. Chain, Sequencer, and rack-groove SYNC launch quantized to the master clock (Chain also follows master BPM); bend shifts their next tick, Beat Offset knob sets phase. DJ sync settings save in project format 52.

On a Sound card, **Drag audio** and **Create drum rack** sit above the waveform. Reverse, Normalize and Trim silence sit above playback. For overdubs, select a card in **From**, play that source and check the input meter. Use Loop mode on the destination to record a pass.

## Chain card

Choose **Chain** in the toolbar, then **+ First step**. Pick a sound, rack, Sequencer or another Chain. Use **+ Step** to continue down or **+ Pause** for silence. Drag a step by its name to move it, or focus the name and use Alt + Up/Down. Alt + Left/Right moves it to another lane. Scroll down for more steps or across for more lanes. A progress bar follows the current pass.

- **bt** sets beats per pass. **×** sets how many passes to play. A four-beat step at ×2 lasts eight beats. The next step starts after those eight beats. Explicit repeats restart the source. Adjacent copies with no repeats keep the original continuous playback.
- **+ Parallel lane** adds an independent loop. **Total** follows the sum of the steps, including pauses and repeats. New sounds use the selected duration at the current speed and tempo, rounded to a quarter beat within 0.25–64 beats per pass. Edit the total to override it. Choose **Auto** to follow the steps again. Shortening it cuts off later steps. A longer length leaves a silent tail. **M** mutes one step and **■** stops one lane.
- A nested Chain starts with the length of its longest lane. Adjust the parent step to let it run longer or shorter. Each child keeps its own clock. Shared children keep running until the last parent releases them. A child you started independently stays under your control. A Chain cannot include itself, even through other Chains.
- A rack with a programmed groove plays that groove. Other racks play their slices in order. The Sequencer still triggers individual steps. Scenes capture just the top-level players, so launching a scene does not start their children twice.

Existing Pattern cards open as Chains with the same names, lengths and parallel parts. Nested Chains, Sequencer steps inside Chains and explicit repeat counts use project format 60.

## Sequencer card (channel rack)

Add a **Sequencer** card from the toolbar. Each row is a drum rack, sound card, or effect card (add with **+ Row** or drag the card in; the same card can be added several times — duplicate rows keep independent steps and mute); click steps to trigger that row — a rack row restarts its groove, a sound-card row plays its root note (note wires layer as usual). **Effect rows** sequence how a sound changes: **Gate** runs the effect only on on-steps (bypassed between), **Toggle** flips its bypass on each on-step, and **Lock** parameter-locks one knob per step — pick the parameter (Mix, Cutoff, Drive, Decay…), set the paint slider, then click-drag steps to write that value into them (step fill shows the value; off-steps return to the card's own setting). Effect rows drive the whole effect bus and never change the card's saved settings: stopping the Sequencer, muting, or removing the row hands the effect back exactly as it was. Steps are 16ths on the master BPM, 4–64 long (click-drag paints steps on/off, FL-style); **M** mutes a row live and silences a groove it started. **Arm** the card for MIDI: note 36 triggers row 1, 37 row 2, and so on (an effect row gates/locks while held, Toggle flips). Use Chains for longer phrases and Scenes to switch combinations. **Panic** stops sequencers and rack grooves too. Sequencer cards and rack grooves save in project format 51 (over 32 steps: format 55, effect rows: format 63); older projects load unchanged.

## Browse and save samples

- **Files** is a Renoise-style browser: **Recent projects** at the top (click to reopen; projects saved/opened through a file picker reopen directly, downloads ask you to choose the file again; **Clear** empties the list), then **In canvas** sounds (click one to select and zoom to it), then **---**, then your sample folder below. Recent projects also live in Settings → Project.
- Open **Files** and click **Choose folder…** (or **Add files…** to pick several sound files at once), or drop a folder from your file manager into the panel. **↑** moves up one level. At the top of the folder you opened, it opens the chooser so you can select its parent. Use **Filter this folder** to narrow the list. Closing Files gives the canvas its space back and keeps your place.
- Use the play button on a row to preview that sample. Drag the sample onto the canvas to place it where you drop it. Click the filename or press Enter on it to add the sample near the center.
- Drag a waveform selection or a populated drum pad into Files to save that audio as a WAV with its fades. For a selected sound card, **Save selection…** in Files does the same thing.
- Select a single card and click **Save card…** to save an editable `.soundthing-card` preset with its audio. Open it from Files or drop it onto the canvas to add a separate card. A preset saves the individual card's settings and assets. Use a project save to keep connections between cards and MIDI assignments.
- Use **Save in folder** to grant write access when your browser offers it. A drag saves immediately when access has already been granted. Existing files keep their names and new exports get a numbered suffix. With a read-only folder, use **Save as…** or **Download**, depending on what your browser supports.
- Brave may label its folder picker **Upload**. SoundThing uses the files locally in your browser. Choose the folder again to pick up changes when using this picker.

## Make, combine and record sounds

- **New sound** starts as a creation card: draw a waveform, record, make a tone or noise, or open/drop a file, set Pitch/Pan/Width/Level, then **Make sample card** spawns a separate playable sample card beside it carrying those settings; the creation card stays so you can keep playing around and make more. Dragging the creation waveform always draws, no need to press **Draw** first.
- **Alt/Option-drag** on any sound-card or drum-pad waveform to draw directly on it, rewriting the samples under the stroke (plain drag still selects regions/slices/fades). Scrolling over a waveform zooms the waveform around the pointer (canvas zoom elsewhere); **−/+** buttons zoom it too. Select part of a waveform and use **Zoom to selection** to focus on it. Use **Drag audio** to copy the selection onto a blank card or the canvas. Drop it onto a sound card to append it. Open the card’s clip list to reorder or remove clips. The card plays the clips in sequence.
- **Silence selection** quiets the selected audio while keeping the timing. **Keep selection** trims the card to that audio. On a loaded drum pad, **Silence pad** quiets just that pad.
- **Add a gap** inserts silence at a time, before or after the selection, or between clips. The current selection stays selected. A gap inserted inside or at its edges extends the selection, and one inserted earlier shifts it. Waveform zoom and expansion are retained. The gap controls show insertion time, silence duration and resulting length. Undo restores the previous audio.
- **Reverse** flips the audio on a sample or instrument and moves the selection with it. Open a drum pad's sound panel and use **Reverse pad** to flip that pad. Audio edits support Undo.
- **Normalize** brings the loudest sample in the selection to −1 dBFS. Use **Normalize pad** in a pad’s sound panel to normalize that pad independently. The edit keeps the selection and supports Undo.
- Use **Level** to raise playback up to +6 dB. Level changes playback gain, while Normalize edits a private copy of the selected audio.
- **Settings → Audio inputs** lists every microphone/interface input with a live level meter while Settings is open (allow mic access once to see names). Enable as many as you like at the same time — mic recording, overdub, and New Sound record mix the enabled inputs together; the enabled set is remembered in this browser. With none enabled (or all enabled inputs unplugged), recording falls back to the system default.
- Open **Record** (its options open upward from the bottom transport) and choose **SoundThing** to capture the app’s mix while you play. Choose **Microphone / audio input** for a connected input or **Shared audio** for a source offered by your browser. Those two modes can also include the SoundThing mix. **Stop recording** adds a playable card.
- The toolbar and recording cards show a red indicator, elapsed time, and a live waveform as soon as capture starts. Fixed loops and layers also show progress through the take.

## Recover something you just played

Choose **Record → Recent audio**. SoundThing keeps up to 60 seconds of its stereo master mix in memory on browsers with AudioWorklet. It never opens the microphone for this. The view ends near the last sound and preserves rests between sounds. Switching projects or reloading clears history.

The waveform stays still while you work. Scroll to zoom, drag to select, then **Preview** or drag the lower edge of the selection onto the canvas. **New Sound** adds the selection as a normal card. The initial selection covers everything available. **Capture last 30 s** appears for longer takes. **Refresh** replaces the view with the latest audio. Only audio you add to a card is saved with the project.

## Record a live loop

1. Choose **New card**, then open **Record loop**.
2. Select **SoundThing mix** to capture what is playing, or **Mic / audio input** to record a new part while the current loops keep playing.
3. Choose **Manual**, click **Start loop recording**, and finish with **Stop and loop**. For a synced take, choose **1**, **2**, **4**, or **8 bars** and click **Arm loop**. Recording starts on the next bar and finishes automatically.

The same card begins looping as soon as SoundThing prepares the take. **Cancel take** leaves it blank. Undo restores the blank card after a successful recording. Fixed takes follow the master clock. You can save both kinds of recorded loop like any other sound card.

To flatten a performance, add **Sound**, open **Record** and choose **Resample master (WAV)** as the loop input. Choose manual or a bar count and start the take. With manual length, use **Stop and save**. The new loop contains the mix after master EQ and limiting. It starts stopped so it won't double the live mix. Playing it through the same master settings applies them again.

For hands-free recording, open **MIDI Learn** inside **Record loop** and learn **Record** with a MIDI key, pad, or momentary CC button. In **Manual**, press once to start and again while recording to finish the loop. With a fixed bar count, press once to arm the take. SoundThing starts at the next bar and finishes automatically.

Once the take starts looping, the same button becomes **Overdub**. Each press arms one pass at the next loop boundary. A mic take keeps **Mic / audio input** as its overdub source. A mix take defaults to **Other cards**. You can change it in **Record from**. Saved projects keep the binding, and undoing the first take restores the blank card's recording setup.

## Overdub a loop

1. Set a sound card to **Loop**. Playback can be stopped or running. In the transport strip **From** menu, choose a named sound card or drum rack to record just that card. **Other cards** captures the rest of the canvas together. **Mic / audio input** records a connected input.
2. Click **● Rec**. If stopped, playback starts first. The next loop boundary begins a single recording pass. Stop cancels the take. The card shows when it is armed, when it is recording one loop, and when the layer is added. Card inputs capture audio before filter routing. Deleting the selected input card during the take cancels it.
3. The loop shows how many layers you added. Click **Undo last layer** to remove the latest layer while the loop keeps playing. Repeat to step back through earlier layers. The toolbar undo and redo can also reverse those edits in the current session.

Saved projects keep the overdub history in archive format 7 or newer.

## Control a loop with MIDI

1. Set a sound card to **Loop**, open **MIDI Learn**, and enable MIDI if prompted.
2. Click **Learn** beside **Play / Stop**, **Overdub**, or **Undo overdub**, then send a MIDI note or press a momentary MIDI CC button. Click **Clear** to remove a binding.
3. Use the mapped controls from the selected MIDI input. **Overdub** uses the card's **Record from** choice. Unmapped notes still reach the instrument or drum rack. The toolbar's MIDI channel filter applies to performance notes. Each loop mapping listens on its learned channel.

Mappings and the chosen overdub input are saved with the project in archive format 8 or newer.

## Route sound through effects

1. Choose an effect in **Effects & modulation**. Drag a wire from the right edge of a sound card onto the effect card — dropping anywhere on the card body connects it (the card highlights while you drag), no need to land exactly on its input port — or use the sound card's **Output** menu. The same body-drop works for note, modulation, sync, and sidechain wires, in either drag direction.
2. Use the same wire or menu to chain effects, such as **Sound → Delay → Reverb**. Several cards can feed the same effect.
3. A filter gives you low-pass, high-pass and band-pass modes with **Cutoff** and **Resonance**. On a Delay card, **Time** sets the note division and shows its interval at the master BPM. **Feedback** sets how much of each echo repeats. **Mix** blends the echoes with the incoming sound.
4. **Bypass** passes audio dry through that stage. Choose **Master** in an **Output** menu to send that card directly to the mix. Deleting an effect connects its inputs to the next stage. Chains and settings save with the project.

**Distortion** uses **Drive** for saturation, **Tone** to shape the highs, **Output level** for the whole stage, and **Wet / dry** to blend with the original signal. **Compressor** has **Threshold**, **Ratio**, **Attack**, **Release**, and **Makeup gain**.

The **Master** meter in the footer shows the peak level. **Clip** lights when the signal reaches 0 dBFS and stays lit until you click it. If it lights again, lower the levels of sounds contributing to the overload.

### Connect loop timing and sidechain triggers

**Stretch** beside BPM compensates for playback speed so the recording keeps its pitch. The Pitch knob still transposes it. Try small tempo changes first. This real-time pitch shifter can soften attacks or add a flutter at large speed changes.

Choose **Crossfader** from the Effect menu, then check the sounds or racks for A and B. Assigning a card to the other side moves it. Once both groups have members, drag the slider to blend them. The mix follows the handle while you drag. Release to save the position as one undo step. Double-click to center. Playback continues on both sides. The center uses equal power, so each group is about 3 dB lower. Removing a whole side bypasses the blend.

On a sound card in **Loop** mode, **Loop crossfade** blends the audio around each wrap while preserving the loop length. **Auto** keeps the original automatic de-clicking. Set **0 ms** to turn seam processing off, or choose up to **250 ms**. Short loops limit the blend to half the loop on each side. Fade In and Fade Out still apply independently.

Give two loops tempo (press **SYNC** once on each, then turn it off on the follower; BPM knob is always on the card), then drag the purple **Sync** output on the reference loop to the purple input on the follower. The follower shows its linked BPM and a **ratio** picker (2/3, 3/4, 1, 4/3, 3/2, 2×): follower BPM = reference BPM × ratio, so 3/2 against a 120 BPM lead runs at 180 for polymeter. Changing the ratio resets the follower phase. Remove the wire to disconnect it.

Choose **EQ** in **Effects & modulation** for a 4-band parametric EQ (low shelf, two peaking bands, high shelf). Drag the colored band points on the big response graph (sideways for frequency, up/down for gain), or select a band and use the Frequency / Band gain / Q knobs — Q applies to the peaking bands; shelf slope is fixed. The live spectrum behind the curve shows the signal through the card. Band frequency and gain can be modulated, and the Gain knob in the same knob grid trims the output (every effect card keeps Gain with its other knobs).

Choose **Resonator** in **Effects & modulation** and feed it transients (hats, taps, a drum loop): parallel tuned bandpasses ring at the chosen notes. **Mode** is **Single note**, **Fixed chord** (click keys on the C3–C5 strip to toggle chord notes), **Harmonic series** (root plus its first six harmonics), or **MIDI chord** (**Arm** the card, then hold computer keys E–K or MIDI notes — the bank retunes to the held chord and falls back to the root on release). **Decay** sets ring time, **Damping** shortens and darkens it, **Brightness** opens the wet tone, **Mix** blends wet/dry, and **Gain** trims output — all in the knob grid, Decay/Damping/Brightness/Mix/Gain modulatable. Resonators save with the project (format 62). The demo hats feed a Resonator tuned to A minor.

Choose **Tape** in **Effects & modulation** and route a loop through it: a rolling tape buffer you can scrub. **Speed** runs −200%…200% (negative is reverse, 0 is a scrubbed standstill) and pitch follows speed; **Reverse** flips direction. **Stop**/**Start** glide the tape to silence and spin it back up over the **Glide** time — the classic tape-stop. **Hold** freezes a short grain in place while the input keeps recording underneath. **Wow** adds bounded-random speed drift plus wow/flutter, **Warmth** rolls off highs and saturates, **Mix** blends wet/dry, **Gain** trims output. Speed/Glide/Wow/Warmth/Mix/Gain are modulatable, Tape works as a Sequencer row (Gate/Toggle/Lock), and it saves with the project (format 64). Bounded-random values per parameter at musical intervals are the existing random/sample-and-hold LFO shapes mapped to any knob.

Choose **Recorder** in **Effects & modulation** for an OP-1-style tape deck: route any cards into it, pick one of its **4 tracks**, and press **● Rec** to tape the input onto a 30-second tape. **Play**/**Stop** run the transport, the position slider scrubs (drag it while stopped to hear grains), **Loop** repeats the **Loop start**/**Loop end** region, and **Reverse** flips direction. **Speed** (−200%…200%) changes playback *and* recording speed with pitch following, so recording slow and playing fast pitches up. Overdubbing mixes new input over the old track: **Feedback** sets how much of the old take survives each pass (80% stacks and fades, 0% erases), **Input** sets record level, **Monitor** passes the input through while you record, and **Mix** sets tape playback level. Each track row has mute, waveform, **Level**/**Pan** for the selected track, **Lift** (turns the loop region into its own sound card) and **×** to erase. Add more Recorder cards for independent decks. Speed/Feedback/Input/Mix/Gain are modulatable, Recorder works as a Sequencer row, and tape tracks save inside the project (format 66). The demo arp is wired into an empty Recorder, ready to tape.

Press **Make synth** on any sound card (beside **Create drum rack**) to turn the current selection into an editable synth. It analyzes the root pitch (autocorrelation, refined by spectral peak), one stable cycle as 16 harmonic amplitudes, and the amplitude envelope, then spawns a **Synth** card beside the original — the sample card is untouched, so you can hear both side by side. On the synth card, drag the harmonic bars to edit the spectrum, play the C3–C5 keys at any pitch for any length (ADSR shapes the note), or **Arm** it for MIDI/computer keys (E–K). **Attack/Decay/Sustain/Release/Brightness/Mix/Gain** are in the knob grid and modulatable; Mix below 100% blends a wired input through dry. No clear pitch (noise, drums) still spawns a synth with a default root and says so. Synth cards also come from **Synth** in the Effect menu, work as Sequencer rows, randomize (spectrum + envelope, root kept), and save with the project as parameters only, no audio (format 68).

Choose **Ducker** in **Effects & modulation** and send the sound you want to turn down into its audio input. Drag the orange control output from your kick or drum rack to the Ducker's orange input, or select that card under **Sidechain**. **Amount** sets how far the volume drops. **Release** sets how quickly it recovers. The trigger keeps playing through its own audio route. Select **None** to clear the trigger. Or set **Mode** to **Rhythm** for tempo-synced ducking with no sidechain source: **Division** (1/16–1 bar at the master BPM) sets how often it ducks, **Shape** picks Pump (duck on the beat, recover over Release), Gate (ducked half the cycle), or Swell (gradually ducks, snaps back on the beat), and **Amount** is the depth.

### Layer instruments with note wires

Drag the orange dotted **note output** on an instrument or drum rack onto another instrument or rack card (anywhere on its body), or use the card's **Notes** menu. Playing the first card (computer keys, MIDI, or a Sequencer trigger) plays every linked card with the same notes and velocity, each through its own audio routing and effects. Links can fan out and chain; cycles are safe and never retrigger a card. Note wires save with the project (format 48).

### Modulate knobs

Right-click a supported knob (or focus it and press Shift+F10) and choose **Add LFO** or **Add Automation** to create an already-mapped card. It starts bypassed so the sound does not jump; click Bypass to enable it. Right-click the mapped knob to remove the mapping. Alternatively, choose **LFO** or **Automation** from **Effects & modulation**. Drag **Map to** directly onto a compatible knob, or use the adjacent target menu for keyboard access. The blue card ports still support wiring. A blue indicator and live readout follow the modulated value while the saved knob setting stays independent; bypass or remove the mapping to return to the saved setting. For a card with several available knobs, the wire opens the parameter choice. One modulator can drive several knobs, several modulators can share a knob (offsets sum), and LFOs can modulate their own/other LFOs' Rate and Depth.

- **LFO** moves the target around its saved setting. Set its shape, depth, and rate in Hz or musical divisions. The preview shows the signed offset as a percentage of the target range and the duration of one cycle.
- **Automation** loops 4, 8, 16, or 32 editable steps over one, two, or four bars at the Master BPM. Click or drag in the graph to edit values; use Step values for keyboard-accessible sliders. **Step** holds a value and **Ramp** blends between steps. Changing resolution resamples the existing cyclic curve; Undo restores the original grid. The playhead follows the audio clock when the modulator is mapped and enabled. Mapped destinations show their parameter ranges.

Targets include sound-card Level/Pan/Width, instrument ADSR and Gate, sample Start/End, filter/comb/formant controls, delay/reverb/ducker controls, distortion/compressor/limiter controls, and every effect's Gain. Bypass the modulator or remove a mapping to return that knob to its saved value. Projects save the modulators, patterns, and their mappings.

### Watch the live signal

Click **Scope** beside the **Master** meter. Choose **Master** to see the full mix, or **Selected card** and select a sound or effect card to see its output. The scope follows the selection while it stays open. Click **Scope** again to close it.

### Use convolution reverb

Choose a space or texture from **Impulse**, use **Load file** to pick an audio file, or use the visible **Drop audio here** impulse waveform area. Drag a selected waveform region or a populated drum pad onto that area. The Reverb card uses that region and its fades. Recorded and generated sounds work the same way.

**Decay** shortens the impulse, **Pre-delay** delays the wet signal, and **Mix** blends it with the dry signal. Each kernel uses up to the first eight seconds of the selected audio. SoundThing keeps the original audio intact and bundles custom impulses with the project.

## Project files and browser storage

A `.soundthing` file is a ZIP-based project archive containing a versioned JSON manifest, the workspace layout and sound-thing sampler settings, and the audio assets used by the project. It is self-contained: moving the project file to another device does not require the original audio files or the browser's existing database.

The canvas also autosaves to a local IndexedDB copy for the same browser profile and site origin shortly after every change (including un-made New Sound drawings and staged files), so reloading restores it as left (cards appear immediately from saved waveform peaks; each sound decodes on first play, select, hover, or edit, so large projects open fast); saving a project file is still the way to keep or move work. Autosave failures (for example full browser storage) are reported as a toast, and the footer warns while storage is at risk. When you open another project, SoundThing asks before replacing unsaved changes and keeps the previous canvas in one recovery slot. **Restore previous workspace** swaps the two workspaces, even after a reload.

Identical audio bytes share one stored copy. Each sound card keeps its own name, region, playback settings and position. If an older workspace refers to audio that was moved before SoundThing made a managed copy, first return those files to their original locations.

- **Settings → Performance → Adaptive visuals** (Auto by default): under sustained heavy load SoundThing slows visual refresh — meters, playheads, spectrum, scope — in steps so audio and clicking stay smooth, then recovers when load drops. A small **Perf** indicator shows in the footer while throttled. Audio quality is never changed; set it to **Off** to always run visuals at full rate.

Open **Settings → Storage** to see the stored audio used by the project, protected by saved workspaces or undo history, and eligible for cleanup. **Clean unused audio** asks before removing unused browser-stored audio. It does not save or download a project or delete your original files. Stop playing and paused sounds, and close other SoundThing tabs before cleaning.

**Protect browser storage** asks the browser to keep the local copy. Clearing site data can still remove both workspace slots. Keep the downloaded `.soundthing` file somewhere safe.

Sample-only projects without tempo settings use archive version 1. Instruments require version 2, tempo settings version 3, and drum racks version 4. Blank cards, combined regions, and racks with a custom pad count or dropped sounds use version 5 and open in SoundThing 0.14.0 or later. Single-stage filter routing is supported from version 6. Filter chains use version 17 and open in SoundThing 0.37.0 or later.

Projects that use **Loop while held** on a rack or individual pad require SoundThing 0.47.0 or newer (archive version 23). Patterns with a resolution other than eight steps require SoundThing 0.49.0 or newer (archive version 24). Other projects continue to save in the earliest format that supports their settings.


### Canvas performance controls

Double-click a card name to rename it or use the color swatch to change the border. Sound cards have Mute (M), Solo (S), Pan and Width. Width is 100% by default, 0% sums to mono, and values above 100% widen stereo. Mono audio keeps its level. Map automation or an LFO to Pan or Width using the same controls as Level. Width applies before Pan, after the single-card and overdub capture taps. Master recording follows the audible mix. Muting and soloing gate the sound's output and its sidechain feeds while playback continues.

Wires hang like patch cables between the big ring ports; a wire into its own card (self-modulation, self-feedback) loops below the card. Hover a wire to see its signal type, connected cards and any mapped knobs. To remove a wire: right-click it and choose **Delete**, click it and press the × that appears (or Delete), click either port and use **Remove** in the port's wire list, or drag the target end onto empty canvas. Wires have a wide invisible hit area and highlight on hover, so they are easy to grab. Audio returns to Master. Disconnecting a modulation wire removes all mappings between those two cards.

Use ⧉ or Shift-click + to duplicate a sound card with settings intact. On a selected Sound card, these also copy the other selected cards just like Ctrl+D. Select the whole patch first. Internal connections follow the copies, while links to unselected cards keep their targets. Plain + makes a single variation. Copies start stopped and omit exclusive MIDI mappings, external tempo references and solo state. Wires hides visual connections without changing routing. The top bar is **Project** (left), **Add** (middle) and **View** (right). Transport lives in the bottom panel: **▶ Play** starts every loop, Chain, Sequencer and rack groove, **■ Stop** stops them (effect tails keep ringing), beside Metronome, Count-in, Record and **Panic**, then master BPM/Tap and Master EQ/Limiter. Status messages appear as a short-lived toast above the bottom panel instead of permanent footer text. **Panic** stops everything now: Chain playback, sample loops and players, held notes and drum pads, the metronome, and delay/reverb/feedback tails ringing inside effects. **Protect local storage** in Settings (beside Save/Save As) asks the browser to keep SoundThing's local projects/samples instead of auto-clearing them, and reports the result (protected, declined, or already protected) in place. The footer only warns when storage is at risk (protection denied/unavailable, nearly full) or autosave fails; clicking the warning opens Settings.

Reverb Wet/Dry become independent when either knob is edited. Legacy linked Mix modulation behaves as before until an independent setting is saved. Independent gains use archive format 26.

Alt-click a supported knob or press Alt+B while focused to bookmark its position (up to eight). Click a dot to recall. Shift-click or Delete removes a bookmark. Resetting the knob keeps its bookmarks. Drum pad Level, Pitch, Fade In and Fade Out each keep their own bookmarks. These follow the pad sound when you move it, and projects and card presets preserve them.

Each modulation destination has a strength from 0–100% and independent inversion. At 0%, the saved target value is unchanged; at 100%, the prior full-range behavior is preserved. Inversion reverses LFO polarity or mirrors a pattern's normalized values. Archive format 28 stores nondefault mapping amounts. Use Perform to temporarily hide detailed editors without changing sound or settings. 

Shift-click or right-click a waveform fade handle (or focus it and press C) to cycle Smooth, Linear, Slow and Fast curves. Drag the handle to change duration. Smooth is the original taper; nondefault fade curves use archive format 29.

Use the small minus/plus and lock icons by a card's name to collapse its editors and prevent manual dragging. These view controls are session-only; automatic layout may still reposition a locked card to avoid overlaps. Hover a wire to highlight its endpoints, or click a mapped parameter's name to center its target card. Fullscreen is available where the browser supports it.


## Demo, shortcuts, duplicate, master volume

- **Demo project**: the first visit (no saved workspace) loads a small demo — synthesized bass/hats/arp merged sound cards (loops + keys), a one-shot pluck card played from its C3–C5 keys, and a drum rack (kick/snare/hat/clap pads with a built-in groove). **Chain 2** nests inside **Chain 1** (bass against a 6-beat arp lane, repeated every bar) with hats in a parallel lane; the **Sequencer** triggers the pluck root, restarts the rack groove each bar, and locks the Delay Mix up on offbeats; a **Crossfader** blends bass/hats (A) against arp/drums (B); Filter (LFO on cutoff), Delay, and a Resonator ringing an A-minor chord from the hats are wired in. Press ▶ Play for everything, or open **Scenes** and launch **Intro** — it auto-advances every 2 bars through **Groove** to **Full**, which holds. Editing anything adopts the canvas as yours; **Clear demo** in the banner removes the demo cards and scene pads. It never replaces saved work.
- **Keyboard shortcuts**: press **?** or the **?** toolbar button for the full list (save/undo/redo, duplicate, delete, knob keys, instrument/pad keys).
- **Duplicate**: select one or more cards and press **Ctrl/⌘+D** to copy them with settings; wires/pattern/modulation between copied cards point at the copies.
- **Master volume**: the **Volume** knob in the footer (next to the limiter) trims the whole mix before the master limiter, -60..+12 dB, double-click resets to 0 dB. It saves with the workspace and project (format 47 when non-zero).
- **Master EQ**: the **EQ** button in the footer opens the master 4-band EQ (same graph, spectrum, band knobs, and Gain as the EQ card) as an overlay panel. It sits before the master limiter, so boosts still hit the ceiling. **Bypass** is gray when off and red when bypassed. Settings save with the workspace and project (format 54 when non-default).

## Appearance playground

Open the playground from the small layout icon in the top bar (separate tab, `?playground=1` or `?preview=true`). It never changes your audio or project. The sidebar has two tabs: **Theme** (canvas style **Canvas** / **Canvas tiled**, background overlay choice, palettes, colors including **Tile dark** / **Tile light**, gradients, and **Make theme** — these save into a theme you can pick in Settings) and **UI** (component examples, card sizes/spacing including **Drum pad width**, and **Export design** — UI only, not saved into a theme; export the design JSON to keep them). The preview canvas stays visible on both tabs, and the playground remembers which tab you left open. The playground chrome mirrors the current workspace: **Project / Add / View** top bar (Arrange, Select all, Zoom selection, Perform, Wires), bottom **Transport** with Scenes, Record options opening upward, BPM/Tap and Master EQ/Limiter, status toast, and **Files** / **Settings** panels (recent projects, in-canvas sounds, `---`, folder rows; audio-input meters) — Theme colors and UI sizes (button height, label size, corner radius, bar padding) drive all of it. Example cards include the Sequencer and rack groove; zoom out (or **Arrange** / **Fit view**) for overview tiles with **Arm**, and the UI tab catalogs the transport strip, overview tile, Sensitivity knob, sequencer steps, rack randomize dice, waveform Select all, demo banner, toast, and scrollbar. Merged sound cards preview at the workspace wide width (card width + grid spacing, 650px at the 120px default). Design defaults: grid spacing 120px, drum pads 75×75px, effect knob columns 6, label size 13px, waveform height 120px, card padding 13px, filter graph padding/top spacing 0px; playground cards separate instead of overlapping when sliders grow them.
