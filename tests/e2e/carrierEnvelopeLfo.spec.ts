import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const modulator = makeToneWav({ segments: [{ freq: 440, seconds: 2 }] });
const carrier = makeToneWav({ segments: [{ freq: 220, seconds: 2 }] });

test("vocoder external carrier replaces the internal carrier", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, [
    { name: "voice.wav", mimeType: "audio/wav", buffer: Buffer.from(modulator) },
    { name: "carrier.wav", mimeType: "audio/wav", buffer: Buffer.from(carrier) },
  ]);
  const voice = page.getByRole("article", { name: "voice.wav", exact: true });
  const carrierCard = page.getByRole("article", { name: "carrier.wav", exact: true });
  for (const card of [voice, carrierCard]) {
    await card.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
  }
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Vocoder");
  const vocoder = page.locator(".vocoder-card");
  await expect(vocoder).toBeVisible();
  await expect(vocoder.getByLabel("Carrier input for Vocoder 1")).toBeVisible();

  // Voice -> Vocoder audio input; carrier picked as external carrier.
  const summary = voice.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = voice.getByRole("checkbox", { name: "Vocoder 1", exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await summary.press("Enter");
  await vocoder.getByLabel("Vocoder external carrier").selectOption({ label: "Sound card · carrier.wav" });
  await expect(vocoder.getByLabel("Vocoder state")).toHaveText("external carrier · 12 bands");
  await expect(page.locator(".control-wire")).toHaveCount(1);
  // Carrier card sends nowhere dry: only its control/carrier tap feeds.
  const carrierSummary = carrierCard.locator("details.card-output summary[aria-label='Audio output']");
  await carrierSummary.press("Enter");
  const master = carrierCard.getByRole("checkbox", { name: "Master", exact: true });
  if (await master.isChecked()) await master.press("Space");
  await carrierSummary.press("Enter");

  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  // Modulator alone: internal carrier is replaced, so silence.
  await voice.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(800);
  expect(await rms()).toBeLessThan(0.005);
  // Carrier playing: it speaks with the modulator's spectrum.
  await carrierCard.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await page.getByRole("button", { name: /fit view/i }).click();
  await page.screenshot({ path: "../../your_files/soundthing-vocoder-external-carrier.png" });
  // Back to Internal: modulator alone sounds again.
  await carrierCard.getByRole("button", { name: "Stop", exact: true }).click();
  await vocoder.getByLabel("Vocoder external carrier").selectOption("");
  await expect(vocoder.getByLabel("Vocoder state")).toHaveText("A2 carrier · 12 bands");
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);
});

test("envelope follower drives LFO rate and depth", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "key.wav", mimeType: "audio/wav", buffer: Buffer.from(modulator) });
  const key = page.getByRole("article", { name: "key.wav", exact: true });
  await key.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
  await page.getByRole("button", { name: "Modulator", exact: true }).click();
  await page.getByRole("article", { name: /^LFO \d+$/ }).last().getByRole("button", { name: "Envelope", exact: true }).click();
  const envelope = page.getByRole("article", { name: "Envelope follower 1", exact: true });
  await expect(envelope).toBeVisible();
  await envelope.getByRole("slider", { name: "Gain", exact: true }).press("End");
  await page.getByRole("button", { name: "Modulator", exact: true }).click();
  const lfo = page.getByRole("article", { name: "LFO 1", exact: true });
  await expect(lfo).toBeVisible();
  await lfo.getByRole("combobox", { name: "LFO rate mode" }).selectOption("hz");
  await lfo.getByRole("slider", { name: "Depth", exact: true }).press("Home");
  await page.getByRole("button", { name: "Fit View" }).click();

  const menu = page.getByRole("menu", { name: "Connect", exact: true });
  await key.getByLabel("Control output for key.wav").click();
  await menu.getByRole("menuitemcheckbox", { name: "Envelope follower 1", exact: true }).click();
  await page.keyboard.press("Escape");
  await envelope.getByLabel("Modulation output for Envelope follower 1").click();
  await menu.getByLabel("Search connections").fill("LFO 1");
  await menu.getByRole("menuitemcheckbox", { name: "LFO 1 · Depth", exact: true }).click();
  await envelope.getByLabel("Modulation output for Envelope follower 1").click();
  await menu.getByLabel("Search connections").fill("LFO 1");
  await menu.getByRole("menuitemcheckbox", { name: "LFO 1 · Rate", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".modulation-wire")).toHaveCount(1);

  const liveValue = (label: string) => lfo.locator(".card-knob", { hasText: label })
    .locator("output[data-modulation-value]").getAttribute("data-modulation-value");
  const depthText = () => liveValue("Depth");
  const rateText = () => liveValue("Rate");
  await key.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(async () => Number((await envelope.locator(".envelope-meter-panel span").nth(1).textContent())?.replace("%", "")),
    { timeout: 10_000 }).toBeGreaterThan(50);
  // Loudness pushes Depth (saved 0%) and Rate up from their saved values.
  await expect.poll(async () => parseFloat((await depthText()) ?? "0"),
    { timeout: 10_000 }).toBeGreaterThan(20);
  await expect.poll(async () => parseFloat((await rateText()) ?? "0"),
    { timeout: 10_000 }).toBeGreaterThan(1);
  await page.screenshot({ path: "../../your_files/soundthing-envelope-lfo.png" });
});
