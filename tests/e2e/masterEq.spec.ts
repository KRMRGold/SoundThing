import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const wav = makeToneWav({ segments: [{ freq: 440, seconds: 16 }] });
const masterRms = (page: import("@playwright/test").Page) =>
  page.evaluate(() => window.__soundthingTest!.rms());

test("master EQ cuts, bypass restores, panel does not shift footer, settings persist", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "master-eq-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const card = page.getByRole("article", { name: "master-eq-tone.wav", exact: true });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.01);
  await page.waitForTimeout(800);
  const flatRms = Math.max(await masterRms(page), await masterRms(page));

  const footer = page.locator("footer.statusbar");
  const eqButton = footer.getByRole("button", { name: "EQ", exact: true });
  const limiter = footer.getByRole("button", { name: "Limiter", exact: true });
  const limiterBefore = await limiter.boundingBox();
  await eqButton.click();
  const panel = page.getByRole("dialog", { name: "Master EQ" });
  await expect(panel).toBeVisible();
  await expect(panel.locator(".eq-graph")).toBeVisible();
  const limiterAfter = await limiter.boundingBox();
  expect(Math.abs(limiterAfter!.x - limiterBefore!.x)).toBeLessThan(1);

  // Peak 1 sits at 400 Hz by default; cutting it hard audibly drops a 440 Hz tone.
  await panel.getByRole("slider", { name: "Band gain", exact: true }).fill("-18");
  await expect.poll(() => masterRms(page)).toBeLessThan(flatRms * 0.5);

  const bypass = panel.getByRole("button", { name: "Bypass", exact: true });
  await expect(bypass).toHaveAttribute("aria-pressed", "false");
  await bypass.click();
  await expect(bypass).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(flatRms * 0.8);

  // Autosave persistence: reload keeps band gain + bypass.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  await footer.getByRole("button", { name: "EQ", exact: true }).click();
  const reopened = page.getByRole("dialog", { name: "Master EQ" });
  await expect(reopened.getByRole("button", { name: "Bypass", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(reopened.getByRole("slider", { name: "Band 2 Peak 1 point" }))
    .toHaveAttribute("aria-valuetext", /-18 dB/);
  // Outside click closes without touching the footer layout.
  await page.mouse.click(60, 60);
  await expect(reopened).toBeHidden();
});
