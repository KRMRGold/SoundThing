import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio } from "../fixtures/canvasActions";

test("recover and play a recent selection, duplicate a selection and undo", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, { name: "riff.wav", mimeType: "audio/wav",
    buffer: makeToneWav({ segments: [{ freq: 440, seconds: 10 }] }) });
  const riff = page.getByRole("article", { name: "riff.wav" });
  await riff.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(.005);
  await page.waitForTimeout(1700);
  await page.locator(".record-menu summary").click();
  await page.getByRole("button", { name: "Recent audio" }).click();
  const panel = page.locator(".mix-history");
  const wave = panel.locator(".waveform-editor");
  await expect(wave).toBeVisible();
  const box = (await wave.boundingBox())!;
  await page.mouse.move(box.x + box.width * .1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .9, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  const grip = wave.locator(".waveform-region-grip");
  await expect.poll(async () => (await grip.boundingBox())!.width / box.width).toBeCloseTo(.8, 1);
  await expect(riff.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await riff.getByRole("button", { name: "Stop", exact: true }).click();
  await grip.dragTo(page.locator(".canvas-wrap"), { targetPosition: { x: 120, y: 140 } });
  const result = page.getByRole("article", { name: /Recent mix/ });
  await expect(result).toHaveCount(1);
  await panel.getByRole("button", { name: "Close recent audio" }).click();
  await page.getByRole("button", { name: "Fit View" }).click();
  await result.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(.005);
  await page.keyboard.press("Control+a");
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(2);
  await result.getByRole("button", { name: "Duplicate with settings" }).click();
  // Copies land in open space beside the originals, which can be
  // off-viewport and virtualized out of the DOM; fit before counting.
  await page.getByRole("button", { name: "Fit View" }).click();
  await expect(page.locator(".sample-card")).toHaveCount(4);
  await page.keyboard.press("Control+z");
  await page.getByRole("button", { name: "Fit View" }).click();
  await expect(page.locator(".sample-card")).toHaveCount(2);
});
