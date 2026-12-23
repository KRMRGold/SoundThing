import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

test("saturate and utility cards add, switch modes, persist", async ({ page }) => {
  await page.goto("/"); await readyCanvas(page);
  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  await add.selectOption("Drive");
  const drive = page.getByRole("article", { name: "Drive 1", exact: true });
  await drive.getByRole("button", { name: "Saturate", exact: true }).click();
  await expect(drive.getByRole("button", { name: "Saturate", exact: true })).toHaveAttribute("aria-pressed", "true");
  await drive.getByRole("button", { name: "Tube", exact: true }).click();
  await expect(drive.getByRole("button", { name: "Tube", exact: true })).toHaveAttribute("aria-pressed", "true");

  await add.selectOption("ModulationFx");
  const mod = page.getByRole("article", { name: "Modulation FX 1", exact: true });
  await mod.getByRole("button", { name: "Phaser", exact: true }).click();
  await expect(mod.getByRole("button", { name: "Phaser", exact: true })).toHaveAttribute("aria-pressed", "true");
  await add.selectOption("PitchShift");
  await expect(page.getByRole("article", { name: "Pitch shifter 1", exact: true })).toBeVisible();
  await add.selectOption("Transient");
  await expect(page.getByRole("article", { name: "Transient shaper 1", exact: true })).toBeVisible();
  await add.selectOption("Gate");
  const gate = page.getByRole("article", { name: "Gate 1", exact: true });
  await expect(gate).toBeVisible();
  await expect(gate.locator("[data-handleid='control-in']")).toHaveCount(1);
  await expect(gate.getByLabel("Gate sidechain")).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-utility-fx.png" });
  await page.waitForTimeout(900); await page.reload(); await readyCanvas(page);
  await expect(page.getByRole("article", { name: "Gate 1", exact: true })).toBeVisible();
  await expect(page.getByRole("article", { name: "Drive 1", exact: true })
    .getByRole("button", { name: "Saturate", exact: true })).toHaveAttribute("aria-pressed", "true");
});
