import { expect, test, type Page } from "@playwright/test";
import { encodeWave } from "../../src/audio/sampleEditing";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

// 2 s of 440 Hz: scrubbing across it at any speed stays clearly audible.
const tone = (() => {
  const rate = 44_100;
  const samples = new Float32Array(rate * 2);
  for (let index = 0; index < samples.length; index++) {
    samples[index] = 0.7 * Math.sin(2 * Math.PI * 440 * index / rate);
  }
  return encodeWave([samples], rate);
})();

// Poll master RMS for a while, returning the loudest window seen.
function maxRms(page: Page, milliseconds: number) {
  return page.evaluate(async (milliseconds) => {
    const { analyser } = window.__soundthingTest!;
    const samples = new Float32Array(analyser.fftSize);
    let loudest = 0;
    const until = performance.now() + milliseconds;
    while (performance.now() < until) {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      loudest = Math.max(loudest, Math.sqrt(sum / samples.length));
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    }
    return loudest;
  }, milliseconds);
}

test("Scrub toggle drags tape across the waveform without changing the region", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(await tone.arrayBuffer()) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();
  const waveform = card.locator(".waveform-editor");
  const box = (await waveform.boundingBox())!;
  const readout = card.locator(".sampler-readout");
  const before = await readout.textContent();

  // Silence before scrubbing.
  expect(await maxRms(page, 300)).toBeLessThan(0.01);

  const scrub = card.getByRole("button", { name: "Scrub", exact: true });
  await scrub.click();
  await expect(scrub).toHaveAttribute("aria-pressed", "true");
  // Highlighted while on: filled accent background, not just a border.
  const scrubStyle = await scrub.evaluate((el) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, weight: style.fontWeight };
  });
  const [r, g, b] = scrubStyle.background.match(/\d+/g)!.map(Number);
  expect(r + g + b).toBeGreaterThan(350); // filled accent, not dark panel
  expect(Number(scrubStyle.weight)).toBeGreaterThanOrEqual(700);
  await card.screenshot({ path: "../../your_files/soundthing-scrub-highlighted.png" });

  const listening = maxRms(page, 1600);
  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 20; step++) {
    await page.mouse.move(box.x + box.width * (0.15 + 0.65 * step / 20), box.y + box.height / 2);
    await page.waitForTimeout(40);
  }
  await expect(card.locator(".waveform-scrub-line")).toBeVisible();
  await page.mouse.up();
  expect(await listening).toBeGreaterThan(0.03);
  await expect(card.locator(".waveform-scrub-line")).toHaveCount(0);
  // Region untouched by scrubbing, and silence returns after release.
  expect(await readout.textContent()).toBe(before);
  await page.waitForTimeout(300);
  expect(await maxRms(page, 300)).toBeLessThan(0.01);

  // Dragging right-to-left scrubs backwards.
  const backwards = maxRms(page, 1600);
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 20; step++) {
    await page.mouse.move(box.x + box.width * (0.85 - 0.65 * step / 20), box.y + box.height / 2);
    await page.waitForTimeout(40);
  }
  await expect(card.locator(".waveform-scrub-line")).toBeVisible();
  await page.mouse.up();
  expect(await backwards).toBeGreaterThan(0.03);
  expect(await readout.textContent()).toBe(before);
  await scrub.click();
  await expect(scrub).toHaveAttribute("aria-pressed", "false");
});
