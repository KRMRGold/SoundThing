import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

async function expectTone(page: Page, frequency: number, timeout = 4000) {
  await expect.poll(async () => {
    const reading = await page.evaluate(() => {
      const hooks = window.__soundthingTest!;
      return { frequency: hooks.dominantFrequency(), rms: hooks.rms() };
    });
    return reading.rms > 0.01 && Math.abs(reading.frequency - frequency) < 15;
  }, { timeout, intervals: [50, 75, 100], message: `Expected ${frequency} Hz on the master output` }).toBe(true);
}

async function dragCardInto(source: Locator, target: Locator, page: Page) {
  const transfer = await page.evaluateHandle(() => new DataTransfer());
  await source.getByRole("button", { name: "Drag audio" }).dispatchEvent("dragstart", { dataTransfer: transfer });
  await target.dispatchEvent("drop", { dataTransfer: transfer });
  await transfer.dispose();
}

async function fitViewStable(page: Page) {
  await page.getByRole("button", { name: "Fit View" }).click();
  await expect.poll(async () => {
    const read = () => page.locator(".react-flow__viewport")
      .evaluate((el: HTMLElement) => el.style.transform);
    const first = await read();
    await page.waitForTimeout(150);
    return (await read()) === first;
  }, { timeout: 10_000 }).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
});

test("compact Chain number fields hide native increment arrows and keep keyboard entry", async ({ page }) => {
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) });
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · tone.wav" });
  const fields = [
    pattern.getByLabel("Chain BPM"),
    pattern.getByLabel("Length for column 1"),
    pattern.getByLabel("Beats for tone.wav in column 1"),
    pattern.getByLabel("Repeat tone.wav"),
  ];
  for (const field of fields) {
    // Firefox needs -moz-appearance: textfield (computed as textfield there);
    // Chromium/Brave take appearance: textfield plus the spin-button rules.
    await expect(field).toHaveCSS("appearance", "textfield");
  }
  const repeat = fields[3];
  await repeat.fill("11");
  await repeat.press("ArrowUp");
  await repeat.press("Enter");
  await expect(repeat).toHaveValue("12");
  await expect(fields[1]).toHaveValue("72");
  await repeat.fill("1");
  await repeat.press("Enter");
  const beats = fields[2];
  await beats.fill("12");
  await beats.press("Enter");
  await expect(beats).toHaveValue("12");
  const length = fields[1];
  await length.fill("16");
  await length.press("ArrowUp");
  await length.press("Enter");
  await expect(length).toHaveValue("16.25");
});

test("Chain lane scrollbar matches Settings/Files and wheel scrolls it vertically", async ({ page, browserName }) => {
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) });
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · tone.wav" });
  for (let i = 0; i < 6; i += 1) {
    await pattern.getByLabel("Add cell to column 1").selectOption({ label: "Sound · tone.wav" });
  }
  const lane = pattern.locator(".pattern-cells");
  await expect.poll(() => lane.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(100);
  // Same thin muted bar as Settings/Files.
  const style = await lane.evaluate((el) => {
    const computed = getComputedStyle(el);
    const bar = getComputedStyle(el, "::-webkit-scrollbar");
    const thumb = getComputedStyle(el, "::-webkit-scrollbar-thumb");
    return { width: computed.scrollbarWidth, color: computed.scrollbarColor,
      barHeight: bar.height, thumb: thumb.backgroundColor, radius: thumb.borderTopLeftRadius };
  });
  if (browserName === "firefox") {
    // No ::-webkit-scrollbar in Firefox, and its computed
    // scrollbar-width reads "none" headless; the standard color
    // still applies and the wheel behavior below is the real check.
    expect(style.color).toContain("rgb(");
  } else {
    expect(style.width).toBe("thin");
    expect(style.barHeight).toBe("8px");
    expect(style.radius).toBe("4px");
    expect(style.color).toContain(style.thumb);
  }
  // Hovering the lane, wheel scrolls downward instead of zooming canvas.
  const viewport = page.locator(".react-flow__viewport");
  const transformBefore = await viewport.evaluate((el) => (el as HTMLElement).style.transform);
  await lane.hover();
  await page.mouse.wheel(0, 300);
  await expect.poll(() => lane.evaluate((el) => el.scrollTop)).toBeGreaterThan(50);
  expect(await viewport.evaluate((el) => (el as HTMLElement).style.transform)).toBe(transformBefore);
  await page.mouse.wheel(0, -300);
  await expect.poll(() => lane.evaluate((el) => el.scrollTop)).toBe(0);
});

test("a parent starts a Sequencer through a child Chain and releases it on Stop", async ({ page }) => {
  test.setTimeout(60000);
  await dropAudio(page, { name: "step.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 1 }] })) });
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Sound · step.wav" });
  for (const [i, label] of ["Sequencer · Sequencer 1", "Chain · Chain 1"].entries()) {
    await page.getByRole("button", { name: "Chain", exact: true }).click();
    await page.getByRole("article", { name: "Chain " + (i + 1), exact: true }).getByLabel("Add column").selectOption({ label });
  }
  await page.getByRole("button", { name: "Fit View" }).click();
  const parent = page.getByRole("article", { name: "Chain 2", exact: true });
  await parent.getByRole("button", { name: "Play", exact: true }).click();
  await expect(sequencer.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await expectTone(page, 440);
  await parent.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(sequencer.getByRole("button", { name: "Play", exact: true })).toBeVisible();
});

test("nested Chains share a child, reject cycles and capture only the parents", async ({ page }) => {
  test.setTimeout(60000);
  await dropAudio(page, { name: "lead.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 10 }] })) });
  await page.getByLabel("Mode", { exact: true }).selectOption("loop");
  const chain = (i: number) => page.getByRole("article", { name: "Chain " + i, exact: true });
  for (const i of [1, 2, 3]) {
    await page.getByRole("button", { name: "Chain", exact: true }).click();
    await chain(i).getByLabel("Add column").selectOption({ label: i === 1 ? "Sound · lead.wav" : "Chain · Chain 1" });
  }
  await page.getByRole("button", { name: "Fit View" }).click();
  await expect(chain(1).getByLabel("Add column").locator("option", { hasText: "Chain ·" })).toHaveCount(0);
  await chain(2).getByLabel("Repeat Chain 1").fill("2");
  await chain(2).getByLabel("Repeat Chain 1").press("Enter");
  await expect(chain(2).getByLabel("Length for column 1")).toHaveValue("40");
  for (const i of [2, 3]) await chain(i).getByRole("button", { name: "Play", exact: true }).click();
  await expectTone(page, 440);
  await page.getByRole("button", { name: "Scenes", exact: true }).click();
  await page.getByText("+ Capture playing").click();
  await expect(page.getByText("Scene 1 · 2")).toBeVisible();
  await chain(2).getByRole("button", { name: "Stop", exact: true }).click();
  await expect(chain(1).getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await expectTone(page, 440);
  await chain(3).getByRole("button", { name: "Stop", exact: true }).click();
  await expect(chain(1).getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.001);
});

test("plays cells in order at the master BPM, loops, highlights, and stops what it started", async ({ page }) => {
  await dropAudio(page, [
    { name: "low.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) },
    { name: "high.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 880, seconds: 3 }] })) },
  ]);
  await expect(page.locator(".sample-card")).toHaveCount(2);

  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await expect(pattern).toContainText("Chain 1");
  await expect(pattern.getByRole("button", { name: "Play", exact: true })).toBeDisabled();

  const addEntry = pattern.getByLabel("Add column");
  await addEntry.selectOption({ label: "Sound · low.wav" });
  await pattern.getByLabel("Add cell to column 1").selectOption({ label: "Sound · high.wav" });
  const entries = pattern.locator(".pattern-cell");
  await expect(entries).toHaveCount(2);
  await expect(entries.nth(0)).toContainText("low.wav");
  await expect(entries.nth(1)).toContainText("high.wav");

  // Two beats per cell at the default 120 BPM: one second each.
  for (const label of ["Beats for low.wav in column 1", "Beats for high.wav in column 1"]) {
    const beats = pattern.getByLabel(label);
    await beats.fill("2");
    await beats.press("Enter");
    await expect(beats).toHaveValue("2");
  }

  // Undo/redo cover pattern edits like other card edits.
  await page.keyboard.press("Control+z");
  await expect(pattern.getByLabel("Beats for high.wav in column 1")).toHaveValue("6");
  await page.keyboard.press("Control+Shift+z");
  await expect(pattern.getByLabel("Beats for high.wav in column 1")).toHaveValue("2");

  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expectTone(page, 440);
  await expect(entries.nth(0)).toHaveAttribute("aria-current", "true");
  await expect.poll(() => pattern.locator(".step-progress").evaluateAll(bars =>
    bars.some(bar => bar.getBoundingClientRect().width > 1))).toBe(true);
  await expectTone(page, 880);
  await expect(entries.nth(1)).toHaveAttribute("aria-current", "true");
  // The sequence loops back to the first entry.
  await expectTone(page, 440);

  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(pattern.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.001);
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length)).toBe(0);
});

test("dragging a card in adds an entry; an independently playing card is not stopped; a deleted card shows as missing", async ({ page }) => {
  await dropAudio(page, {
    name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })),
  });
  const sound = page.locator(".sample-card");
  await expect(sound).toHaveCount(1);

  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await dragCardInto(sound, pattern, page);
  const entries = pattern.locator(".pattern-cell");
  await expect(entries).toHaveCount(1);
  await expect(entries.nth(0)).toContainText("tone.wav");

  const beats = pattern.getByLabel("Beats for tone.wav in column 1");
  await beats.fill("1");
  await beats.press("Enter");

  // Start the sound on its own, then run the pattern over it. The pattern
  // must neither restart nor stop a card it did not start.
  await sound.getByRole("button", { name: "Play", exact: true }).click();
  await expectTone(page, 440);
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expect(pattern.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await page.waitForTimeout(700);
  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.01);
  await sound.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.001);

  // Deleting the referenced card leaves a missing entry that still plays
  // through its beats silently and stops cleanly.
  await sound.getByRole("button", { name: "Delete card", exact: true }).click();
  await expect(entries.nth(0)).toContainText("Missing card");
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expect(entries.nth(0)).toHaveAttribute("aria-current", "true");
  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(pattern.getByRole("button", { name: "Play", exact: true })).toBeVisible();
});

test("sound entries play their region and rack entries play pads in order", async ({ page }) => {
  await dropAudio(page, {
    name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })),
  });
  const sound = page.locator(".sample-card");
  await expect(sound).toHaveCount(1);
  await expect(page.locator(".instrument-card")).toHaveCount(1);
  await sound.getByRole("button", { name: "Make drum rack", exact: true }).click();
  await expect(page.locator(".drum-rack")).toHaveCount(1);

  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  const addEntry = pattern.getByLabel("Add column");
  await addEntry.selectOption({ label: "Sound · tone.wav" });
  await pattern.getByLabel("Add cell to column 1").selectOption({ label: "Drum rack · tone.wav" });
  const entries = pattern.locator(".pattern-cell");
  await expect(entries).toHaveCount(2);
  const cellBeats = pattern.locator(".pattern-cell .pattern-entry-field input");
  for (const index of [0, 1]) {
    await cellBeats.nth(index).fill("2");
    await cellBeats.nth(index).press("Enter");
  }

  const noteVoices = () => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices);
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expect(entries.nth(0)).toHaveAttribute("aria-current", "true");
  await expect.poll(() => page.evaluate(() =>
    window.__soundthingTest!.inspectEngine().playing.length)).toBeGreaterThan(0);
  await expectTone(page, 440);
  await expect(entries.nth(1)).toHaveAttribute("aria-current", "true", { timeout: 4000 });
  await expect.poll(noteVoices).toBeGreaterThan(0);

  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(pattern.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect.poll(noteVoices, { timeout: 6000 }).toBe(0);
});

test("columns loop over their own lengths, flow seamlessly, and Pause silences", async ({ page }) => {
  await dropAudio(page, [
    { name: "low.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) },
    { name: "high.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 880, seconds: 3 }] })) },
  ]);
  await expect(page.locator(".sample-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");

  // Column 1: low (2 beats) then Pause (2 beats), length 4.
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · low.wav" });
  const lowBeats = pattern.getByLabel("Beats for low.wav in column 1");
  await lowBeats.fill("2");
  await lowBeats.press("Enter");
  await pattern.getByRole("button", { name: "Add pause to column 1" }).click();
  const pauseBeats = pattern.getByLabel("Beats for Pause in column 1");
  await pauseBeats.fill("2");
  await pauseBeats.press("Enter");
  await expect(pattern.getByLabel("Length for column 1")).toHaveValue("4");

  // Column 2: high over a 3-beat length — keeps going against column 1.
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · high.wav" });
  const highBeats = pattern.getByLabel("Beats for high.wav in column 2");
  await highBeats.fill("3");
  await highBeats.press("Enter");
  const length2 = pattern.getByLabel("Length for column 2");
  await length2.fill("3");
  await length2.press("Enter");
  await expect(pattern.locator(".pattern-column")).toHaveCount(2);
  await expect(pattern.locator(".pattern-cell")).toHaveCount(3);

  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  // Both columns sound at once.
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length))
    .toBeGreaterThanOrEqual(2);
  const columns = pattern.locator(".pattern-column");
  await expect(columns.nth(0).locator(".pattern-cell").nth(0)).toHaveAttribute("aria-current", "true");
  await expect(columns.nth(1).locator(".pattern-cell").nth(0)).toHaveAttribute("aria-current", "true");

  // At 120 BPM the Pause starts after 1s: low stops, high (3-beat loop)
  // keeps going — exactly one card playing, no awkward full stop.
  await expect(columns.nth(0).locator(".pattern-cell").nth(1))
    .toHaveAttribute("aria-current", "true", { timeout: 4000 });
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length))
    .toBe(1);
  await expectTone(page, 880);

  // Column 1 loops back to low after its 4 beats while column 2 is
  // mid-loop: both sound again without restarting playback.
  await expect(columns.nth(0).locator(".pattern-cell").nth(0))
    .toHaveAttribute("aria-current", "true", { timeout: 4000 });
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length))
    .toBeGreaterThanOrEqual(2);

  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length)).toBe(0);
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.001);
});

test("seamless advance: same card in consecutive cells never stops between them", async ({ page }) => {
  await dropAudio(page, {
    name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })),
  });
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · tone.wav" });
  await pattern.getByLabel("Add cell to column 1").selectOption({ label: "Sound · tone.wav" });
  for (const input of await pattern.locator(".pattern-cell .pattern-entry-field input").all()) {
    await input.fill("1");
    await input.press("Enter");
  }
  const length = pattern.getByLabel("Length for column 1");
  await length.fill("2");
  await length.press("Enter");
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expectTone(page, 440);
  // Sample the master across several cell boundaries (0.5s each at
  // 120 BPM): the tone must never drop out between cells.
  const minRms = await page.evaluate(async () => {
    let min = Infinity;
    const end = performance.now() + 2200;
    while (performance.now() < end) {
      min = Math.min(min, window.__soundthingTest!.rms());
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return min;
  });
  expect(minRms).toBeGreaterThan(0.005);
  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.001);
});

test("pattern BPM is editable on the card and Sync follows the master", async ({ page }) => {
  await dropAudio(page, {
    name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })),
  });
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · tone.wav" });
  const bpm = pattern.getByLabel("Chain BPM");
  const sync = pattern.getByLabel("Sync to master BPM");
  await expect(bpm).toHaveValue("120");
  await expect(sync).toBeChecked();

  await bpm.fill("60");
  await bpm.press("Enter");
  await expect(bpm).toHaveValue("60");
  await expect(sync).not.toBeChecked();
  await page.keyboard.press("Control+z");
  await expect(bpm).toHaveValue("120");
  await expect(sync).toBeChecked();
  await page.keyboard.press("Control+Shift+z");
  await expect(bpm).toHaveValue("60");

  const beats = pattern.getByLabel("Beats for tone.wav in column 1");
  await beats.fill("1");
  await beats.press("Enter");
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expectTone(page, 440);
  await pattern.getByRole("button", { name: "Stop", exact: true }).click();

  await sync.check();
  await expect(bpm).toHaveValue("120");
});

test("column stop and cell mute silence only themselves, live", async ({ page }) => {
  await dropAudio(page, [
    { name: "low.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) },
    { name: "high.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 880, seconds: 3 }] })) },
  ]);
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · low.wav" });
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · high.wav" });
  // Three seconds at 120 BPM.
  await expect(pattern.getByLabel("Length for column 1")).toHaveValue("6");
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length))
    .toBeGreaterThanOrEqual(2);
  // Stop column 1: only high keeps going, playback itself never stops.
  await pattern.getByRole("button", { name: "Stop column 1" }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length)).toBe(1);
  await expectTone(page, 880);
  await expect(pattern.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  // Play it again, then mute its only cell instead.
  await pattern.getByRole("button", { name: "Play column 1" }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length))
    .toBeGreaterThanOrEqual(2);
  await pattern.getByRole("button", { name: "Mute low.wav in column 1" }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length)).toBe(1);
  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length)).toBe(0);
});

test("six columns scroll horizontally inside the card with no seventh", async ({ page }) => {
  await dropAudio(page, {
    name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })),
  });
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  for (let index = 0; index < 6; index += 1) {
    await pattern.getByLabel("Add column").selectOption({ label: "Sound · tone.wav" });
  }
  await expect(pattern.locator(".pattern-column")).toHaveCount(6);
  await expect(pattern.getByLabel("Add column")).toHaveCount(0);
  const fits = await pattern.locator(".pattern-columns").evaluate((el) => ({
    scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
  }));
  expect(fits.scrollWidth).toBeGreaterThan(fits.clientWidth + 1);
});

test("dragging a cell reorders it and moves it to another column", async ({ page }, info) => {
  test.setTimeout(60_000);
  await dropAudio(page, [
    { name: "low.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) },
    { name: "high.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 880, seconds: 2 }] })) },
  ]);
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · low.wav" });
  await pattern.getByLabel("Add cell to column 1").selectOption({ label: "Sound · high.wav" });
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · high.wav" });
  const columns = pattern.locator(".pattern-column");
  await expect(columns).toHaveCount(2);
  const names = async (column: number) =>
    columns.nth(column).locator(".pattern-cell-name").allTextContents();
  expect(await names(0)).toEqual(["low.wav", "high.wav"]);

  // Real mouse drag. On a slow CI runner pointermove events can be
  // coalesced or processed late and the reveal/separation layout can
  // still be moving the card (CI #461/#467/#471, where five blind
  // retries burned the whole test timeout). So do not release until
  // the app acknowledges the exact insert point: the target cell
  // itself must show the drop-after indicator. Keep nudging inside
  // the target's lower half — re-reading its box each time — until
  // it does; the reorder assertion is unchanged.
  const dragCell = async (fromColumn: number, toColumn: number, shot = false) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      // Adding lanes grows the Chain card past the reveal fit; on a
      // hosted runner (taller fonts) the target cell can sit under
      // the footer, so elementFromPoint never sees it and the
      // indicator never shows (CI #473 burned the whole timeout
      // nudging). Refit so both cells are inside the canvas first.
      await fitViewStable(page);
      const low = columns.nth(fromColumn).locator(".pattern-cell-name", { hasText: "low.wav" });
      const target = columns.nth(toColumn).locator(".pattern-cell", { hasText: "high.wav" });
      const lowBox = await low.boundingBox();
      if (!lowBox) { await page.waitForTimeout(300); continue; }
      await page.mouse.move(lowBox.x + lowBox.width / 2, lowBox.y + lowBox.height / 2);
      await page.mouse.down();
      let acknowledged = false;
      const deadline = Date.now() + 12_000;
      for (let nudge = 0; nudge < 40 && !acknowledged && Date.now() < deadline; nudge++) {
        const targetBox = await target.boundingBox();
        if (!targetBox) { await page.waitForTimeout(200); continue; }
        const dx = (nudge % 5 - 2) * 4;
        // Lower quarter of the cell: safely past its midpoint (insert
        // after), not on its bottom edge.
        await page.mouse.move(
          targetBox.x + targetBox.width / 2 + dx,
          targetBox.y + targetBox.height * 0.75,
          { steps: 8 },
        );
        acknowledged = await expect.poll(
          () => target.evaluate((el) => el.classList.contains("pattern-cell-drop-after")),
          { timeout: 500 },
        ).toBe(true).then(() => true, () => false);
      }
      // Settle before release (see routing dragWireToBody): releasing
      // immediately after the indicator poll can leave the drag
      // dangling on a slow runner.
      const settleBox = await target.boundingBox();
      if (settleBox) {
        await page.mouse.move(settleBox.x + settleBox.width / 2 + 2,
          settleBox.y + settleBox.height * 0.75, { steps: 4 });
        await page.waitForTimeout(400);
        await page.mouse.move(settleBox.x + settleBox.width / 2,
          settleBox.y + settleBox.height * 0.75, { steps: 4 });
        await page.waitForTimeout(200);
      }
      if (shot) await page.screenshot({ path: info.outputPath("chain-step-drag.png") });
      await page.mouse.up();
      const moved = await expect.poll(() => names(toColumn), { timeout: 3_000 })
        .toEqual(["high.wav", "low.wav"]).then(() => true, () => false);
      if (moved) return;
      await page.waitForTimeout(300);
    }
  };

  // low.wav below high.wav in column 1.
  await dragCell(0, 0, true);
  await expect.poll(() => names(0)).toEqual(["high.wav", "low.wav"]);

  // Drag low.wav into column 2, below its cell.
  await dragCell(0, 1);
  await expect.poll(() => names(0)).toEqual(["high.wav"]);
  await expect.poll(() => names(1)).toEqual(["high.wav", "low.wav"]);
});

test("Chain knobs: chance 0 silences steps, launch from step, reverse/loop toggles", async ({ page }) => {
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) });
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · tone.wav" });
  await expect(pattern.getByLabel("Selected step controls")).toBeVisible();
  await expect(pattern.locator(".pattern-knobs").first().getByText("Speed")).toBeVisible();
  // Step Chance knob to 0 via keyboard: focus slider and press Home/0 reset is 100, use arrows down x20.
  const chance = pattern.getByLabel("Selected step controls").getByRole("slider", { name: /Chance/ });
  await chance.focus();
  for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowDown");
  await expect(pattern.locator(".pattern-cell-badges")).toContainText("0%");
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(700);
  const rms = await page.evaluate(() => window.__soundthingTest!.rms());
  expect(rms).toBeLessThan(0.005);
  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
  // Restore chance, launch from the step: tone sounds.
  await chance.focus();
  await page.keyboard.press("0");
  await pattern.getByRole("button", { name: /Launch Chain from tone/ }).click();
  await expectTone(page, 440);
  await pattern.getByRole("button", { name: "Reverse", exact: true }).click();
  await expect(pattern.getByRole("button", { name: "Reverse", exact: true })).toHaveAttribute("aria-pressed", "true");
  await pattern.screenshot({ path: "../../your_files/soundthing-chain-knobs.png" });
  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
});

test("Chain step region plays its slice, Playhead starts mid-selection, seed sets", async ({ page }) => {
  await dropAudio(page, { name: "two.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 2 }, { freq: 880, seconds: 2 }] })) });
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · two.wav" });
  await page.getByRole("button", { name: "Fit View" }).click();
  // Step 1 plays only the second half (880 Hz).
  await pattern.getByRole("button", { name: "½ B" }).click();
  await expect(pattern.locator(".pattern-cell-badges")).toContainText("50–100%");
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expectTone(page, 880);
  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
  // Step 2 plays the first half; Playhead knob to step 2 starts there.
  await pattern.getByLabel("Add cell to column 1").selectOption({ label: "Sound · two.wav" });
  await pattern.locator(".pattern-cell-name").nth(1).click();
  await pattern.getByRole("button", { name: "½ A" }).click();
  const playhead = pattern.getByLabel("Chain selection controls").getByRole("slider", { name: /Playhead/ });
  await playhead.focus();
  await page.keyboard.press("ArrowRight");
  await expect(pattern.locator(".pattern-cell-badges").nth(1)).toContainText("▶ start");
  await pattern.getByRole("button", { name: "New seed" }).click();
  await expect(pattern.getByLabel("Chain selection controls")).toContainText("#");
  await pattern.screenshot({ path: "../../your_files/soundthing-chain-region.png" });
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expectTone(page, 220);
  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
});

test("Chain p-lock pitch applies per step and wait cue exits section", async ({ page }) => {
  test.setTimeout(90_000);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) });
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · tone.wav" });
  await pattern.getByLabel("Add cell to column 1").selectOption({ label: "Sound · tone.wav" });
  // Step 1 p-lock +12st; selection = step 1 only; wait-for-cue on.
  await pattern.locator(".pattern-cell-name").first().click();
  const lockPitch = pattern.getByLabel("Selected step controls").getByRole("slider", { name: /Lock pitch/ });
  await lockPitch.focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowRight");
  await expect(pattern.locator(".pattern-cell-badges").first()).toContainText("+12st");
  const end = pattern.getByLabel("Chain selection controls").getByRole("slider", { name: /^End/ });
  await end.focus();
  await page.keyboard.press("ArrowLeft");
  await pattern.getByRole("button", { name: "Wait cue" }).click();
  await expect(pattern.getByRole("button", { name: "Wait cue" })).toHaveAttribute("aria-pressed", "true");
  await pattern.screenshot({ path: "../../your_files/soundthing-chain-locks-cue.png" });
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  // Section loops step 1 at locked pitch.
  await expectTone(page, 880);
  await page.waitForTimeout(1200);
  await expectTone(page, 880);
  // Exit cue: plays step 2 at the card's own pitch, then stops.
  await pattern.getByRole("button", { name: "Exit cue" }).click();
  await expect(pattern.getByRole("button", { name: "Exiting…" })).toBeVisible();
  await expectTone(page, 440, 9000);
  await expect(pattern.getByRole("button", { name: "Play", exact: true })).toBeVisible({ timeout: 9000 });
});

test("clicking a lane or anywhere on a step selects it", async ({ page }) => {
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) });
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · tone.wav" });
  await pattern.getByLabel("Add cell to column 1").selectOption({ label: "Sound · tone.wav" });
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · tone.wav" });
  const columns = pattern.locator(".pattern-column");
  await expect(columns).toHaveCount(2);
  // Click the second step's body (not its name): it selects.
  await columns.nth(0).locator(".pattern-cell").nth(1).locator(".pattern-cell-preview").click();
  await expect(columns.nth(0).locator(".pattern-cell").nth(1)).toHaveClass(/pattern-cell-selected/);
  await expect(pattern.getByLabel("Selected step controls")).toBeVisible();
  // Click lane 2's header: the lane selects.
  await columns.nth(1).locator(".pattern-column-head").click({ position: { x: 4, y: 4 } });
  await expect(columns.nth(1)).toHaveClass(/pattern-column-selected/);
  await expect(columns.nth(1).locator(".pattern-cell").first()).toHaveClass(/pattern-cell-selected/);
  await page.screenshot({ path: "../../your_files/soundthing-chain-lane-select.png" });
});

test("Chain Launch mode fires a row across lanes; step editor shows Sample/Sequence/Gate", async ({ page }) => {
  test.setTimeout(60000);
  await dropAudio(page, [
    { name: "low.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) },
    { name: "high.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 880, seconds: 3 }] })) },
  ]);
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Sound · low.wav" });
  await pattern.getByLabel("Add cell to column 1").selectOption({ label: "Sound · high.wav" });
  for (const label of ["Beats for low.wav in column 1", "Beats for high.wav in column 1"]) {
    const beats = pattern.getByLabel(label);
    await beats.fill("2");
    await beats.press("Enter");
  }
  // Whole-card play mode + annotations are visible in the step editor.
  const editor = pattern.getByLabel("Selected step controls");
  for (const name of ["Sample", "Sequence", "Gate"]) {
    await expect(editor.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await editor.getByRole("button", { name: "Gate", exact: true }).click();
  await expect(editor.getByRole("button", { name: "Gate", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(pattern.locator(".pattern-cell-badges")).toContainText("gate");

  // Launch mode: row 1 loops low only, launching row 2 switches to high.
  await pattern.getByRole("button", { name: "Launch", exact: true }).click();
  await pattern.getByRole("button", { name: "Launch row 1" }).click();
  await expectTone(page, 440);
  await pattern.getByRole("button", { name: "Launch row 2" }).click();
  await expectTone(page, 880, 6000);
  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.001);
});
