import { expect, test } from "@playwright/test";

test("toolbar groups have no visible Project/Add/View/Transport labels", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("/");
  await expect(page.locator(".toolbar-group-label")).toHaveCount(0);
  // Groups keep their accessible names; controls stay self-explanatory.
  for (const name of ["Project", "Add", "View", "Transport"]) {
    await expect(page.getByRole("group", { name, exact: true }).first()).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "New", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sound", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Arrange", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play all" })).toBeVisible();
  // Top groups do not overlap each other.
  const boxes = await page.locator(".toolbar > .toolbar-group").evaluateAll((els) =>
    els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, right: r.right }; }));
  expect(boxes).toHaveLength(3);
  expect(boxes[0].right).toBeLessThanOrEqual(boxes[1].x + 1);
  expect(boxes[1].right).toBeLessThanOrEqual(boxes[2].x + 1);
  if (process.env.SOUNDTING_SCREENSHOT) {
    await page.screenshot({ path: process.env.SOUNDTING_SCREENSHOT });
  }
});
