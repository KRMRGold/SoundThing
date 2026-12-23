import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

test("toasts stack capped at 3 with Undo, minimap drag pans, empty hint shows", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await expect(page.getByRole("article", { name: "Demo bass.wav" })).toBeVisible();

  // 7: dragging inside the minimap pans the canvas live.
  const viewport = () => page.locator(".react-flow__viewport").evaluate((element) => {
    const transform = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return { x: transform.m41, y: transform.m42, zoom: transform.a };
  });
  const map = page.locator(".react-flow__minimap svg");
  const box = (await map.boundingBox())!;
  const before = await viewport();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 36, box.y + box.height / 2 + 20, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await viewport()).x).not.toEqual(before.x);
  expect((await viewport()).zoom).toEqual(before.zoom);
  await page.getByRole("button", { name: /fit view/i }).click();

  // 6: repeated undoable actions stack toasts, capped at 3, with Undo.
  const filter = page.getByRole("article", { name: "Filter 1" });
  const dice = filter.getByRole("button", { name: "Randomize", exact: true });
  for (let i = 0; i < 5 && !(await dice.isVisible().catch(() => false)); i++) {
    await page.getByRole("button", { name: "Zoom In" }).click();
    await page.waitForTimeout(250);
  }
  await dice.scrollIntoViewIfNeeded();
  for (let i = 0; i < 4; i++) await dice.click();
  const toasts = page.locator(".status-toasts .status-toast");
  await expect(toasts).toHaveCount(3);
  await expect(toasts.last()).toContainText("Randomized Filter 1");
  const undo = toasts.last().getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-small-ui-batch.png" });
  await undo.click();
  await expect(toasts).toHaveCount(2);

  // 5: clearing everything shows the empty-canvas hint.
  await page.getByRole("button", { name: "Clear demo", exact: true }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
  await expect(page.locator(".empty-state")).toContainText("Make a sound thing.");
  await expect(page.locator(".empty-state")).toContainText("Drop audio here");
});
