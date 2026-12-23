import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("audit: duplicate row/step, Pause editor shows only Beats", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
  await dropAudio(page, { name: "audit.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });

  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Sound · audit.wav" });
  await expect(sequencer.locator(".sequencer-row")).toHaveCount(1);
  await sequencer.getByRole("button", { name: "Duplicate audit.wav row" }).click();
  await expect(sequencer.locator(".sequencer-row")).toHaveCount(2);

  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const chain = page.locator(".pattern-card");
  await chain.getByLabel("Add column").selectOption({ label: "Sound · audit.wav" });
  await chain.getByRole("button", { name: "Add pause to column 1" }).click();
  await expect(chain.locator(".pattern-cell-name")).toHaveCount(2);
  // Pause selected: dead step knobs are gone, Beats stays.
  await chain.locator(".pattern-cell-name").nth(1).click();
  await expect(chain.getByLabel("Selected step controls")).toContainText("Pause");
  await expect(chain.getByRole("slider", { name: "Step Beats" })).toBeVisible();
  await expect(chain.getByRole("slider", { name: "Step Chance" })).toHaveCount(0);
  // Duplicate the sound step.
  await chain.locator(".pattern-cell-name").first().click();
  await expect(chain.getByRole("slider", { name: "Step Chance" })).toBeVisible();
  await chain.getByRole("button", { name: "Duplicate selected step" }).click();
  await expect(chain.locator(".pattern-cell-name")).toHaveCount(3);

  await page.getByRole("button", { name: /fit view/i }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "../../your_files/soundthing-sequencer-chain-audit.png" });
});
