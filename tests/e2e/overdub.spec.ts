import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { expectRecordingSignal } from "../fixtures/recordingPreview";
import { dropAudio, projectAction } from "../fixtures/canvasActions";

const button = (owner: Locator | Page, name: string) => owner.getByRole("button", { name, exact: true });

async function importTone(page: Page, name: string, freq: number, seconds = 2) {
  await dropAudio(page, {
    name, mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq, seconds }] })),
  });
  const card = page.getByRole("article", { name, exact: true });
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  return card;
}

async function bandLevels(page: Page, card: Locator) {
  const id = await card.locator("xpath=ancestor::*[@data-id][1]").getAttribute("data-id");
  return page.evaluate((cardId) => {
    const { analyser, context } = window.__soundthingTest!;
    const levels = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(levels);
    const band = (frequency: number) => {
      const bin = Math.round(frequency * analyser.fftSize / context.sampleRate);
      return Math.max(...levels.slice(bin - 2, bin + 3));
    };
    const { playing, synced } = window.__soundthingTest!.inspectEngine();
    return {
      base: band(440), layer: band(660), extra: band(880), repitched: band(220),
      region: playing.find((voice) => voice.id === cardId)?.settings,
      rate: synced.find((voice) => voice.id === cardId)?.rate,
    };
  }, id);
}

test("overdubs the selected card while a different backing card keeps playing", async ({ page }) => {
  await page.goto("/");
  const loop = await importTone(page, "target-loop.wav", 440);
  const lead = await importTone(page, "lead.wav", 660);
  const backing = await importTone(page, "backing.wav", 880);
  const input = loop.getByRole("combobox", { name: "Record from" });
  await expect(input.locator("option").filter({ hasText: "target-loop.wav" })).toHaveCount(0);
  await input.selectOption({ label: "Sound card · lead.wav" });
  await button(loop, "Play").press("Enter");
  await button(backing, "Play").press("Enter");
  await expect.poll(async () => (await bandLevels(page, loop)).extra).toBeGreaterThan(-35);

  await button(loop, "Add layer").press("Enter");
  await expect(button(loop, "Cancel take")).toBeVisible();
  await button(lead, "Play").press("Enter");
  await expect.poll(() => loop.getByRole("meter", { name: "Recording input level" }).evaluate((el: HTMLMeterElement) => el.value)).toBeGreaterThan(0.01);
  await expect(button(loop, "Undo last layer")).toBeVisible({ timeout: 6500 });
  await expect(button(backing, "Pause")).toBeVisible();
  await expect(input.locator("option:checked")).toHaveText("Sound card · lead.wav");
  await button(lead, "Stop").press("Enter");
  await button(backing, "Stop").press("Enter");
  await expect.poll(async () => {
    const levels = await bandLevels(page, loop);
    return levels.base > -35 && levels.layer > -43 && levels.extra < -55;
  }).toBe(true);
  await expect(button(loop, "Pause")).toBeVisible();

  await button(loop, "Add layer").press("Enter");
  await expect(button(loop, "Cancel take")).toBeVisible();
  await button(lead, "Delete card").press("Enter");
  await expect(input.locator("option:checked")).toHaveText("Input removed");
  await expect(button(loop, "Add layer")).toBeDisabled();
  await expect(button(loop, "Pause")).toBeVisible();
  await button(loop, "Undo last layer").press("Enter");
  await expect.poll(async () => (await bandLevels(page, loop)).layer).toBeLessThan(-55);
  await expect(button(loop, "Undo last layer")).toHaveCount(0);
});

test("overdub keeps the base level, stacks one pass per press, and supports live undo and redo", async ({ page }) => {
  test.setTimeout(60_000); // long multi-pass flow; 30s default flakes under parallel CI load
  await page.goto("/");
  const loop = await importTone(page, "loop.wav", 440);
  const layer = await importTone(page, "layer.wav", 660);
  const extra = await importTone(page, "extra.wav", 880);
  await expect(button(loop, "Add layer")).toBeEnabled();
  await button(loop, "Play").press("Enter");
  await expect.poll(async () => (await bandLevels(page, loop)).base).toBeGreaterThan(-35);
  const before = await bandLevels(page, loop);

  await button(layer, "Play").press("Enter");
  await button(loop, "Add layer").press("Enter");
  await expect(loop.getByText("Recording layer · one loop", { exact: true })).toBeVisible();
  await expectRecordingSignal(loop);
  await expect(button(loop, "Undo last layer")).toBeVisible({ timeout: 6000 });
  await expect(loop.getByRole("group", { name: "Recording preview", exact: true })).toHaveCount(0);
  await button(layer, "Stop").press("Enter");
  await expect.poll(async () => (await bandLevels(page, loop)).layer).toBeGreaterThan(-43);
  const afterFirst = await bandLevels(page, loop);
  expect(afterFirst.base).toBeCloseTo(before.base, 0);
  expect(afterFirst.region).toEqual(before.region);
  await expect(button(loop, "Pause")).toBeVisible();

  await button(extra, "Play").press("Enter");
  await button(loop, "Add layer").press("Enter");
  await expect(loop.getByText("Recording layer · one loop", { exact: true })).toBeVisible();
  // "Undo last layer" stays visible (disabled) during a take since the R3
  // transport strip, so wait for the stacked layer count instead: stopping
  // the source before the pass finishes would record a near-silent layer.
  await expect(loop.getByText("2 layers", { exact: true })).toBeVisible({ timeout: 6000 });
  await button(extra, "Stop").press("Enter");
  await expect.poll(async () => (await bandLevels(page, loop)).extra).toBeGreaterThan(-43);

  await button(loop, "Undo last layer").press("Enter");
  await expect.poll(async () => {
    const levels = await bandLevels(page, loop);
    return levels.extra < -55 && levels.layer > -43;
  }).toBe(true);
  await button(loop, "Undo last layer").press("Enter");
  await expect.poll(async () => (await bandLevels(page, loop)).layer).toBeLessThan(-55);
  await expect(button(loop, "Pause")).toBeVisible();
  await button(page, "Undo").press("Enter");
  await expect.poll(async () => (await bandLevels(page, loop)).layer).toBeGreaterThan(-43);
  await button(page, "Redo").press("Enter");
  await expect.poll(async () => (await bandLevels(page, loop)).layer).toBeLessThan(-55);
  await expect(button(loop, "Pause")).toBeVisible();
});

test("input overdub follows a repitched loop and retains last-pass undo when reopened", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const context = new AudioContext();
    const feed = context.createMediaStreamDestination();
    const oscillator = context.createOscillator();
    const level = context.createGain();
    oscillator.frequency.value = 660;
    level.gain.value = 0.15;
    oscillator.connect(level).connect(feed);
    oscillator.start();
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        await context.resume();
        return feed.stream;
      },
    });
    Object.defineProperty(window, "overdubTrack", { value: feed.stream.getAudioTracks()[0] });
  });
  await page.goto("/");
  const loop = await importTone(page, "repitch.wav", 440, 1.5);
  const master = page.getByRole("spinbutton", { name: "Master BPM", exact: true });
  await master.fill("240"); await master.press("Enter");
  await loop.getByRole("button", { name: "SYNC", exact: true }).press("Enter");
  await master.fill("120"); await master.press("Enter");
  await loop.getByRole("combobox", { name: "Record from" }).selectOption("mic");
  await button(loop, "Play").press("Enter");
  await expect(button(loop, "Add layer")).toBeEnabled();
  await button(loop, "Add layer").press("Enter");
  await expect(loop.getByText("Recording layer · one loop", { exact: true })).toBeVisible({ timeout: 6000 });
  expect((await bandLevels(page, loop)).layer).toBeLessThan(-55);
  await expect(button(loop, "Undo last layer")).toBeVisible({ timeout: 7500 });
  await expect.poll(async () => (await bandLevels(page, loop)).layer).toBeGreaterThan(-43);
  const mix = await bandLevels(page, loop);
  expect(mix.rate).toBe(0.5);
  expect(mix.repitched).toBeGreaterThan(-35);
  await expect(loop.getByText("LENGTH 1.50s", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { overdubTrack: MediaStreamTrack }).overdubTrack.readyState)).toBe("ended");

  const saved = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("overdub.soundthing");
  await (await saved).saveAs(path);
  const context = await page.context().browser()!.newContext();
  try {
    const fresh = await context.newPage();
    await fresh.goto(page.url());
    const picker = fresh.waitForEvent("filechooser");
    await projectAction(fresh, "Open project");
    await (await picker).setFiles(path);
    const reopened = fresh.getByRole("article", { name: "repitch.wav", exact: true });
    await expect(button(reopened, "Undo last layer")).toBeVisible();
    await button(reopened, "Play").press("Enter");
    await expect.poll(async () => (await bandLevels(fresh, reopened)).layer).toBeGreaterThan(-43);
    await button(reopened, "Undo last layer").press("Enter");
    await expect.poll(async () => (await bandLevels(fresh, reopened)).layer).toBeLessThan(-55);
    expect((await bandLevels(fresh, reopened)).repitched).toBeGreaterThan(-35);
    await expect(button(reopened, "Pause")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("a silent overdub adds no layer and stopping the loop cancels a pending take", async ({ page }) => {
  await page.goto("/");
  const loop = await importTone(page, "solo.wav", 440);
  await button(loop, "Play").press("Enter");
  await expect(button(loop, "Add layer")).toBeEnabled();
  await button(loop, "Add layer").press("Enter");
  // Arming waits for the next loop boundary, then records a full 2s pass.
  await expect(page.getByText("No audio captured. Play or check the selected input.", { exact: true })).toBeVisible({ timeout: 10000 });
  await expect(button(loop, "Undo last layer")).toHaveCount(0);
  await expect(button(loop, "Pause")).toBeVisible();

  await button(loop, "Add layer").press("Enter");
  await expect(button(loop, "Cancel take")).toBeVisible();
  await button(loop, "Stop").press("Enter");
  await expect(button(loop, "Add layer")).toBeEnabled();
  await expect(button(loop, "Cancel take")).toHaveCount(0);
});

test("extract layer spawns its own card and multiply doubles the loop", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const loop = await importTone(page, "loop.wav", 440, 1);
  const lead = await importTone(page, "lead.wav", 660, 1);
  await loop.getByRole("combobox", { name: "Record from" }).selectOption({ label: "Sound card · lead.wav" });
  await button(loop, "Play").press("Enter");
  await button(lead, "Play").press("Enter");
  await button(loop, "Add layer").press("Enter");
  await expect(button(loop, "Undo last layer")).toBeVisible({ timeout: 6500 });
  await button(lead, "Stop").press("Enter");

  await button(loop, "Extract layer").press("Enter");
  const extracted = page.getByRole("article", { name: "loop layer 1.wav", exact: true });
  await expect(extracted).toBeVisible();
  await expect(loop.getByText("1 layer", { exact: true })).toBeVisible();
  await button(loop, "Stop").press("Enter");
  await button(extracted, "Play").press("Enter");
  await expect.poll(async () => {
    const levels = await bandLevels(page, extracted);
    return levels.layer > -43 && levels.base < -55;
  }).toBe(true);
  await button(extracted, "Stop").press("Enter");

  await loop.getByRole("combobox", { name: "Layer combine" }).selectOption("multiply");
  await button(loop, "Play").press("Enter");
  await button(lead, "Play").press("Enter");
  await button(loop, "Add layer").press("Enter");
  await expect(loop.getByText("2 layers", { exact: true })).toBeVisible({ timeout: 6500 });
  await button(lead, "Stop").press("Enter");
  await expect(loop.getByText("LENGTH 2.00s", { exact: true })).toBeVisible();
  expect((await bandLevels(page, loop)).region?.sampleEnd).toBe(2);
  await expect.poll(async () => {
    const levels = await bandLevels(page, loop);
    return levels.base > -35 && levels.layer > -43;
  }).toBe(true);
  await button(loop, "Undo last layer").press("Enter");
  await expect(loop.getByText("LENGTH 1.00s", { exact: true })).toBeVisible();
});
