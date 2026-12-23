import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("sequencer row solo/audition/odd length/vel-gate/chance tools", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
  await dropAudio(page, { name: "rows.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });

  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Sound · rows.wav" });
  await sequencer.getByRole("button", { name: "Duplicate rows.wav row" }).click();
  const rows = sequencer.locator(".sequencer-row");
  await expect(rows).toHaveCount(2);

  // Odd length on row 1 only; row 2 keeps 16.
  await rows.nth(0).getByRole("combobox", { name: /Steps for/ }).selectOption("5");
  await expect(rows.nth(0).locator(".step-button")).toHaveCount(5);
  await expect(rows.nth(1).locator(".step-button")).toHaveCount(16);

  // Solo + audition.
  await rows.nth(0).getByRole("button", { name: "Solo rows.wav row" }).click();
  await expect(rows.nth(0).getByRole("button", { name: "Solo rows.wav row" }))
    .toHaveAttribute("aria-pressed", "true");
  await rows.nth(0).getByRole("button", { name: "Audition rows.wav row" }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()))
    .toBeGreaterThan(0.001);

  // Click step 1: Vel/Gate editor appears; set both to 50%.
  await rows.nth(0).locator(".step-button").first().click();
  const editor = rows.nth(0).locator(".sequencer-step-editor");
  await expect(editor).toBeVisible();
  await expect(editor).toContainText("Step 1");
  const vel = editor.getByRole("slider", { name: /Velocity for/ });
  await vel.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowLeft");
  await expect(editor).toContainText("50%");
  const gate = editor.getByRole("slider", { name: /Gate for/ });
  await gate.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowLeft");
  await expect(rows.nth(0).locator(".step-button").first()).toHaveClass(/step-meta/);

  // Chance/Every/Seed commit on Enter.
  await rows.nth(0).getByLabel("Chance for rows.wav row").fill("50");
  await page.keyboard.press("Enter");
  await rows.nth(0).getByLabel("Every for rows.wav row").fill("2");
  await page.keyboard.press("Enter");
  await rows.nth(0).getByLabel("Seed for rows.wav row").fill("7");
  await page.keyboard.press("Enter");
  await expect(rows.nth(0).getByLabel("Chance for rows.wav row")).toHaveValue("50");
  await expect(rows.nth(0).getByLabel("Every for rows.wav row")).toHaveValue("2");
  await expect(rows.nth(0).getByLabel("Seed for rows.wav row")).toHaveValue("7");

  // Rotate / Invert / Clear on row 2 (steps start on beats 1,5,9,13).
  const pressed = async (row: number) =>
    rows.nth(row).locator('.step-button[aria-pressed="true"]').count();
  expect(await pressed(1)).toBe(4);
  await rows.nth(1).getByRole("button", { name: /Rotate rows\.wav.*row right/ }).click();
  await expect(rows.nth(1).locator(".step-button").nth(1)).toHaveAttribute("aria-pressed", "true");
  await rows.nth(1).getByRole("button", { name: /Invert rows\.wav.*row/ }).click();
  expect(await pressed(1)).toBe(12);
  await rows.nth(1).getByRole("button", { name: /Clear rows\.wav.*row/ }).click();
  expect(await pressed(1)).toBe(0);

  await sequencer.screenshot({ path: "../../your_files/soundthing-sequencer-rows.png" });
});

test("chain clip-launch queues quantized relaunch; launch all; overview exit cue", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
  await dropAudio(page, { name: "clip.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) });

  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const chain = page.locator(".pattern-card");
  await chain.getByLabel("Add column").selectOption({ label: "Sound · clip.wav" });
  await chain.getByLabel("Add cell to column 1").selectOption({ label: "Sound · clip.wav" });
  await chain.getByRole("button", { name: "Duplicate lane 1" }).click();
  await expect(chain.locator(".pattern-column")).toHaveCount(2);
  await expect(chain.getByRole("button", { name: "Launch all" })).toBeVisible();
  // Long first step so the queued state is observable.
  const beats = chain.locator(".pattern-column").nth(0)
    .getByLabel("Beats for clip.wav in column 1");
  await beats.fill("4");
  await page.keyboard.press("Enter");

  await chain.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()))
    .toBeGreaterThan(0.001);
  // Queue lane 1 relaunch: highlighted until its next segment boundary.
  await chain.getByRole("button", { name: "Launch lane 1" }).click();
  await expect(chain.getByRole("button", { name: /Lane 1 queued to relaunch/ })).toBeVisible();
  await chain.screenshot({ path: "../../your_files/soundthing-clip-launch-queued.png" });
  await expect(chain.getByRole("button", { name: /Lane 1 queued to relaunch/ }))
    .toHaveCount(0, { timeout: 8_000 });
  await expect(chain.getByRole("button", { name: "Stop", exact: true })).toBeVisible();

  // Launch all queues both lanes, then they relaunch and keep playing.
  await chain.getByRole("button", { name: "Launch all" }).click();
  await expect(chain.locator(".pattern-lane-queued")).toHaveCount(2);
  await expect(chain.locator(".pattern-lane-queued")).toHaveCount(0, { timeout: 10_000 });
  await chain.getByRole("button", { name: "Stop", exact: true }).click();

  // Overview tile carries Exit cue while a wait-cue Chain plays.
  await chain.getByRole("button", { name: "Wait cue" }).click();
  await chain.getByRole("button", { name: "Play", exact: true }).click();
  await expect(chain.getByRole("button", { name: "Exit cue" })).toBeVisible();
  // Zoom via the control, not wheel-at-a-point: the taller sound card
  // now covers that point and swallows the wheel (nowheel), so the
  // canvas never zoomed into overview.
  for (let i = 0; i < 6 && !(await page.locator(".card-overview").first().isVisible().catch(() => false)); i++) {
    await page.getByRole("button", { name: "Zoom Out" }).click();
    await page.waitForTimeout(250);
  }
  const tile = page.locator(".card-overview").filter({ hasText: "Chain" }).first();
  await expect(tile.getByRole("button", { name: "Exit cue" })).toBeVisible({ timeout: 10_000 });
  await tile.getByRole("button", { name: "Exit cue" }).click();
  await expect(tile.getByRole("button", { name: "Exiting…" })).toBeVisible();
});
