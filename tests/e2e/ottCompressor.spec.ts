import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const masterRms = (page: Page) => page.evaluate(() => window.__soundthingTest!.rms());

async function chooseOutput(card: Locator, label: string) {
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: label, exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");
}

test("compressor OTT mode boosts quiet signal, switches back, persists", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/"); await readyCanvas(page);
  await dropAudio(page, { name: "ott-tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 4 }] })) });
  const source = page.getByRole("article", { name: "ott-tone.wav", exact: true });
  await expect(source).toBeVisible();
  await source.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  // Quiet source: OTT's upward half should lift it well above dry.
  await source.getByRole("slider", { name: "Level", exact: true }).fill("-30");

  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  await add.selectOption("Compressor");
  const comp = page.getByRole("article", { name: "Compressor 1", exact: true });
  await expect(comp.getByRole("slider", { name: "Threshold", exact: true })).toBeVisible();
  await comp.getByRole("button", { name: "OTT", exact: true }).click();
  await expect(comp.getByRole("button", { name: "OTT", exact: true })).toHaveAttribute("aria-pressed", "true");
  const depth = comp.getByRole("slider", { name: "Depth", exact: true });
  await expect(depth).toBeVisible();
  await expect(comp.getByRole("slider", { name: "Time", exact: true })).toBeVisible();
  await expect(comp.getByRole("slider", { name: "Threshold", exact: true })).toHaveCount(0);

  await chooseOutput(source, "Compressor 1");
  await page.getByRole("button", { name: "Fit View" }).click();
  await source.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await depth.fill("0");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.001);
  await page.waitForTimeout(800);
  const dry = await masterRms(page);
  await depth.fill("100");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(dry * 1.35);
  await page.screenshot({ path: "../../your_files/soundthing-ott-compressor.png" });

  await page.waitForTimeout(900); await page.reload(); await readyCanvas(page);
  const restored = page.getByRole("article", { name: "Compressor 1", exact: true });
  await expect(restored.getByRole("button", { name: "OTT", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(restored.getByRole("slider", { name: "Depth", exact: true })).toHaveValue("100");
  await restored.getByRole("button", { name: "Standard", exact: true }).click();
  await expect(restored.getByRole("slider", { name: "Threshold", exact: true })).toBeVisible();
});
