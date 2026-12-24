import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

const hz = (text: string | null) => Number(text?.replace(/,/g, "").match(/[0-9.]+/)?.[0]);

test("one macro knob drives multiple assigned knobs, renames, and persists", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  await expect(filter).toBeVisible();
  const cutoff = filter.getByRole("slider", { name: "Cutoff", exact: true });
  const resonance = filter.getByRole("slider", { name: "Resonance", exact: true });
  await cutoff.fill("2"); // log-Hz slider: mid-travel
  const cutoffBefore = await cutoff.getAttribute("aria-valuetext");
  const resonanceBefore = await resonance.getAttribute("aria-valuetext");

  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("XYControl");
  await page.locator(".morph-card").getByLabel("XY mode").getByRole("button", { name: "Macro" }).click();
  const macro = page.getByRole("article", { name: "XY Control 1", exact: true });
  await expect(macro).toBeVisible();
  const knob = macro.getByRole("slider", { name: "Macro 1", exact: true });
  await expect(knob).toBeVisible();
  await expect(macro.getByRole("slider", { name: "Macro 4", exact: true })).toBeVisible();

  // Hook Macro 1 up to two knobs; assigning must not move either.
  await macro.getByRole("button", { name: "+ Macro 1 target", exact: true }).click();
  await macro.getByLabel("Macro 1 target 1 card").selectOption({ label: "Filter 1" });
  await macro.getByLabel("Macro 1 target 1 knob").selectOption({ label: "Cutoff" });
  await macro.getByRole("button", { name: "+ Macro 1 target", exact: true }).click();
  await macro.getByLabel("Macro 1 target 2 card").selectOption({ label: "Filter 1" });
  await macro.getByLabel("Macro 1 target 2 knob").selectOption({ label: "Resonance" });
  await expect(cutoff).toHaveAttribute("aria-valuetext", cutoffBefore!);
  await expect(resonance).toHaveAttribute("aria-valuetext", resonanceBefore!);
  await expect(macro.getByRole("button", { name: "Edit Macro 1 targets" }))
    .toHaveText("2 targets");

  // Turning the one macro knob sweeps both targets together.
  await knob.focus();
  await knob.press("End");
  await expect.poll(async () => hz(await cutoff.getAttribute("aria-valuetext")))
    .toBeGreaterThan(hz(cutoffBefore));
  await expect.poll(() => resonance.getAttribute("aria-valuetext")).not.toBe(resonanceBefore);
  const resonanceHigh = await resonance.getAttribute("aria-valuetext");
  await knob.press("Home");
  await expect.poll(async () => hz(await cutoff.getAttribute("aria-valuetext")))
    .toBeLessThan(hz(cutoffBefore));
  await expect.poll(() => resonance.getAttribute("aria-valuetext")).not.toBe(resonanceHigh);

  // Rename the knob; the target list follows the new name.
  const name = macro.getByLabel("Macro knob 1 name");
  await name.fill("Sweep");
  await name.press("Enter");
  await expect(macro.getByRole("slider", { name: "Sweep", exact: true })).toBeVisible();
  await expect(macro.getByLabel("Sweep target 1 knob")).toHaveValue("cutoff");

  await macro.screenshot({ path: "../../your_files/soundthing-macro-knobs.png" });

  // Knob, name, and assignments survive a reload (autosave).
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const restored = page.getByRole("article", { name: "XY Control 1", exact: true });
  await expect(restored).toBeVisible();
  await expect(restored.getByRole("slider", { name: "Sweep", exact: true })).toBeVisible();
  await expect(restored.getByLabel("Sweep target 1 knob")).toHaveValue("cutoff");
  await expect(restored.getByLabel("Sweep target 2 knob")).toHaveValue("resonance");
});
