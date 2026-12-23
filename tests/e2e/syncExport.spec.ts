import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const bandDb = (page: Page, hz: number) => page.evaluate((frequency) => {
  const { analyser, context } = window.__soundthingTest!;
  const spectrum = new Float32Array(analyser.frequencyBinCount);
  analyser.getFloatFrequencyData(spectrum);
  const bin = Math.round(frequency / (context.sampleRate / analyser.fftSize));
  return Math.max(...spectrum.slice(Math.max(0, bin - 2), bin + 3));
}, hz);

test("SYNC derives original BPM, toggles live without stopping, exports mix and stems", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  // 4 beats at 97 BPM of 440 Hz; master is 120.
  await dropAudio(page, { name: "loop97.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 4 * 60 / 97 }] })) });
  const card = page.getByRole("article", { name: "loop97.wav", exact: true });
  await expect(card).toBeVisible();
  await card.getByLabel("Mode").selectOption("loop");
  // First press means something: derived 97, not seeded master 120.
  await expect(card.getByLabel("Loop beats", { exact: true })).toHaveText("4 beats");
  await expect(card.getByLabel("Original BPM")).toHaveValue("97");
  await expect(card.locator("[data-beat-tick]")).toHaveCount(4);
  await expect(card.locator("[data-beat-tick='0']")).toHaveClass(/beat-tick-bar/);

  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => bandDb(page, 440), { timeout: 20_000 }).toBeGreaterThan(-45);
  // Live toggle while playing: never stops, pitch pulls to 440*120/97.
  await card.getByRole("button", { name: "SYNC", exact: true }).click();
  await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect.poll(() => bandDb(page, 544), { timeout: 20_000 }).toBeGreaterThan(-45);
  expect(await bandDb(page, 440)).toBeLessThan(await bandDb(page, 544) - 8);
  await expect(card.getByRole("meter", { name: "Sync phase" })).toBeVisible();
  await card.getByRole("button", { name: "Align", exact: true }).click();
  await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await card.screenshot({ path: "../../your_files/soundthing-sync-live.png" });
  // Sync off keeps playing at the synced rate.
  await card.getByRole("button", { name: "SYNC", exact: true }).click();
  await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect.poll(() => bandDb(page, 544), { timeout: 20_000 }).toBeGreaterThan(-45);

  // Export lives in Files (where Save selection was); text stays
  // "Export", clicking asks the format. 1 bar FLAC mix while it plays.
  await page.getByRole("button", { name: "Files", exact: true }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByLabel("Export format").selectOption("flac");
  await page.getByLabel("Export bars").selectOption("1");
  const [flacDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export mix", exact: true }).click(),
  ]);
  expect(flacDownload.suggestedFilename()).toMatch(/soundthing-mix-\d{4}-\d{2}-\d{2}\.flac/);
  const flacPath = await flacDownload.path();
  const flacBytes = await readFile(flacPath!);
  expect(flacBytes.subarray(0, 4).toString()).toBe("fLaC");
  const decoded = await page.evaluate(async (bytes) => {
    const context = new AudioContext();
    const audio = await context.decodeAudioData(new Uint8Array(bytes).buffer);
    let peak = 0;
    for (const sample of audio.getChannelData(0)) peak = Math.max(peak, Math.abs(sample));
    return { duration: audio.duration, peak };
  }, [...flacBytes]);
  expect(decoded.duration).toBeGreaterThan(1.9);
  expect(decoded.peak).toBeGreaterThan(0.05);

  // Export MP3 mix + stems as a zip.
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByLabel("Export format").selectOption("mp3");
  await page.getByLabel("Stems").check();
  const [zipDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export mix + stems", exact: true }).click(),
  ]);
  expect(zipDownload.suggestedFilename()).toMatch(/soundthing-stems-\d{4}-\d{2}-\d{2}\.zip/);
  const zipBytes = await readFile((await zipDownload.path())!);
  expect(zipBytes.subarray(0, 2).toString()).toBe("PK");
  expect(zipBytes.includes(Buffer.from(".mp3"))).toBe(true);
  await expect(page.getByText(/Exported mix \+ 1 stems/)).toBeVisible();
});
