import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, projectAction, readyCanvas } from "../fixtures/canvasActions";

test("Playhead knob sits after End and seeks; Recorder is gone from Add", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "seek.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [
      { freq: 220, seconds: 2 }, { freq: 880, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "seek.wav", exact: true });
  await expect(card).toBeVisible();

  const labels = await card.locator(".sample-trim .card-knob-label").allTextContents();
  expect(labels.slice(0, 3)).toEqual(["Start", "End", "Playhead"]);

  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  await expect(add.locator("option", { hasText: "Recorder" })).toHaveCount(0);

  // Start/End bound the selection; Playhead is where the sample starts
  // inside it. Seek to 3s while stopped: Play starts in the 880 Hz half,
  // and the selection itself does not move.
  const playhead = card.getByRole("slider", { name: "Playhead", exact: true });
  await playhead.fill("3");
  await expect(card.locator(".sampler-readout")).toContainText("SELECTION");
  await expect(card.locator(".sampler-readout")).toContainText("PLAYHEAD");
  expect(await card.getByRole("slider", { name: "Start", exact: true }).inputValue()).toBe("0");
  expect(await card.getByRole("slider", { name: "End", exact: true }).inputValue()).toBe("4");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  const freq = () => page.evaluate(() => window.__soundthingTest!.dominantFrequency());
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await expect.poll(async () => Math.abs(await freq() - 880), { timeout: 15_000 })
    .toBeLessThan(80);
  await card.screenshot({ path: "../../your_files/soundthing-playhead-knob.png" });

  // Stop returns to the Playhead start point: Play starts at 880 again,
  // not back at the selection Start.
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await expect.poll(async () => Math.abs(await freq() - 880), { timeout: 15_000 })
    .toBeLessThan(80);

  // Seek back to Start while playing: the 220 Hz half returns.
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await playhead.focus();
  await playhead.press("Home");
  await expect.poll(async () => Math.abs(await freq() - 220), { timeout: 15_000 })
    .toBeLessThan(60);
  await card.getByRole("button", { name: "Stop", exact: true }).click();
});

