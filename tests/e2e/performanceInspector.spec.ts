import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";
test("performance inspector shows FPS and ranked cards", async ({ page }) => {
  await page.goto("/?demo=1"); await readyCanvas(page);
  await page.getByText("Demo bass.wav").first().waitFor({ state: "attached", timeout: 15000 });
  await page.locator(".perf-indicator").click();
  const panel = page.getByRole("region", { name: "Performance inspector" });
  await expect(panel).toBeVisible();
  await expect(panel.locator("[data-perf-fps]")).toContainText(/FPS · frame/);
  await expect(panel.locator("[data-perf-card]").first()).toBeVisible();
  await panel.getByLabel("Pause visualizers").check();
  await expect(panel.getByLabel("Pause visualizers")).toBeChecked();
  await page.screenshot({ path: "test-results/perf-inspector.png" });
});
