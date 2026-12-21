import { expect, test, type Page } from "@playwright/test";
import { encodeWave } from "../../src/audio/sampleEditing";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

// A3 pluck with harmonics, like the unit analysis fixture.
const pluck = (() => {
  const rate = 44_100;
  const samples = new Float32Array(Math.floor(rate * 1.5));
  for (let index = 0; index < samples.length; index++) {
    const time = index / rate;
    const envelope = Math.min(1, time / 0.005) * (0.25 + 0.75 * Math.exp(-time * 4));
    samples[index] = envelope * 0.7 * (
      Math.sin(2 * Math.PI * 220 * time)
      + 0.5 * Math.sin(2 * Math.PI * 440 * time)
      + 0.25 * Math.sin(2 * Math.PI * 660 * time));
  }
  return encodeWave([samples], rate);
})();

// Goertzel level at an exact frequency (same approach as resonator.spec).
function levelAt(page: Page, frequency: number) {
  return page.evaluate(async (frequency) => {
    const { analyser, context } = window.__soundthingTest!;
    const samples = new Float32Array(analyser.fftSize);
    const estimates: number[] = [];
    const phase = 2 * Math.PI * frequency / context.sampleRate;
    for (let attempt = 0; attempt < 5; attempt++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 40));
      analyser.getFloatTimeDomainData(samples);
      let real = 0, imaginary = 0, weight = 0;
      for (let index = 0; index < samples.length; index++) {
        const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * index / (samples.length - 1));
        const sample = samples[index] * window;
        real += sample * Math.cos(phase * index);
        imaginary += sample * Math.sin(phase * index);
        weight += window;
      }
      estimates.push(20 * Math.log10(Math.max(1e-9, 2 * Math.hypot(real, imaginary) / weight)));
    }
    return estimates.sort((a, b) => a - b)[2];
  }, frequency);
}

test("Make synth spawns an editable synth card and keys play any pitch", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "pluck.wav", mimeType: "audio/wav", buffer: Buffer.from(await pluck.arrayBuffer()) });
  const card = page.getByRole("article", { name: "pluck.wav", exact: true });
  await expect(card).toBeVisible();

  await card.getByRole("button", { name: "Make synth", exact: true }).click();
  const synth = page.locator(".synth-card");
  await expect(synth).toBeVisible();
  await expect(synth.getByLabel("Root note", { exact: true })).toHaveText("A3");
  await expect(page.getByText(/Made synth from pluck\.wav — root A3/)).toBeVisible();
  // Original untouched and still on the canvas.
  await expect(card).toBeVisible();
  await expect(card.getByRole("button", { name: "Make synth", exact: true })).toBeVisible();
  // Harmonic bars: fundamental full, second harmonic present.
  await expect(synth.getByRole("slider", { name: "Harmonic 1", exact: true })).toHaveAttribute("aria-valuenow", "100");
  const second = Number(await synth.getByRole("slider", { name: "Harmonic 2", exact: true }).getAttribute("aria-valuenow"));
  expect(second).toBeGreaterThan(30);
  expect(second).toBeLessThan(70);
  const knobNames = await synth.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames).toEqual(["Attack", "Decay", "Sustain", "Release", "Brightness", "Noise", "Transient", "Mix", "Gain"]);
  // Layers captured from the sample: transient present and enabled.
  const transient = synth.locator('.effect-knobs input[aria-label="Transient"]');
  await expect(transient).toBeEnabled();
  expect(Number(await transient.inputValue())).toBe(70);

  // Hold A3 on the synth keys: 220 Hz sounds, neighbour stays quiet.
  const keyA3 = synth.getByRole("button", { name: "Synth A3", exact: true });
  const box = (await keyA3.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(synth.getByLabel("Synth notes")).toHaveText("A3");
  const at220 = await levelAt(page, 220);
  const at233 = await levelAt(page, 233.08);
  expect(at220).toBeGreaterThan(-35);
  expect(at220).toBeGreaterThan(at233 + 8);
  await page.mouse.up();

  // A different pitch: E4 (329.63 Hz) from the same oscillators.
  const keyE4 = synth.getByRole("button", { name: "Synth E4", exact: true });
  const eBox = (await keyE4.boundingBox())!;
  await page.mouse.move(eBox.x + eBox.width / 2, eBox.y + eBox.height / 2);
  await page.mouse.down();
  await expect(synth.getByLabel("Synth notes")).toHaveText("E4");
  const at330 = await levelAt(page, 329.63);
  expect(at330).toBeGreaterThan(-35);
  expect(at330).toBeGreaterThan((await levelAt(page, 220)) + 8);
  await page.mouse.up();
  await expect(synth.getByLabel("Synth notes")).toHaveText("—");

  // Noise layer is audible: broadband level jumps with Noise at 100.
  await synth.locator('.effect-knobs input[aria-label="Noise"]').fill("0");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const dryBand = await levelAt(page, 1500);
  await page.mouse.up();
  await synth.locator('.effect-knobs input[aria-label="Noise"]').fill("100");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const noisyBand = await levelAt(page, 1500);
  await page.mouse.up();
  expect(noisyBand).toBeGreaterThan(dryBand + 6);
});
