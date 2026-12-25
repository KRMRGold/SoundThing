import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("sound card bottom sequencer + FL roll editing, wheel never zooms", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "ownseq.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.locator(".sample-card");
  const own = card.locator(".own-sequence");
  await expect(own).toBeVisible();
  await page.getByRole("button", { name: "Fit View" }).click();

  // Roll with 1/4 division: drawing snaps to the quarter and the
  // note takes the division length.
  await own.getByRole("button", { name: "Piano roll for ownseq.wav sequence" }).click();
  const roll = own.locator(".piano-roll");
  await expect(roll).toBeVisible();
  // Let the 0.18s roll-from-keys slide finish before measuring geometry.
  await page.waitForTimeout(300);
  // Piano keys are the bottom of the card; the Roll opens directly
  // above them, FL-style.
  const geometry = await card.evaluate((el) => {
    const box = (sel: string) => el.querySelector(sel)!.getBoundingClientRect();
    const cardBox = el.getBoundingClientRect();
    const keys = box(".instrument-keys");
    const rollBox = box(".own-sequence .piano-roll");
    const envelope = box(".instrument-envelope");
    // Roll pitch columns line up with the keys below: C3/C4/C5
    // cells share x and width with their keys.
    const columns = [48, 60, 72].map((note) => {
      const cell = el.querySelector(
        `.own-sequence .piano-roll-cell[data-roll-midi="${note}"]`)!.getBoundingClientRect();
      const key = el.querySelector(
        `.instrument-keys > button[data-note="${note}"]`)!.getBoundingClientRect();
      return { cellX: cell.x, cellWidth: cell.width, keyX: key.x, keyWidth: key.width };
    });
    return { cardBottom: cardBox.bottom, keysTop: keys.top, keysBottom: keys.bottom,
      rollBottom: rollBox.bottom, envelopeBottom: envelope.bottom, columns };
  });
  expect(geometry.rollBottom).toBeLessThanOrEqual(geometry.keysTop + 1);
  expect(geometry.envelopeBottom).toBeLessThan(geometry.keysTop);
  expect(geometry.cardBottom - geometry.keysBottom).toBeLessThan(24);
  for (const column of geometry.columns) {
    expect(Math.abs(column.cellX - column.keyX)).toBeLessThan(1.5);
    expect(Math.abs(column.cellWidth - column.keyWidth)).toBeLessThan(1.5);
  }
  await page.getByRole("button", { name: "Fit View" }).click();
  await page.screenshot({ path: "../../your_files/soundthing-keys-bottom-roll.png" });
  await roll.getByRole("button", { name: "Roll division 1/4" }).click();
  await expect(roll.getByRole("button", { name: "Roll division 1/4" }))
    .toHaveAttribute("aria-pressed", "true");
  const e4 = roll.getByRole("button", { name: "ownseq.wav roll step 6 E4", exact: true });
  await e4.click();
  // Step 6 snaps back to step 5 (quarter grid), length 4 -> held at 8.
  await expect(roll.getByRole("button", { name: "ownseq.wav roll step 5 E4", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(roll.getByRole("button", { name: "ownseq.wav roll step 8 E4", exact: true }))
    .toHaveClass(/piano-roll-held|piano-roll-end/);

  await page.getByRole("button", { name: "Fit View" }).click();
  // FL move: drag the note body down a quarter.
  const from = await roll.getByRole("button", { name: "ownseq.wav roll step 5 E4", exact: true }).boundingBox();
  const to = await roll.getByRole("button", { name: "ownseq.wav roll step 9 E4", exact: true }).boundingBox();
  expect(from && to).toBeTruthy();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(roll.getByRole("button", { name: "ownseq.wav roll step 9 E4", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  // Wheel inside the roll at its bottom edge scrolls, never zooms.
  const viewport = () => page.locator(".react-flow__viewport")
    .evaluate((el) => (el as HTMLElement).style.transform);
  const before = await viewport();
  const scrollBox = await roll.locator(".piano-roll-scroll").boundingBox();
  await page.mouse.move(scrollBox!.x + scrollBox!.width / 2, scrollBox!.y + scrollBox!.height / 2);
  await page.mouse.wheel(0, 2400);
  await page.waitForTimeout(150);
  await page.mouse.wheel(0, 2400);
  await page.waitForTimeout(150);
  expect(await viewport()).toBe(before);

  // Embedded sequence plays the card.
  await own.getByRole("button", { name: "Play sequence for ownseq.wav" }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 8000 }).toBeGreaterThan(0.01);
  await page.screenshot({ path: "../../your_files/soundthing-embedded-sequence.png" });
  await own.getByRole("button", { name: "Stop sequence for ownseq.wav" }).click();

  // Persists across reload.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const restored = page.locator(".sample-card .own-sequence");
  await restored.getByRole("button", { name: "Piano roll for ownseq.wav sequence" }).click();
  await expect(restored.getByRole("button", { name: "ownseq.wav roll step 9 E4", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
});

test("each drum pad has its own piano roll", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "rackown.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [440, 880].map((freq) => ({ freq, seconds: 1 })) })) });
  await page.getByRole("button", { name: "Create drum rack", exact: true }).click();
  const rack = page.locator(".drum-rack");
  await page.getByRole("button", { name: "Fit View" }).click();

  // Pad 2's roll is a proper piano roll: pitch columns (C4 = pad
  // as-is), not a single lane.
  await rack.getByRole("button", { name: /^Pad 2,/ }).click();
  await rack.getByRole("button", { name: "Piano roll for pad 2", exact: true }).click();
  const roll = rack.locator(".piano-roll");
  await expect(roll.getByText("Pad 2 roll · time ↓ · pitch → · C4 = pad")).toBeVisible();
  await expect(roll.locator(".piano-roll-cell")).toHaveCount(16 * 25);
  await expect(roll.getByRole("button", { name: "Pad 2 roll step 1 C4", exact: true })).toBeVisible();
  await roll.getByRole("button", { name: "Roll division 1/8" }).click();
  const pad2Step3 = roll.getByRole("button", { name: "Pad 2 roll step 3 E4", exact: true });
  await pad2Step3.click();
  await expect(pad2Step3).toHaveAttribute("aria-pressed", "true");
  await expect(rack.getByRole("button", { name: "Pad 2 step 3", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  // Switching pads switches rolls: Pad 1 starts empty, draws its
  // own note, and Pad 2's note is still there when we come back.
  await rack.getByRole("button", { name: /^Pad 1,/ }).click();
  await expect(roll.getByText("Pad 1 roll · time ↓ · pitch → · C4 = pad")).toBeVisible();
  await expect(roll.getByRole("button", { name: "Pad 1 roll step 3 E4", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  await roll.getByRole("button", { name: "Pad 1 roll step 1 C4", exact: true }).click();
  await expect(rack.getByRole("button", { name: "Pad 1 step 1", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await rack.getByRole("button", { name: /^Pad 2,/ }).click();
  await expect(roll.getByRole("button", { name: "Pad 2 roll step 3 E4", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(roll.getByRole("button", { name: "Pad 2 roll step 1 C4", exact: true }))
    .toHaveAttribute("aria-pressed", "false");

  // Clear empties only Pad 2; Pad 1 keeps its pattern.
  await roll.getByRole("button", { name: "Clear roll notes" }).click();
  await expect(rack.getByRole("button", { name: "Pad 2 step 3", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  await rack.getByRole("button", { name: /^Pad 1,/ }).click();
  await expect(roll.getByRole("button", { name: "Pad 1 roll step 1 C4", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  // A second pitch on Pad 1 so the screenshot shows a real roll.
  await roll.getByRole("button", { name: "Pad 1 roll step 5 G4", exact: true }).click();
  await roll.getByRole("button", { name: "Pad 1 roll step 9 C5", exact: true }).click();

  await page.getByRole("button", { name: "Fit View" }).click();
  await rack.getByRole("button", { name: "Play rack sequence" }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 8000 }).toBeGreaterThan(0.01);
  await page.screenshot({ path: "../../your_files/soundthing-pad-piano-roll.png" });
  await rack.getByRole("button", { name: "Stop rack sequence" }).click();
});

test("steps and piano roll match up FL-style, both directions", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "syncseq.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const own = page.locator(".sample-card .own-sequence");
  await expect(own).toBeVisible();
  await page.getByRole("button", { name: "Fit View" }).click();
  const step = (at: number) =>
    own.getByRole("button", { name: `syncseq.wav sequence step ${at}`, exact: true });

  // Default steps on the beats seed the roll at the root (C4).
  await own.getByRole("button", { name: "Piano roll for syncseq.wav sequence" }).click();
  const roll = own.locator(".piano-roll");
  await expect(roll.getByRole("button", { name: "syncseq.wav roll step 1 C4", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  // Let the roll-from-keys slide finish so drag coordinates are final.
  await page.waitForTimeout(300);

  await page.getByRole("button", { name: "Fit View" }).click();
  // Draw a long E4 at step 3: step 3 lights, held steps 4-6 draw
  // as held (not on), and the beat step 5 it covers stays a start.
  const start = roll.getByRole("button", { name: "syncseq.wav roll step 3 E4", exact: true });
  const end = roll.getByRole("button", { name: "syncseq.wav roll step 6 E4", exact: true });
  const startBox = await start.boundingBox();
  const endBox = await end.boundingBox();
  expect(startBox && endBox).toBeTruthy();
  await page.mouse.move(startBox!.x + startBox!.width / 2, startBox!.y + startBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(endBox!.x + endBox!.width / 2, endBox!.y + endBox!.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(step(3)).toHaveAttribute("aria-pressed", "true");
  await expect(step(4)).toHaveAttribute("aria-pressed", "false");
  await expect(step(4)).toHaveClass(/step-held/);
  await expect(step(5)).toHaveAttribute("aria-pressed", "true");

  // Paint step 7 on: a root note appears in the roll at step 7.
  await step(7).click();
  await expect(step(7)).toHaveAttribute("aria-pressed", "true");
  await expect(roll.getByRole("button", { name: "syncseq.wav roll step 7 C4", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  // Paint step 1 off: its roll note goes with it.
  await step(1).click();
  await expect(step(1)).toHaveAttribute("aria-pressed", "false");
  await expect(roll.getByRole("button", { name: "syncseq.wav roll step 1 C4", exact: true }))
    .toHaveAttribute("aria-pressed", "false");

  await page.getByRole("button", { name: "Fit View" }).click();
  await page.screenshot({ path: "../../your_files/soundthing-sequence-roll-sync.png" });

  // Clear empties notes and steps together; the editor stays open.
  await roll.getByRole("button", { name: "Clear roll notes" }).click();
  await expect(roll).toBeVisible();
  await expect(step(3)).toHaveAttribute("aria-pressed", "false");
  await expect(step(7)).toHaveAttribute("aria-pressed", "false");
});
