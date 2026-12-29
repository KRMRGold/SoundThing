import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

/** Piano-roll gaps: note audition on draw/move, multi-select +
 * Ctrl-drag duplicate, velocity lane — sample card and drum pad. */

async function drag(page: Page, from: Locator, to: Locator, ctrl = false) {
  const a = await from.boundingBox(); const b = await to.boundingBox();
  expect(a && b).toBeTruthy();
  if (!ctrl) {
    await page.mouse.move(a!.x + a!.width / 2, a!.y + a!.height / 2);
    await page.mouse.down();
    await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2, { steps: 16 });
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, x: number, y: number, button?: string) =>
    cdp.send("Input.dispatchMouseEvent", { type, x, y, button, clickCount: button ? 1 : 0, modifiers: 2 });
  await send("mouseMoved", a!.x + a!.width / 2, a!.y + a!.height / 2);
  await send("mousePressed", a!.x + a!.width / 2, a!.y + a!.height / 2, "left");
  for (let i = 1; i <= 16; i++)
    await send("mouseMoved", a!.x + a!.width / 2 + (b!.x - a!.x) * i / 16,
      a!.y + a!.height / 2 + (b!.y - a!.y) * i / 16, "left");
  await send("mouseReleased", b!.x + b!.width / 2, b!.y + b!.height / 2, "left");
}
const rms = (page: Page) => page.evaluate(() => window.__soundthingTest!.rms());

test("sample roll: audition, multi-select duplicate, velocity lane", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/"); await readyCanvas(page);
  await dropAudio(page, { name: "gaps.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const own = page.locator(".sample-card .own-sequence");
  await page.getByRole("button", { name: "Fit View" }).click();
  await own.getByRole("button", { name: "Piano roll for gaps.wav sequence" }).click();
  const roll = own.locator(".piano-roll");
  await roll.getByRole("button", { name: "Clear roll notes" }).click();
  const cell = (step: number, pitch: string) =>
    roll.getByRole("button", { name: `gaps.wav roll step ${step} ${pitch}`, exact: true });
  await page.getByRole("button", { name: "Fit View" }).click();

  await page.locator(".sample-card").getByRole("button", { name: "Play E4", exact: true }).click();
  await expect.poll(() => rms(page), { timeout: 5000 }).toBeGreaterThan(0.01);
  await page.waitForTimeout(700);
  // Draw auditions the note.
  await cell(1, "E4").click();
  await expect(cell(1, "E4")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => rms(page), { timeout: 5000 }).toBeGreaterThan(0.01);
  await page.waitForTimeout(700);
  // Second note, then move it in pitch — audition again.
  await cell(5, "G4").click();
  await expect(cell(5, "G4")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Fit View" }).click();
  await drag(page, cell(5, "G4"), cell(5, "A4"));
  await expect(cell(5, "A4")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => rms(page), { timeout: 5000 }).toBeGreaterThan(0.01);

  // Shift-click both notes into a selection, Ctrl-drag copies them
  // 8 steps later; originals stay.
  const eBox = await cell(1, "E4").boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const ex = eBox!.x + eBox!.width / 2, ey = eBox!.y + eBox!.height / 2;
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: ex, y: ey, modifiers: 8 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: ex, y: ey, button: "left", clickCount: 1, modifiers: 8 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: ex, y: ey, button: "left", clickCount: 1, modifiers: 8 });
  await expect(cell(1, "E4")).toHaveClass(/piano-roll-selected/);
  await expect(cell(5, "A4")).toHaveClass(/piano-roll-selected/);
  await drag(page, cell(1, "E4"), cell(9, "E4"), true);
  for (const [step, pitch] of [[1, "E4"], [5, "A4"], [9, "E4"], [13, "A4"]] as const)
    await expect(cell(step, pitch)).toHaveAttribute("aria-pressed", "true");

  // Velocity lane: drag step 9's bar to ~30%.
  const row = roll.locator('[data-velocity-step="8"]');
  const box = await row.boundingBox(); expect(box).toBeTruthy();
  await page.mouse.move(box!.x + box!.width * 0.9, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width * 0.3, box!.y + box!.height / 2, { steps: 6 });
  await page.mouse.up();
  const value = await roll.getByLabel("Velocity step 9").getAttribute("aria-valuenow");
  expect(Number(value)).toBeGreaterThanOrEqual(20);
  expect(Number(value)).toBeLessThanOrEqual(45);
  await page.screenshot({ path: "../../your_files/soundthing-piano-roll-gaps.png" });

  // Persistence: velocity survives reload.
  await page.waitForTimeout(900); await page.reload(); await readyCanvas(page);
  const restored = page.locator(".sample-card .own-sequence");
  await restored.getByRole("button", { name: "Piano roll for gaps.wav sequence" }).click();
  const restoredRoll = restored.locator(".piano-roll");
  await expect(restoredRoll.getByRole("button",
    { name: "gaps.wav roll step 13 A4", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  const restoredValue = await restoredRoll.getByLabel("Velocity step 9")
    .getAttribute("aria-valuenow");
  expect(Number(restoredValue)).toBe(Number(value));
});

test("pad roll: audition, Ctrl-drag duplicate, velocity lane", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/"); await readyCanvas(page);
  await dropAudio(page, { name: "gappad.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [440, 880].map((freq) => ({ freq, seconds: 1 })) })) });
  await page.getByRole("button", { name: "Make drum rack", exact: true }).click();
  const rack = page.locator(".drum-rack");
  await page.getByRole("button", { name: "Fit View" }).click();
  await rack.getByRole("button", { name: /^Pad 1,/ }).click();
  await rack.getByRole("button", { name: "Piano roll for pad 1", exact: true }).click();
  const roll = rack.locator(".piano-roll");
  const cell = (step: number, pitch: string) =>
    roll.getByRole("button", { name: `Pad 1 roll step ${step} ${pitch}`, exact: true });
  // Warm the audio path with sequence playback, then clear.
  await cell(1, "C4").click();
  await rack.getByRole("button", { name: "Play rack sequence" }).click();
  await expect.poll(() => rms(page), { timeout: 8000 }).toBeGreaterThan(0.005);
  await rack.getByRole("button", { name: "Stop rack sequence" }).click();
  await page.waitForTimeout(700);
  await cell(1, "C4").click({ button: "right" });
  await cell(1, "C4").click();
  await expect(cell(1, "C4")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => rms(page), { timeout: 5000 }).toBeGreaterThan(0.005);
  await drag(page, cell(1, "C4"), cell(5, "E4"), true);
  await expect(cell(1, "C4")).toHaveAttribute("aria-pressed", "true");
  await expect(cell(5, "E4")).toHaveAttribute("aria-pressed", "true");
  const row = roll.locator('[data-velocity-step="4"]');
  const box = await row.boundingBox(); expect(box).toBeTruthy();
  await page.mouse.click(box!.x + box!.width * 0.4, box!.y + box!.height / 2);
  const value = Number(await roll.getByLabel("Velocity step 5").getAttribute("aria-valuenow"));
  expect(value).toBeGreaterThanOrEqual(30);
  expect(value).toBeLessThanOrEqual(55);
});
