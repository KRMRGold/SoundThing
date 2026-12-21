import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const wav = makeToneWav({ segments: [{ freq: 440, seconds: 4 }] });

async function importTone(page: Page, name = "fix-tone.wav") {
  await dropAudio(page, { name, mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const card = page.getByRole("article", { name, exact: true });
  await expect(card).toBeVisible();
  return card;
}

async function chooseOutput(card: Locator, label: string) {
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  // After Fit View the taller merged card can put this summary (and its
  // opened panel) partly under the MiniMap, so use the keyboard path:
  // Enter toggles the picker, Space toggles the checkbox.
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: label, exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");
}

const masterRms = (page: Page) => page.evaluate(() => window.__soundthingTest!.rms());

// Screen point on an exposed stretch of the wire (not covered by a card).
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

test("Panic stops playback, patterns and effect tails immediately", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const sound = await importTone(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Delay");
  await page.getByRole("button", { name: "Fit View" }).click();
  const delay = page.getByRole("article", { name: "Delay 1", exact: true });
  await chooseOutput(sound, "Delay 1");
  await delay.getByRole("slider", { name: "Feedback", exact: true }).fill("85");
  await delay.getByRole("slider", { name: "Mix", exact: true }).fill("70");
  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.01);

  await page.getByRole("button", { name: "Panic", exact: true }).click();
  await expect(page.locator(".status-toast")).toContainText("Panic — all sound stopped");
  // Source stopped and the feedback tail flushed, not left decaying.
  await expect.poll(() => masterRms(page), { timeout: 3000 }).toBeLessThan(0.005);
  await expect(sound.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  const engine = await page.evaluate(() => window.__soundthingTest!.inspectEngine());
  expect(engine.playing).toHaveLength(0);
  expect(engine.noteVoices).toBe(0);
});

test("wires hang, and click wire / port menu / Delete each remove them", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const sound = await importTone(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await page.getByRole("button", { name: "Fit View" }).click();
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  const wires = page.locator(".react-flow__edge.audio-wire");

  await chooseOutput(sound, "Filter 1");
  await expect(wires).toHaveCount(1);
  // Hanging cable: the drawn path is tall (sags), not a straight line.
  const pathBox = await wires.locator(".react-flow__edge-path").boundingBox();
  expect(pathBox && pathBox.height).toBeGreaterThan(30);
  // Ports are fat ring targets.
  const portBox = await filter.locator('[data-handleid="audio-in"]').boundingBox();
  expect(portBox && portBox.width).toBeGreaterThanOrEqual(16);

  // Click the wire, remove with its x button.
  let mid = await wireMidpoint(page, wires.first());
  await page.mouse.click(mid.x, mid.y);
  await page.getByRole("button", { name: /Remove wire Audio/ }).click();
  await expect(wires).toHaveCount(0);

  // Recreate, then remove from the port menu.
  await chooseOutput(sound, "Filter 1");
  await expect(wires).toHaveCount(1);
  await filter.locator('[data-handleid="audio-in"]').click();
  const menu = page.getByRole("menu", { name: "Wires on this port" });
  await expect(menu).toBeVisible();
  await expect(menu).toContainText("Audio · fix-tone.wav → Filter 1");
  await menu.getByRole("button", { name: /Remove wire/ }).click();
  await expect(wires).toHaveCount(0);

  // Recreate, select the wire, Delete removes it (cards untouched).
  await chooseOutput(sound, "Filter 1");
  await expect(wires).toHaveCount(1);
  await expect(async () => {
    mid = await wireMidpoint(page, wires.first());
    await page.mouse.click(mid.x, mid.y);
    await expect(wires.first()).toHaveClass(/selected/, { timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await page.keyboard.press("Delete");
  await expect(wires).toHaveCount(0);
  await expect(sound).toBeVisible();
  await expect(filter).toBeVisible();
});

test("self-modulation wire loops below the card", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("button", { name: "LFO", exact: true }).click();
  const lfo = page.getByRole("article", { name: "LFO 1", exact: true });
  await expect(lfo).toBeVisible();
  await lfo.getByRole("combobox", { name: "Modulation target" })
    .selectOption({ label: "LFO 1 (itself) · Depth" });
  const wire = page.locator(".react-flow__edge.modulation-wire");
  await expect(wire).toHaveCount(1);
  await page.getByRole("button", { name: "Fit View" }).click();
  const cardBox = await lfo.boundingBox();
  const pathBox = await wire.locator(".react-flow__edge-path").boundingBox();
  expect(cardBox && pathBox).toBeTruthy();
  // The loop droops below the card's bottom edge.
  expect(pathBox!.y + pathBox!.height).toBeGreaterThan(cardBox!.y + cardBox!.height + 20);
});

test("master limiter toggle does not shift the footer; volume dB readable", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  const footer = page.locator("footer.statusbar");
  const limiter = footer.getByRole("button", { name: "Limiter", exact: true });
  const ceiling = footer.locator(".master-limiter-ceiling");
  const reduction = footer.locator(".master-limiter-reduction");
  const volume = footer.locator(".master-volume");
  const before = {
    ceiling: await ceiling.boundingBox(),
    reduction: await reduction.boundingBox(),
    volume: await volume.boundingBox(),
  };
  await limiter.click(); // off
  await expect(limiter).toHaveAttribute("aria-pressed", "false");
  const after = {
    ceiling: await ceiling.boundingBox(),
    reduction: await reduction.boundingBox(),
    volume: await volume.boundingBox(),
  };
  for (const key of ["ceiling", "reduction", "volume"] as const) {
    expect(Math.abs(after[key]!.x - before[key]!.x)).toBeLessThan(1);
    expect(Math.abs(after[key]!.width - before[key]!.width)).toBeLessThan(1);
  }
  await limiter.click(); // back on
  const knob = footer.locator(".master-volume").getByRole("slider", { name: "Volume" });
  await knob.fill("-3.5");
  await expect(footer.locator(".master-volume output")).toHaveText("-3.5 dB");
  const outputBox = await footer.locator(".master-volume output").boundingBox();
  expect(outputBox && outputBox.width).toBeGreaterThan(30);
  // The ceiling and reduction dB readouts sit right beside each other,
  // each reserving exactly its widest value, so growing the ceiling
  // number to -12 dB shifts neither readout nor what follows.
  const ceilingOutput = footer.locator(".master-limiter-ceiling output");
  const scope = footer.getByRole("button", { name: "Live scope" });
  const pairBefore = {
    ceiling: await ceilingOutput.boundingBox(),
    reduction: await reduction.boundingBox(),
    scope: await scope.boundingBox(),
  };
  expect(pairBefore.reduction!.x - (pairBefore.ceiling!.x + pairBefore.ceiling!.width)).toBeLessThanOrEqual(4);
  await footer.getByLabel("Master limiter ceiling").fill("-12");
  await expect(ceilingOutput).toHaveText("-12 dB");
  const pairAfter = {
    ceiling: await ceilingOutput.boundingBox(),
    reduction: await reduction.boundingBox(),
    scope: await scope.boundingBox(),
  };
  for (const key of ["ceiling", "reduction", "scope"] as const) {
    expect(Math.abs(pairAfter[key]!.x - pairBefore[key]!.x)).toBeLessThan(1);
    expect(Math.abs(pairAfter[key]!.width - pairBefore[key]!.width)).toBeLessThan(1);
  }
});

test("playground icon is centered in its button", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  const entry = page.getByRole("link", { name: "Appearance playground" });
  const buttonBox = await entry.boundingBox();
  const iconBox = await entry.locator("svg").boundingBox();
  expect(buttonBox && iconBox).toBeTruthy();
  const dx = (iconBox!.x + iconBox!.width / 2) - (buttonBox!.x + buttonBox!.width / 2);
  const dy = (iconBox!.y + iconBox!.height / 2) - (buttonBox!.y + buttonBox!.height / 2);
  expect(Math.abs(dx)).toBeLessThan(1.5);
  expect(Math.abs(dy)).toBeLessThan(1.5);
});

test("protect local storage visibly answers when already protected", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.storage, "persisted", { value: async () => true });
    Object.defineProperty(navigator.storage, "persist", { value: async () => true });
  });
  await page.goto("/");
  await readyCanvas(page);
  // Footer stays clean: no protect control or status text there.
  await expect(page.locator(".statusbar .storage-status")).toHaveCount(0);
  await expect(page.locator(".statusbar .storage-warning")).toHaveCount(0);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Settings" });
  const status = panel.locator(".storage-status");
  await expect(status).toHaveAttribute("data-protection", "protected");
  // Beside Save/Save As in the Project section.
  await expect(panel.getByRole("region", { name: "Project" }).locator(".storage-status")).toHaveCount(1);
  await status.getByRole("button", { name: /Storage protected/ }).click();
  await expect(status.getByRole("status")).toContainText("Already protected");
  await page.screenshot({ path: "../../your_files/soundthing-settings-storage.png" });
});
