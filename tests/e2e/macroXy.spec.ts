import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

const hz = (text: string | null) => Number(text?.replace(/,/g, "").match(/[0-9.]+/)?.[0]);

test("macro XY pad drives assigned knobs on both axes without jumping on assign", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  await expect(filter).toBeVisible();
  const cutoff = filter.getByRole("slider", { name: "Cutoff", exact: true });
  const resonance = filter.getByRole("slider", { name: "Resonance", exact: true });
  await cutoff.fill("2"); // log-Hz slider: ~100 Hz, mid-travel
  const cutoffBefore = await cutoff.getAttribute("aria-valuetext");
  expect(hz(cutoffBefore)).toBeGreaterThan(100);

  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("XYControl");
  await page.locator(".morph-card").getByLabel("XY mode").getByRole("button", { name: "Macro" }).click();
  const macro = page.getByRole("article", { name: "XY Control 1", exact: true });
  await expect(macro).toBeVisible();
  await expect(macro.getByLabel("Macro XY pad")).toBeVisible();

  // Assign Cutoff to X: seeding the range must not move the knob.
  await macro.getByRole("button", { name: "+ X target", exact: true }).click();
  await macro.getByLabel("X target 1 card").selectOption({ label: "Filter 1" });
  await macro.getByLabel("X target 1 knob").selectOption({ label: "Cutoff" });
  await expect(cutoff).toHaveAttribute("aria-valuetext", cutoffBefore!);

  // X sweeps the cutoff up and down from where it was assigned.
  const macroX = macro.getByRole("slider", { name: "Macro X", exact: true });
  const macroY = macro.getByRole("slider", { name: "Macro Y", exact: true });
  await macroX.press("End");
  await expect.poll(async () => hz(await cutoff.getAttribute("aria-valuetext")))
    .toBeGreaterThan(hz(cutoffBefore));
  await macroX.press("Home");
  await expect.poll(async () => hz(await cutoff.getAttribute("aria-valuetext")))
    .toBeLessThan(hz(cutoffBefore));

  // Assign Resonance to Y; invert is highlighted and flips the sweep.
  await macro.getByRole("button", { name: "+ Y target", exact: true }).click();
  await macro.getByLabel("Y target 1 card").selectOption({ label: "Filter 1" });
  await macro.getByLabel("Y target 1 knob").selectOption({ label: "Resonance" });
  const resonanceBefore = await resonance.getAttribute("aria-valuetext");
  await macroY.press("End");
  await expect.poll(() => resonance.getAttribute("aria-valuetext")).not.toBe(resonanceBefore);
  const invert = macro.getByRole("button", { name: "Invert Y target 1", exact: true });
  await invert.click();
  await expect(invert).toHaveAttribute("aria-pressed", "true");

  await macro.screenshot({ path: "../../your_files/soundthing-macro-xy.png" });

  // Assignments survive a reload (autosave).
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const restored = page.getByRole("article", { name: "XY Control 1", exact: true });
  await expect(restored).toBeVisible();
  await expect(restored.getByLabel("X target 1 knob")).toHaveValue("cutoff");
  await expect(restored.getByLabel("Y target 1 knob")).toHaveValue("resonance");
});
