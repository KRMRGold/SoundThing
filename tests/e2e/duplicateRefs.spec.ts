import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("same card can be added multiple times to Sequencer rows and Pattern cells", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
  await dropAudio(page, {
    name: "dup.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })),
  });
  await page.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();

  // Sequencer: same rack twice, independent steps and mute.
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Drum rack · dup.wav" });
  await sequencer.getByLabel("Add row").selectOption({ label: "Drum rack · dup.wav" });
  await expect(sequencer.locator(".sequencer-row")).toHaveCount(2);
  await sequencer.getByRole("button", { name: "dup.wav 2 step 2", exact: true }).click();
  await expect(sequencer.getByRole("button", { name: "dup.wav 2 step 2", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(sequencer.getByRole("button", { name: "dup.wav step 2", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  await sequencer.getByRole("button", { name: "Mute dup.wav 2 row", exact: true }).click();
  await expect(sequencer.getByRole("button", { name: "Mute dup.wav row", exact: true }))
    .toHaveAttribute("aria-pressed", "false");

  // Pattern: same card twice in one column and again in another column.
  await page.getByRole("button", { name: "Pattern", exact: true }).click();
  const pattern = page.locator(".pattern-card");
  await pattern.getByLabel("Add column").selectOption({ label: "Drum rack · dup.wav" });
  await pattern.getByLabel("Add cell to column 1").selectOption({ label: "Drum rack · dup.wav" });
  await pattern.getByLabel("Add column").selectOption({ label: "Drum rack · dup.wav" });
  await expect(pattern.locator(".pattern-cell")).toHaveCount(3);
  await expect(pattern.locator(".pattern-column")).toHaveCount(2);
  await pattern.getByRole("button", { name: "Mute dup.wav 2 in column 1", exact: true }).click();
  await expect(pattern.getByRole("button", { name: "Mute dup.wav in column 1", exact: true }))
    .toHaveAttribute("aria-pressed", "false");

  if (process.env.SCREENSHOT === "1") {
    await page.getByRole("button", { name: /fit view/i }).click();
    await page.screenshot({ path: "../../your_files/soundthing-duplicate-refs.png" });
  }

  // Duplicates persist through autosave/reload.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  await expect(page.locator(".sequencer-card .sequencer-row")).toHaveCount(2);
  await expect(page.locator(".pattern-card .pattern-cell")).toHaveCount(3);
});
