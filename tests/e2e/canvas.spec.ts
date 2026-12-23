import { expect, test, type Locator, type Page } from "@playwright/test";
import { createProjectFile } from "../../src/storage/projectFile";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, projectAction } from "../fixtures/canvasActions";

const wav = makeToneWav({ segments: [{ freq: 440, seconds: 3 }] });
const source = {
  id: "canvas-tone",
  name: "canvas-tone.wav",
  mimeType: "audio/wav",
  size: wav.length,
  blob: new Blob([wav], { type: "audio/wav" }),
  duration: 3,
  waveform: [0.25],
};
// Spaced for the adopted 530px card width so restored cards neither overlap
// nor sit within edge-snapping distance of one another.
const layout = [{ x: 120, y: 120 }, { x: 720, y: 120 }, { x: 1440, y: 600 }];
const project = createProjectFile(layout.map((position, index) => ({
  id: `canvas-${index}`,
  sourceId: source.id,
  sourceName: source.name,
  duration: source.duration,
  waveform: source.waveform,
  position,
  playbackRate: 1,
  volumeDb: -6,
  loop: false,
  sampleStart: 0,
  sampleEnd: 3,
  loopStart: 0,
  loopEnd: 3,
})), [source]);

type Point = { x: number; y: number };

function cards(page: Page) {
  return page.locator(".react-flow__node");
}

async function translations(nodes: Locator) {
  return nodes.evaluateAll((elements) => elements.map((element) => {
    const transform = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return { x: transform.m41, y: transform.m42 };
  }));
}

async function viewport(page: Page) {
  return page.locator(".react-flow__viewport").evaluate((element) => {
    const transform = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return { x: transform.m41, y: transform.m42, zoom: transform.a };
  });
}

async function center(element: Locator): Promise<Point> {
  const bounds = (await element.boundingBox())!;
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

async function drag(page: Page, from: Point, to: Point, button: "left" | "middle" = "left") {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button });
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up({ button });
}

async function boxSelectFirstTwo(page: Page) {
  const nodes = cards(page);
  const first = (await nodes.nth(0).boundingBox())!;
  const second = (await nodes.nth(1).boundingBox())!;
  // Start to the left of both cards, clear of the top auto-pan strip.
  await page.mouse.move(first.x - 28, Math.min(first.y, second.y) + 12);
  await page.mouse.down();
  // End inside the second card to test partial intersection rather than full enclosure.
  await page.mouse.move(second.x + second.width / 2, second.y + 70, { steps: 12 });
  await expect(page.locator(".react-flow__selection")).toBeVisible();
  await page.mouse.up();
  await expect(nodes.nth(0)).toHaveClass(/\bselected\b/);
  await expect(nodes.nth(1)).toHaveClass(/\bselected\b/);
  await expect(nodes.nth(2)).not.toHaveClass(/\bselected\b/);
  await expect(page.locator(".react-flow__selection")).toHaveCount(0);
}

function luminance(color: string) {
  const rgb = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  if (!rgb || rgb.length !== 3) throw new Error(`Expected a computed RGB color, got ${color}`);
  const [red, green, blue] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await chooser).setFiles({
    name: "canvas.soundthing",
    mimeType: "application/zip",
    buffer: Buffer.from(await (await project).arrayBuffer()),
  });
  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).last()).toBeVisible();
  await expect(page.locator(".canvas-wrap")).toHaveAttribute("data-fitting-workspace", "false");
});

test("opening a project fits all restored cards and leaves room to zoom in", async ({ page }) => {
  for (const card of await cards(page).all()) await expect(card).toBeInViewport({ ratio: 0.98 });
  await expect(page.getByRole("button", { name: "Zoom In", exact: true })).toBeEnabled();
});

test("dark canvas controls and MiniMap keep their symbols readable", async ({ page }) => {
  const controls = page.locator(".react-flow__controls button");
  await expect(controls).toHaveCount(4);
  const swatches = await controls.evaluateAll((buttons) => buttons.map((button) => ({
    background: getComputedStyle(button).backgroundColor,
    foreground: getComputedStyle(button.querySelector("svg path")!).fill,
  })));
  swatches.push(await page.locator(".react-flow__minimap").evaluate((map) => ({
    background: getComputedStyle(map).backgroundColor,
    foreground: getComputedStyle(map.querySelector(".react-flow__minimap-node")!).fill,
  })));

  for (const { background, foreground } of swatches) {
    const dark = luminance(background);
    expect(dark).toBeLessThan(0.15);
    expect((luminance(foreground) + 0.05) / (dark + 0.05)).toBeGreaterThanOrEqual(3);
  }
});

test("box selection moves the selected cards together and an unselected card on its own", async ({ page }) => {
  await boxSelectFirstTwo(page);
  const nodes = cards(page);
  const before = await translations(nodes);
  const start = await center(nodes.nth(0).locator(".sound-thing-heading"));
  await drag(page, start, { x: start.x + 170, y: start.y + 96 });
  const grouped = await translations(nodes);
  const dx = grouped[0].x - before[0].x;
  const dy = grouped[0].y - before[0].y;
  expect(dx).toBeGreaterThan(25);
  expect(dy).toBeGreaterThan(20);
  expect(grouped[1].x - before[1].x).toBeCloseTo(dx);
  expect(grouped[1].y - before[1].y).toBeCloseTo(dy);
  expect(grouped[2]).toEqual(before[2]);

  const singleStart = await center(nodes.nth(2).locator(".sound-thing-heading"));
  await drag(page, singleStart, { x: singleStart.x + 150, y: singleStart.y + 80 });
  const single = await translations(nodes);
  expect(single.slice(0, 2)).toEqual(grouped.slice(0, 2));
  expect(single[2].x).toBeGreaterThan(grouped[2].x + 30);
  expect(single[2].y).toBeGreaterThan(grouped[2].y + 10);
});

test("undo and redo group a card drag and restore deleted cards", async ({ page }) => {
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  await expect(undo).toBeDisabled();
  await boxSelectFirstTwo(page);
  await expect(undo).toBeDisabled();

  const nodes = cards(page);
  const before = await translations(nodes);
  const start = await center(nodes.first().locator(".sound-thing-heading"));
  await drag(page, start, { x: start.x + 170, y: start.y + 96 });
  const moved = await translations(nodes);
  expect(moved).not.toEqual(before);
  await page.keyboard.press("Control+z");
  await expect.poll(() => translations(nodes)).toEqual(before);
  await expect(undo).toBeDisabled();
  await page.keyboard.press("Control+Shift+Z");
  await expect.poll(() => translations(nodes)).toEqual(moved);

  // Click empty pane to deselect all (clicking another card would select it).
  await page.locator(".react-flow__pane").click({ position: { x: 20, y: 80 } });
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(0);
  await nodes.first().getByRole("button", { name: "Delete card" }).click();
  await expect(nodes).toHaveCount(2);
  await undo.click();
  await expect(nodes).toHaveCount(3);
  await redo.click();
  await expect(nodes).toHaveCount(2);
  await undo.click();
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  await expect(nodes).toHaveCount(4);
  await expect(redo).toBeDisabled();
});

for (const key of ["Backspace", "Delete"]) {
  test(`${key} respects focused inputs and removes a box selection in one undo step`, async ({ page }) => {
    const nodes = cards(page);
    await boxSelectFirstTwo(page);
    const field = nodes.first().getByRole("slider", { name: "Start", exact: true });
    await field.press(key);
    await expect(nodes).toHaveCount(3);
    await expect(page.locator(".react-flow__node.selected")).toHaveCount(2);
    await field.blur();
    await page.keyboard.press(key);
    await expect(nodes).toHaveCount(1);
    await expect(nodes.first()).toHaveAttribute("data-id", "canvas-2");
    await page.keyboard.press("Control+z");
    await expect(nodes).toHaveCount(3);
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
    await page.keyboard.press("Control+Shift+Z");
    await expect(nodes).toHaveCount(1);
  });
}

test("middle-drag pans the viewport without changing the selected cards", async ({ page }) => {
  await boxSelectFirstTwo(page);
  const nodes = cards(page);
  const beforePositions = await translations(nodes);
  const before = await viewport(page);
  const first = (await nodes.nth(0).boundingBox())!;
  const point = { x: first.x - 50, y: first.y + first.height + 45 };
  await drag(page, point, { x: point.x + 102, y: point.y + 47 }, "middle");
  const after = await viewport(page);
  expect(after.x - before.x).toBeCloseTo(102, 0);
  expect(after.y - before.y).toBeCloseTo(47, 0);
  expect(after.zoom).toEqual(before.zoom);
  await expect(nodes.nth(0)).toHaveClass(/\bselected\b/);
  await expect(nodes.nth(1)).toHaveClass(/\bselected\b/);
  await expect(nodes.nth(2)).not.toHaveClass(/\bselected\b/);
  expect(await translations(nodes)).toEqual(beforePositions);
});

test("waveform, settings and transport interactions stay inside the sound card", async ({ page }) => {
  const nodes = cards(page);
  const card = nodes.first();
  const bounds = (await card.boundingBox())!;
  expect(bounds.height / bounds.width).toBeGreaterThanOrEqual(0.8);
  // Tempo section is always visible since 0.129, the 0.168 merged
  // card adds keys/ADSR/velocity, and the 0.201 multi-playhead Heads
  // row adds another strip, so the default card is taller than the
  // old 1.35 ratio bound (measured ~1.60).
  expect(bounds.height / bounds.width).toBeLessThanOrEqual(1.7);
  const before = await translations(nodes);
  const beforeView = await viewport(page);
  const waveform = card.getByRole("group", { name: /sample playback region/i });
  const wave = (await waveform.boundingBox())!;
  const y = wave.y + wave.height / 2;
  await page.mouse.move(wave.x + wave.width * 0.2, y);
  await page.mouse.down();
  await page.mouse.move(wave.x + wave.width * 0.64, y, { steps: 7 });
  await expect(page.locator(".react-flow__selection")).toHaveCount(0);
  await page.mouse.up();
  expect(Number(await card.getByRole("slider", { name: "Start" }).inputValue())).toBeGreaterThan(0.4);
  const end = card.getByRole("slider", { name: "End" });
  const endCenter = await center(end);
  const beforeEnd = Number(await end.inputValue());
  await drag(page, endCenter, { x: endCenter.x, y: endCenter.y - 16 });
  expect(Number(await end.inputValue())).toBeGreaterThan(beforeEnd);

  const rate = card.getByRole("slider", { name: "BPM" });
  const rateCenter = await center(rate);
  await drag(page, rateCenter, { x: rateCenter.x, y: rateCenter.y - 24 });
  expect(Number(await rate.inputValue())).toBeGreaterThan(144);
  const level = card.getByRole("slider", { name: "Level" });
  const levelCenter = await center(level);
  await drag(page, levelCenter, { x: levelCenter.x, y: levelCenter.y + 26 });
  expect(Number(await level.inputValue())).toBeLessThan(-6);
  await level.press("End");
  await expect(level).toHaveValue("6");
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await expect(card.getByRole("combobox", { name: "Mode" })).toHaveValue("loop");
  // Keyboard activation: on hosted CI the mouse click on Play inside the
  // React Flow node never started playback (Pause never appeared in
  // #367-#371, while the same test passes locally); Enter on the focused
  // button cannot be swallowed by node drag/selection handling.
  // Record activation/toast/engine history around Play: hosted CI fails
  // here deterministically (no toast/inert/overview at +15s, source
  // decoded, engine empty, audio running in #384) while local runs pass,
  // and the toast auto-clears after 4.5s, so a late snapshot misses it.
  await page.evaluate(() => {
    const log: Record<string, unknown>[] = [];
    (window as unknown as { __playDiag: typeof log }).__playDiag = log;
    const started = performance.now();
    const stamp = () => Math.round(performance.now() - started);
    for (const type of ["click", "keydown", "focusin"]) {
      document.addEventListener(type, (event) => {
        const target = event.target as HTMLElement;
        log.push({ t: stamp(), type, key: (event as KeyboardEvent).key,
          target: `${target.tagName}.${target.className}:${target.textContent?.slice(0, 40)}` });
      }, true);
    }
    let lastToast: string | null = null;
    let lastState = "";
    window.setInterval(() => {
      const toast = document.querySelector(".status-toast")?.textContent ?? null;
      if (toast !== lastToast) { lastToast = toast; log.push({ t: stamp(), toast }); }
      const engine = window.__soundthingTest?.inspectEngine();
      const state = JSON.stringify({
        playing: engine?.playing.map((entry) => entry.id),
        paused: engine?.paused, synced: engine?.synced.length,
        transport: document.querySelector(".react-flow__node .transport-strip button")?.textContent,
        audio: window.__soundthingTest?.context.state,
      });
      if (state !== lastState) { lastState = state; log.push({ t: stamp(), state: JSON.parse(state) }); }
    }, 50);
  });
  await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  try {
    await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible({ timeout: 15_000 });
  } catch {
    const diagnostic = await page.evaluate(() => ({
      log: (window as unknown as { __playDiag?: unknown }).__playDiag ?? null,
      inert: document.querySelector(".react-flow")?.hasAttribute("inert") ?? null,
      overviewTiles: document.querySelectorAll(".card-overview").length,
      viewport: (document.querySelector(".react-flow__viewport") as HTMLElement | null)?.style.transform ?? null,
      engine: window.__soundthingTest?.inspectEngine() ?? null,
      sampleRate: window.__soundthingTest?.context.sampleRate ?? null,
    }));
    throw new Error(`Play did not start playback: ${JSON.stringify(diagnostic)}`);
  }
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(card.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  expect(await translations(nodes)).toEqual(before);

  await drag(page, rateCenter, { x: rateCenter.x + 40, y: rateCenter.y + 50 }, "middle");
  expect.soft(await viewport(page), "middle drag on Rate must stay inside the card").toEqual(beforeView);

  const startControl = card.getByRole("slider", { name: "Start" });
  const endControl = card.getByRole("slider", { name: "End" });
  const region = [await startControl.inputValue(), await endControl.inputValue()];
  const waveAfterDrag = (await waveform.boundingBox())!;
  const waveY = waveAfterDrag.y + waveAfterDrag.height / 2;
  await drag(page, { x: waveAfterDrag.x + waveAfterDrag.width * 0.28, y: waveY },
    { x: waveAfterDrag.x + waveAfterDrag.width * 0.77, y: waveY }, "middle");
  expect.soft([await startControl.inputValue(), await endControl.inputValue()], "middle drag must leave the sample region intact").toEqual(region);
  const beforeWheel = await viewport(page);
  const wheelPoint = await center(waveform);
  await page.mouse.move(wheelPoint.x, wheelPoint.y);
  await page.mouse.wheel(0, -135);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
  expect.soft(await viewport(page), "wheel over a waveform must leave the canvas zoom alone").toEqual(beforeWheel);
  const pan = waveform.locator("..").getByRole("slider", { name: "Pan waveform" });
  const beforePan = Number(await pan.inputValue());
  await drag(page, { x: waveAfterDrag.x + waveAfterDrag.width * 0.7, y: waveY },
    { x: waveAfterDrag.x + waveAfterDrag.width * 0.45, y: waveY }, "middle");
  expect(Number(await pan.inputValue())).toBeGreaterThan(beforePan);
  expect([await startControl.inputValue(), await endControl.inputValue()]).toEqual(region);
  expect(await viewport(page)).toEqual(beforeView);
  expect(await translations(nodes)).toEqual(before);
  await expect(page.locator(".react-flow__selection")).toHaveCount(0);
});

test("cards snap to nearby edges and stay separate when dragged through a neighbor", async ({ page }) => {
  const nodes = cards(page);
  const first = nodes.nth(0);
  const second = nodes.nth(1);
  const original = (await first.boundingBox())!;
  const neighbor = (await second.boundingBox())!;
  const start = await center(first.locator(".sound-thing-heading"));
  const { zoom } = await viewport(page);

  await drag(page, start, {
    x: start.x + neighbor.x - original.x - original.width - 18 * zoom,
    y: start.y + neighbor.y - original.y + 4 * zoom,
  });
  const snapped = (await first.boundingBox())!;
  expect(snapped.x + snapped.width + 40 * zoom).toBeCloseTo(neighbor.x, 0); // cardGap clears edge ports
  expect(snapped.y).toBeCloseTo(neighbor.y, 0);

  const handle = await center(first.locator(".sound-thing-heading"));
  await drag(page, handle, { x: handle.x + 90 * zoom, y: handle.y });
  const separated = (await first.boundingBox())!;
  expect(separated.x + separated.width).toBeLessThanOrEqual(neighbor.x);
  expect(await second.boundingBox()).toEqual(neighbor);
});

test("multiple imports and expanded cards leave a clear space between cards", async ({ page }) => {
  await dropAudio(page, ["a", "b", "c"].map((name) => ({
    name: `${name}.wav`, mimeType: "audio/wav", buffer: Buffer.from(wav),
  })));
  const nodes = cards(page);
  // Imported cards can land off-screen and be virtualized out of the DOM
  // (merged-card placement spreads wider); Fit first, then count.
  await page.getByRole("button", { name: "Fit View" }).click();
  await expect(nodes).toHaveCount(6);
  const nonOverlapping = () => nodes.evaluateAll((elements) => {
    const rects = elements.map((element) => element.getBoundingClientRect());
    return rects.every((a, i) => rects.slice(i + 1).every((b) =>
      a.right <= b.left + 0.1 || b.right <= a.left + 0.1 || a.bottom <= b.top + 0.1 || b.bottom <= a.top + 0.1));
  });
  await expect.poll(nonOverlapping).toBe(true);
  // Six cards fit at zoom ~0.40, right on the overview midpoint: local
  // geometry fits at 0.397 (overview tiles, full controls hidden) while
  // hosted geometry fits just above 0.40 (full cards, no tile button;
  // CI #313-#316 timed out waiting for "Zoom to a.wav"). Either state is
  // correct app behavior, so zoom to the card only when it is a tile.
  const expanded = page.getByRole("article", { name: "a.wav", exact: true });
  const zoomTo = page.getByRole("button", { name: "Zoom to a.wav" });
  const expand = expanded.getByRole("button", { name: "Expand waveform" });
  await expect.poll(async () => await zoomTo.isVisible() || await expand.isVisible()).toBe(true);
  if (await zoomTo.isVisible()) await zoomTo.click();
  await expanded.getByRole("button", { name: "Expand waveform" }).click();
  await expect(expanded.getByRole("button", { name: "Expand waveform" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Fit View" }).click();
  await expect.poll(nonOverlapping).toBe(true);
});

test("zoom controls and MiniMap pan and zoom the canvas", async ({ page }) => {
  const initial = await viewport(page);
  const controls = page.locator(".react-flow__controls");
  await controls.getByRole("button", { name: /zoom in/i }).click();
  await expect.poll(async () => (await viewport(page)).zoom).toBeGreaterThan(initial.zoom);
  const enlarged = await viewport(page);
  await controls.getByRole("button", { name: /zoom out/i }).click();
  await expect.poll(async () => (await viewport(page)).zoom).toBeLessThan(enlarged.zoom);

  const map = page.locator(".react-flow__minimap svg");
  const midpoint = await center(map);
  const beforePan = await viewport(page);
  await drag(page, midpoint, { x: midpoint.x + 30, y: midpoint.y + 18 });
  const afterPan = await viewport(page);
  expect(afterPan.x).not.toEqual(beforePan.x);
  expect(afterPan.y).not.toEqual(beforePan.y);
  expect(afterPan.zoom).toEqual(beforePan.zoom);

  await page.mouse.move(midpoint.x, midpoint.y);
  await page.mouse.wheel(0, -145);
  await expect.poll(async () => (await viewport(page)).zoom).toBeGreaterThan(afterPan.zoom);
  const moved = await viewport(page);
  await controls.getByRole("button", { name: /fit view/i }).click();
  await expect.poll(() => viewport(page)).not.toEqual(moved);
});


test("header is identical selected or unselected and the color dot opens swatches", async ({ page }) => {
  const nodes = cards(page);
  const first = nodes.first();
  await expect(first.getByRole("button", { name: "Arm", exact: true })).toBeVisible();
  const header = () => first.locator(".sound-thing-top").evaluate((top) => {
    const card = top.closest(".sound-thing")!.getBoundingClientRect();
    return [...top.querySelectorAll("button, .instrument-receiver")].map((el) => {
      const box = el.getBoundingClientRect();
      return { label: el.getAttribute("aria-label") ?? el.textContent,
        x: Math.round(box.x - card.x), y: Math.round(box.y - card.y),
        width: Math.round(box.width), height: Math.round(box.height) };
    });
  });
  // Select it, then select another card: MIDI/Arm and every header
  // control stay exactly where they were.
  await first.locator(".sound-thing-heading strong").click();
  await expect(first).toHaveClass(/\bselected\b/);
  const selected = await header();
  const other = await center(nodes.nth(2).locator(".waveform-editor"));
  await page.mouse.click(other.x, other.y);
  await expect(first).not.toHaveClass(/\bselected\b/);
  const unselected = await header();
  expect(unselected).toEqual(selected);
  expect(unselected.map(({ label }) => label)).toContain("Arm");
  expect(unselected.some(({ label }) => label === "MIDI" || label === "Keys")).toBe(true);
  // Color dot opens a swatch popover; picking applies and closes it.
  await page.getByRole("button", { name: /fit view/i }).click();
  await first.getByRole("button", { name: "Card color", exact: true }).click({ force: true });
  await expect(first.getByRole("group", { name: "Card color choices" })).toBeVisible();
  await first.getByRole("button", { name: "Card color red" }).click({ force: true });
  await expect(first.locator("[data-card-color=red]")).toHaveCount(1);
  await expect(first.getByRole("group", { name: "Card color choices" })).toHaveCount(0);
  // Escape closes without changing the color.
  await first.getByRole("button", { name: "Card color", exact: true }).click({ force: true });
  await page.keyboard.press("Escape");
  await expect(first.getByRole("group", { name: "Card color choices" })).toHaveCount(0);
  await expect(first.locator("[data-card-color=red]")).toHaveCount(1);
});


test("card collapse and drag lock remain independent of the other cards", async ({ page }) => {
  const nodes = cards(page);
  const first = nodes.first();
  const second = nodes.nth(1);
  const trim = (card: Locator) => card.getByRole("group", { name: "Selection and playhead" });
  await first.getByRole("button", { name: "Collapse card", exact: true }).click();
  await expect(trim(first)).toBeHidden();
  await expect(trim(second)).toBeVisible();
  const lock = first.getByRole("button", { name: "Lock card dragging", exact: true });
  await lock.click();
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  await expect(second.getByRole("button", { name: "Lock card dragging", exact: true })).toHaveAttribute("aria-pressed", "false");
  const before = await translations(nodes);
  const start = await center(first.locator(".sound-thing-heading strong"));
  const end = { x: start.x - 90, y: start.y + 90 };
  await drag(page, start, end);
  expect(await translations(nodes)).toEqual(before);
  await lock.click();
  await drag(page, start, end);
  await expect.poll(() => translations(nodes)).not.toEqual(before);
  await first.getByRole("button", { name: "Expand card", exact: true }).click();
  await expect(trim(first)).toBeVisible();
});

test("toggle interactivity freezes card dragging until turned back on", async ({ page }) => {
  const nodes = cards(page);
  const toggle = page.getByRole("button", { name: "Toggle Interactivity", exact: true });
  await expect(toggle).toBeVisible();
  await toggle.click();
  const before = await translations(nodes);
  const start = await center(nodes.nth(0).locator(".sound-thing-heading"));
  await drag(page, start, { x: start.x + 90, y: start.y + 50 });
  expect(await translations(nodes)).toEqual(before);
  await toggle.click();
  await drag(page, start, { x: start.x + 90, y: start.y + 50 });
  await expect.poll(() => translations(nodes)).not.toEqual(before);
});

test("off-screen cards are virtualized while the minimap keeps every card", async ({ page }) => {
  test.setTimeout(60_000); // 40-card import + fit + zoom flakes at 30s under parallel load
  const many = createProjectFile(Array.from({ length: 40 }, (_, index) => ({
    id: `many-${index}`,
    sourceId: source.id,
    sourceName: source.name,
    duration: source.duration,
    waveform: source.waveform,
    position: { x: (index % 8) * 600, y: Math.floor(index / 8) * 560 },
    playbackRate: 1,
    volumeDb: -6,
    loop: false,
    sampleStart: 0,
    sampleEnd: 3,
    loopStart: 0,
    loopEnd: 3,
  })), [source]);
  const chooser = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await chooser).setFiles({
    name: "many.soundthing",
    mimeType: "application/zip",
    buffer: Buffer.from(await (await many).arrayBuffer()),
  });
  // Importing + rendering 40 merged cards can exceed the default 5s
  // expect timeout on loaded CI runners (#370/#371 stayed at the
  // previous project's 3 minimap nodes for the full window).
  await expect(page.locator(".react-flow__minimap-node")).toHaveCount(40, { timeout: 20_000 });
  await expect(page.locator(".canvas-wrap")).toHaveAttribute("data-fitting-workspace", "false");
  for (let i = 0; i < 8; i += 1) {
    await page.getByRole("button", { name: "Zoom In", exact: true }).click();
  }
  await expect.poll(() => cards(page).count()).toBeLessThan(40);
  await expect(page.locator(".react-flow__minimap-node")).toHaveCount(40);
  await page.getByRole("button", { name: "Fit View", exact: true }).click();
  await expect(cards(page)).toHaveCount(40);
});


test("dots sit on grid intersections and arranged cards snap to the same 120px pitch", async ({ page }) => {
  await expect(cards(page)).toHaveCount(3);
  const pattern = page.locator(".canvas-wrap .react-flow__background pattern");
  await expect(pattern).toHaveCount(1);
  const dotsWidth = Number(await pattern.getAttribute("width"));
  expect(dotsWidth).toBeGreaterThan(0);
  // Switch to Grid: same pitch, so intersections land where the dots were.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator('.settings-segmented [data-background="grid"]').click();
  await expect(pattern).toHaveCount(1);
  expect(Math.abs(Number(await pattern.getAttribute("width")) - dotsWidth)).toBeLessThan(0.01);
  await page.getByRole("button", { name: "Close settings", exact: true }).click();
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await page.waitForTimeout(700);
  const positions = await page.locator(".react-flow__node").evaluateAll(els => els.map(el => {
    const match = /translate\((-?[\d.]+)px(?:,\s*(-?[\d.]+)px)?\)/.exec((el as HTMLElement).style.transform);
    return match ? [Number(match[1]), Number(match[2] ?? 0)] : null;
  }));
  expect(positions.length).toBe(3);
  for (const position of positions) {
    expect(position).not.toBeNull();
    for (const value of position!) expect(Math.abs(value / 120 - Math.round(value / 120))).toBeLessThan(0.01);
  }
  await page.screenshot({ path: "../../your_files/soundthing-grid-snapped.png" });
});

test("poles background: thick round poles, arranged cards sit on pole rows", async ({ page }) => {
  await expect(cards(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator('.settings-segmented [data-background="poles"]').click();
  await page.getByRole("button", { name: "Close settings", exact: true }).click();
  const poles = page.locator(".canvas-wrap .canvas-pole");
  await expect.poll(() => poles.count()).toBeGreaterThan(2);
  await expect(poles.first()).toHaveCSS("background-image", /linear-gradient/);
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await page.waitForTimeout(700);
  const placed = await page.locator(".react-flow__node").evaluateAll(els => els.map(el => {
    const match = /translate\((-?[\d.]+)px(?:,\s*(-?[\d.]+)px)?\)/.exec((el as HTMLElement).style.transform);
    return match ? { x: Number(match[1]), bottom: Number(match[2] ?? 0) + (el as HTMLElement).offsetHeight } : null;
  }));
  expect(placed.length).toBe(3);
  for (const card of placed) {
    expect(card).not.toBeNull();
    expect(Math.abs(card!.x / 120 - Math.round(card!.x / 120))).toBeLessThan(0.01);
    expect(Math.abs(card!.bottom / 480 - Math.round(card!.bottom / 480))).toBeLessThan(0.02);
  }
  await page.screenshot({ path: "../../your_files/soundthing-poles-mode.png" });
});

test("canvas tiled is a theme layer behind grid, dots and none; arranged cards snap to tile edges", async ({ page }) => {
  await expect(cards(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  // Tiles is not a background mode any more.
  await expect(page.locator('.settings-segmented [data-background="tiles"]')).toHaveCount(0);
  // Bright overlay color so grid/dots visibly draw over the checker in shots.
  await page.getByText("Theme editor", { exact: true }).click();
  await page.getByLabel("Grid / dots", { exact: true }).fill("#ff2d78");
  await page.getByLabel("Canvas style", { exact: true }).selectOption("tiled");
  await page.locator('.settings-segmented [data-background="grid"]').click();
  await page.getByRole("button", { name: "Close settings", exact: true }).click();
  const tiles = page.locator(".canvas-wrap .canvas-tiles");
  await expect(tiles).toHaveCount(1);
  await expect(tiles).toHaveCSS("background-image", /conic-gradient/);
  await expect(tiles).toHaveAttribute("data-tile-pitch", "120");
  // Grid overlay draws over the tiles.
  const overlay = page.locator(".canvas-wrap .react-flow__background");
  await expect(overlay).toHaveCount(1);
  await expect(page.locator(".canvas-wrap .react-flow__background path")).not.toHaveCount(0);
  const layering = await page.evaluate(() => {
    const tile = document.querySelector(".canvas-wrap .canvas-tiles")!;
    const bg = document.querySelector(".canvas-wrap .react-flow__background")!;
    return { tile: getComputedStyle(tile).zIndex, overlay: getComputedStyle(bg).zIndex };
  });
  expect(Number(layering.overlay)).toBeGreaterThan(Number(layering.tile));
  await page.screenshot({ path: "../../your_files/soundthing-tiles-grid.png" });
  // Dots over tiles.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator('.settings-segmented [data-background="dots"]').click();
  await page.getByRole("button", { name: "Close settings", exact: true }).click();
  await expect(tiles).toHaveCount(1);
  await expect(page.locator(".canvas-wrap .react-flow__background pattern")).toHaveCount(1);
  await page.screenshot({ path: "../../your_files/soundthing-tiles-dots.png" });
  // None = just the tiles.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator('.settings-segmented [data-background="none"]').click();
  await page.getByRole("button", { name: "Close settings", exact: true }).click();
  await expect(tiles).toHaveCount(1);
  await expect(overlay).toHaveCount(0);
  await page.screenshot({ path: "../../your_files/soundthing-tiles-only.png" });
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await page.waitForTimeout(700);
  const positions = await page.locator(".react-flow__node").evaluateAll(els => els.map(el => {
    const match = /translate\((-?[\d.]+)px(?:,\s*(-?[\d.]+)px)?\)/.exec((el as HTMLElement).style.transform);
    return match ? [Number(match[1]), Number(match[2] ?? 0)] : null;
  }));
  expect(positions.length).toBe(3);
  for (const position of positions) {
    expect(position).not.toBeNull();
    for (const value of position!) expect(Math.abs(value / 120 - Math.round(value / 120))).toBeLessThan(0.01);
  }
});

test("old Tiles background choice migrates to Canvas tiled + None", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem("soundthing-canvas-background", "tiles");
    localStorage.setItem("soundthing-themes-v1", JSON.stringify({
      activeId: "custom",
      colors: { background: "tiles", tileDark: "#123456", tileLight: "#fedcba" },
      saved: [],
    }));
  });
  await page.reload();
  await expect(page.locator(".canvas-wrap .canvas-tiles")).toHaveCount(1);
  await expect(page.locator(".canvas-wrap .react-flow__background")).toHaveCount(0);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByLabel("Canvas style", { exact: true })).toHaveValue("tiled");
  await expect(page.locator('.settings-segmented [data-background="none"]')).toHaveAttribute("aria-pressed", "true");
});
