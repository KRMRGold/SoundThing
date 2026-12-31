import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

test("XY morph blends captured states and seeded mutation returns to original", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  // Demo project is loaded; add a filter whose cutoff we morph.
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  await expect(filter).toBeVisible();
  const cutoff = filter.getByRole("slider", { name: "Cutoff", exact: true });
  await cutoff.press("Home");
  await expect(cutoff).toHaveAttribute("aria-valuetext", "20 Hz");

  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("XYControl");
  const morph = page.getByRole("article", { name: "XY Control 1", exact: true });
  await expect(morph).toBeVisible();
  await expect(morph.getByLabel("Morph XY pad")).toBeVisible();

  // Capture A closed, then open the filter and capture B.
  await morph.getByRole("button", { name: "Capture A", exact: true }).click();
  await expect(page.getByText(/Captured morph A/)).toBeVisible();
  await cutoff.press("End");
  await expect(cutoff).toHaveAttribute("aria-valuetext", "20,000 Hz");
  await morph.getByRole("button", { name: "Capture B", exact: true }).click();
  await expect(page.getByText(/Captured morph B/)).toBeVisible();

  // XY to the A corner recalls the closed filter; B corner reopens it.
  const morphX = morph.getByRole("slider", { name: "Morph X", exact: true });
  const morphY = morph.getByRole("slider", { name: "Morph Y", exact: true });
  await morphY.press("Home");
  await morphX.press("Home");
  await expect(cutoff).toHaveAttribute("aria-valuetext", "20 Hz");
  await morphX.press("End");
  await expect(cutoff).toHaveAttribute("aria-valuetext", "20,000 Hz");
  // Midpoint blends in log space: near the geometric mean, not 10 kHz.
  await morphX.fill("50");
  const midText = await cutoff.getAttribute("aria-valuetext");
  const midHz = Number(midText?.replace(/,/g, "").match(/[0-9.]+/)?.[0]);
  expect(midHz).toBeGreaterThan(100);
  expect(midHz).toBeLessThan(2_000);

  // Seeded mutation: steps change deterministically, Return restores.
  // A fresh Sequencer beside the Morph card (the demo one is culled
  // offscreen), with a filter row painted on the beats.
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card").last();
  await expect(sequencer).toBeVisible();
  const rowValue = await sequencer.getByLabel("Add row", { exact: true })
    .locator("option", { hasText: "Filter 1" }).getAttribute("value");
  await sequencer.getByLabel("Add row", { exact: true }).selectOption(rowValue!);
  for (const step of [1, 5, 9, 13]) {
    const stepButton = sequencer.getByRole("button", { name: `Filter 1 step ${step}`, exact: true });
    // Under parallel load a click can land while the card is still
    // settling and miss the toggle; paint until it sticks.
    await expect.poll(async () => {
      if ((await stepButton.getAttribute("aria-pressed")) !== "true") await stepButton.click();
      return stepButton.getAttribute("aria-pressed");
    }, { timeout: 10_000 }).toBe("true");
  }
  // Recapture A so the mutation original includes this Sequencer.
  await cutoff.press("Home");
  await morph.getByRole("button", { name: "● A", exact: true }).press("Enter");
  await expect(page.getByText(/Captured morph A/).last()).toBeVisible();
  const stepsSignature = () => sequencer.locator(".step-button")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-pressed")).join(""));
  const before = await stepsSignature();
  expect(before.length).toBeGreaterThan(0);
  await morph.getByRole("slider", { name: "Mutation amount", exact: true }).press("End");
  await morph.getByLabel("Mutation seed", { exact: true }).fill("42");
  await morph.getByRole("button", { name: "Mutate", exact: true }).press("Enter");
  await expect(morph.getByLabel("Mutation generation")).toHaveText("Generation 1 · seed 42");
  await expect.poll(stepsSignature).not.toBe(before);
  await expect(page.getByText(/Mutated — generation/)).toBeHidden({ timeout: 8_000 });
  await morph.screenshot({ path: "../../your_files/soundthing-morph-card.png" });

  await morph.getByRole("button", { name: "Return original", exact: true }).press("Enter");
  await expect(morph.getByLabel("Mutation generation")).toHaveText("Not mutated");
  await expect.poll(stepsSignature).toBe(before);
  // Original was capture A: the filter is closed again.
  await expect(cutoff).toHaveAttribute("aria-valuetext", "20 Hz");

  // One undo step for the return, redo reapplies it.
  await page.keyboard.press("Control+z");
  await expect(morph.getByLabel("Mutation generation")).toHaveText("Generation 1 · seed 42");
});
