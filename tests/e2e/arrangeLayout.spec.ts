import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

test.setTimeout(60_000);

test("Arrange: sounds grouped left, modulators right, effects below", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await expect(page.getByText(/modulators right · effects below/)).toBeVisible();
  await page.waitForTimeout(600);
  const box = async (name: string) =>
    (await page.getByRole("article", { name }).boundingBox())!;
  const bass = await box("Demo bass.wav");
  const hats = await box("Demo hats.wav");
  const arp = await box("Demo arp.wav");
  const pattern = await box("Pattern 1");
  const lfo = await box("LFO 1");
  const filter = await box("Filter 1");
  const delay = await box("Delay 1");
  const soundRight = Math.max(bass.x + bass.width, hats.x + hats.width,
    arp.x + arp.width, pattern.x + pattern.width);
  // Modulators column sits right of every sound card.
  expect(lfo.x).toBeGreaterThan(soundRight - 2);
  // Effects sit below sounds and modulators.
  const aboveBottom = Math.max(bass.y + bass.height, hats.y + hats.height,
    arp.y + arp.height, pattern.y + pattern.height, lfo.y + lfo.height);
  expect(filter.y).toBeGreaterThan(aboveBottom - 2);
  expect(delay.y).toBeGreaterThan(aboveBottom - 2);
  await page.screenshot({ path: "../../your_files/soundthing-arrange-layout-actual.png" });
});
