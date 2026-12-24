import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

async function dropCard(page: Page, segments: { freq: number; seconds: number }[]) {
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments })) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();
  return card;
}
async function routeTo(card: Locator, effectName: string) {
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: effectName, exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");
}
const rms = (page: Page) => page.evaluate(() => window.__soundthingTest!.rms());
const bandDb = (page: Page, hz: number) => page.evaluate((frequency) => {
  const { analyser, context } = window.__soundthingTest!;
  const spectrum = new Float32Array(analyser.frequencyBinCount);
  analyser.getFloatFrequencyData(spectrum);
  const bin = Math.round(frequency / (context.sampleRate / analyser.fftSize));
  return Math.max(...spectrum.slice(Math.max(0, bin - 2), bin + 3));
}, hz);

test("Reverse is a non-destructive toggle: End plays first, source untouched", async ({ page }) => {
  test.setTimeout(90_000);
  // 220 Hz first half, 880 Hz second half.
  const card = await dropCard(page, [{ freq: 220, seconds: 1 }, { freq: 880, seconds: 1 }]);
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => bandDb(page, 220), { timeout: 20_000 }).toBeGreaterThan(-45);
  await card.getByRole("button", { name: "Stop", exact: true }).click();

  const reverse = card.getByRole("button", { name: "Reverse", exact: true });
  await reverse.click();
  await expect(reverse).toHaveAttribute("aria-pressed", "true");
  await card.screenshot({ path: "../../your_files/soundthing-reverse-toggle.png" });
  await card.getByRole("button", { name: "Play", exact: true }).click();
  // Reversed: the 880 Hz half now sounds first.
  await expect.poll(() => bandDb(page, 880), { timeout: 20_000 }).toBeGreaterThan(-45);
  expect(await bandDb(page, 220)).toBeLessThan(await bandDb(page, 880) - 10);
  await card.getByRole("button", { name: "Stop", exact: true }).click();

  // Toggle off: original order is back, nothing was rewritten.
  await reverse.click();
  await expect(reverse).toHaveAttribute("aria-pressed", "false");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => bandDb(page, 220), { timeout: 20_000 }).toBeGreaterThan(-45);
  expect(await bandDb(page, 880)).toBeLessThan(await bandDb(page, 220) - 10);
});

test("frequency shifter moves a 440 tone to 560 Hz", async ({ page }) => {
  test.setTimeout(90_000);
  const card = await dropCard(page, [{ freq: 440, seconds: 2 }]);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("PitchShift");
  await page.locator(".utilityFx-card").getByLabel("Shift mode").getByRole("button", { name: "Frequency" }).click();
  const shifter = page.locator(".freqShift-card");
  await expect(shifter).toBeVisible();
  await shifter.getByRole("slider", { name: "Shift", exact: true }).fill("120");
  await expect(shifter.getByLabel("Frequency shifter state")).toContainText("+120 Hz");
  await shifter.getByRole("slider", { name: "Mix", exact: true }).press("End");
  await routeTo(card, "Shift 1");
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => rms(page), { timeout: 20_000 }).toBeGreaterThan(0.01);
  // +120 Hz single-sideband: energy lands at 560, not at 440 or 320.
  await expect.poll(() => bandDb(page, 560), { timeout: 20_000 }).toBeGreaterThan(-50);
  expect(await bandDb(page, 560)).toBeGreaterThan(await bandDb(page, 320) + 6);
  // Hold freezes the note: source stops, shifted tone sustains.
  const hold = shifter.getByRole("button", { name: "Hold", exact: true });
  await hold.click();
  await expect(hold).toHaveAttribute("aria-pressed", "true");
  await expect(shifter.getByLabel("Frequency shifter state")).toContainText("holding");
  await shifter.screenshot({ path: "../../your_files/soundthing-freqshift-hold.png" });
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await page.waitForTimeout(1200);
  await expect.poll(() => rms(page), { timeout: 5_000 }).toBeGreaterThan(0.005);
  await expect.poll(() => bandDb(page, 560), { timeout: 5_000 }).toBeGreaterThan(-50);
  // Release + Mute: silence.
  await hold.click();
  await page.getByRole("button", { name: "Emergency mute", exact: true }).click();
  await page.waitForTimeout(800);
  await expect.poll(() => rms(page), { timeout: 5_000 }).toBeLessThan(0.003);
});

test("granular delay echoes keep granulating after the source ends", async ({ page }) => {
  test.setTimeout(90_000);
  const card = await dropCard(page, [{ freq: 440, seconds: 1 }]);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Delay")
  await page.locator(".delay-card").getByLabel("Delay mode").getByRole("button", { name: "Granular" }).click();
  const delay = page.locator(".granularDelay-card");
  await expect(delay).toBeVisible();
  await expect(delay.getByLabel("Delay state")).toContainText("250ms");
  await delay.getByRole("slider", { name: "Feedback", exact: true }).press("End");
  await routeTo(card, "Delay 1");
  // One-shot 1s tone; grains + feedback ring well past its end.
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => rms(page), { timeout: 20_000 }).toBeGreaterThan(0.01);
  await page.waitForTimeout(1800);
  await expect.poll(() => rms(page), { timeout: 5_000 }).toBeGreaterThan(0.003);
  await page.getByRole("button", { name: /fit view/i }).click();
  await page.screenshot({ path: "../../your_files/soundthing-freqshift-granular-delay.png" });
  // Mute flushes the grain ring.
  await page.getByRole("button", { name: "Emergency mute", exact: true }).click();
  await page.waitForTimeout(800);
  await expect.poll(() => rms(page), { timeout: 5_000 }).toBeLessThan(0.003);
});
