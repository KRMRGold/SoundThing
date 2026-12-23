import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("Chain event-out, copy/paste/insert, lane controls, Synth roll row", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, [
    { name: "clock.wav", mimeType: "audio/wav",
      buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 1 }] })) },
    { name: "target.wav", mimeType: "audio/wav",
      buffer: Buffer.from(makeToneWav({ segments: [{ freq: 880, seconds: 1 }] })) },
  ]);
  const target = page.getByRole("article", { name: "target.wav", exact: true });
  await target.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");

  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const chain = page.locator(".pattern-card");
  await chain.getByLabel("Add column").selectOption({ label: "Sound · clock.wav" });
  await page.getByRole("button", { name: "Fit View" }).click();

  // Chain event-out: wrap toggles the target each lane cycle.
  await chain.getByLabel("Event output for Chain 1").click();
  const menu = page.getByRole("menu", { name: "Connect", exact: true });
  await menu.getByLabel("Search connections").fill("toggle on Chain wrap lane 1");
  await menu.getByRole("menuitemcheckbox",
    { name: "target.wav · toggle on Chain wrap lane 1", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".event-wire")).toHaveCount(1);
  await chain.getByRole("button", { name: "Play", exact: true }).click();
  await expect(target.getByRole("button", { name: "Stop", exact: true }))
    .toBeVisible({ timeout: 4_000 });
  await chain.getByRole("button", { name: "Stop", exact: true }).click();
  const targetStop = target.getByRole("button", { name: "Stop", exact: true });
  if (await targetStop.isEnabled()) await targetStop.click();

  // Copy/paste steps, insert at selection, lane divider/chance.
  await chain.locator(".pattern-cell-name").first().click();
  await chain.getByRole("button", { name: "Copy selected steps" }).click();
  await chain.getByRole("button", { name: "Paste after selected step" }).click();
  await expect(chain.locator(".pattern-cell-name")).toHaveCount(2);
  await chain.getByLabel("Insert step at selection").selectOption("__pause");
  await expect(chain.locator(".pattern-cell-name")).toHaveCount(3);
  await expect(chain.locator(".pattern-cell-name").first()).toHaveText("Pause");
  await chain.getByLabel("Divider for lane 1").selectOption("2");
  await expect(chain.getByLabel("Divider for lane 1")).toHaveValue("2");
  await chain.getByLabel("Chance for lane 1").fill("50");
  await chain.getByLabel("Chance for lane 1").blur();
  await expect(chain.getByLabel("Chance for lane 1")).toHaveValue("50");
  // Step editor shows Note/Velocity for a sound step.
  await chain.locator(".pattern-cell-name").nth(1).click();
  await expect(chain.getByRole("slider", { name: "Step Note" })).toBeVisible();
  await expect(chain.getByRole("slider", { name: "Step Velocity" })).toBeVisible();

  // Synth is a Sequencer note row with a Roll, not an effect row.
  await page.getByLabel("Add effects or modulation").selectOption("Synth");
  await expect(page.locator(".synth-card")).toBeVisible();
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Synth · Synth 1" });
  await page.getByRole("button", { name: "Fit View" }).click();
  await sequencer.getByRole("button", { name: "Piano roll for Synth 1" }).click();
  const roll = sequencer.locator(".piano-roll");
  await expect(roll).toBeVisible();
  const note = roll.getByRole("button", { name: "Synth 1 roll step 3 B3", exact: true });
  await note.click();
  await expect(note).toHaveAttribute("aria-pressed", "true");
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 5_000 }).toBeGreaterThan(0.005);
  await page.screenshot({ path: "../../your_files/soundthing-chain-events-synth-roll.png" });
  await sequencer.getByRole("button", { name: "Stop", exact: true }).click();
});
