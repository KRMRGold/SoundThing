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

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
});

test("plays entries in order at the master BPM, loops, highlights, and stops what it started", async ({ page }) => {
  await dropAudio(page, [
    { name: "low.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) },
    { name: "high.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 880, seconds: 3 }] })) },
  ]);
  await expect(page.locator(".sample-card")).toHaveCount(2);

  await page.getByRole("button", { name: "Pattern", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await expect(pattern).toContainText("Pattern 1");
  await expect(pattern.getByRole("button", { name: "Play", exact: true })).toBeDisabled();

  const addEntry = pattern.getByLabel("Add entry");
  await addEntry.selectOption({ label: "Sound · low.wav" });
  await addEntry.selectOption({ label: "Sound · high.wav" });
  const entries = pattern.locator(".pattern-entry");
  await expect(entries).toHaveCount(2);
  await expect(entries.nth(0)).toContainText("low.wav");
  await expect(entries.nth(1)).toContainText("high.wav");

  // Two beats per entry at the default 120 BPM: one second each.
  for (const index of [0, 1]) {
    const beats = pattern.getByLabel(`Beats for entry ${index + 1}`);
    await beats.fill("2");
    await beats.press("Enter");
    await expect(beats).toHaveValue("2");
  }

  // Undo/redo cover pattern edits like other card edits.
  await page.keyboard.press("Control+z");
  await expect(pattern.getByLabel("Beats for entry 2")).toHaveValue("4");
  await page.keyboard.press("Control+Shift+z");
  await expect(pattern.getByLabel("Beats for entry 2")).toHaveValue("2");

  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expectTone(page, 440);
  await expect(entries.nth(0)).toHaveAttribute("aria-current", "true");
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

  await page.getByRole("button", { name: "Pattern", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await dragCardInto(sound, pattern, page);
  const entries = pattern.locator(".pattern-entry");
  await expect(entries).toHaveCount(1);
  await expect(entries.nth(0)).toContainText("tone.wav");

  const beats = pattern.getByLabel("Beats for entry 1");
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

test("instrument entries play the root note and rack entries play pads in order", async ({ page }) => {
  await dropAudio(page, {
    name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })),
  });
  const sound = page.locator(".sample-card");
  await expect(sound).toHaveCount(1);
  await sound.getByRole("button", { name: "Create instrument", exact: true }).click();
  await expect(page.locator(".instrument-card")).toHaveCount(1);
  await sound.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await expect(page.locator(".drum-rack")).toHaveCount(1);

  await page.getByRole("button", { name: "Pattern", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  const addEntry = pattern.getByLabel("Add entry");
  await addEntry.selectOption({ label: "Instrument · tone.wav" });
  await addEntry.selectOption({ label: "Drum rack · tone.wav" });
  const entries = pattern.locator(".pattern-entry");
  await expect(entries).toHaveCount(2);
  for (const index of [0, 1]) {
    const beats = pattern.getByLabel(`Beats for entry ${index + 1}`);
    await beats.fill("2");
    await beats.press("Enter");
  }

  const noteVoices = () => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices);
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expect(entries.nth(0)).toHaveAttribute("aria-current", "true");
  await expect.poll(noteVoices).toBeGreaterThan(0);
  await expectTone(page, 440);
  await expect(entries.nth(1)).toHaveAttribute("aria-current", "true", { timeout: 4000 });
  await expect.poll(noteVoices).toBeGreaterThan(0);

  await pattern.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(pattern.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect.poll(noteVoices, { timeout: 6000 }).toBe(0);
});
