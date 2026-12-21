import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

test("categorized Add menu, synth root header, selected synth plays keys, octave raises pitch", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  const add = page.getByLabel("Add effects or modulation");
  await expect(add.locator("optgroup")).toHaveCount(4);
  await expect(add.locator("optgroup").first()).toHaveAttribute("label", "Tone");
  await add.selectOption("Synth");
  const synth = page.locator(".synth-card");
  await expect(synth).toBeVisible();
  await expect(synth.getByLabel("Root note", { exact: true })).toHaveText("A3");
  await expect(synth.getByRole("button", { name: "Arm", exact: true })).toBeVisible();

  // Double-click root chip to choose a note directly. The picker overlays
  // the note readout at exactly the same size, so nothing around it moves.
  const rootChip = synth.locator(".root-chip").first();
  const octaveChip = synth.locator(".root-chip").nth(1);
  const layoutBefore = {
    chip: await rootChip.boundingBox(),
    octave: await octaveChip.boundingBox(),
    card: await synth.boundingBox(),
  };
  await synth.getByLabel("Root note", { exact: true }).dblclick();
  await expect(synth.getByLabel("Choose root note")).toBeVisible();
  expect(await rootChip.boundingBox()).toEqual(layoutBefore.chip);
  expect(await octaveChip.boundingBox()).toEqual(layoutBefore.octave);
  expect(await synth.boundingBox()).toEqual(layoutBefore.card);
  expect(await synth.getByLabel("Choose root note").boundingBox())
    .toEqual(await synth.getByLabel("Root note", { exact: true }).boundingBox());
  await synth.screenshot({ path: "../../your_files/soundthing-root-picker-overlay.png" });
  await synth.getByLabel("Choose root note").selectOption("60");
  await expect(synth.getByLabel("Root note", { exact: true })).toHaveText("C4");

  // Selected (not armed) synth plays computer keys: K = B4.
  await synth.click({ position: { x: 30, y: 12 } });
  await page.keyboard.down("k");
  await expect(synth.getByLabel("Synth notes")).toHaveText("B4");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.005);
  await page.keyboard.up("k");

  // Octave + raises pitch: same key now sounds B5.
  await synth.getByRole("button", { name: "Octave up", exact: true }).click();
  await expect(synth).toContainText("Transpose +12");
  await page.keyboard.down("k");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.dominantFrequency()))
    .toBeGreaterThan(900);
  await page.keyboard.up("k");
  await page.screenshot({ path: "../../your_files/soundthing-add-synth-header.png" });

  // Resonator shares the header.
  await add.selectOption("Resonator");
  const resonator = page.locator(".resonator-card");
  await expect(resonator.getByLabel("Root note", { exact: true })).toHaveText("A3");
  await resonator.getByRole("button", { name: "Transpose up semitone" }).click();
  await expect(resonator).toContainText("Transpose +1");
});
