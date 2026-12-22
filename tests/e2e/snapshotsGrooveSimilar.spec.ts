import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const sr = 44100;
function swungBreakWav(): Uint8Array {
  // 120 BPM bar: hits on every 16th, offbeats 30 ms late.
  const samples = new Int16Array(2 * sr);
  for (let step = 0; step < 16; step++) {
    const time = step * 0.125 + (step % 2 ? 0.03 : 0);
    const start = Math.round(time * sr);
    for (let i = 0; i < 0.04 * sr && start + i < samples.length; i++)
      samples[start + i] += Math.round(12000
        * Math.sin(2 * Math.PI * 180 * i / sr) * Math.exp(-i / (0.012 * sr)));
  }
  const bytes = new Uint8Array(44 + samples.byteLength);
  const view = new DataView(bytes.buffer);
  const encoder = new TextEncoder();
  bytes.set(encoder.encode("RIFF"), 0);
  view.setUint32(4, bytes.length - 8, true);
  bytes.set(encoder.encode("WAVEfmt "), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  bytes.set(encoder.encode("data"), 36);
  view.setUint32(40, samples.byteLength, true);
  samples.forEach((sample, index) => view.setInt16(44 + index * 2, sample, true));
  return bytes;
}

test("snapshots branch, groove extraction plays swung, similar map plots cousins", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, [
    { name: "swung-break.wav", mimeType: "audio/wav", buffer: Buffer.from(swungBreakWav()) },
    { name: "deep-bass.wav", mimeType: "audio/wav",
      buffer: Buffer.from(makeToneWav({ segments: [{ freq: 55, seconds: 1.5 }] })) },
    { name: "bright-hat.wav", mimeType: "audio/wav",
      buffer: Buffer.from(makeToneWav({ segments: [{ freq: 7000, seconds: 0.15 }] })) },
  ]);
  const breakCard = page.getByRole("article", { name: "swung-break.wav", exact: true });
  await expect(breakCard).toBeVisible();
  await page.getByRole("button", { name: /fit view/i }).click();

  // --- Groove extraction ---
  await breakCard.locator(".sound-thing-heading strong").click({ button: "right" });
  await page.getByRole("button", { name: "Extract groove to Sequencer" }).click();
  const sequencer = page.locator(".sequencer-card");
  await expect(sequencer).toBeVisible({ timeout: 15_000 });
  await expect(sequencer.getByLabel("Extracted groove")).toContainText("swung-break.wav");
  await expect(sequencer.getByLabel("Groove amount")).toHaveValue("100");
  const onSteps = await sequencer.locator(".step-button[aria-pressed='true']").count();
  expect(onSteps).toBeGreaterThanOrEqual(12);
  await sequencer.locator(".sound-thing-heading strong").click();
  await page.getByRole("button", { name: "Zoom selection", exact: true }).click();
  await sequencer.screenshot({ path: "../../your_files/soundthing-groove-extracted.png" });
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 10_000 }).toBeGreaterThan(0.003);
  await sequencer.getByRole("button", { name: "Stop", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();

  // --- Snapshots: take, change, restore, branch ---
  await page.getByRole("button", { name: "Snapshots", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Snapshots" });
  await expect(panel).toBeVisible();
  await panel.getByLabel("Snapshot name").fill("Before blank");
  await panel.getByRole("button", { name: "Take snapshot" }).click();
  await expect(panel.locator(".snapshot-entry", { hasText: "Before blank" })).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-snapshots.png" });
  const cardsBefore = await page.locator(".react-flow__node").count();
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(cardsBefore + 1);
  await panel.locator(".snapshot-entry", { hasText: "Before blank" }).click();
  await panel.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(cardsBefore, { timeout: 15_000 });
  // The canvas we left was auto-snapshotted, nothing lost.
  await expect(panel.locator(".snapshot-entry", { hasText: "Before restore" })).toBeVisible();
  await panel.locator(".snapshot-entry", { hasText: "Before blank" }).click();
  await panel.getByRole("button", { name: "Branch from here" }).click();
  await expect(panel.locator(".snapshot-entry", { hasText: "Branch of Before blank" }))
    .toBeVisible({ timeout: 15_000 });
  await panel.getByRole("button", { name: "Close snapshots" }).click();

  // --- Similar-sound map ---
  const bass = page.getByRole("article", { name: "deep-bass.wav", exact: true });
  await bass.locator(".sound-thing-heading strong").click();
  await page.getByRole("button", { name: "Files", exact: true }).click();
  const files = page.getByRole("complementary", { name: "Files" });
  await files.getByRole("button", { name: "Map", exact: true }).click();
  await expect(files.locator(".sound-map-dot").first()).toBeVisible({ timeout: 20_000 });
  expect(await files.locator(".sound-map-dot").count()).toBeGreaterThanOrEqual(3);
  await expect(files.getByLabel("Similar sounds")).toContainText("%");
  await page.screenshot({ path: "../../your_files/soundthing-similar-map.png" });
});
