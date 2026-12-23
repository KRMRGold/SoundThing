import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test.setTimeout(60_000);

test("demo Pattern Play actually sounds (buffers retained)", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  // Demo fit lands on the overview knife-edge: zoom to the full card
  // first when the overview tile is showing.
  const zoom = page.getByRole("button", { name: "Zoom to Chain 1" });
  // Firefox lands in overview tiles a beat later than Chromium; wait
  // for either the tile's Zoom button or the full card's Play.
  await expect.poll(async () =>
    (await zoom.isVisible().catch(() => false)) ||
    (await page.getByRole("article", { name: "Chain 1" })
      .getByRole("button", { name: "Play", exact: true }).isVisible().catch(() => false)),
  ).toBe(true);
  if (await zoom.isVisible().catch(() => false)) await zoom.click();
  const pattern = page.getByRole("article", { name: "Chain 1" });
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 8000, intervals: [100, 200] }).toBeGreaterThan(0.005);
  await expect(page.getByText(/not loaded/)).toHaveCount(0);
});

test("wheel zooms hovering a card, WASD pans, Arrange groups by named color", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "one.wav", mimeType: "audio/wav",
    buffer: makeToneWav({ segments: [{ freq: 440, seconds: 2 }] }) });
  await dropAudio(page, { name: "two.wav", mimeType: "audio/wav",
    buffer: makeToneWav({ segments: [{ freq: 330, seconds: 2 }] }) });
  const one = page.getByRole("article", { name: "one.wav" });
  const two = page.getByRole("article", { name: "two.wav" });
  await expect(one).toBeVisible();
  await expect(two).toBeVisible();

  const transform = () => page.locator(".react-flow__viewport").evaluate(
    (el) => (el as HTMLElement).style.transform);
  const before = await transform();
  const box = (await one.boundingBox())!;
  // Hover the card heading: the waveform keeps its own wheel zoom, so
  // canvas wheel-zoom applies to the rest of the card.
  await page.mouse.move(box.x + box.width / 2, box.y + 14);
  await page.mouse.wheel(0, -600);
  await expect.poll(transform).not.toBe(before);

  // Deselect (pane click), then WASD pans.
  await page.mouse.click(30, 700);
  const pannedFrom = await transform();
  await page.keyboard.press("d");
  await expect.poll(transform).not.toBe(pannedFrom);

  await page.getByRole("button", { name: "Fit View" }).click();
  await page.waitForTimeout(400);
  // Name the blue group on card one, color card two pink, Arrange.
  await one.getByRole("button", { name: "Card color", exact: true }).click();
  await page.getByRole("button", { name: "Card color blue", exact: true }).click();
  await one.getByRole("button", { name: "Card color", exact: true }).click();
  const groupName = page.getByRole("textbox", { name: "Group name for blue" });
  await groupName.fill("Drums");
  await groupName.press("Enter");
  await page.keyboard.press("Escape");
  await two.getByRole("button", { name: "Card color", exact: true }).click();
  await page.getByRole("button", { name: "Card color pink", exact: true }).click();

  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await expect(page.getByText(/Arranged: Drums/)).toBeVisible();
  const oneBox = (await one.boundingBox())!;
  const twoBox = (await two.boundingBox())!;
  expect(Math.abs(oneBox.y - twoBox.y)).toBeGreaterThan(100);
  await page.screenshot({ path: "../../your_files/soundthing-arrange-groups.png" });

  // Group name persists across reload (autosave).
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const oneAgain = page.getByRole("article", { name: "one.wav" });
  await oneAgain.getByRole("button", { name: "Card color", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Group name for blue" })).toHaveValue("Drums");
});

test("Settings: grouped Project/Audio/System/Appearance cards, theme at bottom, Save first, theme editor closed", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Settings" });
  const buttons = panel.locator(".project-actions button");
  await expect(buttons.nth(0)).toHaveText("New");
  await expect(buttons.nth(1)).toHaveText("Save");
  await expect(buttons.nth(2)).toHaveText("Save As");
  const themeDetails = panel.locator(".theme-editor details");
  await expect(themeDetails).not.toHaveAttribute("open", "");
  // Grouped cards in order; Project first.
  const groups = panel.locator(".settings-group");
  await expect(groups).toHaveCount(4);
  for (const [index, label] of ["Project", "Audio", "System", "Appearance"].entries())
    await expect(groups.nth(index)).toHaveAttribute("aria-label", label);
  // Storage merged into System (protect + clean together, not split).
  const system = panel.getByRole("region", { name: "System" });
  await expect(system.getByRole("button", { name: /Protect local storage|Storage protected/ })).toBeVisible();
  await expect(system.getByRole("button", { name: "Clean unused audio", exact: true })).toBeVisible();
  await expect(panel.getByRole("region", { name: "Project" })
    .getByRole("button", { name: /Protect local storage/ })).toHaveCount(0);
  // Background is a segmented control in Appearance.
  const appearance = panel.getByRole("region", { name: "Appearance" });
  await appearance.locator('.settings-segmented [data-background="poles"]').click();
  await expect(appearance.locator('.settings-segmented [data-background="poles"]'))
    .toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".canvas-wrap .canvas-pole").first()).toBeAttached();
  await appearance.locator('.settings-segmented [data-background="dots"]').click();
  await panel.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(appearance).toBeInViewport();
  await page.screenshot({ path: "../../your_files/soundthing-settings-theme-bottom.png" });
});
