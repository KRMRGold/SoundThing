import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("demo project loads on first run, clears, and does not return", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await expect(page.getByRole("article", { name: "Demo bass.wav" })).toBeVisible();
  // The pluck lives inside the Dream Pluck device in the 0.220 demo.
  await expect(page.getByRole("article", { name: "Dream Pluck", exact: true })).toBeVisible();
  await expect(page.getByRole("article", { name: "Chain 1" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Sequencer 1" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Demo drums.wav" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Filter 1" })).toBeVisible();
  await expect(page.getByRole("article", { name: "LFO 1" })).toBeVisible();
  await expect(page.getByText(/Demo project — press ▶ Play or launch Intro in Scenes/)).toBeVisible();
  // Bottom transport Play sounds the whole demo (loops + Pattern + Sequencer).
  await page.getByRole("button", { name: "Play all", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 8000, intervals: [100, 200] }).toBeGreaterThan(0.005);
  await page.getByRole("button", { name: "Stop all", exact: true }).click();

  // Untouched demo is ephemeral: reload shows it again.
  await page.reload();
  await readyCanvas(page);
  await expect(page.getByRole("article", { name: "Demo bass.wav" })).toBeVisible();

  await page.getByRole("button", { name: "Clear demo" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
  // Clearing autosaves the empty canvas, so the demo stays gone.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
});

test("keyboard shortcuts overlay opens with ? and button, Esc closes", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Duplicate selected card(s) with settings");
  await expect(dialog).toContainText("Save");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
  await expect(dialog).toBeVisible();
  await page.getByRole("button", { name: "Close keyboard shortcuts" }).click();
  await expect(dialog).toHaveCount(0);
});

test("Ctrl+D duplicates the selected card with settings", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, { name: "dup.wav", mimeType: "audio/wav",
    buffer: makeToneWav({ segments: [{ freq: 440, seconds: 2 }] }) });
  const card = page.getByRole("article", { name: "dup.wav" });
  await expect(card).toBeVisible();
  await card.locator(".sound-thing-heading").click();
  await page.keyboard.press("Control+d");
  await expect(page.getByRole("article", { name: "dup.wav" })).toHaveCount(2);
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  // Undo removes the copy in one step.
  await page.keyboard.press("Control+z");
  await expect(page.getByRole("article", { name: "dup.wav" })).toHaveCount(1);
});

test("master volume knob persists across reload", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  const volume = page.locator(".master-volume").getByRole("slider", { name: "Volume" });
  await expect(volume).toHaveValue("0");
  await volume.fill("-6");
  await expect(page.locator(".master-volume output")).toHaveText("-6 dB");
  await page.waitForTimeout(900); // autosave
  await page.reload();
  await readyCanvas(page);
  await expect(page.locator(".master-volume").getByRole("slider", { name: "Volume" })).toHaveValue("-6");
  await expect(page.locator(".master-volume output")).toHaveText("-6 dB");
});

test("master BPM sits in footer left of Master and still edits", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  const footer = page.locator("footer.statusbar");
  const bpm = footer.getByRole("spinbutton", { name: "Master BPM" });
  await expect(bpm).toBeVisible();
  await expect(page.locator("header.topbar").getByRole("spinbutton", { name: "Master BPM" })).toHaveCount(0);
  const bpmBox = await bpm.boundingBox();
  const masterBox = await footer.locator(".master-meter").boundingBox();
  expect(bpmBox && masterBox && bpmBox.x + bpmBox.width <= masterBox.x).toBeTruthy();
  await bpm.fill("90");
  await bpm.press("Enter");
  await expect(bpm).toHaveValue("90");
});

test("Project left, Add middle, View right; transport in bottom panel", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  const bar = page.locator("header.topbar");
  for (const group of ["Add", "Project", "View"])
    await expect(bar.getByRole("group", { name: group, exact: true })).toBeVisible();
  await expect(bar.getByRole("group", { name: "Transport", exact: true })).toHaveCount(0);
  for (const name of ["Sound", "Chain", "Modulator", "Save", "Open", "Files", "Undo", "Redo", "Settings", "Keyboard shortcuts"])
    await expect(bar.getByRole("button", { name, exact: true })).toBeVisible();
  await expect(bar.getByLabel("Add effects or modulation")).toBeVisible();
  const boxes = await Promise.all(["Project", "Add", "View"].map(async (group) =>
    (await bar.getByRole("group", { name: group, exact: true }).boundingBox())!));
  expect(boxes[0].x).toBeLessThan(boxes[1].x);
  expect(boxes[1].x + boxes[1].width).toBeLessThanOrEqual(boxes[2].x + 1);
  const viewport = page.viewportSize()!;
  expect(Math.abs((boxes[1].x + boxes[1].width / 2) - viewport.width / 2)).toBeLessThan(40);
  expect(boxes[2].x + boxes[2].width).toBeGreaterThan(viewport.width - 40);
  expect(boxes[2].x + boxes[2].width).toBeLessThanOrEqual(viewport.width);
  // One row: all three groups share a top edge.
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
  expect(Math.abs(boxes[1].y - boxes[2].y)).toBeLessThan(2);
  const footer = page.locator("footer.statusbar");
  await expect(footer.getByRole("group", { name: "Transport", exact: true })).toBeVisible();
  for (const name of ["Play all", "Stop all", "Metronome", "Recording count-in", "Perform", "Tap tempo", "Emergency mute"])
    await expect(footer.getByRole("button", { name, exact: true })).toBeVisible();
  await expect(footer.locator(".record-dot")).toBeVisible();
  await expect(page.locator(".project-status")).toHaveCount(0);
  const pattern = page.getByRole("article", { name: "Chain 1" });
  await footer.getByRole("button", { name: "Play all", exact: true }).click();
  // The grown demo now fits below the overview threshold (zoom ~0.38),
  // so cards show as overview tiles; one Zoom In restores full cards
  // and the Chain's own Stop button.
  for (let i = 0; i < 5 && !(await pattern.getByRole("button", { name: "Stop", exact: true }).isVisible()); i++)
    await page.getByRole("button", { name: "Zoom In", exact: true }).click();
  await expect(pattern.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await footer.getByRole("button", { name: "Stop all", exact: true }).click();
  await expect(pattern.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  // Mute status is a transient toast, not permanent footer text, and
  // showing it does not shift the footer.
  const footerBefore = await footer.boundingBox();
  await footer.getByRole("button", { name: "Emergency mute", exact: true }).click();
  await expect(page.locator(".status-toast")).toContainText("Muted — all sound stopped");
  // Poll: under CI load the perf indicator can transiently wrap the
  // footer to two rows; the toast itself is fixed and shifts nothing.
  await expect.poll(async () => (await footer.boundingBox())!.y, { timeout: 3000 })
    .toBe(footerBefore!.y);
  await expect(page.locator(".status-toast", { hasText: "Muted — all sound stopped" }))
    .toHaveCount(0, { timeout: 12000 });
  await footer.getByRole("button", { name: "Emergency mute", exact: true }).click();
  // Settings and shortcuts scrollbars match the Files panel style.
  const scrollbar = async (selector: string) => page.locator(selector).evaluate((el) => {
    const style = getComputedStyle(el);
    return [style.scrollbarWidth, style.scrollbarColor];
  });
  await bar.getByRole("button", { name: "Files", exact: true }).click();
  await expect(page.locator("#files-panel")).toBeVisible();
  const filesScrollbar = await scrollbar("#files-panel");
  await bar.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator(".settings-panel")).toBeVisible();
  expect(await scrollbar(".settings-panel")).toEqual(filesScrollbar);
  await bar.getByRole("button", { name: "Keyboard shortcuts", exact: true }).click();
  await expect(page.locator(".shortcuts-panel")).toBeVisible();
  expect(await scrollbar(".shortcuts-panel")).toEqual(filesScrollbar);
  await page.keyboard.press("Escape");
  await bar.getByRole("button", { name: "Modulator", exact: true }).click();
  await expect(page.getByRole("article", { name: "LFO 2" })).toBeVisible();
});

test("background watermark stays fixed when Scenes and Record panels open", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  const watermark = page.locator(".canvas-watermark strong");
  const before = (await watermark.boundingBox())!;
  await page.getByRole("button", { name: "Scenes", exact: true }).click();
  await expect(page.locator("#scene-strip-host .live-strip")).toBeVisible();
  const afterScenes = (await watermark.boundingBox())!;
  expect(Math.abs(afterScenes.y - before.y)).toBeLessThan(1);
  expect(Math.abs(afterScenes.x - before.x)).toBeLessThan(1);
  await page.getByRole("button", { name: "↺ Moments" }).click();
  await page.getByRole("button", { name: "Recent actions", exact: true }).click();
  const afterRecord = (await watermark.boundingBox())!;
  expect(Math.abs(afterRecord.y - before.y)).toBeLessThan(1);
  // Metronome is an icon button now (label kept for a11y/tests).
  const metronome = page.getByRole("button", { name: "Metronome", exact: true });
  await expect(metronome.locator("svg.metronome-icon")).toBeVisible();
  await expect(metronome).toHaveText("");
  await page.screenshot({ path: "../../your_files/soundthing-export-metronome-watermark.png" });
});
