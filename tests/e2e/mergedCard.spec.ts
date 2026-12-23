import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, projectAction, readyCanvas } from "../fixtures/canvasActions";

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 2 }] });
const voices = (page: Page) =>
  page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices);

test("one merged card loops, plays pitched keys and MIDI, and feeds Sequencer + Pattern", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const access = new EventTarget();
    const input = { id: "main", name: "Main keyboard", type: "input", state: "connected",
      onmidimessage: null as ((event: { data: Uint8Array }) => void) | null };
    Object.defineProperty(access, "inputs", { value: new Map([["main", input]]) });
    Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true,
      value: async () => access });
    (window as unknown as { midiSend: (bytes: number[]) => void }).midiSend =
      (bytes) => input.onmidimessage?.({ data: Uint8Array.from(bytes) });
  });
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "merged.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  const card = page.getByRole("article", { name: "merged.wav", exact: true });
  await expect(card).toHaveCount(1);
  // M3: transport + Arm + SYNC, knobs in order, slim keys, ADSR visible.
  await expect(card.getByRole("button", { name: "Arm", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "SYNC", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Create instrument" })).toHaveCount(0);
  // Compare coordinates after the initial reveal pan, in the same viewport.
  await expect(page.locator(".canvas-wrap")).toHaveAttribute("data-fitting-workspace", "false");
  // Play area/buttons (transport strip) sit above the Start/End knob area.
  const transportBox = await card.getByRole("group", { name: "Transport", exact: true }).boundingBox();
  const startBox = await card.getByRole("slider", { name: "Start", exact: true }).boundingBox();
  const endBox = await card.getByRole("slider", { name: "End", exact: true }).boundingBox();
  const playBox = await card.getByRole("button", { name: "Play", exact: true }).boundingBox();
  expect(transportBox!.y + transportBox!.height).toBeLessThanOrEqual(startBox!.y);
  expect(playBox!.y + playBox!.height).toBeLessThanOrEqual(startBox!.y);
  expect(playBox!.y + playBox!.height).toBeLessThanOrEqual(endBox!.y);
  const knobNames = await card.locator(".card-performance input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames.slice(0, 7)).toEqual(["BPM", "Beat Offset", "Pitch", "Gate", "Pan", "Width", "Level"]);
  // Level after Width; Pan/Width beside Gate and Mute/Solo share the knob row.
  const rowBoxes = [];
  for (const name of ["Gate", "Pan", "Width", "Level"]) {
    rowBoxes.push(await card.getByRole("slider", { name, exact: true }).boundingBox());
  }
  const muteBox = await card.getByRole("button", { name: "Mute", exact: true }).boundingBox();
  const soloBox = await card.getByRole("button", { name: "Solo", exact: true }).boundingBox();
  for (let i = 1; i < rowBoxes.length; i++) expect(rowBoxes[i]!.x).toBeGreaterThan(rowBoxes[i - 1]!.x);
  expect(muteBox!.x).toBeGreaterThan(rowBoxes[3]!.x);
  expect(Math.abs(muteBox!.y - rowBoxes[0]!.y)).toBeLessThan(40);
  expect(soloBox!.y).toBeGreaterThan(muteBox!.y);
  await expect(card.locator(".card-mix")).toHaveCount(0);
  // No MIDI text beside Hold; root lives in its chip, last-note readout is empty until played.
  await expect(card.locator(".instrument-midi")).toHaveCount(0);
  await expect(card.getByLabel("Root note", { exact: true })).toHaveText("C4");
  await expect(card.getByLabel("Last note")).toHaveText("");
  const holdBox = await card.getByRole("combobox", { name: "Hold" }).boundingBox();
  const readoutBox = await card.getByLabel("Last note").boundingBox();
  expect(readoutBox!.x).toBeGreaterThan(holdBox!.x + holdBox!.width);
  expect(Math.abs(readoutBox!.y - holdBox!.y)).toBeLessThan(24);
  // Keyboard spans C3 to C5 (25 keys).
  await expect(card.locator(".instrument-keys > button")).toHaveCount(25);
  await expect(card.getByRole("button", { name: "Play C3", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Play C5", exact: true })).toBeVisible();
  await expect(card.locator(".instrument-keys")).toBeVisible();
  for (const name of ["Attack", "Decay", "Sustain", "Release"]) {
    await expect(card.getByRole("slider", { name, exact: true })).toBeVisible();
  }
  await expect(card.getByRole("slider", { name: "Pitch", exact: true })).toHaveCount(1);
  await expect(card.getByRole("slider", { name: "Level", exact: true })).toHaveCount(1);

  // Loop play on the same card.
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.01);
  await card.getByRole("button", { name: "Stop", exact: true }).click();

  // Pitched keys on the same card (armed, computer key K = +12).
  await card.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await card.getByRole("button", { name: "Arm", exact: true }).click();
  await page.keyboard.down("k");
  await expect.poll(() => voices(page)).toBe(1);
  await page.keyboard.up("k");
  await expect.poll(() => voices(page)).toBe(0);

  // MIDI note on the same card.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Enable MIDI", exact: true }).click();
  await page.getByRole("button", { name: "Close settings" }).click();
  await page.evaluate(() => (window as unknown as { midiSend: (b: number[]) => void })
    .midiSend([0x90, 72, 110]));
  await expect.poll(() => voices(page)).toBe(1);
  await page.evaluate(() => (window as unknown as { midiSend: (b: number[]) => void })
    .midiSend([0x80, 72, 0]));
  await expect.poll(() => voices(page)).toBe(0);

  // Sequencer row triggers the root note even in Loop mode.
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Sound · merged.wav" });
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 10_000 }).toBeGreaterThan(0.01);
  await sequencer.getByRole("button", { name: "Stop", exact: true }).click();

  // Pattern cell in Loop mode plays the loop segment.
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · merged.wav" });
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
});

test("old project with modeless sample and instrument cards loads both merged", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "legacy.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  const card = page.getByRole("article", { name: "legacy.wav", exact: true });
  await card.getByRole("button", { name: "Play C3", exact: true }).click({ modifiers: ["Alt"] });
  await card.getByRole("slider", { name: "Attack", exact: true }).press("End");
  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  const saved = await readFile(await (await download).path());
  // Rewrite the archive as an old-format project: one legacy sample card
  // (tempo, no instrument) + one legacy instrument card (root/attack).
  const contents = unzipSync(new Uint8Array(saved));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  const [merged] = manifest.soundThings;
  const sample = { ...merged, id: "legacy-sample" };
  delete sample.instrument; delete sample.mode;
  const instrument = { ...merged, id: "legacy-instrument",
    position: { x: merged.position.x + 700, y: merged.position.y } };
  delete instrument.tempo; delete instrument.samplePitch; delete instrument.mode;
  manifest.soundThings = [sample, instrument];
  manifest.version = 52; manifest.masterBpm = 120;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  const legacy = Buffer.from(zipSync(contents));

  const context = await page.context().browser()!.newContext();
  const fresh = await context.newPage();
  await fresh.goto("/");
  await readyCanvas(fresh);
  const chooser = fresh.waitForEvent("filechooser");
  await projectAction(fresh, "Open project");
  await (await chooser).setFiles({ name: "legacy.soundthing", mimeType: "application/zip", buffer: legacy });
  await expect(fresh.getByText(/Opened legacy\.soundthing/)).toBeVisible({ timeout: 20_000 });
  const cards = fresh.getByRole("article", { name: "legacy.wav", exact: true });
  await fresh.getByRole("button", { name: /fit view/i }).click();
  await expect(cards).toHaveCount(2, { timeout: 20_000 });
  // Both merged: keys + ADSR + transport + Arm on each, settings preserved.
  for (const index of [0, 1]) {
    await expect(cards.nth(index).locator(".instrument-keys")).toBeVisible();
    await expect(cards.nth(index).getByRole("button", { name: "Arm", exact: true })).toBeVisible();
    await expect(cards.nth(index).getByRole("button", { name: "SYNC", exact: true })).toBeVisible();
    await expect(cards.nth(index).getByRole("slider", { name: "Attack", exact: true })).toBeVisible();
  }
  await expect(cards.nth(1).getByLabel("Root note", { exact: true })).toHaveText("C3");
  await expect(cards.nth(0).getByLabel("Root note", { exact: true })).toHaveText("C4");
  await context.close();
});

test("waveform Select all beside Zoom to selection selects the full region, undoable", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "select-all.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  const card = page.getByRole("article", { name: "select-all.wav", exact: true });
  await expect(card).toHaveCount(1);
  const selectAll = card.getByRole("button", { name: "Select all", exact: true });
  const zoomSelection = card.getByRole("button", { name: "Zoom to selection", exact: true });
  // Full region already: Select all disabled, sitting left of Zoom to selection.
  await expect(selectAll).toBeDisabled();
  const selectBox = (await selectAll.boundingBox())!;
  const zoomBox = (await zoomSelection.boundingBox())!;
  expect(selectBox.x + selectBox.width).toBeLessThanOrEqual(zoomBox.x + 1);
  expect(Math.abs(selectBox.y - zoomBox.y)).toBeLessThan(4);
  // Drag a partial region across the waveform.
  const wave = card.getByRole("group", { name: /sample playback region/i });
  const bounds = (await wave.boundingBox())!;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(bounds.x + bounds.width * 0.25, y);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.75, y, { steps: 8 });
  await page.mouse.up();
  const start = card.getByRole("slider", { name: "Start", exact: true });
  const end = card.getByRole("slider", { name: "End", exact: true });
  await expect.poll(async () => Number(await start.getAttribute("value"))).toBeCloseTo(0.5, 1);
  await expect.poll(async () => Number(await end.getAttribute("value"))).toBeCloseTo(1.5, 1);
  await expect(selectAll).toBeEnabled();
  await selectAll.click();
  await expect.poll(async () => Number(await start.getAttribute("value"))).toBe(0);
  await expect.poll(async () => Number(await end.getAttribute("value"))).toBe(2);
  await expect(selectAll).toBeDisabled();
  // One undo step brings the partial region back.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => Number(await start.getAttribute("value"))).toBeCloseTo(0.5, 1);
  await expect.poll(async () => Number(await end.getAttribute("value"))).toBeCloseTo(1.5, 1);
  await expect(selectAll).toBeEnabled();
});

test("BPM knob scales instrument notes on the merged card", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tempo-note.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  const card = page.getByRole("article", { name: "tempo-note.wav", exact: true });
  await expect(card).toHaveCount(1);
  const bpm = card.getByRole("slider", { name: "BPM", exact: true });
  const dominant = () => page.evaluate(() => window.__soundthingTest!.dominantFrequency());
  // BPM to max (240 = 2x): root key C4 plays the 440Hz sample at ~880Hz.
  await bpm.press("End");
  await expect(bpm).toHaveValue("240");
  await card.getByRole("button", { name: "Play C4", exact: true }).click();
  await expect.poll(dominant, { timeout: 10_000 }).toBeGreaterThan(800);
  await expect.poll(dominant).toBeLessThan(960);
  // BPM to min (60 = 0.5x): same key plays at ~220Hz.
  await expect.poll(() => voices(page), { timeout: 10_000 }).toBe(0);
  await bpm.press("Home");
  await expect(bpm).toHaveValue("60");
  await card.getByRole("button", { name: "Play C4", exact: true }).click();
  await expect.poll(dominant, { timeout: 10_000 }).toBeGreaterThan(190);
  await expect.poll(dominant).toBeLessThan(250);
});
