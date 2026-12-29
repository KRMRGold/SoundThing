import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, projectAction } from "../fixtures/canvasActions";

declare global {
  interface Window { sendPad: (data: number[]) => void }
}

async function addRack(page: Page, wav = makeToneWav({ segments: [440, 880].map((freq) => ({ freq, seconds: 2 })) })) {
  await page.goto("/");
  await dropAudio(page, { name: "two-hits.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  await page.getByRole("button", { name: "Make drum rack", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const rack = page.getByRole("article", { name: "Drum rack two-hits.wav" });
  // Slice controls are always visible with no heading/box, and 32 pads show.
  await expect(rack.getByRole("combobox", { name: "Slice by" })).toBeVisible();
  await expect(rack.getByText("Slices & pads", { exact: true })).toHaveCount(0);
  await expect(rack.getByRole("group", { name: "Drum pads", exact: true }).getByRole("button")).toHaveCount(32);
  await expect(rack.getByRole("button", { name: /^Pad 32,/ })).toBeVisible();
  // No Pad sound header/box; its controls are always visible.
  await expect(rack.getByText(/Pad \d+ sound/)).toHaveCount(0);
  await expect(rack.locator("details.pad-sound, .pad-sound")).toHaveCount(0);
  await expect(rack.getByRole("slider", { name: "Pad pitch", exact: true })).toBeVisible();
  // Top row order: Pad level, Pan, Width, Rack level. MS1 placement:
  // pad M/S stacked under Pad level, rack M/S stacked under Rack level.
  const boxOf = async (name: string, role: "slider" | "button") =>
    (await rack.getByRole(role, { name, exact: true }).boundingBox())!;
  const padLevel = await boxOf("Pad level", "slider");
  const pan = await boxOf("Pan", "slider");
  const width = await boxOf("Width", "slider");
  const rackLevel = await boxOf("Rack level", "slider");
  const padMute = await boxOf("Pad mute", "button");
  const padSolo = await boxOf("Pad solo", "button");
  const mute = await boxOf("Mute", "button");
  const solo = await boxOf("Solo", "button");
  expect(padLevel.x).toBeLessThan(pan.x);
  expect(pan.x).toBeLessThan(width.x);
  expect(width.x).toBeLessThan(rackLevel.x);
  for (const box of [pan, width, rackLevel]) expect(Math.abs(box.y - padLevel.y)).toBeLessThan(40);
  // Pad M/S under Pad level (same column, stacked), rack M/S under Rack level.
  expect(Math.abs((padMute.x + padMute.width / 2) - (padLevel.x + padLevel.width / 2))).toBeLessThan(30);
  expect(Math.abs(padMute.x - padSolo.x)).toBeLessThan(2);
  expect(padMute.y).toBeGreaterThan(padLevel.y + padLevel.height);
  expect(padMute.y).toBeLessThan(padSolo.y);
  expect(Math.abs((mute.x + mute.width / 2) - (rackLevel.x + rackLevel.width / 2))).toBeLessThan(30);
  expect(Math.abs(mute.x - solo.x)).toBeLessThan(2);
  expect(mute.y).toBeGreaterThan(rackLevel.y + rackLevel.height);
  expect(mute.y).toBeLessThan(solo.y);
  expect(padMute.x).toBeLessThan(pan.x);
  expect(mute.x).toBeGreaterThan(width.x);
  // Pad knob order: Pad level, Pitch, Gate, then Pan/Width/Rack level.
  const pitchBox = await boxOf("Pad pitch", "slider");
  const gateBox = await boxOf("Pad gate", "slider");
  expect(padLevel.x).toBeLessThan(pitchBox.x);
  expect(pitchBox.x).toBeLessThan(gateBox.x);
  expect(gateBox.x).toBeLessThan(pan.x);
  for (const box of [pitchBox, gateBox]) expect(Math.abs(box.y - padLevel.y)).toBeLessThan(40);
  // Pad start/end before Fade In/Out, like the sample card.
  const fadeIn = await boxOf("Fade In", "slider");
  const fadeOut = await boxOf("Fade Out", "slider");
  const padStart = await boxOf("Pad start", "slider");
  const padEnd = await boxOf("Pad end", "slider");
  expect(padStart.x).toBeLessThan(padEnd.x);
  expect(padEnd.x).toBeLessThan(fadeIn.x);
  expect(fadeIn.x).toBeLessThan(fadeOut.x);
  for (const box of [fadeOut, padStart, padEnd]) expect(Math.abs(box.y - fadeIn.y)).toBeLessThan(40);
  // Slice by sits above the pad level area; Sensitivity is a knob
  // beside the Reslice button; pad ADSR are knobs in one row.
  const sliceBy = (await rack.getByRole("combobox", { name: "Slice by" }).boundingBox())!;
  expect(sliceBy.y + sliceBy.height).toBeLessThan(padLevel.y + 4);
  const sliceButton = (await rack.getByRole("button", { name: "Reslice", exact: true }).boundingBox())!;
  const sensitivityKnob = rack.locator(".card-knob").filter({
    has: page.getByRole("slider", { name: "Sensitivity", exact: true }) });
  const sensitivity = (await sensitivityKnob.boundingBox())!;
  expect(sensitivity.x).toBeGreaterThan(sliceButton.x + sliceButton.width - 2);
  expect(Math.abs(sensitivity.y - sliceButton.y)).toBeLessThan(60);
  await expect(sensitivityKnob.locator("output")).toHaveText("60");
  // Rack level is spaced further from Width than the other knobs.
  expect(rackLevel.x - (width.x + width.width)).toBeGreaterThan(pan.x - (gateBox.x + gateBox.width) + 8);
  // Trigger mode above the pad number / mute group row; record below
  // the ADSR; Reverse pad below record.
  const triggerMode = (await rack.getByRole("combobox", { name: "Pad trigger mode" }).boundingBox())!;
  const editPad = (await rack.getByRole("combobox", { name: "Edit pad" }).boundingBox())!;
  const muteGroup = (await rack.getByRole("combobox", { name: "Mute group" }).boundingBox())!;
  expect(triggerMode.y + triggerMode.height).toBeLessThan(editPad.y + 4);
  expect(Math.abs(editPad.y - muteGroup.y)).toBeLessThan(40);
  const padKnobs = ["Pad attack", "Pad decay", "Pad sustain", "Pad release"].map(async (name) =>
    (await rack.locator(".card-knob").filter({ has: page.getByRole("slider", { name, exact: true }) }).boundingBox())!);
  const [attackBox, decayBox, sustainBox, releaseBox] = await Promise.all(padKnobs);
  expect(attackBox.x).toBeLessThan(decayBox.x);
  expect(decayBox.x).toBeLessThan(sustainBox.x);
  expect(sustainBox.x).toBeLessThan(releaseBox.x);
  for (const box of [decayBox, sustainBox, releaseBox]) expect(Math.abs(box.y - attackBox.y)).toBeLessThan(2);
  const recordPad = (await rack.getByRole("button", { name: "Record pad 1", exact: true }).boundingBox())!;
  const reversePad = (await rack.getByRole("button", { name: "Reverse pad", exact: true }).boundingBox())!;
  expect(recordPad.y).toBeGreaterThan(attackBox.y + attackBox.height - 4);
  expect(reversePad.y).toBeGreaterThan(recordPad.y + recordPad.height - 4);
  await rack.getByRole("combobox", { name: "Slice by" }).selectOption("region");
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("2");
  await rack.getByRole("button", { name: "Reslice", exact: true }).click();
  return rack;
}

test("Reslice re-runs slicing with the current Slice by settings", async ({ page }) => {
  const rack = await addRack(page);
  const wave = rack.getByRole("group", { name: "Drum slices" });
  await expect(wave.locator(".slice-marker")).toHaveCount(2);
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("4");
  await rack.getByRole("button", { name: "Reslice", exact: true }).click();
  await expect(wave.locator(".slice-marker")).toHaveCount(4);
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("3");
  await rack.getByRole("button", { name: "Reslice", exact: true }).click();
  await expect(wave.locator(".slice-marker")).toHaveCount(3);
});

test("double-click adds a slice when the current bank is full", async ({ page }) => {
  const rack = await addRack(page);
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("16");
  await rack.getByRole("button", { name: "Reslice", exact: true }).click();
  const wave = rack.getByRole("group", { name: "Drum slices" });
  await expect(wave.locator(".slice-marker")).toHaveCount(16);
  const bounds = (await wave.boundingBox())!;
  await wave.dblclick({ position: { x: bounds.width / 32, y: bounds.height * 0.7 } });
  await expect(wave.locator(".slice-marker")).toHaveCount(17);
  // Cut from pad 1, so the new slice is pad 2 and the rest shift up.
  await expect(wave.getByRole("button", { name: "Slice 2 marker", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(rack.getByRole("combobox", { name: "Banks" })).toHaveValue("2");

  await wave.dblclick({ position: { x: bounds.width * 15 / 32, y: bounds.height * 0.85 } });
  await expect(wave.locator(".slice-marker")).toHaveCount(18);
});

test("double-click adds a slice after switching from a loaded pad to Slices", async ({ page }) => {
  const rack = await addRack(page);
  await rack.getByRole("button", { name: "Reverse pad", exact: true }).press("Enter");
  await expect(rack.getByRole("group", { name: "Pad sample region" })).toBeVisible();
  await rack.getByRole("button", { name: "Slices", exact: true }).click();
  const wave = rack.getByRole("group", { name: "Drum slices" });
  const bounds = (await wave.boundingBox())!;
  await wave.dblclick({ position: { x: bounds.width * 0.25, y: bounds.height * 0.6 } });
  await expect(wave.locator(".slice-marker")).toHaveCount(3);
  await expect(wave.getByRole("button", { name: "Slice 2 marker", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("splitting pad 2 makes the new slice pad 3 and shifts the old pad 3 up", async ({ page }) => {
  const rack = await addRack(page);
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("4");
  await rack.getByRole("button", { name: "Reslice", exact: true }).click();
  const chooser = rack.getByRole("combobox", { name: "Edit pad", exact: true });
  const pitch = rack.getByRole("slider", { name: "Pad pitch", exact: true });
  await chooser.selectOption({ value: "2" });
  await pitch.fill("-5");
  await chooser.selectOption({ value: "1" });
  await rack.getByRole("combobox", { name: "Slice by" }).selectOption("manual");
  await rack.getByRole("button", { name: "Split pad", exact: true }).click();
  await expect(rack.locator(".slice-marker")).toHaveCount(5);
  await expect(chooser).toHaveValue("2");
  await expect(pitch).toHaveValue("0");
  await chooser.selectOption({ value: "3" });
  await expect(pitch).toHaveValue("-5");
});

test("pad knob bookmarks follow the sound when moved and survive reopening", async ({ page }, testInfo) => {
  const rack = await addRack(page);
  const chooser = rack.getByRole("combobox", { name: "Edit pad", exact: true });
  const pitch = rack.getByRole("slider", { name: "Pad pitch", exact: true });
  const fade = rack.getByRole("slider", { name: "Fade In", exact: true });
  const recallPitch = rack.getByRole("button", { name: "Recall Pad pitch bookmark 1", exact: true });
  const recallFade = rack.getByRole("button", { name: "Recall Fade In bookmark 1", exact: true });

  await pitch.fill("7");
  await pitch.press("Alt+b");
  await fade.fill("0.2");
  await fade.press("Alt+b");
  await pitch.press("0");
  await chooser.selectOption({ value: "1" });
  await expect(recallPitch).toHaveCount(0);
  await pitch.fill("-3");
  await pitch.press("Alt+b");
  await rack.getByRole("button", { name: /^Pad 1,/ }).press("Alt+ArrowRight");
  await expect(chooser).toHaveValue("1");
  await expect(pitch).toHaveValue("0");
  await recallPitch.press("Enter");
  await expect(pitch).toHaveValue("7");
  await fade.press("0");
  await recallFade.press("Enter");
  await expect(fade).toHaveValue("0.2");

  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  const archive = testInfo.outputPath("pad-bookmarks.soundthing");
  await (await download).saveAs(archive);
  const open = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await open).setFiles(archive);
  await expect(page.getByText(/Opened pad-bookmarks\.soundthing/)).toBeVisible();
  await expect(chooser).toBeVisible();
  await chooser.selectOption({ value: "0" });
  await expect(pitch).toHaveValue("-3");
  await chooser.selectOption({ value: "1" });
  await expect(pitch).toHaveValue("7");
  await expect(recallFade).toBeVisible();
  await recallPitch.press("Delete");
  await expect(recallPitch).toHaveCount(0);
  await chooser.selectOption({ value: "0" });
  await expect(recallPitch).toBeVisible();
});

test("reverses one slice as a pad without changing its neighbors", async ({ page }) => {
  const wav = makeToneWav({ segments: [440, 880, 660, 660].map((freq) => ({ freq, seconds: 1 })) });
  const rack = await addRack(page, wav);
  const first = rack.getByRole("button", { name: /^Pad 1,/ });
  const second = rack.getByRole("button", { name: /^Pad 2,/ });
  await rack.getByRole("button", { name: "Reverse pad", exact: true }).press("Enter");
  await expect(rack.getByRole("group", { name: "Pad sample region" })).toBeVisible();
  await expect(second).toContainText("Slice");
  await first.press("Enter");
  await frequency(page, 880);
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(first).toContainText("Slice");
  await first.press("Enter");
  await frequency(page, 440);
});

test("normalizes one pad independently of the other slices", async ({ page }) => {
  const rack = await addRack(page);
  const first = rack.getByRole("button", { name: /^Pad 1,/ });
  const second = rack.getByRole("button", { name: /^Pad 2,/ });
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await rack.getByRole("button", { name: "Normalize pad", exact: true }).press("Enter");
  // In place: the pad stays a slice, no new loaded pad appears.
  await expect(rack.getByRole("group", { name: "Drum slices" })).toBeVisible();
  await expect(rack.getByRole("group", { name: "Pad sample region" })).toHaveCount(0);
  await expect(first).toContainText("Slice");
  await first.press("Enter");
  await frequency(page, 440);
  await expect.poll(rms).toBeGreaterThan(0.25);
  await expect.poll(rms).toBeLessThan(0.01);
  await second.press("Enter");
  await frequency(page, 880);
  await expect.poll(rms).toBeLessThan(0.13);
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(first).toContainText("Slice");
});

async function frequency(page: Page, pitch: number) {
  await expect.poll(() => page.evaluate((pitch) => {
    const hook = window.__soundthingTest!;
    return hook.rms() > 0.01 && Math.abs(hook.dominantFrequency() - pitch) < 12;
  }, pitch)).toBe(true);
}

test("slice fades stay aligned during a live marker drag, on commit and after Undo", async ({ page }) => {
  const rack = await addRack(page);
  const wave = rack.getByRole("group", { name: "Drum slices" });
  // Read the PCM actually scheduled for each hit, without relying on wall-clock timing.
  const hits = await page.evaluateHandle(() => {
    const hits: { duration: number; early: number; middle: number }[] = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const duration = args[2];
      const buffer = this.buffer;
      if (duration && buffer) {
        const pcm = buffer.getChannelData(0);
        const peak = (seconds: number) => {
          const frame = Math.round(((args[1] ?? 0) + seconds) * buffer.sampleRate);
          return pcm.subarray(frame, frame + 256).reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
        };
        hits.push({ duration, early: peak(0.025), middle: peak(0.6) });
      }
      start.apply(this, args);
    };
    return hits;
  });
  async function checkHit(duration: number) {
    const count = await hits.evaluate((values) => values.length);
    await rack.getByRole("button", { name: /^Pad 1,/ }).click();
    await expect.poll(() => hits.evaluate((values) => values.length)).toBe(count + 1);
    const hit = await hits.evaluate((values) => values.at(-1)!);
    expect(hit.duration).toBeCloseTo(duration, 1);
    expect(hit.early).toBeLessThan(0.01);
    expect(hit.middle).toBeGreaterThan(0.2);
  }
  const bounds = (await wave.boundingBox())!;
  const fade = wave.getByRole("button", { name: "Fade in handle" });
  const box = (await fade.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + bounds.width / 8, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const guide = wave.locator(".waveform-fade-line.in");
  const selection = wave.locator(".waveform-selection");
  const marker = (await wave.getByRole("button", { name: "Slice 1 marker", exact: true }).boundingBox())!;
  const before = (await guide.boundingBox())!;
  await page.mouse.move(marker.x + marker.width / 2, marker.y + marker.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.2, marker.y + marker.height / 2, { steps: 8 });
  const draft = (await selection.boundingBox())!;
  expect(draft.x).toBeGreaterThan(before.x + 20);
  expect((await guide.boundingBox())!.x).toBeCloseTo(draft.x, 0);
  await page.mouse.up();
  expect((await guide.boundingBox())!.x).toBeCloseTo(draft.x, 0);
  await checkHit(1.2);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await guide.boundingBox())?.x).toBeCloseTo(before.x, 0);
  await checkHit(2);
  await fade.dblclick();
  await expect(guide).toHaveCount(0);
  await expect(wave.locator(".slice-marker")).toHaveCount(2);
});

test("zoom follows the edited pad across slices and loaded audio and leaves manual pans alone", async ({ page }) => {
  const rack = await addRack(page);
  const edit = rack.getByRole("combobox", { name: "Edit pad" });
  const pan = rack.getByRole("slider", { name: "Pan waveform" });
  await rack.getByRole("button", { name: "Zoom to slice" }).click();
  await rack.getByRole("button", { name: "Zoom waveform in" }).click();
  await expect(pan).toHaveAttribute("max", "3");
  await rack.getByRole("button", { name: /^Pad 2,/ }).click();
  await expect(pan).toHaveValue("2");
  await pan.press("End");
  await expect(pan).toHaveValue("3");
  await edit.selectOption({ value: "0" });
  await expect(pan).toHaveValue("0");
  await rack.getByRole("button", { name: "Reverse pad" }).press("Enter");
  const sample = rack.getByRole("group", { name: "Pad sample region" });
  await expect(sample).toBeVisible();
  await expect(pan).toHaveAttribute("max", "1");
  await sample.getByRole("button", { name: "Fade in handle" }).press("ArrowRight");
  await expect(rack.getByRole("slider", { name: "Fade In", exact: true })).toHaveValue("0.005");
  await edit.selectOption({ value: "1" });
  await expect(pan).toHaveAttribute("max", "3");
  await expect(pan).toHaveValue("2");
  await rack.getByRole("button", { name: "Full", exact: true }).click();
  await edit.selectOption({ value: "0" });
  await expect(pan).toHaveCount(0);
});

test("dragging a looping pad to the canvas copies its slice and fade and releases the pad", async ({ page }) => {
  const rack = await addRack(page);
  await rack.getByRole("combobox", { name: "Rack trigger mode" }).selectOption("loop");
  await rack.getByRole("button", { name: "Fade out handle" }).press("ArrowLeft");
  await page.getByRole("button", { name: /fit view/i }).click();
  const pad = rack.getByRole("button", { name: /^Pad 1,/ });
  await pad.dragTo(page.locator(".react-flow__pane"), { targetPosition: { x: 60, y: 150 } });
  const samples = page.getByRole("article", { name: "two-hits.wav", exact: true });
  await expect(samples).toHaveCount(2);
  await expect(samples.last().getByRole("slider", { name: "End", exact: true })).toHaveValue("2");
  await expect(samples.last().getByRole("slider", { name: "Fade Out", exact: true })).toHaveValue("0.005");
  await expect(pad).toHaveAttribute("data-empty", "false");
  await expect(pad).not.toHaveAttribute("data-playing", "true");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices)).toBe(0);
});

test("moves the first marker both ways and plays the pad with independent fades, pitch and gate", async ({ page }) => {
  const rack = await addRack(page);
  const marker = rack.getByRole("button", { name: "Slice 1 marker", exact: true });
  await marker.press("Shift+ArrowRight");
  await expect(rack.getByRole("slider", { name: "Pad start" })).toHaveValue("0.01");
  await marker.press("Shift+ArrowLeft");
  await expect(rack.getByRole("slider", { name: "Pad start" })).toHaveValue("0");
  const wave = rack.getByRole("group", { name: "Drum slices" });
  const bounds = (await wave.boundingBox())!;
  const handle = (await marker.boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.15, handle.y + handle.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Number(await rack.getByRole("slider", { name: "Pad start" }).inputValue())).toBeCloseTo(0.6, 1);

  await rack.getByRole("slider", { name: "Fade In", exact: true }).press("ArrowRight");
  await rack.getByRole("slider", { name: "Pad pitch" }).press("ArrowRight");
  await rack.getByRole("slider", { name: "Pad release" }).press("Home");
  await rack.getByRole("combobox", { name: "Pad trigger mode" }).selectOption("gate");
  await expect(wave.locator(".waveform-fade-line.in")).toBeVisible();
  await rack.getByRole("button", { name: "Arm", exact: true }).press("Enter");

  const pad = rack.getByRole("button", { name: /^Pad 1,/ });
  await page.keyboard.down("z");
  await expect(pad).toHaveAttribute("data-held", "true");
  await expect(rack.getByLabel("Last pad note")).toHaveText("Pad 1 · Z · MIDI 36");
  await frequency(page, 440 * 2 ** (1 / 12));
  await page.keyboard.up("z");
  await expect(pad).not.toHaveAttribute("data-playing", "true");
  await expect(pad).not.toHaveAttribute("data-held", "true");

  await rack.getByRole("combobox", { name: "Edit pad" }).selectOption({ value: "1" });
  await expect(rack.getByRole("slider", { name: "Fade In", exact: true })).toHaveValue("0");
  await expect(rack.getByRole("combobox", { name: "Pad trigger mode" })).toHaveValue("inherit");
  await rack.getByRole("combobox", { name: "Edit pad" }).selectOption({ value: "0" });
  await expect(rack.getByRole("slider", { name: "Fade In", exact: true })).toHaveValue("0.005");
  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  await download;
  await page.reload();
  await expect(rack.getByRole("slider", { name: "Fade In", exact: true })).toHaveValue("0.005");
  await expect(rack.getByRole("slider", { name: "Pad pitch" })).toHaveValue("1");
  await expect(rack.getByRole("combobox", { name: "Pad trigger mode" })).toHaveValue("gate");
});

test("pads trim independently and move or swap sounds with their settings", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  const rack = await addRack(page);
  const edit = rack.getByRole("combobox", { name: "Edit pad" });
  const start = rack.getByRole("slider", { name: "Pad start", exact: true });
  const end = rack.getByRole("slider", { name: "Pad end", exact: true });
  const pad = (slot: number) => rack.getByRole("button", { name: new RegExp(`^Pad ${slot},`) });
  const wave = rack.getByRole("group", { name: "Drum slices" });
  const bounds = (await wave.boundingBox())!;
  const trimHandle = wave.getByRole("button", { name: "Drag slice end" });
  const handle = (await trimHandle.boundingBox())!;
  const hit = await trimHandle.evaluate((element, point) => element.contains(document.elementFromPoint(point.x, point.y)), {
    x: handle.x + handle.width / 2, y: handle.y + handle.height * 0.35,
  });
  expect(hit, "The trim handle must receive the pointer rather than an overlapping fade handle").toBe(true);
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height * 0.35);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.35, handle.y + handle.height * 0.35, { steps: 6 });
  await page.mouse.up();
  const editedEnd = Number(await end.inputValue());
  expect(editedEnd).toBeCloseTo(1.4, 1);
  await start.fill("0.15");
  await start.press("Enter");
  await edit.selectOption({ value: "1" });
  await expect(start).toHaveValue("2");
  await expect(end).toHaveValue("4");
  await edit.selectOption({ value: "0" });
  await rack.getByRole("slider", { name: "Pad pitch", exact: true }).press("ArrowRight");
  await rack.getByRole("combobox", { name: "Pad trigger mode" }).selectOption("gate");
  await page.getByRole("button", { name: "Fit View" }).press("Enter");

  await pad(1).dragTo(pad(5));
  await expect(pad(1)).toHaveAttribute("data-empty", "true");
  await expect(edit).toHaveValue("4");
  await expect(start).toHaveValue("0.15");
  await expect(end).toHaveValue(String(editedEnd));
  // Pad controls are always visible (no Pad sound toggle).
  await expect(rack.getByRole("slider", { name: "Pad pitch", exact: true })).toHaveValue("1");
  await expect(rack.getByRole("combobox", { name: "Pad trigger mode" })).toHaveValue("gate");

  await pad(5).dragTo(pad(2));
  await expect(edit).toHaveValue("1");
  await expect(end).toHaveValue(String(editedEnd));
  await pad(5).press("Enter");
  await frequency(page, 880);
  await expect(start).toHaveValue("2");
  await expect(end).toHaveValue("4");

  await page.getByRole("button", { name: "Fit View" }).press("Enter");
  await pad(5).dragTo(pad(17));
  await expect(pad(17)).toHaveAttribute("data-empty", "false");
  await expect(start).toHaveValue("2");
  await expect(end).toHaveValue("4");

  const saved = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("independent-pads.soundthing");
  await (await saved).saveAs(path);
  const reopen = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await reopen).setFiles(path);
  await expect(page.getByText(/Opened independent-pads\.soundthing/)).toBeVisible();
  await edit.selectOption({ value: "1" });
  await expect(start).toHaveValue("0.15");
  await expect(end).toHaveValue(String(editedEnd));
  await edit.selectOption({ value: "16" });
  await expect(start).toHaveValue("2");
  await expect(end).toHaveValue("4");
  await expect(pad(17)).toHaveAccessibleName("Pad 17, MIDI 52, key Z");
});

test("rack Gate applies to held pads and a Trigger override plays through after key release", async ({ page }) => {
  const rack = await addRack(page);
  const first = rack.getByRole("button", { name: /^Pad 1,/ });
  const second = rack.getByRole("button", { name: /^Pad 2,/ });
  await rack.getByRole("combobox", { name: "Rack trigger mode" }).selectOption("gate");
  await rack.getByRole("button", { name: "Arm", exact: true }).press("Enter");
  await page.keyboard.down("z");
  await expect(first).toHaveAttribute("data-playing", "true");
  await page.keyboard.up("z");
  await expect(first).not.toHaveAttribute("data-playing", "true");

  await rack.getByRole("combobox", { name: "Edit pad" }).selectOption({ value: "1" });
  const mode = rack.getByRole("combobox", { name: "Pad trigger mode" });
  await expect(mode).toHaveValue("inherit");
  await mode.selectOption("trigger");
  await second.press("x");
  await expect(second).not.toHaveAttribute("data-held", "true");
  await expect(second).toHaveAttribute("data-playing", "true");
  await frequency(page, 880);

  await mode.selectOption("inherit");
  await second.focus();
  await page.keyboard.down("x");
  await expect(second).toHaveAttribute("data-playing", "true");
  await page.keyboard.up("x");
  await expect(second).not.toHaveAttribute("data-playing", "true");
});

async function installPadController(page: Page) {
  await page.addInitScript(() => {
    const note = new EventTarget();
    const input = { id: "pads", name: "Pad controller", state: "connected", type: "input", onmidimessage: null as ((event: { data: Uint8Array }) => void) | null };
    Object.defineProperty(note, "inputs", { value: new Map([[input.id, input]]) });
    Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => note });
    window.sendPad = (data: number[]) => input.onmidimessage?.({ data: Uint8Array.from(data) });
  });
}

test("Loop while held repeats only its own pad on mouse, keyboard and MIDI until release", async ({ page }) => {
  await installPadController(page);
  // 0.5s slices: the gate-override stage asserts data-playing inside one
  // slice length, and a 0.15s window is missed under parallel CI load.
  const rack = await addRack(page, makeToneWav({ segments: [440, 880].map((freq) => ({ freq, seconds: 0.5 })) }));
  const first = rack.getByRole("button", { name: /^Pad 1,/ });
  const mode = rack.getByRole("combobox", { name: "Rack trigger mode" });
  await mode.selectOption("loop");
  await rack.getByRole("button", { name: "Arm", exact: true }).press("Enter");
  async function stillLooping() {
    await expect(first).toHaveAttribute("data-playing", "true");
    await page.waitForTimeout(400);
    await frequency(page, 440);
    await expect(first).toHaveAttribute("data-playing", "true");
  }
  await page.keyboard.down("z");
  await stillLooping();
  await page.keyboard.up("z");
  await expect(first).not.toHaveAttribute("data-playing", "true");
  await first.hover();
  await page.mouse.down();
  await stillLooping();
  await page.mouse.up();
  await expect(first).not.toHaveAttribute("data-playing", "true");
  const override = rack.getByRole("combobox", { name: "Pad trigger mode" });
  await override.selectOption("gate");
  await first.focus();
  await page.keyboard.down("z");
  await expect(first).toHaveAttribute("data-playing", "true");
  await expect(first).not.toHaveAttribute("data-playing", "true");
  await page.keyboard.up("z");
  await mode.selectOption("trigger");
  await override.selectOption("loop");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("region", { name: "MIDI", exact: true }).getByRole("button", { name: "Enable MIDI" }).click();
  await expect(page.getByRole("checkbox", { name: "MIDI input Pad controller" })).toBeChecked();
  await page.getByRole("button", { name: "Close settings" }).click();
  await page.evaluate(() => window.sendPad([0x90, 36, 127]));
  await stillLooping();
  await page.evaluate(() => window.sendPad([0x80, 36, 0]));
  await expect(first).not.toHaveAttribute("data-playing", "true");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices)).toBe(0);
});

test("click, keyboard and MIDI trigger slices from note 36; related pads choke each other", async ({ page }) => {
  await installPadController(page);
  const rack = await addRack(page);
  await rack.getByRole("combobox", { name: "Mute group" }).selectOption("1");
  await rack.getByRole("combobox", { name: "Edit pad" }).selectOption({ value: "1" });
  await rack.getByRole("combobox", { name: "Mute group" }).selectOption("1");
  const first = rack.getByRole("button", { name: "Pad 1, MIDI 36, key Z", exact: true });
  const second = rack.getByRole("button", { name: "Pad 2, MIDI 37, key X", exact: true });
  // WASD is canvas pan only: pads 5/6/7/10 claim no computer key.
  for (const [pad, note] of [[5, 40], [6, 41], [7, 42], [10, 45]] as const)
    await expect(rack.getByRole("button", { name: `Pad ${pad}, MIDI ${note}`, exact: true })).toBeVisible();
  await expect(rack.getByRole("button", { name: "Pad 8, MIDI 43, key F", exact: true })).toBeVisible();
  await first.click();
  await frequency(page, 440);
  await expect(first).toHaveAttribute("data-playing", "true");
  const waveform = rack.getByRole("group", { name: "Drum slices" });
  await expect(waveform.locator('[data-playing-slice="1"]')).toBeVisible();
  await page.keyboard.press("x");
  await frequency(page, 880);
  await expect(second).toHaveAttribute("data-playing", "true");
  await expect(first).not.toHaveAttribute("data-playing", "true");
  await expect(waveform.locator('[data-playing-slice="2"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices)).toBe(1);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("region", { name: "MIDI", exact: true }).getByRole("button", { name: "Enable MIDI" }).click();
  await expect(page.getByRole("checkbox", { name: "MIDI input Pad controller" })).toBeChecked();
  await page.getByRole("button", { name: "Close settings" }).click();
  await page.evaluate(() => window.sendPad([0x90, 37, 127]));
  await frequency(page, 880);
  await expect(waveform.locator('[data-playing-slice="2"]')).toBeVisible();
  // Pressing the MIDI key selects its pad for editing.
  await expect(waveform.getByRole("button", { name: "Slice 2 marker" })).toHaveAttribute("aria-pressed", "true");
  await expect(rack.getByRole("combobox", { name: "Edit pad" })).toHaveValue("1");
  await expect(waveform.locator(".waveform-activity")).toHaveCount(0);
  expect(await page.evaluate(() => window.__soundthingTest!.inspectEngine().sources.length)).toBe(1);

  const numberPad = rack.getByRole("button", { name: "Pad 13, MIDI 48, key 1", exact: true });
  const sample = makeToneWav({ segments: [{ freq: 660, seconds: 2 }] });
  const transfer = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(bytes)], "number-pad.wav", { type: "audio/wav" }));
    return data;
  }, Array.from(sample));
  await numberPad.dispatchEvent("drop", { dataTransfer: transfer });
  await transfer.dispose();
  await expect(numberPad).toContainText("number-pad.wav");
  await page.keyboard.press("1");
  await expect(numberPad).toHaveAttribute("data-playing", "true");
  await frequency(page, 660);
  await expect(rack.getByRole("group", { name: "Pad sample region" }).locator(".waveform-activity")).toBeVisible();
});

test("manual and beat slicing save rack settings and leave the rack playable after deleting its sample card", async ({ page }, testInfo) => {
  const rack = await addRack(page);
  const mode = rack.getByRole("combobox", { name: "Slice by" });
  await mode.selectOption("beat");
  await rack.getByRole("combobox", { name: "Beats per slice" }).selectOption("4");
  await rack.getByRole("button", { name: "Reslice", exact: true }).click();
  await expect(rack.locator(".slice-marker")).toHaveCount(2);
  await mode.selectOption("manual");
  const wave = rack.getByRole("group", { name: "Drum slices" });
  const bounds = (await wave.boundingBox())!;
  await wave.click({ position: { x: bounds.width * 0.75, y: bounds.height / 2 } });
  await expect(rack.getByRole("combobox", { name: "Edit pad" })).toHaveValue("1");
  await expect(wave.locator(".waveform-selection")).toHaveCSS("width", await wave.evaluate((el) => `${el.clientWidth / 2}px`));
  await wave.dblclick({ position: { x: bounds.width * 0.25, y: bounds.height / 2 } });
  await expect(rack.locator(".slice-marker")).toHaveCount(3);
  const timing = rack.getByRole("slider", { name: "Pad start" });
  await timing.fill("0.9");
  await timing.press("Enter");
  await rack.getByRole("slider", { name: "Pad level" }).press("Home");
  const sample = page.locator(".sound-thing").filter({ has: page.getByRole("button", { name: "Make drum rack", exact: true }) });
  await sample.getByRole("button", { name: "Play", exact: true }).click();
  await rack.getByRole("button", { name: "Pad 2, MIDI 37, key X", exact: true }).click();
  await expect.poll(() => page.evaluate(() => {
    const engine = window.__soundthingTest!.inspectEngine();
    return [engine.playing.length, engine.noteVoices];
  })).toEqual([1, 1]);
  await sample.getByRole("button", { name: "Delete card" }).click();
  await expect(sample).toHaveCount(0);
  // The inserted slice became pad 2, shifting the 880 hit to pad 3.
  await rack.getByRole("button", { name: "Pad 3, MIDI 38, key C", exact: true }).click();
  await frequency(page, 880);

  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("rack.soundthing");
  await (await download).saveAs(path);
  await page.reload();
  await expect(rack.locator(".slice-marker")).toHaveCount(3);
  const context = await page.context().browser()!.newContext();
  try {
    const fresh = await context.newPage();
    await fresh.goto(page.url());
    const picker = fresh.waitForEvent("filechooser");
    await projectAction(fresh, "Open project");
    await (await picker).setFiles(path);
    await expect(fresh.getByText(/Opened rack\.soundthing/)).toBeVisible();
    const reopened = fresh.getByRole("article", { name: "Drum rack two-hits.wav" });
    await expect(reopened.getByRole("combobox", { name: "Slice by" })).toHaveValue("manual");
    await reopened.getByRole("combobox", { name: "Edit pad" }).selectOption({ value: "1" }); // inserted slice is pad 2
    await expect(reopened.getByRole("slider", { name: "Pad start" })).toHaveValue("0.9");
    await expect(reopened.getByRole("slider", { name: "Pad level" })).toHaveValue("-60");
  } finally {
    await context.close();
  }
});

 test("shows mapped musical notes on drum pads and resets pad controls", async ({ page }) => {
  const rack = await addRack(page);
  await expect(rack.getByRole("button", { name: /^Pad 1,/ }).locator(".pad-note")).toHaveText("C2");
  await expect(rack.getByRole("button", { name: /^Pad 2,/ }).locator(".pad-note")).toHaveText("C♯2");
  const level = rack.getByRole("slider", { name: "Pad level", exact: true });
  await level.press("ArrowDown");
  await expect(level).toHaveValue("-1");
  await level.dblclick();
  await expect(level).toHaveValue("0");
});


test("rack controls are visible, slice zero is aligned, and repeated auditions preserve a zoomed view", async ({ page }) => {
  const rack = await addRack(page);
  await expect(rack.getByRole("button", { name: "Reverse pad", exact: true })).toBeVisible();
  await expect(rack.getByRole("slider", { name: "Rack level", exact: true })).toBeVisible();
  await expect(rack.getByRole("slider", { name: "Pad level", exact: true })).toBeVisible();
  const wave = rack.getByRole("group", { name: "Drum slices" });
  const line = wave.locator('[data-slice-marker-line="1"]');
  expect(await line.evaluate((el) => (el as HTMLElement).offsetLeft)).toBe(0);
  await rack.getByRole("button", { name: "Zoom to slice" }).click();
  await rack.getByRole("button", { name: "Zoom waveform in" }).click();
  const pan = rack.getByRole("slider", { name: "Pan waveform" });
  await pan.press("Home");
  await pan.press("ArrowRight");
  const before = await pan.inputValue();
  const first = rack.getByRole("button", { name: /^Pad 1,/ });
  await first.click();
  await expect(pan).toHaveValue(before);
  const head = wave.locator(".waveform-playhead");
  await expect(head).toBeVisible();
  const position = await head.evaluate((el) => (el as HTMLElement).style.transform);
  await expect.poll(() => head.evaluate((el) => (el as HTMLElement).style.transform)).not.toBe(position);
  await first.click();
  await expect(pan).toHaveValue(before);
});


test("selected pad mute and solo silence only the intended pads", async ({ page }) => {
  const rack = await addRack(page);
  const select = rack.getByRole("combobox", { name: "Edit pad" });
  const mute = rack.getByRole("button", { name: "Pad mute", exact: true });
  const solo = rack.getByRole("button", { name: "Pad solo", exact: true });
  const pad1 = rack.getByRole("button", { name: /^Pad 1,/ });
  const pad2 = rack.getByRole("button", { name: /^Pad 2,/ });
  await select.selectOption("0");
  await mute.press("Enter");
  await expect(pad1).toHaveAttribute("data-pad-silent", "true");
  await expect(pad2).not.toHaveAttribute("data-pad-silent", "true");
  await mute.press("Enter");
  await solo.press("Enter");
  await expect(pad2).toHaveAttribute("data-pad-silent", "true");
  await pad2.press("Enter");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.005);
  await pad1.press("Enter");
  await frequency(page, 440);
  await select.selectOption("0");
  await solo.press("Enter");
  await expect(pad2).not.toHaveAttribute("data-pad-silent", "true");
});

test("play all pads runs the sequence and pads to waveform makes an editable card", async ({ page }) => {
  const rack = await addRack(page);
  const playAll = rack.getByRole("button", { name: "Play all pads", exact: true });
  await expect(playAll).toBeEnabled();
  await playAll.click();
  await expect(rack.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await rack.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(playAll).toBeVisible();

  await rack.getByRole("button", { name: "Pads to waveform", exact: true }).click();
  const card = page.getByRole("article", { name: /pads in order/ });
  await expect(card).toBeVisible();
  await expect(card.getByText("2 clips", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Trim silence", exact: true })).toBeVisible();
});

test("pad and rack levels stay in place with pad controls always visible", async ({ page }) => {
  const rack = await addRack(page);
  const levels = rack.locator(".rack-levels");
  const padLevel = rack.getByRole("slider", { name: "Pad level", exact: true });
  const rackLevel = rack.getByRole("slider", { name: "Rack level", exact: true });
  await expect(padLevel).toBeVisible();
  await expect(rackLevel).toBeVisible();
  const position = async () => {
    const box = (await levels.boundingBox())!;
    const card = (await rack.boundingBox())!;
    return { x: Math.round(box.x - card.x), y: Math.round(box.y - card.y) };
  };
  // No Pad sound header/toggle; controls visible, levels do not move on pad select.
  await expect(rack.getByText(/Pad \d+ sound/)).toHaveCount(0);
  await expect(rack.getByRole("slider", { name: "Pad pitch", exact: true })).toBeVisible();
  const open = await position();
  await rack.getByRole("combobox", { name: "Edit pad" }).selectOption("1");
  expect(await position()).toEqual(open);
  await rack.getByRole("combobox", { name: "Edit pad" }).selectOption("0");
  expect(await position()).toEqual(open);
  await expect(padLevel).toBeVisible();
  await expect(rackLevel).toBeVisible();
  // Rack M/S under Rack level still toggle the whole card.
  const rackMute = rack.getByRole("button", { name: "Mute", exact: true });
  const rackSolo = rack.getByRole("button", { name: "Solo", exact: true });
  await rackMute.click();
  await expect(rackMute).toHaveAttribute("aria-pressed", "true");
  await rackMute.click();
  await expect(rackMute).toHaveAttribute("aria-pressed", "false");
  await rackSolo.click();
  await expect(rackSolo).toHaveAttribute("aria-pressed", "true");
  await rackSolo.click();
  // No giant letter badge on the card header.
  await expect(rack.locator(".object-mark")).toHaveCount(0);
});

test("first selector drags from the waveform body, not only its top marker", async ({ page }) => {
  const rack = await addRack(page);
  const wave = rack.getByRole("group", { name: "Drum slices" });
  const bounds = (await wave.boundingBox())!;
  const startHandle = wave.getByRole("button", { name: "Drag slice start" });
  await expect(startHandle).toBeVisible();
  // Grab the start line at mid-height, like the end handle.
  await page.mouse.move(bounds.x + 3, bounds.y + bounds.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.2, bounds.y + bounds.height * 0.6, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Number(await rack.getByRole("slider", { name: "Pad start" }).inputValue()))
    .toBeCloseTo(0.8, 1);
  // And the end selector still drags.
  const end = rack.getByRole("slider", { name: "Pad end" });
  const endHandle = (await wave.getByRole("button", { name: "Drag slice end" }).boundingBox())!;
  await page.mouse.move(endHandle.x + endHandle.width / 2, endHandle.y + endHandle.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.4, endHandle.y + endHandle.height * 0.6, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Number(await end.inputValue())).toBeCloseTo(1.6, 1);
  // Header controls are the shared 20px size, drum rack top included.
  await expect(rack.locator(".sound-thing-top")).toBeVisible();
  const sizes = await rack.locator(".sound-thing-top").evaluate((top) =>
    [...top.querySelectorAll("button, select")].map((el) => (el as HTMLElement).offsetHeight));
  expect(sizes.length).toBeGreaterThan(3);
  expect(new Set(sizes)).toEqual(new Set([20]));
});

test("top strip drags the nearest fade in a non-active slice, flags still drag points", async ({ page }) => {
  const rack = await addRack(page);
  const wave = rack.getByRole("group", { name: "Drum slices" });
  const bounds = (await wave.boundingBox())!;
  // Slice 2 strip, right half: nearest fade is fade-out; drag left to grow it.
  const strip = wave.locator('[data-fade-strip="2"]');
  const stripBox = (await strip.boundingBox())!;
  // 28px inactive strip in CSS, scaled by the fit-view zoom (rack grew with the
  // ADSR/Sensitivity/BPM knobs, so fit zoom is < 1 and it measures ~17.8px).
  expect(stripBox.height).toBeGreaterThanOrEqual(17.5);
  await page.mouse.move(bounds.x + bounds.width * 0.8, stripBox.y + stripBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.65, stripBox.y + stripBox.height / 2, { steps: 6 });
  await page.mouse.up();
  // Strip drag selected slice 2 and set only its fade out (~0.6s of 4s view).
  await expect(wave.getByRole("button", { name: "Slice 2 marker", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => Number(await rack.getByRole("slider", { name: "Fade Out", exact: true }).inputValue()))
    .toBeGreaterThan(0.3);
  await expect(wave.locator(".waveform-fade-line.out")).toHaveCount(1);
  // Slice 1 untouched.
  await rack.getByRole("button", { name: /^Pad 1,/ }).click();
  await expect(rack.getByRole("slider", { name: "Fade Out", exact: true })).toHaveValue("0");
  // RT3 flag still drags the slice point (above the strip).
  const marker = (await wave.getByRole("button", { name: "Slice 2 marker", exact: true }).boundingBox())!;
  await page.mouse.move(marker.x + marker.width / 2, marker.y + marker.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.55, marker.y + marker.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Number(await rack.getByRole("slider", { name: "Pad start" }).inputValue()))
    .toBeGreaterThan(2);
});

test("A1 layout: pads left, ADSR and pad controls right, groove strip bottom full width", async ({ page }) => {
  const rack = await addRack(page);
  const box = async (selector: string) => (await rack.locator(selector).boundingBox())!;
  const pads = await box(".drum-pads");
  const side = await box(".rack-side");
  const envelope = await box(".envelope-controls");
  const sequence = await box(".rack-sequence");
  const card = await box(".rack-body");
  // Pads left of the side panel; ADSR lives in the right panel.
  expect(pads.x + pads.width).toBeLessThanOrEqual(side.x + 1);
  expect(envelope.x).toBeGreaterThanOrEqual(side.x - 1);
  await expect(rack.getByRole("slider", { name: "Pad pitch", exact: true })).toBeVisible();
  await expect(rack.getByRole("slider", { name: "Pad gate", exact: true })).toBeVisible();
  await expect(rack.getByRole("slider", { name: "Pad level", exact: true })).toBeVisible();
  // Groove strip below both columns, spanning the card body width.
  expect(sequence.y).toBeGreaterThanOrEqual(Math.max(pads.y + pads.height, side.y + side.height) - 1);
  expect(Math.abs(sequence.width - card.width)).toBeLessThan(2);
  // Selecting another pad does not shift the layout.
  const before = await box(".rack-body");
  await rack.getByRole("button", { name: /^Pad 2,/ }).click();
  const after = await box(".rack-body");
  expect(Math.abs(after.width - before.width)).toBeLessThan(1);
  expect(Math.abs(after.height - before.height)).toBeLessThan(1);
});

test("record onto an empty pad and over a filled pad from other cards", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  const backingWav = makeToneWav({ segments: [{ freq: 440, seconds: 2 }] });
  await dropAudio(page, { name: "backing.wav", mimeType: "audio/wav", buffer: Buffer.from(backingWav) });
  const backing = page.getByRole("article", { name: "backing.wav", exact: true });
  await backing.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await backing.getByRole("button", { name: "Play", exact: true }).click();
  await expect(backing.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  const hits = makeToneWav({ segments: [660, 990].map((freq) => ({ freq, seconds: 1 })) });
  await dropAudio(page, { name: "two-hits.wav", mimeType: "audio/wav", buffer: Buffer.from(hits) });
  const source = page.getByRole("article", { name: "two-hits.wav", exact: true });
  await source.getByRole("button", { name: "Make drum rack", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const rack = page.getByRole("article", { name: "Drum rack two-hits.wav" });
  await rack.getByRole("combobox", { name: "Slice by" }).selectOption("region");
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("2");
  await rack.getByRole("button", { name: "Reslice", exact: true }).click();

  // Empty pad 5 records from the other playing card and becomes filled.
  const pad5 = rack.getByRole("button", { name: /^Pad 5,/ });
  await expect(pad5).toHaveAttribute("data-empty", "true");
  await pad5.click();
  await rack.getByRole("combobox", { name: "Record pad from" }).selectOption("otherCards");
  await rack.getByRole("button", { name: "Record pad 5", exact: true }).click();
  await expect(rack.getByText("Recording pad 5…", { exact: true })).toBeVisible();
  await page.waitForTimeout(700);
  await rack.getByRole("button", { name: "Stop and save pad", exact: true }).click();
  await expect(rack.getByText("Recorded pad 5.", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(pad5).toHaveAttribute("data-empty", "false");
  await expect(pad5).toContainText("Pad 5.wav");

  // Filled pad 1 can be recorded over the same way.
  await rack.getByRole("button", { name: /^Pad 1,/ }).click();
  await rack.getByRole("button", { name: "Record pad 1", exact: true }).click();
  await expect(rack.getByText("Recording pad 1…", { exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await rack.getByRole("button", { name: "Stop and save pad", exact: true }).click();
  await expect(rack.getByText("Recorded pad 1.", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(rack.getByRole("button", { name: /^Pad 1,/ })).toContainText("Pad 1.wav");

  // The recorded empty pad actually sounds.
  await backing.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  await pad5.click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.01);
});

test("pad step counts are separate and extending adds empty steps", async ({ page }) => {
  const rack = await addRack(page);
  const steps = rack.getByRole("combobox", { name: "Rack sequence steps" });
  const stepButtons = rack.getByRole("group", { name: /Sequence steps for pad/ }).getByRole("button");
  await expect(steps).toHaveValue("16");
  await expect(stepButtons).toHaveCount(16);
  await rack.getByRole("button", { name: "Pad 1 step 1", exact: true }).click();
  await expect(rack.getByRole("button", { name: "Pad 1 step 1", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  // Pad 1 to 24: new steps 17-24 are empty, not tiled from 1-8.
  await steps.selectOption("24");
  await expect(stepButtons).toHaveCount(24);
  await expect(rack.getByRole("button", { name: "Pad 1 step 17", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  await expect(rack.getByRole("button", { name: "Pad 1 step 1", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  // Pad 2 still has its own 16, and can go to 24 independently.
  await rack.getByRole("combobox", { name: "Edit pad" }).selectOption({ value: "1" });
  await expect(rack.getByText("Sequence · Pad 2", { exact: true })).toBeVisible();
  await expect(steps).toHaveValue("16");
  await expect(stepButtons).toHaveCount(16);
  await steps.selectOption("24");
  await expect(stepButtons).toHaveCount(24);
  await expect(rack.getByRole("button", { name: "Pad 2 step 17", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  // Back on pad 1 its 24 (and step 1) survived pad 2's change.
  await rack.getByRole("button", { name: /^Pad 1,/ }).click();
  await expect(steps).toHaveValue("24");
  await expect(rack.getByRole("button", { name: "Pad 1 step 1", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
});
