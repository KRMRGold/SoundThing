import { expect, test } from "@playwright/test";
import { encodeWave } from "../../src/audio/sampleEditing";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

// 2 s of 440 Hz + 1760 Hz at equal level: erasing the 440 band on the
// spectrogram should leave 1760 Hz as the audible peak.
const tones = (() => {
  const rate = 44_100;
  const samples = new Float32Array(rate * 2);
  for (let index = 0; index < samples.length; index++) {
    samples[index] = 0.35 * Math.sin(2 * Math.PI * 440 * index / rate)
      + 0.35 * Math.sin(2 * Math.PI * 1760 * index / rate);
  }
  return encodeWave([samples], rate);
})();

test("spectral editor erases a band audibly; freeze/tonal/undo/clear work", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tones.wav", mimeType: "audio/wav", buffer: Buffer.from(await tones.arrayBuffer()) });
  const card = page.getByRole("article", { name: "tones.wav", exact: true });
  await expect(card).toBeVisible();

  const toggle = card.getByRole("button", { name: "Spectral", exact: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const editor = card.getByRole("group", { name: "Spectral editor" });
  await expect(editor).toBeVisible();
  const canvas = editor.locator("[data-spectral-canvas]");
  await expect(canvas).toBeVisible();
  await expect(editor.locator("[data-spectral-edit-count]")).toHaveAttribute("data-spectral-edit-count", "0");

  // Erase brush across the whole selection at 440 Hz
  // (log axis 40 Hz..16 kHz: 440 Hz sits ~40% up from the bottom).
  const box = (await canvas.boundingBox())!;
  const y440 = box.y + box.height * (1 - Math.log2(440 / 40) / Math.log2(16000 / 40));
  await page.mouse.move(box.x + box.width * 0.05, y440);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.95, y440, { steps: 24 });
  await page.mouse.up();
  await expect(editor.locator("[data-spectral-edit-count]")).toHaveAttribute("data-spectral-edit-count", "1");

  await card.screenshot({ path: "../../your_files/soundthing-spectral-editor.png" });

  // Play and confirm the peak moved from 440 to 1760 Hz.
  const listening = page.evaluate(async () => {
    const { analyser } = window.__soundthingTest!;
    const time = new Float32Array(analyser.fftSize);
    const freq = new Float32Array(analyser.frequencyBinCount);
    const rows: { rms: number; peakHz: number }[] = [];
    const started = performance.now();
    while (performance.now() - started < 2600) {
      analyser.getFloatTimeDomainData(time);
      let sum = 0;
      for (const sample of time) sum += sample * sample;
      analyser.getFloatFrequencyData(freq);
      let peak = 0;
      for (let bin = 1; bin < freq.length; bin++) if (freq[bin] > freq[peak]) peak = bin;
      rows.push({
        rms: Math.sqrt(sum / time.length),
        peakHz: peak * analyser.context.sampleRate / analyser.fftSize,
      });
      await new Promise<void>((resolve) => setTimeout(resolve, 40));
    }
    return rows;
  });
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const rows = await listening;
  const loud = rows.filter((row) => row.rms > 0.05);
  expect(loud.length).toBeGreaterThan(5);
  const peaks = loud.map((row) => row.peakHz).sort((a, b) => a - b);
  const medianPeak = peaks[Math.floor(peaks.length / 2)];
  expect(medianPeak).toBeGreaterThan(1400);
  expect(medianPeak).toBeLessThan(2200);

  // Freeze rectangle + Tonal split add ops; Undo edit and Clear remove them.
  await editor.getByRole("button", { name: "Freeze", exact: true }).click();
  const box2 = (await canvas.boundingBox())!;
  await page.mouse.move(box2.x + box2.width * 0.2, box2.y + box2.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box2.x + box2.width * 0.7, box2.y + box2.height * 0.7, { steps: 8 });
  await page.mouse.up();
  await expect(editor.locator("[data-spectral-edit-count]")).toHaveAttribute("data-spectral-edit-count", "2");
  await editor.getByRole("button", { name: "Tonal", exact: true }).click();
  await expect(editor.locator("[data-spectral-edit-count]")).toHaveAttribute("data-spectral-edit-count", "3");
  await editor.getByRole("button", { name: "Undo edit", exact: true }).click();
  await expect(editor.locator("[data-spectral-edit-count]")).toHaveAttribute("data-spectral-edit-count", "2");
  await editor.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(editor.locator("[data-spectral-edit-count]")).toHaveAttribute("data-spectral-edit-count", "0");
});

test("spectral stretch, morph and to-synth controls work", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tones.wav", mimeType: "audio/wav", buffer: Buffer.from(await tones.arrayBuffer()) });
  const card = page.getByRole("article", { name: "tones.wav", exact: true });
  await card.getByRole("button", { name: "Spectral", exact: true }).click();
  const editor = card.getByRole("group", { name: "Spectral editor" });
  await expect(editor.getByRole("button", { name: "Stretch", exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "Stretch", exact: true }).click();
  await expect(editor.locator("[data-spectral-edit-count]")).toHaveAttribute("data-spectral-edit-count", "1");
  await editor.getByRole("button", { name: "Morph", exact: true }).click();
  await expect(editor.locator("[data-spectral-edit-count]")).toHaveAttribute("data-spectral-edit-count", "2");
  await card.screenshot({ path: "../../your_files/soundthing-spectral-stretch-morph.png" });
  await editor.getByRole("button", { name: "To synth", exact: true }).click();
  await expect(page.locator(".synth-card, [aria-label*='Synth']").first()).toBeVisible({ timeout: 10000 });
});
