import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("Actions timeline captures note, knob and mute, edits, and replays audibly", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, {
    name: "perf.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })),
  });
  const card = page.getByRole("article", { name: "perf.wav", exact: true });
  await expect(card).toBeVisible();

  // Do a little performance: a note, a knob move, a mute, an unmute.
  await card.getByRole("button", { name: "Play C4", exact: true }).click();
  await page.waitForTimeout(300);
  const level = card.getByRole("slider", { name: "Level", exact: true });
  await level.focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(300);
  await card.getByRole("button", { name: "Mute", exact: true }).click();
  await page.waitForTimeout(300);
  await card.getByRole("button", { name: "Mute", exact: true }).click();

  await page.getByRole("button", { name: "↺ Moments" }).click();
  await page.getByRole("button", { name: "Recent actions", exact: true }).click();
  const panel = page.getByRole("region", { name: "Recent actions" });
  const timeline = panel.getByLabel("Actions timeline");
  await expect(timeline).toContainText("perf.wav · C4");
  await expect(timeline).toContainText("perf.wav · Level");
  await expect(timeline).toContainText("perf.wav · Mute");
  await expect(timeline).toContainText("perf.wav · Unmute");
  if (process.env.SOUNDTING_SCREENSHOT) {
    await page.screenshot({ path: process.env.SOUNDTING_SCREENSHOT });
  }

  // Edit: shift the note later, delete the mute (keep the unmute).
  await timeline.getByRole("button", { name: "Shift perf.wav · C4 later" }).click();
  await timeline.getByRole("button", { name: "Delete perf.wav · Mute", exact: true }).click();
  await expect(timeline).not.toContainText("perf.wav · Mute");

  // Replay: the captured note sounds again.
  await timeline.getByRole("button", { name: "▶ Replay actions" }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 8000, intervals: [50, 75, 100] }).toBeGreaterThan(0.01);
  // Replay must not record itself into the same store (the old
  // split-store bug polluted Recent events with replayed notes).
  // Wait for the replay to actually finish (button flips back), not a
  // fixed delay: on slow CI runners a fixed 4.5s wait after the note
  // sounds ages the original note out of the 4-bar window below, and
  // the count reads 0 (hosted Builds #444/#445 flake).
  await expect(timeline.getByRole("button", { name: "▶ Replay actions" }))
    .toBeVisible({ timeout: 10_000 });
  await panel.getByLabel("Capture bars").selectOption("4");
  await panel.getByRole("button", { name: "Refresh" }).click();
  await expect(timeline.locator("li", { hasText: "perf.wav · C4" })).toHaveCount(1);
});
