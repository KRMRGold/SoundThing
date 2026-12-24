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

  // Right-click deletes the note and never opens the card menu;
  // right-clicking empty cells or the roll tools opens nothing either.
  const restoredRoll = restored.locator(".piano-roll");
  await restoredRoll.getByRole("button",
    { name: "rolltone.wav roll step 3 E4", exact: true }).click({ button: "right" });
  await expect(restoredRoll.getByRole("button",
    { name: "rolltone.wav roll step 3 E4", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".card-context-menu")).toHaveCount(0);
  await restoredRoll.getByRole("button",
    { name: "rolltone.wav roll step 2 E4", exact: true }).click({ button: "right" });
  await restoredRoll.locator(".piano-roll-tools").click({ button: "right", position: { x: 4, y: 4 } });
  await expect(page.locator(".card-context-menu")).toHaveCount(0);
  await page.screenshot({ path: "../../your_files/soundthing-piano-roll-right-click.png" });
});

test("drum rack row gets a pad piano roll, no Steps button, waveform picks say their type", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "rackroll.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [440, 880].map((freq) => ({ freq, seconds: 1 })) })) });
  await page.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  // Waveform node picks say what they are.
  await sequencer.getByLabel("Add row").selectOption({ label: "Drum rack · rackroll.wav" });
  await page.getByRole("button", { name: "Fit View" }).click();

  await sequencer.getByRole("button", { name: "Piano roll for rackroll.wav" }).click();
  const roll = sequencer.locator(".piano-roll");
  await expect(roll).toBeVisible();
  await expect(roll.getByText("Roll · time ↓ · pads →")).toBeVisible();
  await expect(roll.getByRole("button", { name: "Steps", exact: true })).toHaveCount(0);
  await expect(roll.getByRole("button", { name: "Back to steps" })).toHaveCount(0);
  // Draw Pad 2 on step 3; columns are pads, not pitches.
  const pad2 = roll.getByRole("button", { name: "rackroll.wav roll step 3 Pad 2", exact: true });
  await pad2.click();
  await expect(pad2).toHaveAttribute("aria-pressed", "true");

  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 5000 }).toBeGreaterThan(0.01);
  await page.screenshot({ path: "../../your_files/soundthing-rack-piano-roll.png" });
  await sequencer.getByRole("button", { name: "Stop", exact: true }).click();

  // Shape picker labels waveform cards by type too.
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("CrossSynth");
  const cross = page.locator(".crossSynth-card");
  await expect(cross.getByLabel("Cross-synthesis shape source")
    .getByRole("option", { name: "Drum rack · rackroll.wav" })).toHaveCount(1);
});
