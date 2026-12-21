import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("header activity dot/meter, Alt-drag fine knob, wire hover caption", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "activity.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "activity.wav", exact: true });
  await expect(card).toBeVisible();

  // Dot is present and idle before play; meter is fixed-width in the header.
  const dot = card.locator(".card-activity-dot");
  await expect(dot).toHaveAttribute("data-active", "false");
  await expect(card.locator(".card-activity-meter")).toBeVisible();

  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect(dot).toHaveAttribute("data-active", "true");
  await expect.poll(async () => {
    const width = await card.locator(".card-activity-fill").evaluate(
      (el: HTMLElement) => parseFloat(el.style.width || "0"));
    return width;
  }, { timeout: 10_000 }).toBeGreaterThan(2);

  // Alt-drag is fine control: 30px up moves Level about a dB, not ten.
  const level = card.getByLabel("Level", { exact: true });
  const before = Number(await level.inputValue());
  const box = (await level.boundingBox())!;
  await page.keyboard.down("Alt");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 30, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  const after = Number(await level.inputValue());
  expect(after).toBeGreaterThan(before);
  expect(after - before).toBeLessThanOrEqual(2.5);

  // Double-click reset was already there; it still works after fine drag.
  await level.dblclick();
  await expect.poll(async () => Number(await level.inputValue())).toBe(-6);

  // A plain Alt-click (no travel) still bookmarks a bookmarkable knob.
  const pan = card.getByLabel("Pan", { exact: true });
  await pan.click({ modifiers: ["Alt"] });
  await expect(card.getByRole("button", { name: "Recall Pan bookmark 1" })).toBeVisible();

  // Wire the card into a Filter, then hovering the wire shows its caption.
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await page.getByRole("button", { name: "Fit View" }).click();
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: "Filter 1", exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");
  const wire = page.locator(".react-flow__edge.audio-wire").first();
  await expect(wire).toBeAttached();
  const point = await wire.locator(".react-flow__edge-path").evaluate((path: SVGPathElement) => {
    const matrix = path.getScreenCTM()!;
    for (const t of [0.35, 0.5, 0.65, 0.2, 0.8]) {
      const p = path.getPointAtLength(path.getTotalLength() * t);
      const x = p.x * matrix.a + matrix.e;
      const y = p.y * matrix.d + matrix.f;
      const top = document.elementFromPoint(x, y);
      if (top?.closest(".react-flow__edge")) return { x, y };
    }
    const p = path.getPointAtLength(path.getTotalLength() / 2);
    return { x: p.x * matrix.a + matrix.e, y: p.y * matrix.d + matrix.f };
  });
  await page.mouse.move(point.x, point.y);
  const caption = page.locator(".wire-caption");
  await expect(caption).toBeVisible();
  await expect(caption).toContainText("activity.wav → Filter 1");
  await page.screenshot({ path: "../../your_files/soundthing-small-ui.png" });
});
