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
  // Compare unscaled layout size, not boundingBox: the canvas zoom
  // differs per machine and zoom-to animates, which made the card
  // look ~34px shorter after Clear on CI while its layout never
  // changed (verified locally: identical child heights).
  const layoutSize = () => sequencer.evaluate((el) => ({
    width: (el as HTMLElement).offsetWidth,
    height: (el as HTMLElement).offsetHeight,
  }));
  const boxBefore = await layoutSize();
  await sequencer.screenshot({ path: "../../your_files/soundthing-clear-sequencer-before.png" });

  await sequencer.getByRole("button", { name: "Clear card", exact: true }).click();
  await expect(page.getByText(/Cleared Sequencer 1/)).toBeVisible();
  await expect.poll(pressedSteps).toBe(0);
  // Rows stay, ready to repaint; the card does not resize.
  await expect(sequencer.locator(".sequencer-row")).toHaveCount(rowsBefore);
  const boxAfter = await layoutSize();
  expect(Math.abs(boxAfter.width - boxBefore.width)).toBeLessThan(2);
  expect(Math.abs(boxAfter.height - boxBefore.height)).toBeLessThan(2);
  await sequencer.screenshot({ path: "../../your_files/soundthing-clear-sequencer-after.png" });

  // One undo step brings every row back.
  await page.keyboard.press("Control+z");
  await expect.poll(pressedSteps).toBe(pressedBefore);
});
