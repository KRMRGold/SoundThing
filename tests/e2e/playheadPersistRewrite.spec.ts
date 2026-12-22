import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("playhead start persists across reload; loop rewrites itself each cycle", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "rewrite.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [
      { freq: 220, seconds: 1 }, { freq: 880, seconds: 1 }] })) });
  const card = page.getByRole("article", { name: "rewrite.wav", exact: true });
  await expect(card).toBeVisible();
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("slider", { name: "Playhead", exact: true }).fill("1.5");
  await expect(card.locator(".sampler-readout")).toContainText("PLAYHEAD 1.50s");
  // Autosave, then reload: the start point is still 1.5s.
  await page.waitForTimeout(1500);
  await page.reload();
  await readyCanvas(page);
  const restored = page.getByRole("article", { name: "rewrite.wav", exact: true });
  await expect(restored).toBeVisible();
  await expect(restored.locator(".sampler-readout")).toContainText("PLAYHEAD 1.50s");
  await restored.getByRole("button", { name: "Play", exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);

  // Right-click -> Rewrite loop each cycle: generations accumulate.
  await restored.click({ button: "right", position: { x: 60, y: 20 } });
  await page.getByRole("button", { name: "Rewrite loop each cycle" }).click();
  await expect(page.getByText(/Rewriting rewrite\.wav each cycle/)).toBeVisible();
  await page.waitForTimeout(5200);
  await restored.click({ button: "right", position: { x: 60, y: 20 } });
  const stop = page.getByRole("button", { name: /Stop rewriting loop \(generation [1-9]/ });
  await expect(stop).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-loop-rewriter.png" });
  await stop.click();
  await expect(page.getByText(/Loop rewriting stopped/)).toBeVisible();
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.005);
});
