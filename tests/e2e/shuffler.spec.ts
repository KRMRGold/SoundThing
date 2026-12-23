import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("shuffler rearranges slices deterministically and sounds shuffled", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  // One bar at 120 BPM = 2s: four 0.5s slices, each its own pitch.
  await dropAudio(page, { name: "steps.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [
      { freq: 220, seconds: 0.5 }, { freq: 330, seconds: 0.5 },
      { freq: 440, seconds: 0.5 }, { freq: 550, seconds: 0.5 },
    ] })) });
  const card = page.getByRole("article", { name: "steps.wav", exact: true });
  await expect(card).toBeVisible();

  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Slicer");
  const shuffler = page.locator(".shuffler-card");
  await expect(shuffler).toBeVisible();
  const knobNames = await shuffler.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames).toEqual(["Chance", "Reverse", "Seed", "Mix", "Gain"]);

  // 4 slices, chance 100, reverse 0, seed 7 -> pattern 4 4 3 4:
  // slice 4 (550 Hz) plays three of the four slots.
  await shuffler.getByLabel("Slicer division").selectOption("4");
  await shuffler.getByRole("slider", { name: "Chance", exact: true }).press("End");
  await shuffler.getByRole("slider", { name: "Reverse", exact: true }).press("Home");
  await expect(shuffler.getByLabel("Shuffle pattern")).toHaveText("4 4 3 4");
  await shuffler.screenshot({ path: "../../your_files/soundthing-shuffler-card.png" });

  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: "Slicer 1", exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");

  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  const freq = () => page.evaluate(() => window.__soundthingTest!.dominantFrequency());
  // Wet is one bar behind: after the first bar the shuffled order
  // sounds, dominated by 550 Hz (dry would cycle 220/330/440/550).
  await expect.poll(rms, { timeout: 20_000 }).toBeGreaterThan(0.02);
  // Pattern 4 4 3 4 makes one pitch dominate three of four slots.
  // Which pitch depends on the worklet bar phase vs playback start
  // (Firefox starts a slice later, so 440 dominates there); dry
  // playback would cycle 220/330/440/550 evenly instead.
  const hits = new Map<number, number>();
  for (let i = 0; i < 12; i++) {
    const f = await freq();
    for (const target of [220, 330, 440, 550])
      if (Math.abs(f - target) < 40) hits.set(target, (hits.get(target) ?? 0) + 1);
    await page.waitForTimeout(250);
  }
  expect(Math.max(...hits.values())).toBeGreaterThanOrEqual(5);
  expect(hits.get(220) ?? 0).toBeLessThanOrEqual(3);
});
