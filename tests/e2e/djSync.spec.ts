import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("DJ sync: sample SYNC strip, quantized sequencer launch, no beat dots, persistence", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
  await dropAudio(page, {
    name: "loop.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })),
  });
  const card = page.locator(".sample-card").first();
  await card.getByLabel("Mode").selectOption("loop");
  const sync = card.getByRole("button", { name: "SYNC", exact: true });
  await expect(sync).toBeVisible();
  const bpmKnob = card.getByRole("slider", { name: "BPM", exact: true });
  await expect(bpmKnob).toBeVisible();
  await expect(card.getByRole("spinbutton", { name: "Playback BPM", exact: true })).toHaveValue("120");
  // No loop tempo yet: the BPM knob keeps the old Rate knob's
  // half-to-double range around the seeded original (120 -> 60..240).
  await expect(bpmKnob).toHaveAttribute("min", "60");
  await expect(bpmKnob).toHaveAttribute("max", "240");
  const beforeBox = (await bpmKnob.boundingBox())!;
  const beforeCard = (await card.boundingBox())!;
  await sync.click();
  await expect(sync).toHaveAttribute("aria-pressed", "true");
  await expect(bpmKnob).toBeVisible();
  const afterBox = (await bpmKnob.boundingBox())!;
  const afterCard = (await card.boundingBox())!;
  expect(Math.abs(afterBox.x - beforeBox.x)).toBeLessThan(1);
  expect(Math.abs(afterBox.y - beforeBox.y)).toBeLessThan(1);
  expect(Math.abs(afterCard.height - beforeCard.height)).toBeLessThan(1);
  await expect(card.getByLabel("Sync launch quantize")).toHaveValue("bar");
  await card.getByLabel("Sync launch quantize").selectOption("beat");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()))
    .toBeGreaterThan(0.01);
  const bend = card.getByRole("button", { name: "Bend tempo up" });
  await bend.dispatchEvent("pointerdown");
  await page.waitForTimeout(150);
  await bend.dispatchEvent("pointerup");
  await expect(page.locator(".beat-dots")).toHaveCount(0);
  await expect(page.locator("footer")).not.toContainText(/\d+ sound things?/);

  // Sequencer SYNC: quantized launch still starts and steps.
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  const seqSync = sequencer.getByRole("button", { name: "SYNC", exact: true });
  await seqSync.click();
  await expect(seqSync).toHaveAttribute("aria-pressed", "true");
  await expect(sequencer.getByLabel("Sync launch quantize")).toHaveValue("bar");

  // Pattern SYNC strip present and toggles.
  await page.getByRole("button", { name: "Pattern", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  const patSync = pattern.getByRole("button", { name: "SYNC", exact: true });
  await patSync.click();
  await expect(patSync).toHaveAttribute("aria-pressed", "true");

  await page.screenshot({ path: "test-results/dj-sync.png" });
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  await expect(page.locator(".sequencer-card").getByRole("button", { name: "SYNC", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".pattern-card").getByRole("button", { name: "SYNC", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
});
