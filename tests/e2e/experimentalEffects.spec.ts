import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

async function toneCard(page: Page, seconds = 2) {
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds }] })) });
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
async function knobNames(card: Locator) {
  return card.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
}

test("segmented mode buttons highlight the active mode", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Delay");
  const modes = page.locator(".delay-card").getByLabel("Delay mode");
  const echo = modes.getByRole("button", { name: "Echo" });
  const spectral = modes.getByRole("button", { name: "Spectral" });
  const bg = (button: Locator) => button.evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect(echo).toHaveAttribute("aria-pressed", "true");
  // Active fills with the accent; inactive stays the dark toolbar surface.
  expect(await bg(echo)).not.toBe(await bg(spectral));
  expect(await echo.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("700");
  await spectral.click();
  const spectralCard = page.locator(".spectral-card");
  await expect(spectralCard).toBeVisible();
  const modesAfter = spectralCard.getByLabel("Delay mode");
  await expect(modesAfter.getByRole("button", { name: "Spectral" })).toHaveAttribute("aria-pressed", "true");
  expect(await bg(modesAfter.getByRole("button", { name: "Spectral" })))
    .not.toBe(await bg(modesAfter.getByRole("button", { name: "Echo" })));
  await spectralCard.screenshot({ path: "../../your_files/soundthing-segmented-highlighted.png" });
});

test("spectral delay bands keep ringing after the source stops", async ({ page }) => {
  test.setTimeout(90_000);
  const card = await toneCard(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Delay")
  await page.locator(".delay-card").getByLabel("Delay mode").getByRole("button", { name: "Spectral" }).click();
  const spectral = page.locator(".spectral-card");
  await expect(spectral).toBeVisible();
  await expect(spectral.getByLabel("Delay state")).toHaveText("12 bands · highs later");
  expect(await knobNames(spectral)).toEqual(["Time", "Spread", "Feedback", "Mix", "Gain"]);
  await spectral.screenshot({ path: "../../your_files/soundthing-spectral-card.png" });
  await routeTo(card, "Delay 1");
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => rms(page), { timeout: 20_000 }).toBeGreaterThan(0.01);
  await page.waitForTimeout(1500); // let every band's delay line fill
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await page.waitForTimeout(300);
  // Dry is gone; delayed bands are still smearing out.
  await expect.poll(() => rms(page), { timeout: 5_000 }).toBeGreaterThan(0.003);
  // Mute flushes the band delay lines: no restart afterwards.
  await page.getByRole("button", { name: "Emergency mute", exact: true }).click();
  await page.waitForTimeout(800);
  await expect.poll(() => rms(page), { timeout: 5_000 }).toBeLessThan(0.003);
});

test("wavefolder folds a clean tone into harmonics", async ({ page }) => {
  test.setTimeout(90_000);
  const card = await toneCard(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Drive");
  await page.locator(".distortion-card").getByLabel("Drive mode").getByRole("button", { name: "Fold" }).click();
  const folder = page.locator(".wavefolder-card");
  await expect(folder).toBeVisible();
  expect(await knobNames(folder)).toEqual(["Drive", "Symmetry", "Tone", "Mix", "Gain"]);
  await folder.getByRole("slider", { name: "Drive", exact: true }).press("End");
  await expect(folder.getByLabel("Drive state")).toHaveText("100% fold");
  await folder.screenshot({ path: "../../your_files/soundthing-wavefolder-card.png" });
  await routeTo(card, "Drive 1");
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => rms(page), { timeout: 20_000 }).toBeGreaterThan(0.01);
  // Folding a 440 Hz sine grows strong odd harmonics a clean tone lacks.
  await expect.poll(() => bandDb(page, 1320), { timeout: 20_000 }).toBeGreaterThan(-45);
});

test("buffer repeater stutters a grabbed slice after the source ends", async ({ page }) => {
  test.setTimeout(90_000);
  const card = await toneCard(page, 1);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Slicer");
  await page.locator(".shuffler-card").getByLabel("Slicer mode").getByRole("button", { name: "Stutter" }).click();
  const repeater = page.locator(".repeater-card");
  await expect(repeater).toBeVisible();
  expect(await knobNames(repeater)).toEqual(["Chance", "Repeats", "Reverse", "Mix", "Gain"]);
  await repeater.getByRole("slider", { name: "Chance", exact: true }).press("End");
  await repeater.getByRole("slider", { name: "Repeats", exact: true }).press("End");
  await repeater.getByRole("slider", { name: "Reverse", exact: true }).press("Home");
  await expect(repeater.getByLabel("Slicer state")).toHaveText("1/8 stutter · 100% chance");
  await repeater.screenshot({ path: "../../your_files/soundthing-repeater-card.png" });
  await routeTo(card, "Slicer 1");
  // Loop the 1s tone (Firefox audio start can outlast a one-shot),
  // then stop the source: grabbed slices keep repeating past it.
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => rms(page), { timeout: 20_000 }).toBeGreaterThan(0.01);
  await page.waitForTimeout(1200);
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await page.waitForTimeout(1600);
  await expect.poll(() => rms(page), { timeout: 5_000 }).toBeGreaterThan(0.005);
  await page.getByRole("button", { name: /fit view/i }).click();
  await page.screenshot({ path: "../../your_files/soundthing-experimental-effects.png" });
});
