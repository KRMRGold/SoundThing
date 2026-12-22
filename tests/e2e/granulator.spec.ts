import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("granulator pitch-shifts grains and freeze holds the cloud", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();

  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Granulator");
  const granulator = page.locator(".granulator-card");
  await expect(granulator).toBeVisible();
  const knobNames = await granulator.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames).toEqual(["Size", "Density", "Position", "Pitch", "Variation", "Spread", "Mix", "Gain"]);

  // +12 semitones, no random spray: grains of the 440 Hz tone read at 880.
  await granulator.getByRole("slider", { name: "Pitch", exact: true }).press("End");
  await granulator.getByRole("slider", { name: "Variation", exact: true }).press("Home");
  await granulator.screenshot({ path: "../../your_files/soundthing-granulator-card.png" });

  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: "Granulator 1", exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");

  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  const freq = () => page.evaluate(() => window.__soundthingTest!.dominantFrequency());
  await expect.poll(rms, { timeout: 20_000 }).toBeGreaterThan(0.01);
  await expect.poll(async () => Math.abs(await freq() - 880), { timeout: 20_000 }).toBeLessThan(60);

  // Freeze, then stop the source: the cloud keeps sounding the held moment.
  await granulator.getByRole("button", { name: "Freeze", exact: true }).click();
  await expect(granulator.getByLabel("Granulator state")).toHaveText("holding one moment");
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await page.waitForTimeout(800);
  await expect.poll(rms, { timeout: 10_000 }).toBeGreaterThan(0.01);
  await expect.poll(async () => Math.abs(await freq() - 880), { timeout: 10_000 }).toBeLessThan(60);
});

test("looper granulator keeps evolving after the input stops", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Granulator");
  const granulator = page.locator(".granulator-card");
  await expect(granulator).toBeVisible();
  await granulator.getByRole("button", { name: "Looper", exact: true }).click();
  await expect(granulator.getByLabel("Granulator state")).toHaveText("granulating itself");
  await expect(granulator.getByRole("slider", { name: "Feedback", exact: true })).toBeVisible();
  await granulator.getByRole("slider", { name: "Feedback", exact: true }).press("End");
  await granulator.screenshot({ path: "../../your_files/soundthing-looper-granulator.png" });
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: "Granulator 1", exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await summary.press("Enter");
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await expect.poll(rms, { timeout: 20_000 }).toBeGreaterThan(0.01);
  // Stop the source and wait past the 4s ring: only feedback-written
  // grains can still be sounding — the loop granulating itself.
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await page.waitForTimeout(5_500);
  await expect.poll(rms, { timeout: 10_000 }).toBeGreaterThan(0.005);
});
