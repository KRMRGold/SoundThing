import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { expectRecordingSignal } from "../fixtures/recordingPreview";
import { dropAudio, projectAction, readyCanvas } from "../fixtures/canvasActions";

function sample(page: Page, name: string) {
  // Article role, not card text: every card's Record-from select also
  // lists this name as an option once a second card exists (0.140).
  return page.getByRole("article", { name, exact: true });
}

async function importTone(page: Page, name: string, frequencies: number[]) {
  const wav = makeToneWav({ segments: frequencies.map((freq) => ({ freq, seconds: 2 })) });
  await dropAudio(page, { name, mimeType: "audio/wav", buffer: Buffer.from(wav) });
  // Decode + store + first render can exceed the 5s default on slow CI
  // runners when the canvas already holds playing cards (Build #286).
  await expect(sample(page, name)).toBeVisible({ timeout: 15_000 });
  return sample(page, name);
}

async function fit(page: Page) {
  await page.getByRole("button", { name: /fit view/i }).click();
}

async function selectWaveformRange(page: Page, card: Locator, from: number, to: number) {
  const wave = card.getByRole("group", { name: /sample playback region/i });
  const bounds = (await wave.boundingBox())!;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(bounds.x + bounds.width * from, y);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * to, y, { steps: 8 });
  await page.mouse.up();
}

async function hear(page: Page, pitch?: number) {
  // 10s, not the 5s poll default: audio start lags on loaded CI runners.
  await expect.poll(() => page.evaluate((expected) => {
    const hooks = window.__soundthingTest!;
    return hooks.rms() > 0.01 && (expected === undefined || Math.abs(hooks.dominantFrequency() - expected) < 15);
  }, pitch), { timeout: 10_000 }).toBe(true);
}

async function copyRegion(page: Page, source: Locator, target: Locator) {
  const transfer = await page.evaluateHandle(() => new DataTransfer());
  await source.getByRole("button", { name: "Drag audio" }).dispatchEvent("dragstart", { dataTransfer: transfer });
  await target.dispatchEvent("drop", { dataTransfer: transfer });
  await transfer.dispose();
}

async function saveAndOpen(page: Page, testInfo: TestInfo) {
  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("audio-sources.soundthing");
  await (await download).saveAs(path);
  const context = await page.context().browser()!.newContext();
  const other = await context.newPage();
  await other.goto(page.url());
  const picker = other.waitForEvent("filechooser");
  await projectAction(other, "Open project");
  await (await picker).setFiles(path);
  await expect(other.getByText(/Opened audio-sources\.soundthing/)).toBeVisible({ timeout: 15_000 });
  return other;
}

test("drags a faded waveform region directly to a blank card and a drum pad", async ({ page }) => {
  await page.goto("/");
  await importTone(page, "faded.wav", [440, 880]);
  const original = page.getByRole("article", { name: "faded.wav", exact: true });
  await original.getByRole("slider", { name: "Start", exact: true }).press("PageUp");
  await original.getByRole("slider", { name: "End", exact: true }).press("PageDown");
  await original.getByRole("slider", { name: "Fade In", exact: true }).press("PageUp");
  await original.getByRole("slider", { name: "Fade Out", exact: true }).press("ArrowRight");
  const start = await original.getByRole("slider", { name: "Start", exact: true }).inputValue();
  const end = await original.getByRole("slider", { name: "End", exact: true }).inputValue();
  const fadeIn = await original.getByRole("slider", { name: "Fade In", exact: true }).inputValue();
  const grip = original.locator(".waveform-region-grip");
  await original.getByRole("button", { name: "Create drum rack", exact: true }).press("Enter");
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  await fit(page);

  const rack = page.getByRole("article", { name: "Drum rack faded.wav" });
  await expect(rack.getByRole("combobox", { name: "Banks", exact: true })).toHaveValue("2");
  await expect(rack.getByRole("group", { name: "Drum pads", exact: true }).getByRole("button")).toHaveCount(32);
  await grip.dragTo(rack.getByRole("button", { name: /^Pad 17,/ }));
  await expect(rack.getByRole("button", { name: /^Pad 17,/ })).toContainText("faded.wav");
  await expect(rack.getByRole("slider", { name: "Fade In", exact: true })).toHaveValue(fadeIn);

  await fit(page);
  const padRegion = rack.getByRole("group", { name: "Pad sample region" });
  await padRegion.locator(".waveform-region-grip").dragTo(page.getByRole("article", { name: "Blank sound" }));
  const copies = page.getByRole("article", { name: "faded.wav", exact: true });
  await expect(copies).toHaveCount(2);
  const copy = copies.last();
  await expect(copy.getByRole("slider", { name: "Start", exact: true })).toHaveValue(start);
  await expect(copy.getByRole("slider", { name: "End", exact: true })).toHaveValue(end);
  await expect(copy.getByRole("slider", { name: "Fade In", exact: true })).toHaveValue(fadeIn);
  await expect(copy.getByRole("slider", { name: "Fade Out", exact: true })).toHaveValue("0.005");
  expect(await page.evaluate(() => window.__soundthingTest!.inspectEngine().sources.length)).toBe(1);
});

test("keeps the dragged fade audible when appending a clip to another sample", async ({ page }) => {
  await page.goto("/");
  const source = await importTone(page, "faded-clip.wav", [880]);
  await source.getByRole("slider", { name: "Fade In", exact: true }).press("PageUp");
  const base = await importTone(page, "base.wav", [440]);
  const transfer = await page.evaluateHandle(() => new DataTransfer());
  await source.locator(".waveform-region-grip").dispatchEvent("dragstart", { dataTransfer: transfer });
  await base.dispatchEvent("drop", { dataTransfer: transfer });
  await transfer.dispose();
  await expect(page.getByRole("article", { name: "Combined regions.wav" })).toBeVisible();
  const { early, later } = await page.evaluate(async () => {
    const { getDecodedAudio } = await import("/src/audio/engine.ts");
    const audio = getDecodedAudio(window.__soundthingTest!.inspectEngine().sources.at(-1)!)!;
    const pcm = audio.getChannelData(0);
    function peak(from: number, to: number) {
      return pcm.subarray(from * audio.sampleRate, to * audio.sampleRate).reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    }
    return { early: peak(2.006, 2.03), later: peak(2.4, 2.6) };
  });
  expect(early).toBeLessThan(0.03);
  expect(later).toBeGreaterThan(0.15);
});

test("drag slice boundaries and play dropped audio in the last pad bank after portable reopen", async ({ page }, testInfo) => {
  test.setTimeout(60_000); // long multi-step flow; 30s default flakes under parallel load
  await page.goto("/");
  const original = await importTone(page, "rack-source.wav", [440, 880]);
  await original.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await fit(page);
  const rack = page.getByRole("article", { name: "Drum rack rack-source.wav" });
  await rack.getByRole("combobox", { name: "Slice by" }).selectOption("region");
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("2");
  await rack.getByRole("button", { name: "Slice", exact: true }).click();
  const wave = rack.getByRole("group", { name: "Drum slices" });
  const marker = rack.getByRole("button", { name: "Slice 2 marker" });
  const waveBounds = (await wave.boundingBox())!;
  const markerBounds = (await marker.boundingBox())!;
  const y = markerBounds.y + markerBounds.height / 2;
  await page.mouse.move(markerBounds.x + markerBounds.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(waveBounds.x + waveBounds.width * 0.35, y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => Number(await rack.getByRole("slider", { name: "Pad start" }).inputValue())).toBeCloseTo(1.4, 1);

  await rack.getByRole("combobox", { name: "Banks", exact: true }).selectOption("6");
  const banks = rack.getByRole("group", { name: "Pad banks", exact: true });
  await expect(banks.getByRole("button")).toHaveCount(3);
  const bank = banks.getByRole("button", { name: "Pads 65–96" });
  await bank.click();
  await expect(bank).toHaveAttribute("aria-pressed", "true");
  await bank.press("ArrowLeft");
  await expect(banks.getByRole("button", { name: "Pads 33–64" })).toBeFocused();
  await bank.click();
  await expect(rack.getByRole("group", { name: "Drum pads", exact: true }).getByRole("button")).toHaveCount(32);
  const pad = rack.getByRole("button", { name: "Pad 96, MIDI 35, key 4", exact: true });
  const wav = makeToneWav({ segments: [{ freq: 660, seconds: 2 }] });
  const transfer = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(bytes)], "pad-tone.wav", { type: "audio/wav" }));
    return data;
  }, Array.from(new Uint8Array(wav)));
  await pad.dispatchEvent("drop", { dataTransfer: transfer });
  await transfer.dispose();
  await expect(pad).toContainText("pad-tone.wav");
  await expect(bank.locator('[data-filled="true"]')).toHaveCount(1);
  await pad.click();
  await hear(page, 660);

  const other = await saveAndOpen(page, testInfo);
  try {
    const reopened = other.getByRole("article", { name: "Drum rack rack-source.wav" });
    await expect(reopened.getByRole("combobox", { name: "Banks", exact: true })).toHaveValue("6");
    await reopened.getByRole("button", { name: "Pads 65–96" }).click();
    await reopened.getByRole("button", { name: /^Pad 96,/ }).click();
    await reopened.getByRole("button", { name: /^Pad 96,/ }).press("4");
    await hear(other, 660);
  } finally {
    await other.context().close();
  }
});

test("draw audio on a blank card and combine selected regions on a single card", async ({ page }, testInfo) => {
  test.setTimeout(60_000); // long multi-card flow; 30s default flakes under parallel load
  await page.goto("/");
  const newCard = page.getByRole("button", { name: "Sound", exact: true });
  await newCard.click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await expect(blank.getByRole("button", { name: "Draw", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(blank.getByRole("button", { name: "Make sample card →", exact: true })).toBeDisabled();
  await fit(page);
  const drawing = (await blank.getByRole("img", { name: "Draw waveform" }).boundingBox())!;
  const x = (fraction: number) => drawing.x + drawing.width * fraction;
  const y = (fraction: number) => drawing.y + drawing.height * fraction;
  await page.mouse.move(x(0.05), y(0.5));
  await page.mouse.down();
  await page.mouse.move(x(0.24), y(0.15), { steps: 5 });
  await page.mouse.move(x(0.74), y(0.85), { steps: 9 });
  await page.mouse.move(x(0.95), y(0.5), { steps: 5 });
  await page.mouse.up();
  await blank.getByRole("button", { name: "Make sample card →", exact: true }).click();
  const drawn = sample(page, "Drawn waveform.wav");
  await drawn.getByRole("button", { name: "Play", exact: true }).click();
  await hear(page);

  const matches = await importTone(page, "two-tones.wav", [440, 880]);
  await matches.getByRole("slider", { name: "Start", exact: true }).focus();
  const start = await matches.getByRole("slider", { name: "Start", exact: true }).getAttribute("id");
  await page.locator(`[id="${start}"]`).evaluate((node) => {
    const input = node as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "2");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(matches.getByRole("slider", { name: "Start", exact: true })).toHaveValue("2");
  await newCard.click();
  await fit(page);
  await copyRegion(page, matches, page.getByRole("article", { name: "Blank sound", exact: true }).last());
  await expect(sample(page, "two-tones.wav")).toHaveCount(2, { timeout: 15_000 });
  await copyRegion(page, drawn, sample(page, "two-tones.wav").last());
  await fit(page);
  const destination = page.locator(".sound-thing").filter({ hasText: "2 clips" });
  await destination.getByRole("button", { name: "Gap", exact: true }).click();
  await destination.getByRole("combobox", { name: "Position" }).selectOption("0");
  await destination.getByRole("spinbutton", { name: "Gap (ms)" }).fill("125");
  await destination.getByRole("button", { name: "Insert gap", exact: true }).click();
  const combined = page.locator(".sound-thing").filter({ hasText: "3 clips" });
  await combined.getByText("3 clips", { exact: true }).press("Enter");
  await expect(combined.getByText("Silence · 125 ms", { exact: true })).toBeVisible();
  await expect(combined.getByRole("button", { name: "Move clip 2 earlier" })).toBeEnabled();
  // Extra creation card shifts Fit View; Play can sit under the minimap.
  await combined.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await hear(page, 880);

  const other = await saveAndOpen(page, testInfo);
  try {
    const restored = other.locator(".sound-thing").filter({ hasText: "3 clips" });
    await restored.getByRole("button", { name: "Play", exact: true }).press("Enter");
    await hear(other, 880);
    await restored.getByText("3 clips", { exact: true }).press("Enter");
    await expect(restored.getByText("Silence · 125 ms", { exact: true })).toBeVisible();
    await restored.getByRole("button", { name: "Remove clip 2" }).press("Enter");
    await expect(restored).toHaveCount(0);
    await expect(other.getByText("2 clips", { exact: true })).toBeVisible();
    await expect(other.getByText("Silence · 125 ms", { exact: true })).toHaveCount(0);
  } finally {
    await other.context().close();
  }
});

test("silences the selected range in place and restores it on undo", async ({ page }) => {
  await page.goto("/");
  const card = await importTone(page, "selection.wav", [440, 880]);
  const wave = card.getByRole("group", { name: /sample playback region/i });
  const area = (await wave.boundingBox())!;
  const y = area.y + area.height / 2;
  await page.mouse.move(area.x + area.width * 0.25, y);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width * 0.75, y, { steps: 8 });
  await page.mouse.up();
  // Transport (Play) sits above the Reverse edit row; Silence/Keep/Gap
  // share that row, and Gap toggles the Make gap strip under it.
  const playBox = await card.getByRole("button", { name: "Play", exact: true }).boundingBox();
  const reverseBox = await card.getByRole("button", { name: "Reverse", exact: true }).boundingBox();
  expect(playBox!.y).toBeLessThan(reverseBox!.y);
  const trimBox = await card.getByRole("button", { name: "Trim silence", exact: true }).boundingBox();
  const silenceBox = await card.getByRole("button", { name: "Silence selection", exact: true }).boundingBox();
  const keepBox = await card.getByRole("button", { name: "Keep selection", exact: true }).boundingBox();
  const gapButton = card.getByRole("button", { name: "Gap", exact: true });
  const gapBox = await gapButton.boundingBox();
  expect(Math.abs(trimBox!.y - silenceBox!.y)).toBeLessThan(4);
  expect(Math.abs(keepBox!.y - gapBox!.y)).toBeLessThan(4);
  expect(gapBox!.x).toBeGreaterThan(keepBox!.x);
  await expect(gapButton).toHaveAttribute("aria-expanded", "false");
  await expect(card.getByRole("group", { name: "Make gap" })).toHaveCount(0);
  await gapButton.click();
  await expect(gapButton).toHaveAttribute("aria-expanded", "true");
  await expect(card.getByRole("group", { name: "Make gap" })).toBeVisible();
  await gapButton.click();
  await expect(card.getByRole("group", { name: "Make gap" })).toHaveCount(0);
  await expect(card.getByText("Add a gap", { exact: true })).toHaveCount(0);
  await card.getByRole("button", { name: "Silence selection", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().sources.length)).toBe(2);
  const result = await page.evaluate(async () => {
    const { getDecodedAudio } = await import("/src/audio/engine.ts");
    const audio = getDecodedAudio(window.__soundthingTest!.inspectEngine().sources.at(-1)!)!;
    const pcm = audio.getChannelData(0);
    const samples = (from: number, to: number) => pcm.subarray(from * audio.sampleRate, to * audio.sampleRate);
    return {
      duration: audio.duration, quiet: samples(1.05, 2.95).every((value) => value === 0),
      before: samples(0.3, 0.9).some((value) => value > 0.1),
      after: samples(3.1, 3.8).some((value) => value > 0.1),
    };
  });
  expect(result).toEqual({ duration: 4, quiet: true, before: true, after: true });
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await hear(page, 440);
});

test("inserts silence inside a sample and applies gaps to instruments and pads", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.goto("/");
  // Duplicate is a same-named merged card now, so pin the original.
  const original = (await importTone(page, "tone.wav", [440, 880])).first();

  async function insertGap(card: Locator, at: string, gap: string) {
    await fit(page);
    if (!await card.getByRole("group", { name: "Make gap" }).count())
      await card.getByRole("button", { name: "Gap", exact: true }).click();
    const position = card.getByRole("combobox", { name: "Position" });
    if (await position.count()) await position.selectOption("-1");
    await card.getByRole("spinbutton", { name: "At (s)" }).fill(at);
    await card.getByRole("spinbutton", { name: "Gap (ms)" }).fill(gap);
    await card.getByRole("button", { name: "Insert gap", exact: true }).click();
  }

  await insertGap(original, "2", "250");
  await expect(original.getByText("3 clips", { exact: true })).toBeVisible();
  await expect(page.locator(".sound-thing")).toHaveCount(1);
  const rendered = await page.evaluate(async () => {
    const { getDecodedAudio } = await import("/src/audio/engine.ts");
    const sources = window.__soundthingTest!.inspectEngine().sources;
    const audio = getDecodedAudio(sources.at(-1)!)!;
    const pcm = audio.getChannelData(0);
    const at = (seconds: number) => Math.round(seconds * audio.sampleRate);
    return {
      duration: audio.duration,
      gap: pcm.subarray(at(2), at(2.25)).every((value) => value === 0),
      fadeBefore: Math.abs(pcm[at(2) - 2]) < 0.01,
      fadeAfter: Math.abs(pcm[at(2.25) + 2]) < 0.01,
      signalBefore: pcm.subarray(0, at(0.03)).some((value) => Math.abs(value) > 0.1),
      signalAfter: pcm.subarray(at(4.22), at(4.25)).some((value) => Math.abs(value) > 0.1),
    };
  });
  expect(rendered.duration).toBeCloseTo(4.25, 3);
  expect(rendered).toMatchObject({ gap: true, fadeBefore: true, fadeAfter: true, signalBefore: true, signalAfter: true });

  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const end = original.getByRole("slider", { name: "End", exact: true });
  await undo.click();
  await expect(end).toHaveValue("4");
  await redo.click();
  await expect(end).toHaveValue("4.25");

  await fit(page);
  await original.getByRole("button", { name: "Duplicate with settings" }).click();
  await fit(page);
  const instrument = page.getByRole("article", { name: "tone.wav", exact: true }).nth(1);
  await insertGap(instrument, "1", "300");
  await expect(instrument.getByRole("slider", { name: "End", exact: true })).toHaveValue("4.55");

  await fit(page);
  await original.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await fit(page);
  const rack = page.getByRole("article", { name: "Drum rack tone.wav" });
  await expect(rack.getByRole("button", { name: "Silence pad", exact: true })).toBeVisible();
  await insertGap(rack, "0.5", "200");
  await expect(rack.getByRole("button", { name: /^Pad 1,/ })).toContainText("tone.wav");

  const other = await saveAndOpen(page, testInfo);
  try {
    const reopened = other.getByRole("article", { name: "Drum rack tone.wav" }).getByRole("button", { name: /^Pad 1,/ });
    await expect(reopened).toContainText("tone.wav");
    await fit(other);
    await reopened.click();
    await hear(other, 440);
  } finally {
    await other.context().close();
  }
});

test("inserts a gap after the selection and keeps both sides, with cropping as a separate edit", async ({ page }) => {
  await page.goto("/");
  const card = await importTone(page, "selection-gap.wav", [440, 880]);
  await selectWaveformRange(page, card, 0.25, 0.75);
  const start = card.getByRole("slider", { name: "Start", exact: true });
  const end = card.getByRole("slider", { name: "End", exact: true });
  const previousStart = Number(await start.inputValue());
  const previousEnd = Number(await end.inputValue());
  expect(previousStart).toBeCloseTo(1, 1);
  expect(previousEnd).toBeCloseTo(3, 1);
  await card.getByRole("button", { name: "Zoom to selection", exact: true }).click();
  await expect(card.getByRole("button", { name: "Full", exact: true })).toBeEnabled();
  await card.getByRole("button", { name: "Gap", exact: true }).click();
  await expect(card.getByRole("combobox", { name: "Position" })).toHaveValue("after");
  await card.getByRole("spinbutton", { name: "Gap (ms)" }).fill("250");
  await card.getByRole("button", { name: "Insert gap", exact: true }).press("Enter");
  await expect.poll(async () => Number(await end.inputValue())).toBeCloseTo(previousEnd + 0.25, 4);
  expect(Number(await start.inputValue())).toBeCloseTo(previousStart, 4);
  await expect(end).toHaveAttribute("max", "4.25");
  await expect(card.getByRole("button", { name: "Full", exact: true })).toBeEnabled();
  const audio = await page.evaluate(async (cut) => {
    const { getDecodedAudio } = await import("/src/audio/engine.ts");
    const source = getDecodedAudio(window.__soundthingTest!.inspectEngine().sources.at(-1)!)!;
    const pcm = source.getChannelData(0);
    const range = (from: number, to: number) => pcm.subarray(Math.round(from * source.sampleRate), Math.round(to * source.sampleRate));
    return {
      before: range(0.2, 0.5).some((sample) => Math.abs(sample) > 0.1),
      silent: range(cut + 0.01, cut + 0.24).every((sample) => sample === 0),
      after: range(3.7, 4.15).some((sample) => Math.abs(sample) > 0.1),
    };
  }, previousEnd);
  expect(audio).toEqual({ before: true, silent: true, after: true });

  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  expect(Number(await start.inputValue())).toBeCloseTo(previousStart, 2);
  const keep = card.getByRole("button", { name: "Keep selection", exact: true });
  await fit(page);
  await keep.click();
  await expect(start).toHaveValue("0");
  await expect.poll(async () => Number(await end.inputValue())).toBeCloseTo(previousEnd - previousStart, 2);
  await expect(keep).toBeDisabled();
});

test("reverses sample audio with its trim and preserves a reversed instrument across save and reopen", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const source = await importTone(page, "direction.wav", [440, 880]);
  await selectWaveformRange(page, source, 0.125, 0.75);
  const start = source.getByRole("slider", { name: "Start", exact: true });
  const end = source.getByRole("slider", { name: "End", exact: true });
  const before = [Number(await start.inputValue()), Number(await end.inputValue())];
  // Reverse is a non-destructive toggle (0.247): region and source
  // stay put, playback runs End to Start.
  await source.getByRole("button", { name: "Reverse", exact: true }).press("Enter");
  await expect(source.getByRole("button", { name: "Reverse", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(Number(await start.inputValue())).toBeCloseTo(before[0], 2);
  expect(Number(await end.inputValue())).toBeCloseTo(before[1], 2);
  await source.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await hear(page, 880);
  await source.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  await source.getByRole("button", { name: "Reverse", exact: true }).press("Enter");
  await expect(source.getByRole("button", { name: "Reverse", exact: true })).toHaveAttribute("aria-pressed", "false");

  await source.getByRole("button", { name: "Duplicate with settings", exact: true }).press("Enter");
  await fit(page);
  const instrument = page.getByRole("article", { name: "direction.wav", exact: true }).nth(1);
  const instrumentEnd = instrument.getByRole("slider", { name: "End", exact: true });
  await instrument.getByRole("button", { name: "Gap", exact: true }).click();
  await expect(instrument.getByRole("combobox", { name: "Position" })).toHaveValue("after");
  await instrument.getByRole("button", { name: "Insert gap", exact: true }).press("Enter");
  await expect(instrumentEnd).toHaveAttribute("max", "4.05");
  expect(Number(await instrumentEnd.inputValue())).toBeCloseTo(before[1] + 0.05, 4);
  expect(Number(await instrument.getByRole("slider", { name: "Start", exact: true }).inputValue())).toBeCloseTo(before[0], 4);
  // Merged card keeps clips: the gap silence is its own source, plus the render.
  // (Reverse above rendered nothing — non-destructive toggle.)
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().sources.length)).toBe(3);

  await instrument.getByRole("button", { name: "Reverse", exact: true }).press("Enter");
  await expect(instrument.getByRole("button", { name: "Reverse", exact: true })).toHaveAttribute("aria-pressed", "true");
  // Non-destructive: no new source is rendered for the toggle.
  expect(await page.evaluate(() => window.__soundthingTest!.inspectEngine().sources.length)).toBe(3);
  await readyCanvas(page);
  await instrument.getByRole("button", { name: "Arm", exact: true }).press("Enter");
  await page.keyboard.press("k");
  await hear(page, 1760);
  const reopened = await saveAndOpen(page, testInfo);
  try {
    const restored = reopened.getByRole("article", { name: "direction.wav", exact: true }).nth(1);
    await fit(reopened);
    await restored.getByRole("button", { name: "Arm", exact: true }).press("Enter");
    await reopened.keyboard.press("k");
    await hear(reopened, 1760);
  } finally {
    await reopened.context().close();
  }
});


test("record audio already playing and play the take back", async ({ page }) => {
  await page.goto("/");
  const source = await importTone(page, "master-tone.wav", [440, 440]);
  await source.getByRole("button", { name: "Play", exact: true }).click();
  await hear(page, 440);
  await page.getByText("Record", { exact: true }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  const stop = page.getByRole("button", { name: /stop recording/i });
  await expect(stop).toBeVisible();
  await expectRecordingSignal(page, 0.4);
  await stop.click();
  const take = page.getByRole("article", { name: /Recording\.(webm|ogg|m4a)/ });
  await expect(take).toBeVisible();
  await expect(page.getByRole("group", { name: "Recording preview", exact: true })).toHaveCount(0);
  await fit(page);
  await expect(source.getByRole("button", { name: "Stop", exact: true })).toBeDisabled({ timeout: 8000 });
  await take.getByRole("button", { name: "Play", exact: true }).click();
  await hear(page, 440);
});

test("New Sound card shows all tools, tone carries knobs, file stages until Make", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  for (const tool of ["Draw", "Record", "Tone", "Noise", "File"]) {
    await expect(blank.getByRole("button", { name: tool, exact: true })).toBeVisible();
  }
  await expect(blank.getByText(/drag audio/i)).toHaveCount(0);
  // Tone tool + creation knobs carry into the sample card.
  await blank.getByRole("button", { name: "Tone", exact: true }).click();
  await blank.getByRole("slider", { name: "Pitch", exact: true }).fill("5");
  await blank.getByRole("slider", { name: "Level", exact: true }).fill("-12");
  await blank.getByRole("button", { name: "Make sample card →", exact: true }).click();
  const tone = sample(page, "Sine.wav");
  await expect(tone).toBeVisible();
  await expect(tone.getByRole("slider", { name: "Pitch", exact: true })).toHaveValue("5");
  await expect(tone.getByRole("slider", { name: "Level", exact: true })).toHaveValue("-12");

  // File tool stages the chosen file; nothing converts until Make.
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const second = page.getByRole("article", { name: "Blank sound", exact: true }).last();
  await second.getByRole("button", { name: "File", exact: true }).click();
  const wav = makeToneWav({ segments: [{ freq: 330, seconds: 1 }] });
  const chooser = page.waitForEvent("filechooser");
  await second.getByRole("button", { name: "Open file", exact: true }).click();
  await (await chooser).setFiles({ name: "staged.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  await expect(second.getByText("staged.wav", { exact: true })).toBeVisible();
  await expect(sample(page, "staged.wav")).toHaveCount(0); // staged on the blank card, no sample card yet
  await second.getByRole("button", { name: "Make sample card →", exact: true }).click();
  await expect(sample(page, "staged.wav").getByRole("button", { name: "Play", exact: true })).toBeVisible();
});
