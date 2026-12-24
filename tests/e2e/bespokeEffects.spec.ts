import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

async function toneCard(page: Page) {
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();
  return card;
}
async function routeTo(page: Page, card: Locator, effectName: string) {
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
async function playLoop(card: Locator) {
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
}

test("multitap heads keep echoing after the source stops", async ({ page }) => {
  test.setTimeout(90_000);
  const card = await toneCard(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Delay");
  // Consolidated Delay: raising Taps past 1 becomes multi-tap.
  await page.locator(".delay-card").getByRole("slider", { name: "Taps", exact: true }).fill("4");
  const multitap = page.locator(".multitap-card");
  await expect(multitap).toBeVisible();
  const knobNames = await multitap.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames).toEqual(["Taps", "Spacing", "Decay", "Feedback", "Spread", "Mix", "Gain"]);
  await multitap.screenshot({ path: "../../your_files/soundthing-multitap-card.png" });
  await routeTo(page, card, "Delay 1");
  await playLoop(card);
  await expect.poll(() => rms(page), { timeout: 20_000 }).toBeGreaterThan(0.01);
  await page.waitForTimeout(1500); // let every head fill
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await page.waitForTimeout(400);
  // Dry is gone; the last heads are still echoing.
  await expect.poll(() => rms(page), { timeout: 5_000 }).toBeGreaterThan(0.003);
});

test("bitcrush adds harmonics a clean tone does not have", async ({ page }) => {
  test.setTimeout(90_000);
  const card = await toneCard(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Drive");
  await page.locator(".distortion-card").getByLabel("Drive mode").getByRole("button", { name: "Crush" }).click();
  const crush = page.locator(".bitcrush-card");
  await expect(crush).toBeVisible();
  const knobNames = await crush.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames).toEqual(["Rate", "Bits", "Mix", "Gain"]);
  await crush.getByRole("slider", { name: "Bits", exact: true }).press("Home");
  await expect(crush.getByLabel("Degrade state")).toHaveText("8 kHz · 1-bit");
  await crush.screenshot({ path: "../../your_files/soundthing-bitcrush-card.png" });
  await routeTo(page, card, "Drive 1");
  await playLoop(card);
  await expect.poll(() => rms(page), { timeout: 20_000 }).toBeGreaterThan(0.01);
  // 1-bit quantization of a 440 Hz tone is a square wave: strong 1320 Hz.
  await expect.poll(() => bandDb(page, 1320), { timeout: 20_000 }).toBeGreaterThan(-45);
});

test("noisify spreads a tone into broadband noise", async ({ page }) => {
  test.setTimeout(90_000);
  const card = await toneCard(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Drive");
  await page.locator(".distortion-card").getByLabel("Drive mode").getByRole("button", { name: "Noise" }).click();
  const noisify = page.locator(".noisify-card");
  await expect(noisify).toBeVisible();
  const knobNames = await noisify.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames).toEqual(["Amount", "Color", "Mix", "Gain"]);
  await noisify.getByRole("slider", { name: "Amount", exact: true }).press("End");
  await noisify.getByRole("slider", { name: "Color", exact: true }).press("End");
  await expect(noisify.getByLabel("Degrade state")).toHaveText("fully noise-multiplied");
  await noisify.screenshot({ path: "../../your_files/soundthing-noisify-card.png" });
  await routeTo(page, card, "Drive 1");
  await playLoop(card);
  await expect.poll(() => rms(page), { timeout: 20_000 }).toBeGreaterThan(0.005);
  // Noise multiplication puts energy far from the 440 Hz fundamental.
  await expect.poll(async () => Math.max(await bandDb(page, 2000), await bandDb(page, 3000),
    await bandDb(page, 4500), await bandDb(page, 6000)), { timeout: 20_000 }).toBeGreaterThan(-70);
});
