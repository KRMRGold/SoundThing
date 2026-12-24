import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

test("easy merges: one entry each, modes switch and highlight", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/"); await readyCanvas(page);
  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  await expect(add.locator("option")).not.toContainText(["Degrade", "Note Echo", "Macro XY", "Limiter", "Ducker", "EQ"]);

  await page.getByRole("button", { name: "Modulator", exact: true }).click();
  const modulator = page.getByRole("article", { name: "LFO 1", exact: true });
  await modulator.getByLabel("Modulator mode").getByRole("button", { name: "Automation" }).click();
  await expect(page.getByRole("article", { name: "Automation 1", exact: true })
    .getByRole("button", { name: "Automation", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("article", { name: "Automation 1", exact: true })
    .getByLabel("Modulator mode").getByRole("button", { name: "Envelope" }).click();
  await expect(page.getByRole("article", { name: "Envelope follower 1", exact: true })).toBeVisible();

  await add.selectOption("NotePlayer");
  await page.locator(".noteFx-card").getByLabel("Note FX mode").getByRole("button", { name: "Echo" }).click();
  await expect(page.locator(".noteEcho-card")).toBeVisible();

  await add.selectOption("PitchShift");
  await page.locator(".utilityFx-card").getByLabel("Shift mode").getByRole("button", { name: "Frequency" }).click();
  await expect(page.locator(".freqShift-card")).toBeVisible();

  await add.selectOption("XYControl");
  await page.locator(".morph-card").getByLabel("XY mode").getByRole("button", { name: "Macro" }).click();
  await expect(page.getByLabel("Macro XY pad")).toBeVisible();
  await page.locator(".macro-card").getByLabel("XY mode").getByRole("button", { name: "Morph" }).click();
  await expect(page.getByLabel("Morph XY pad")).toBeVisible();

  await add.selectOption("Drive");
  await page.locator(".distortion-card").getByLabel("Drive mode").getByRole("button", { name: "Crush" }).click();
  await expect(page.locator(".bitcrush-card")).toBeVisible();

  await add.selectOption("Filter");
  await page.locator(".filter-card").getByLabel("Filter mode").getByRole("button", { name: "EQ" }).click();
  await expect(page.locator(".eq-card")).toBeVisible();

  await add.selectOption("Compressor");
  await page.locator(".compressor-card").getByLabel("Compressor mode").getByRole("button", { name: "Limit" }).click();
  await expect(page.locator(".limiter-card")).toBeVisible();

  await add.selectOption("Gate");
  await page.locator(".utilityFx-card").getByLabel("Gate mode").getByRole("button", { name: "Duck" }).click();
  await expect(page.locator(".ducker-card")).toBeVisible();

  await page.getByRole("button", { name: /fit view/i }).click();
  await page.screenshot({ path: "../../your_files/soundthing-easy-merges.png" });
  await page.waitForTimeout(900); await page.reload(); await readyCanvas(page);
  await expect(page.locator(".ducker-card")).toBeVisible();
  await expect(page.locator(".limiter-card")).toBeVisible();
});
