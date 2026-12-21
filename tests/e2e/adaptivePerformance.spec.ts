import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// Simulate sustained heavy load by blocking the main thread ~40ms per
// animation frame; the monitor should step visual refresh down, show the
// footer indicator, then recover once the load stops.
test("adaptive performance throttles visuals under load and recovers", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  const indicator = page.locator(".perf-indicator");
  await expect(indicator).toHaveText("Perf");
  // The tier label must not resize the footer: a wider "Perf · Reduced"
  // used to wrap it to two rows, shrinking the canvas and sliding the
  // transport under the demo banner (hosted CI #379-#382).
  const footerHeight = async () => (await page.locator("footer.statusbar").boundingBox())!.height;
  const indicatorWidth = async () => (await indicator.boundingBox())!.width;
  const heightBefore = await footerHeight();
  const widthBefore = await indicatorWidth();

  await page.evaluate(() => {
    const w = window as unknown as { __loadStop?: boolean };
    w.__loadStop = false;
    const block = () => {
      if (w.__loadStop) return;
      const end = performance.now() + 40;
      while (performance.now() < end) { /* busy */ }
      requestAnimationFrame(block);
    };
    requestAnimationFrame(block);
  });

  await expect(indicator).toBeVisible({ timeout: 15_000 });
  await expect(indicator).toContainText(/Perf · (Reduced|Low|Minimal)/);
  const tier = await page.evaluate(() => document.documentElement.dataset.perfTier);
  expect(Number(tier)).toBeGreaterThan(0);
  expect(await footerHeight()).toBe(heightBefore);
  expect(await indicatorWidth()).toBe(widthBefore);

  // Settings shows the tier and Off restores full refresh immediately.
  await page.evaluate(() => { (window as unknown as { __loadStop?: boolean }).__loadStop = true; });
  // Recovers on its own once load drops.
  await expect(indicator).toHaveText("Perf", { timeout: 20_000 });
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByLabel("Adaptive performance")).toHaveValue("auto");
  await page.getByLabel("Adaptive performance").selectOption("off");
  await expect(indicator).toHaveText("Perf");
  await expect(page.getByText("Visual refresh: Full")).toBeVisible();
  // Persisted across reload.
  await page.reload();
  await readyCanvas(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByLabel("Adaptive performance")).toHaveValue("off");
});
