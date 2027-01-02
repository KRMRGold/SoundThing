import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// The demo is the first thing a new user sees, in overview tiles at fit
// zoom and as full cards zoomed in; its cards must not overlap in
// either view (the Shuffler once sat on top of the drum rack because
// the rack is far taller than the 480px row gap it was tucked under).
test("demo cards do not overlap in overview or full-card view", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await expect(page.getByRole("article", { name: "Demo drums.wav" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Slicer 1" })).toBeVisible();

  const overlaps = () => page.locator(".react-flow__node").evaluateAll((nodes) => {
    const boxes = nodes.map((node) => {
      const el = node as HTMLElement;
      // Firefox omits the y component when it is 0: translate(600px).
      const match = el.style.transform.match(/translate\(([-\d.]+)px(?:,\s*([-\d.]+)px)?\)/);
      return {
        id: el.getAttribute("data-id") ?? "?",
        x: Number(match?.[1] ?? 0), y: Number(match?.[2] ?? 0),
        width: el.clientWidth, height: el.clientHeight,
      };
    });
    const found: string[] = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (overlapX > 1 && overlapY > 1)
        found.push(`${a.id} (${a.x},${a.y} ${a.width}x${a.height}) x ${b.id} (${b.x},${b.y} ${b.width}x${b.height})`);
    }
    return found;
  });

  // Fit view: overview tiles share the full cards' geometry.
  expect(await overlaps()).toEqual([]);
  // Zoom in past the overview band: full cards, same positions.
  for (let i = 0; i < 4 && await page.locator(".card-overview").count(); i++)
    await page.getByRole("button", { name: "Zoom In", exact: true }).click();
  await expect(page.locator(".card-overview")).toHaveCount(0);
  expect(await overlaps()).toEqual([]);
  // Wide cards (Alex, 0.309.0): sample 840px, Chain 780px, and the
  // Morph Y slider stays inside its card instead of running off it.
  const widths = await page.locator(".react-flow__node").evaluateAll((nodes) =>
    Object.fromEntries(nodes.map((node) => [node.getAttribute("data-id"), (node as HTMLElement).clientWidth])));
  expect(widths["demo-bass"]).toBe(840);
  expect(widths["demo-pattern"]).toBe(780);
  const morph = page.locator(".morph-card");
  const cardBox = await morph.boundingBox();
  const yBox = await morph.getByLabel("Morph Y").boundingBox();
  expect(cardBox && yBox && yBox.x >= cardBox.x && yBox.x + yBox.width <= cardBox.x + cardBox.width + 1).toBeTruthy();
});
