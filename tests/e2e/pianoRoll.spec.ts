import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("top-down piano roll draws, lengthens, plays and persists", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "rolltone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Sound · rolltone.wav" });
  await page.getByRole("button", { name: "Fit View" }).click();

  // Roll seeds from the on-steps (C4 on the beats), editor falls top-down.
  await sequencer.getByRole("button", { name: "Piano roll for rolltone.wav" }).click();
  const roll = sequencer.locator(".piano-roll");
  await expect(roll).toBeVisible();
  await expect(roll.getByRole("button", { name: "rolltone.wav roll step 1 C4", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  // Draw E4 on step 3 and drag down to lengthen it.
  const start = roll.getByRole("button", { name: "rolltone.wav roll step 3 E4", exact: true });
  const end = roll.getByRole("button", { name: "rolltone.wav roll step 6 E4", exact: true });
  const startBox = await start.boundingBox();
  const endBox = await end.boundingBox();
  expect(startBox && endBox).toBeTruthy();
  await page.mouse.move(startBox!.x + startBox!.width / 2, startBox!.y + startBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(endBox!.x + endBox!.width / 2, endBox!.y + endBox!.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(start).toHaveAttribute("aria-pressed", "true");
  await expect(end).toHaveClass(/piano-roll-held/);

  // Play: roll notes sound.
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 5000 }).toBeGreaterThan(0.01);
  await page.screenshot({ path: "../../your_files/soundthing-piano-roll.png" });
  await sequencer.getByRole("button", { name: "Stop", exact: true }).click();

  // Autosave persistence: the drawn note survives reload.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const restored = page.locator(".sequencer-card");
  await restored.getByRole("button", { name: "Piano roll for rolltone.wav" }).click();
  await expect(restored.getByRole("button",
    { name: "rolltone.wav roll step 3 E4", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
});
