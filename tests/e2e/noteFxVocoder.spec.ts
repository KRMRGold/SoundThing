import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas, showSettings } from "../fixtures/canvasActions";

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 2 }] });

async function linkNotes(page: Page, from: Locator, targetName: string) {
  await from.locator(".sound-thing-heading strong").click();
  await page.getByRole("button", { name: "Zoom selection", exact: true }).click();
  await from.getByText(/Notes ·/).first().click();
  await from.getByLabel(targetName, { exact: true }).check();
  await from.getByText(new RegExp(`Notes · .*${targetName.replace(".", "\\.")}`)).first().click();
  await page.getByRole("button", { name: /fit view/i }).click();
}

test("arp steps through note wires and Note Player Play plays the wired card", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, [
    { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) },
    { name: "tone2.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) },
  ]);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("NotePlayer");
  const fx = page.locator(".noteFx-card");
  await expect(fx).toBeVisible();
  await expect(fx.getByLabel("Note FX state")).toHaveText(/Minor arp/);
  const knobNames = await fx.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames).toEqual(["Octaves", "Strum", "Velocity", "Gate"]);
  // Slow, single-octave arp so each step's pitch is measurable.
  await fx.getByLabel("Arp rate").selectOption("1");
  await fx.getByRole("slider", { name: "Octaves", exact: true }).press("Home");

  const source = page.getByRole("article", { name: "tone.wav", exact: true });
  const target = page.getByRole("article", { name: "tone2.wav", exact: true });
  await page.getByRole("button", { name: /fit view/i }).click();
  await linkNotes(page, source, "Note FX 1");
  await linkNotes(page, fx, "tone2.wav");
  await expect(page.locator(".note-wire")).toHaveCount(2);

  await source.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await target.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  // Mute the dry source so only the arpeggiated target is measured.
  await source.getByRole("button", { name: "Mute", exact: true }).click();
  await source.getByRole("button", { name: "Arm", exact: true }).press("Enter");
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  const freq = () => page.evaluate(() => window.__soundthingTest!.dominantFrequency());
  await page.keyboard.down("k");
  await expect.poll(rms, { timeout: 10_000 }).toBeGreaterThan(0.01);
  // Steps cycle root -> minor third -> fifth. The first measurable
  // pitch can land on any step (on a slow runner the arp has already
  // climbed to the fifth before RMS crosses), so track the spread of
  // pitches heard instead of rising from the first one.
  let minFreq = Infinity;
  let maxFreq = 0;
  await expect.poll(async () => {
    const f = await freq();
    if (f > 0) { minFreq = Math.min(minFreq, f); maxFreq = Math.max(maxFreq, f); }
    return maxFreq / minFreq;
  }, { timeout: 15_000 }).toBeGreaterThan(1.35);
  await page.keyboard.up("k");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices),
    { timeout: 10_000 }).toBe(0);

  // Note Player: press Play on the arp card itself — it holds its
  // root note and arpeggiates into the wired card, no input needed.
  await expect(page.getByRole("combobox", { name: "Add effects or modulation" })
    .locator("option", { hasText: "Chord" })).toHaveCount(0);
  await fx.getByLabel("Player root note").selectOption("57");
  await fx.getByRole("button", { name: "Play Note FX 1", exact: true }).click();
  await expect.poll(rms, { timeout: 10_000 }).toBeGreaterThan(0.01);
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices),
    { timeout: 10_000 }).toBeGreaterThan(0);
  await fx.screenshot({ path: "../../your_files/soundthing-note-player.png" });
  await fx.getByRole("button", { name: "Stop Note FX 1", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices),
    { timeout: 10_000 }).toBe(0);
  // Playhead line is visible on the stopped target waveform.
  await expect(target.locator("[data-playhead-line]")).toBeVisible();
  // Alex's redpurple app theme ships in Settings.
  await showSettings(page);
  await page.getByLabel("Active theme").selectOption("redpurple");
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.style.getPropertyValue("--design-canvas").trim())).toBe("#353154");
  await page.screenshot({ path: "../../your_files/soundthing-note-player-redpurple.png" });
});

test("vocoder carrier speaks with the input and silences without it; sea granulator swells", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();

  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Vocoder");
  const vocoder = page.locator(".vocoder-card");
  await expect(vocoder).toBeVisible();
  await expect(vocoder.getByLabel("Vocoder state")).toHaveText("A2 carrier · 12 bands");
  const knobNames = await vocoder.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames).toEqual(["Pitch", "Formant", "Drive", "Release", "Mix", "Gain"]);

  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: "Vocoder 1", exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");

  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  const freq = () => page.evaluate(() => window.__soundthingTest!.dominantFrequency());
  await expect.poll(rms, { timeout: 20_000 }).toBeGreaterThan(0.01);
  // Carrier is A2 (110 Hz): output energy sits on its harmonics.
  await expect.poll(async () => {
    const f = await freq();
    const harmonic = Math.round(f / 110) * 110;
    return Math.abs(f - harmonic);
  }, { timeout: 20_000 }).toBeLessThan(25);
  await vocoder.screenshot({ path: "../../your_files/soundthing-vocoder-card.png" });

  // No modulator, no carrier: stopping the input silences the vocoder.
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(rms, { timeout: 10_000 }).toBeLessThan(0.005);

  // SeaOfGrains mode on the granulator.
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Granulator");
  const granulator = page.locator(".granulator-card");
  await expect(granulator).toBeVisible();
  await granulator.getByRole("button", { name: "Sea", exact: true }).click();
  await expect(granulator.getByLabel("Granulator state")).toHaveText("sea of grains");
  await expect(granulator.getByRole("slider", { name: "Swell", exact: true })).toBeVisible();
  await granulator.screenshot({ path: "../../your_files/soundthing-sea-granulator-card.png" });

  const vocoderSummary = vocoder.locator("details.card-output summary[aria-label='Audio output']");
  await vocoderSummary.press("Enter");
  const granCheckbox = vocoder.getByRole("checkbox", { name: "Granulator 1", exact: true });
  if (!(await granCheckbox.isChecked())) await granCheckbox.press("Space");
  await vocoderSummary.press("Enter");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(rms, { timeout: 20_000 }).toBeGreaterThan(0.005);
  await page.getByRole("button", { name: /fit view/i }).click();
  await page.screenshot({ path: "../../your_files/soundthing-note-fx-vocoder-sea.png" });
});
