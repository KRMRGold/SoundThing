import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

/** FL Studio piano-roll behavior, exercised on the sample card's
 * embedded roll and a drum pad's own roll: draw with remembered
 * length, drag-move (time + pitch), bottom-edge resize, snap
 * divisions, right-click / right-drag / Alt delete, keyboard
 * move/resize/delete, no same-pitch overlaps, Len/Vel editing,
 * steps sync, playback, persistence. */

async function dragCell(page: Page, from: Locator, to: Locator, edge = false) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  expect(a && b).toBeTruthy();
  await page.mouse.move(a!.x + a!.width / 2, edge ? a!.y + a!.height - 2 : a!.y + a!.height / 2);
  await page.mouse.down();
  await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2, { steps: 8 });
  await page.mouse.up();
}
const pressed = async (cell: Locator) =>
  expect(cell).toHaveAttribute("aria-pressed", "true");
const empty = async (cell: Locator) =>
  expect(cell).toHaveAttribute("aria-pressed", "false");

test("sample card roll: FL editing end to end", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "flroll.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.locator(".sample-card");
  const own = card.locator(".own-sequence");
  await page.getByRole("button", { name: "Fit View" }).click();
  await own.getByRole("button", { name: "Piano roll for flroll.wav sequence" }).click();
  const roll = own.locator(".piano-roll");
  await expect(roll).toBeVisible();
  await roll.getByRole("button", { name: "Clear roll notes" }).click();
  const cell = (step: number, pitch: string) =>
    roll.getByRole("button", { name: `flroll.wav roll step ${step} ${pitch}`, exact: true });
  const stepBtn = (step: number) =>
    own.getByRole("button", { name: `flroll.wav sequence step ${step}`, exact: true });
  await page.getByRole("button", { name: "Fit View" }).click();

  // Draw E4 at step 3, drag down to lengthen to 4 steps.
  await dragCell(page, cell(3, "E4"), cell(6, "E4"));
  await pressed(cell(3, "E4"));
  await expect(cell(6, "E4")).toHaveClass(/piano-roll-held|piano-roll-end/);
  await pressed(stepBtn(3));
  await empty(stepBtn(4));
  await expect(stepBtn(4)).toHaveClass(/step-held/);

  // FL remembers the last length: a plain click draws 4 steps.
  await cell(9, "G4").click();
  await pressed(cell(9, "G4"));
  await expect(cell(12, "G4")).toHaveClass(/piano-roll-held|piano-roll-end/);

  // Drag-move in time and pitch together.
  await dragCell(page, cell(9, "G4"), cell(11, "A4"));
  await empty(cell(9, "G4"));
  await pressed(cell(11, "A4"));

  // Bottom-edge resize shrinks, then grows back, clamped to grid.
  await dragCell(page, cell(14, "A4"), cell(12, "A4"), true);
  await expect(cell(13, "A4")).not.toHaveClass(/piano-roll-held/);
  await dragCell(page, cell(12, "A4"), cell(16, "A4"), true);
  await expect(cell(16, "A4")).toHaveClass(/piano-roll-held|piano-roll-end/);

  // Same-pitch overlap: moving a note onto another truncates the
  // one underneath instead of stacking two voices (FL behavior).
  await cell(9, "E4").click(); // remembered length 4 -> steps 9-12
  await pressed(cell(9, "E4"));
  await dragCell(page, cell(9, "E4"), cell(5, "E4")); // onto steps 3-6 note
  await pressed(cell(5, "E4"));
  await pressed(cell(3, "E4")); // underneath note truncated to steps 3-4
  await expect(cell(4, "E4")).toHaveClass(/piano-roll-held|piano-roll-end/);
  await expect(cell(8, "E4")).toHaveClass(/piano-roll-held|piano-roll-end/);

  // Keyboard: focus a note, arrows move repeatedly, Shift+arrow
  // resizes repeatedly, Delete removes.
  await cell(5, "E4").click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await empty(cell(5, "E4"));
  await pressed(cell(7, "E4"));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await pressed(cell(7, "F♯4"));
  await page.keyboard.press("Shift+ArrowUp");
  await expect(roll.getByLabel("Selected roll note length")).toHaveValue("5");
  await page.keyboard.press("Shift+ArrowUp");
  await expect(roll.getByLabel("Selected roll note length")).toHaveValue("4");
  await expect(cell(11, "F♯4")).not.toHaveClass(/piano-roll-held/);
  await expect(cell(7, "F♯4")).toBeFocused();
  await page.keyboard.press("Delete");
  await empty(cell(7, "F♯4"));

  // Len + Vel inputs edit the selected note.
  await cell(11, "A4").click();
  await roll.getByLabel("Selected roll note length").fill("2");
  await expect(cell(14, "A4")).not.toHaveClass(/piano-roll-held/);
  await roll.getByLabel("Selected roll note velocity").fill("40");

  // Division snap: 1/4 draws on quarters with quarter length,
  // moves snap too.
  await roll.getByRole("button", { name: "Roll division 1/4" }).click();
  await cell(6, "C5").click();
  await pressed(cell(5, "C5"));
  await expect(cell(8, "C5")).toHaveClass(/piano-roll-held|piano-roll-end/);
  await dragCell(page, cell(5, "C5"), cell(10, "C5"));
  await pressed(cell(9, "C5"));
  await roll.getByRole("button", { name: "Roll division 1/16" }).click();

  // Alt-click deletes; right-drag erases across notes; no menu.
  await cell(9, "C5").click({ modifiers: ["Alt"] });
  await empty(cell(9, "C5"));
  await cell(1, "C4").click();
  await cell(5, "C4").click();
  const a = await cell(1, "C4").boundingBox();
  const b = await cell(5, "C4").boundingBox();
  await page.mouse.move(a!.x + a!.width / 2, a!.y + a!.height / 2);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2, { steps: 6 });
  await page.mouse.up({ button: "right" });
  await empty(cell(1, "C4"));
  await empty(cell(5, "C4"));
  await expect(page.locator(".card-context-menu")).toHaveCount(0);

  // Undo brings the erased notes back one edit at a time.
  await page.keyboard.press("Control+z");
  await pressed(cell(5, "C4"));

  // Oct + page-jumps straight C3–C5 → C5–C7 and back.
  await roll.getByRole("button", { name: "Roll octave up" }).click();
  await expect(roll.getByLabel("Roll range")).toHaveText("C5–C7");
  await expect(cell(11, "A5")).toBeVisible();
  await roll.getByRole("button", { name: "Roll octave down" }).click();
  await expect(roll.getByLabel("Roll range")).toHaveText("C3–C5");
  await pressed(cell(11, "A4"));

  // Playback: notes sound, playhead cell lights, steps sync.
  await page.getByRole("button", { name: "Fit View" }).click();
  await own.getByRole("button", { name: "Play sequence for flroll.wav" }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 8000 }).toBeGreaterThan(0.01);
  await expect(roll.locator(".piano-roll-current").first()).toBeVisible();
  await own.getByRole("button", { name: "Stop sequence for flroll.wav" }).click();
  await page.screenshot({ path: "../../your_files/soundthing-piano-roll-thorough.png" });

  // Persistence across reload, velocity included via Len readout.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const restored = page.locator(".sample-card .own-sequence");
  await restored.getByRole("button", { name: "Piano roll for flroll.wav sequence" }).click();
  const restoredRoll = restored.locator(".piano-roll");
  await expect(restoredRoll.getByRole("button",
    { name: "flroll.wav roll step 11 A4", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await restoredRoll.getByRole("button",
    { name: "flroll.wav roll step 11 A4", exact: true }).click();
  await expect(restoredRoll.getByLabel("Selected roll note length")).toHaveValue("2");
  await expect(restoredRoll.getByLabel("Selected roll note velocity")).toHaveValue("40");
});

test("drum pad roll: FL editing, pitch, isolation, playback", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "flpad.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [440, 880].map((freq) => ({ freq, seconds: 1 })) })) });
  await page.getByRole("button", { name: "Make drum rack", exact: true }).click();
  const rack = page.locator(".drum-rack");
  await page.getByRole("button", { name: "Fit View" }).click();
  await rack.getByRole("button", { name: /^Pad 2,/ }).click();
  await rack.getByRole("button", { name: "Piano roll for pad 2", exact: true }).click();
  const roll = rack.locator(".piano-roll");
  await expect(roll.getByText("Pad 2 roll · time ↓ · pitch → · C4 = pad")).toBeVisible();
  const cell = (step: number, pitch: string) =>
    roll.getByRole("button", { name: `Pad 2 roll step ${step} ${pitch}`, exact: true });
  await page.getByRole("button", { name: "Fit View" }).click();

  // Draw pitched notes: C4 natural, E4/G4 pitched up, drag length.
  await dragCell(page, cell(1, "C4"), cell(2, "C4"));
  await cell(5, "E4").click(); // remembered length 2
  await expect(cell(6, "E4")).toHaveClass(/piano-roll-held|piano-roll-end/);
  await cell(9, "G4").click();
  await expect(rack.getByRole("button", { name: "Pad 2 step 1", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(rack.getByRole("button", { name: "Pad 2 step 5", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  // Move + resize + keyboard, same as sample roll.
  await dragCell(page, cell(9, "G4"), cell(11, "A4"));
  await pressed(cell(11, "A4"));
  await cell(11, "A4").click();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await pressed(cell(11, "G4"));
  await page.keyboard.press("Shift+ArrowDown");
  await expect(cell(13, "G4")).toHaveClass(/piano-roll-held|piano-roll-end/);

  // Right-click delete, no menu; division snap on the pad roll.
  await cell(5, "E4").click({ button: "right" });
  await empty(cell(5, "E4"));
  await expect(page.locator(".card-context-menu")).toHaveCount(0);
  await roll.getByRole("button", { name: "Roll division 1/8" }).click();
  await cell(6, "C5").click();
  await pressed(cell(5, "C5"));

  // Pad 1 is untouched by all of this; switching back keeps Pad 2.
  await rack.getByRole("button", { name: /^Pad 1,/ }).click();
  await expect(roll.getByText("Pad 1 roll · time ↓ · pitch → · C4 = pad")).toBeVisible();
  await expect(roll.getByRole("button", { name: "Pad 1 roll step 1 C4", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  await rack.getByRole("button", { name: /^Pad 2,/ }).click();
  await pressed(cell(1, "C4"));
  await pressed(cell(5, "C5"));
  await pressed(cell(11, "G4"));

  // Playback sounds the pitched pad notes.
  await page.getByRole("button", { name: "Fit View" }).click();
  await rack.getByRole("button", { name: "Play rack sequence" }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 8000 }).toBeGreaterThan(0.01);
  await page.screenshot({ path: "../../your_files/soundthing-pad-roll-thorough.png" });
  await rack.getByRole("button", { name: "Stop rack sequence" }).click();

  // Persistence: pad roll survives reload with pitches intact.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const restored = page.locator(".drum-rack");
  await restored.getByRole("button", { name: /^Pad 2,/ }).click();
  await restored.getByRole("button", { name: "Piano roll for pad 2", exact: true }).click();
  const restoredRoll = restored.locator(".piano-roll");
  for (const [step, pitch] of [[1, "C4"], [5, "C5"], [11, "G4"]] as const) {
    await expect(restoredRoll.getByRole("button",
      { name: `Pad 2 roll step ${step} ${pitch}`, exact: true }))
      .toHaveAttribute("aria-pressed", "true");
  }
  // Clear empties only this pad.
  await restoredRoll.getByRole("button", { name: "Clear roll notes" }).click();
  await expect(restored.getByRole("button", { name: "Pad 2 step 1", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
});
