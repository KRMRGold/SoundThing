import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const wav = makeToneWav({ segments: [{ freq: 440, seconds: 4 }] });

async function wireMidpoint(page: Page, wire: Locator) {
  return wire.locator(".react-flow__edge-path").evaluate((path: SVGPathElement) => {
    const matrix = path.getScreenCTM()!;
    const toScreen = (x: number, y: number) => ({ x: x * matrix.a + matrix.e, y: y * matrix.d + matrix.f });
    // The x remove button appears at the cubic midpoint on hover/selection
    // (the WireEdge label anchor). It is not in the DOM yet when this runs,
    // so elementFromPoint cannot reject points it will cover: a click there
    // removes the wire, or is swallowed straddling its insertion, instead
    // of selecting it (CI #334). Keep clear of that anchor by geometry.
    const nums = (path.getAttribute("d") ?? "").match(/-?[\d.]+/g)?.map(Number) ?? [];
    const label = nums.length === 8
      ? toScreen((nums[0] + 3 * nums[2] + 3 * nums[4] + nums[6]) / 8,
                 (nums[1] + 3 * nums[3] + 3 * nums[5] + nums[7]) / 8)
      : null;
    let best: { x: number; y: number; clearance: number } | null = null;
    for (const t of [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9]) {
      const point = path.getPointAtLength(path.getTotalLength() * t);
      const { x, y } = toScreen(point.x, point.y);
      // The invisible edge-updater circles at the wire ends also live
      // inside .react-flow__edge, but clicking one starts a reconnect
      // drag instead of selecting the wire; require the wire itself.
      const top = document.elementFromPoint(x, y);
      if (!top?.closest(".react-flow__edge") || !/edge-(interaction|path)/.test(top.className.baseVal ?? "")) continue;
      const clearance = label ? Math.hypot(x - label.x, y - label.y) : Infinity;
      if (clearance >= 22) return { x, y };
      if (!best || clearance > best.clearance) best = { x, y, clearance };
    }
    if (best) return { x: best.x, y: best.y };
    const point = path.getPointAtLength(path.getTotalLength() / 2);
    return toScreen(point.x, point.y);
  });
}

test("tap tempo sets master BPM from averaged taps and resets after a pause", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  const master = page.getByRole("spinbutton", { name: "Master BPM", exact: true });
  await master.fill("90");
  await master.press("Enter");
  await expect(master).toHaveValue("90");

  // Deterministic taps: 400ms apart = 150 BPM.
  const tap = page.getByRole("button", { name: "Tap tempo", exact: true });
  await expect(tap).toBeVisible();
  await tap.evaluate((button: HTMLButtonElement) => {
    const original = performance.now.bind(performance);
    let now = 100_000;
    performance.now = () => now;
    try {
      for (let index = 0; index < 5; index += 1) { button.click(); now += 400; }
    } finally { performance.now = original; }
  });
  await expect(master).toHaveValue("150");
  await expect(tap).toHaveAttribute("data-taps", "5");

  // A long pause starts a fresh series: one tap alone changes nothing,
  // then 500ms taps average to 120.
  await tap.evaluate((button: HTMLButtonElement) => {
    const original = performance.now.bind(performance);
    let now = 200_000;
    performance.now = () => now;
    try {
      button.click(); now += 500; button.click(); now += 500; button.click();
    } finally { performance.now = original; }
  });
  await expect(master).toHaveValue("120");
  await expect(tap).toHaveAttribute("data-taps", "3");
});

test("wire hover highlights with a fat hit area; right-click menu deletes it", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, { name: "tap-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const sound = page.getByRole("article", { name: "tap-tone.wav", exact: true });
  await expect(sound).toBeVisible();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await page.getByRole("button", { name: "Fit View" }).click();
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  const summary = sound.locator("details.card-output summary[aria-label='Audio output']");
  // Keyboard path: after Fit, the taller merged card can put this
  // summary/panel partly under the MiniMap (see fixBundle chooseOutput).
  await summary.press("Enter");
  const checkbox = sound.getByRole("checkbox", { name: "Filter 1", exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");
  const wires = page.locator(".react-flow__edge.audio-wire");
  await expect(wires).toHaveCount(1);

  // Invisible hit area is much thicker than the drawn wire.
  const hitWidth = await wires.locator(".react-flow__edge-interaction")
    .evaluate((path) => Number.parseFloat(getComputedStyle(path).strokeWidth));
  expect(hitWidth).toBeGreaterThanOrEqual(40);

  const mid = await wireMidpoint(page, wires.first());
  await page.mouse.move(mid.x, mid.y);
  await expect(wires.first()).toHaveClass(/wire-hovered/);

  // Right-click opens the wire menu; Delete removes only the wire.
  await page.mouse.click(mid.x, mid.y, { button: "right" });
  const menu = page.getByRole("menu", { name: "Wire menu" });
  await expect(menu).toBeVisible();
  await expect(menu).toContainText("Audio · tap-tone.wav → Filter 1");
  await menu.getByRole("button", { name: /Delete wire/ }).click();
  await expect(wires).toHaveCount(0);
  await expect(sound).toBeVisible();
  await expect(filter).toBeVisible();
});

test("Zoom selection button and Shift+F fit the selected card", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, { name: "zoom-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const card = page.getByRole("article", { name: "zoom-tone.wav", exact: true });
  await expect(card).toBeVisible();
  await card.locator("strong").first().click();
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);

  const zoomSelection = page.getByRole("button", { name: "Zoom selection", exact: true });
  await expect(zoomSelection).toBeEnabled();
  // Zoom far out, then the button brings the selected card back big.
  for (let index = 0; index < 5; index += 1) await page.getByRole("button", { name: "Zoom Out" }).click();
  await page.waitForTimeout(350);
  const small = await card.boundingBox();
  await zoomSelection.click();
  await page.waitForTimeout(450);
  const big = await card.boundingBox();
  expect(big!.width).toBeGreaterThan(small!.width * 1.5);

  // Same via Shift+F.
  for (let index = 0; index < 5; index += 1) await page.getByRole("button", { name: "Zoom Out" }).click();
  await page.waitForTimeout(350);
  const smallAgain = await card.boundingBox();
  await page.keyboard.press("Shift+F");
  await page.waitForTimeout(450);
  const bigAgain = await card.boundingBox();
  expect(bigAgain!.width).toBeGreaterThan(smallAgain!.width * 1.5);
});

test("Select all button and Ctrl+A select every card, typing keeps Ctrl+A", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, [
    { name: "select-one.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) },
    { name: "select-two.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) },
  ]);
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
  // Both cards in view (virtualization culls off-screen nodes from the DOM).
  await page.getByRole("button", { name: "Fit View" }).click();
  await expect(page.getByRole("article", { name: "select-two.wav", exact: true })).toBeVisible();
  // Scope to the View group: each sound card also has a waveform
  // "Select all" button since 0.172.
  const view = page.getByRole("group", { name: "View", exact: true });
  const selectAll = view.getByRole("button", { name: "Select all", exact: true });
  const zoomSelection = view.getByRole("button", { name: "Zoom selection", exact: true });
  await expect(selectAll).toBeVisible();
  // Beside Zoom selection in the View group: left of it, same row.
  const selectBox = await selectAll.boundingBox();
  const zoomBox = await zoomSelection.boundingBox();
  expect(selectBox!.x + selectBox!.width).toBeLessThanOrEqual(zoomBox!.x + 1);
  expect(Math.abs(selectBox!.y - zoomBox!.y)).toBeLessThan(4);

  // Deselect everything, then the button selects both cards.
  await page.locator(".react-flow__pane").click({ position: { x: 30, y: 30 } });
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(0);
  await expect(selectAll).toBeEnabled();
  await selectAll.click();
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(2);
  await expect(selectAll).toBeDisabled();
  await expect(zoomSelection).toBeEnabled();

  // Same via Ctrl+A after deselecting.
  await page.locator(".react-flow__pane").click({ position: { x: 30, y: 30 } });
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(0);
  await page.keyboard.press("Control+a");
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(2);

  // Typing in a field keeps Ctrl+A for the text: cards stay deselected.
  await page.locator(".react-flow__pane").click({ position: { x: 30, y: 30 } });
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(0);
  const master = page.getByRole("spinbutton", { name: "Master BPM", exact: true });
  await master.click();
  await page.keyboard.press("Control+a");
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(0);
});
