import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// Smart griding: effect knobs balance into rows past five instead of one
// long row with an orphan (6 = 3+3, 7 = 4+3, 8 = 4+4).
test("effect knobs balance into rows by count", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto("/");
  await readyCanvas(page);

  const cases = [
    { type: "Resonator", selector: ".resonator-card", knobs: 5, rows: [5] },
    { type: "Tape", selector: ".tape-card", knobs: 6, rows: [3, 3] },
    { type: "Synth", selector: ".synth-card", knobs: 7, rows: [4, 3] },
    { type: "Granulator", selector: ".granulator-card", knobs: 8, rows: [4, 4] },
  ];
  for (const { type } of cases) {
    await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption(type);
  }

  for (const { selector, knobs, rows } of cases) {
    const grid = page.locator(`${selector} .effect-knobs`);
    await expect(grid).toBeVisible();
    const layout = await grid.evaluate((el) => {
      const tops = [...el.children].map((child) => Math.round((child as HTMLElement).offsetTop));
      const rowCounts = [...new Set(tops)].map((top) => tops.filter((value) => value === top).length);
      return {
        knobs: el.children.length,
        columns: getComputedStyle(el).gridTemplateColumns.split(" ").length,
        rows: rowCounts,
      };
    });
    expect(layout).toEqual({ knobs, columns: rows[0], rows });
  }
});
