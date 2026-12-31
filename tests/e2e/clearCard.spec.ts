import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

test.setTimeout(60_000);

test("Clear button empties the whole Sequencer at once, one undo restores it", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1200 });
  await page.goto("/?demo=1");
  await readyCanvas(page);
  const sequencer = page.getByRole("article", { name: "Sequencer Sequencer 1" });
  // Demo fit can land on overview tiles; zoom to the card first.
  const zoomTo = page.getByRole("button", { name: "Zoom to Sequencer 1" });
  await expect.poll(async () =>
    (await zoomTo.isVisible().catch(() => false)) ||
    (await sequencer.isVisible().catch(() => false))).toBe(true);
  if (await zoomTo.isVisible().catch(() => false)) await zoomTo.click();
  await expect(sequencer).toBeVisible();

  const pressedSteps = () => sequencer.locator('.step-button[aria-pressed="true"]').count();
  const rowsBefore = await sequencer.locator(".sequencer-row").count();
  const pressedBefore = await pressedSteps();
  expect(rowsBefore).toBeGreaterThan(1);
  expect(pressedBefore).toBeGreaterThan(0);
  // Zoom-to animates the canvas; measuring mid-zoom makes the card
  // look taller than it settles (CI caught a ~31px phantom shrink).
  // Wait for the box to hold still before comparing sizes.
  const stableBox = async () => {
    // Two quick polls can both land before the zoom animation starts
    // on a slow runner, so wait it out, then require stillness
    // across spaced samples.
    await page.waitForTimeout(900);
    let prev = (await sequencer.boundingBox())!;
    await expect.poll(async () => {
      const box = (await sequencer.boundingBox())!;
      const still = Math.abs(box.width - prev.width) < 0.5
        && Math.abs(box.height - prev.height) < 0.5;
      prev = box;
      return still;
    }, { timeout: 10_000, intervals: [300] }).toBe(true);
    return prev;
  };
  const boxBefore = await stableBox();
  await sequencer.screenshot({ path: "../../your_files/soundthing-clear-sequencer-before.png" });

  await sequencer.getByRole("button", { name: "Clear card", exact: true }).click();
  await expect(page.getByText(/Cleared Sequencer 1/)).toBeVisible();
  await expect.poll(pressedSteps).toBe(0);
  // Rows stay, ready to repaint; the card does not resize.
  await expect(sequencer.locator(".sequencer-row")).toHaveCount(rowsBefore);
  const boxAfter = await stableBox();
  expect(Math.abs(boxAfter.width - boxBefore.width)).toBeLessThan(2);
  expect(Math.abs(boxAfter.height - boxBefore.height)).toBeLessThan(2);
  await sequencer.screenshot({ path: "../../your_files/soundthing-clear-sequencer-after.png" });

  // One undo step brings every row back.
  await page.keyboard.press("Control+z");
  await expect.poll(pressedSteps).toBe(pressedBefore);
});
