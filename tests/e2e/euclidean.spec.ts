import { expect, test, type Locator } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

async function pressedSteps(scope: Locator, label: string, length = 16) {
  const pressed: number[] = [];
  for (let step = 1; step <= length; step += 1) {
    const button = scope.getByRole("button", { name: `${label} step ${step}`, exact: true });
    if (await button.getAttribute("aria-pressed") === "true") pressed.push(step - 1);
  }
  return pressed;
}

test("euclidean fill spreads hits, tweaks live, seeded probability repeats, pattern sounds", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();

  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await expect(sequencer).toContainText("Sequencer 1");
  await sequencer.getByLabel("Add row").selectOption({ label: "Sound · tone.wav" });
  await expect(sequencer.locator(".sequencer-row")).toHaveCount(1);
  // New rows start on the beat; storing Euclid settings must not
  // touch the steps until Fill opts the row in.
  expect(await pressedSteps(sequencer, "tone.wav")).toEqual([0, 4, 8, 12]);
  await sequencer.getByLabel("tone.wav euclid hits").fill("3");
  expect(await pressedSteps(sequencer, "tone.wav")).toEqual([0, 4, 8, 12]);
  await sequencer.getByRole("button", { name: "Fill tone.wav with euclidean pattern" }).click();
  expect(await pressedSteps(sequencer, "tone.wav")).toEqual([0, 6, 11]); // E(3,16)

  // Generator-owned now: tweaks refill live, no Fill needed.
  await sequencer.getByLabel("tone.wav euclid hits").fill("5");
  await expect.poll(() => pressedSteps(sequencer, "tone.wav")).toEqual([0, 4, 7, 10, 13]);
  await sequencer.getByLabel("tone.wav euclid rot").fill("1");
  await expect.poll(() => pressedSteps(sequencer, "tone.wav")).toEqual([1, 5, 8, 11, 14]);
  await sequencer.getByLabel("tone.wav euclid rot").fill("0");
  await expect.poll(() => pressedSteps(sequencer, "tone.wav")).toEqual([0, 4, 7, 10, 13]);

  // Seeded probability: seed 7 at 50% keeps exactly the first two
  // hits, every time — repeatable randomness.
  await sequencer.getByLabel("tone.wav euclid seed").fill("7");
  await sequencer.getByLabel("tone.wav euclid prob").fill("50");
  await expect.poll(() => pressedSteps(sequencer, "tone.wav")).toEqual([0, 4]);
  await sequencer.getByLabel("tone.wav euclid prob").fill("100");
  await expect.poll(() => pressedSteps(sequencer, "tone.wav")).toEqual([0, 4, 7, 10, 13]);

  await sequencer.screenshot({ path: "../../your_files/soundthing-euclidean-sequencer.png" });

  // The filled pattern sounds: row triggers the root note on its steps.
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 10_000, intervals: [50, 75, 100] }).toBeGreaterThan(0.01);
  await sequencer.getByRole("button", { name: "Stop", exact: true }).click();

  // Rack groove: same generator per pad.
  await card.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const rack = page.getByRole("article", { name: "Drum rack tone.wav" });
  await expect(rack).toBeVisible();
  await rack.getByLabel("Pad 1 euclid hits").fill("3");
  await rack.getByRole("button", { name: "Fill Pad 1 with euclidean pattern" }).click();
  expect(await pressedSteps(rack, "Pad 1")).toEqual([0, 6, 11]);
  await rack.getByRole("button", { name: "Play rack sequence", exact: true }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 10_000, intervals: [50, 75, 100] }).toBeGreaterThan(0.01);
  await rack.getByRole("button", { name: "Stop rack sequence", exact: true }).click();

  // Generator settings persist through autosave/reload.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const restored = page.locator(".sequencer-card");
  await expect(restored.getByLabel("tone.wav euclid hits")).toHaveValue("5");
  await expect(restored.getByLabel("tone.wav euclid seed")).toHaveValue("7");
  expect(await pressedSteps(restored, "tone.wav")).toEqual([0, 4, 7, 10, 13]);
});
