import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// README/demo screenshots from the actual app. Skipped in normal runs so
// CI never overwrites assets; run with SCREENSHOT=1 to refresh them.
test.skip(process.env.SCREENSHOT !== "1", "set SCREENSHOT=1 to capture");

test("capture demo canvas and shortcuts overlay", async ({ page }) => {
  await page.setViewportSize({ width: 1908, height: 977 });
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await expect(page.getByRole("article", { name: "Demo bass.wav" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Pattern 1" })).toBeVisible();
  await page.waitForTimeout(800); // fit-view settle
  await page.screenshot({ path: "../../your_files/soundthing-demo-readme.png" });
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-shortcuts.png" });
});
