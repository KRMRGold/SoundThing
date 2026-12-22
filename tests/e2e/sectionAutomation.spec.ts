import { expect, test } from "@playwright/test";
import { encodeWave } from "../../src/audio/sampleEditing";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

// 2 s of 440 Hz: the default automation section covers 0.50–1.50 s.
const tone = (() => {
  const rate = 44_100;
  const samples = new Float32Array(rate * 2);
  for (let index = 0; index < samples.length; index++) {
    samples[index] = 0.7 * Math.sin(2 * Math.PI * 440 * index / rate);
  }
  return encodeWave([samples], rate);
})();

test("section automation lanes move the section and change level + pitch audibly", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(await tone.arrayBuffer()) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();
  const readout = card.locator(".sampler-readout");
  const regionBefore = await readout.textContent();

  const toggle = card.getByRole("button", { name: "Section automation", exact: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByLabel("Level automation lane")).toBeVisible();
  await expect(card.getByLabel("Pitch automation lane")).toBeVisible();
  await expect(card.locator("[data-automation-section]")).toBeVisible();
  await expect(card.locator(".waveform-automation-preview")).toBeVisible();
  await expect(card.locator(".section-automation-head")).toContainText("Section 0.50s–1.50s");

  // Flat section: -18 dB and +12 semitones via the lane sliders.
  await card.getByLabel("Section level").fill("-18");
  await card.getByLabel("Section pitch").fill("12");
  await expect(card.locator(".section-automation-value").first()).toContainText("-18 dB");
  await expect(card.locator(".section-automation-value").nth(1)).toContainText("+12 st");

  // Drag inside the section on the waveform to move it later; the
  // playback region (IN/OUT readout) must not move with it.
  const waveform = card.locator(".waveform-editor");
  const box = (await waveform.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.625, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card.locator(".section-automation-head")).toContainText("Section 0.75s–1.75s");
  expect(await readout.textContent()).toBe(regionBefore);

  await card.screenshot({ path: "../../your_files/soundthing-section-automation.png" });

  // Play one pass and sample RMS + peak frequency over time. The first
  // loud sample anchors t=0; the moved section (0.75–1.75 s) should be
  // much quieter and an octave up, the head stays loud at 440 Hz.
  const listening = page.evaluate(async () => {
    const { analyser } = window.__soundthingTest!;
    const time = new Float32Array(analyser.fftSize);
    const freq = new Float32Array(analyser.frequencyBinCount);
    const rows: { at: number; rms: number; peakHz: number }[] = [];
    const started = performance.now();
    while (performance.now() - started < 3200) {
      analyser.getFloatTimeDomainData(time);
      let sum = 0;
      for (const sample of time) sum += sample * sample;
      analyser.getFloatFrequencyData(freq);
      let peak = 0;
      for (let bin = 1; bin < freq.length; bin++) if (freq[bin] > freq[peak]) peak = bin;
      rows.push({
        at: performance.now() - started,
        rms: Math.sqrt(sum / time.length),
        peakHz: peak * analyser.context.sampleRate / analyser.fftSize,
      });
      await new Promise<void>((resolve) => setTimeout(resolve, 40));
    }
    return rows;
  });
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const rows = await listening;
  const firstLoud = rows.find((row) => row.rms > 0.08);
  expect(firstLoud, "playback should be audible").toBeTruthy();
  const t0 = firstLoud!.at;
  const head = rows.filter((row) => row.at - t0 > 80 && row.at - t0 < 550);
  const section = rows.filter((row) => row.at - t0 > 950 && row.at - t0 < 1550);
  expect(head.length).toBeGreaterThan(3);
  expect(section.length).toBeGreaterThan(3);
  const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  expect(median(head.map((row) => row.rms))).toBeGreaterThan(0.12);
  expect(median(head.map((row) => row.peakHz))).toBeGreaterThan(380);
  expect(median(head.map((row) => row.peakHz))).toBeLessThan(520);
  // -18 dB is about an eighth of the level; allow generous headroom.
  expect(median(section.map((row) => row.rms))).toBeLessThan(median(head.map((row) => row.rms)) * 0.35);
  expect(median(section.map((row) => row.peakHz))).toBeGreaterThan(760);
  expect(median(section.map((row) => row.peakHz))).toBeLessThan(1020);
});
