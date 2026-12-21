import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const red = "rgb(192, 57, 43)";

test("UI fixes: red Arm/Bypass, visible envelope, MIDI label, outside-click pickers, overlay panels", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();

  // Envelope + velocity always visible; since 0.169 the root/last-note
  // readout sits beside Hold instead of the old MIDI text.
  await expect(card.getByRole("slider", { name: "Velocity", exact: true })).toBeVisible();
  await expect(card.getByRole("img", { name: /Envelope graph/ })).toBeVisible();
  await expect(card.locator(".instrument-midi")).toHaveCount(0);
  await expect(card.getByLabel("Root note", { exact: true })).toHaveText("C4");
  await expect(card.getByLabel("Last note")).toHaveText("");
  const hold = await card.getByRole("combobox", { name: "Hold" }).boundingBox();
  const readout = await card.getByLabel("Last note").boundingBox();
  expect(Math.abs((hold?.y ?? 0) - (readout?.y ?? 0))).toBeLessThan(30);

  // Arm red when armed.
  const arm = card.getByRole("button", { name: "Arm", exact: true });
  await arm.click();
  await expect(arm).toHaveAttribute("aria-pressed", "true");
  await expect(arm).toHaveCSS("background-color", red);

  // Notes picker closes on outside click.
  const notes = card.locator("details.card-output");
  if (await notes.count()) {
    await notes.locator("summary").click();
    await expect(notes).toHaveJSProperty("open", true);
    await page.mouse.click(20, 20);
    await expect(notes).toHaveJSProperty("open", false);
  }

  // Bypass gray off, red on.
  await page.getByLabel("Add effects or modulation").selectOption("Delay");
  const delay = page.locator(".delay-card");
  await expect(delay).toBeVisible();
  const bypass = delay.getByRole("button", { name: "Bypass", exact: true });
  await expect(bypass).toHaveCSS("color", "rgb(138, 138, 138)");
  await bypass.click();
  await expect(bypass).toHaveCSS("background-color", red);

  // Output picker closes on outside click.
  const output = delay.locator("details.card-output");
  await output.locator("summary").click();
  await expect(output).toHaveJSProperty("open", true);
  await page.mouse.click(20, 20);
  await expect(output).toHaveJSProperty("open", false);

  // Settings panel overlays: canvas width unchanged.
  const canvas = page.locator(".canvas-wrap");
  const before = await canvas.boundingBox();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator(".settings-panel")).toBeVisible();
  const after = await canvas.boundingBox();
  expect(after?.width).toBe(before?.width);
  expect(after?.x).toBe(before?.x);
  await page.screenshot({ path: "test-results/ui-fixes-instrument.png" });
});

test("R3 transport strip: Play/Rec/From/SYNC one row, no shift", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "loop.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.locator(".sample-card").first();
  const strip = card.locator(".transport-strip");
  // Overdub visible even before Loop mode (disabled, nothing hidden).
  await expect(card.getByRole("button", { name: "Add layer", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Add layer", exact: true })).toBeDisabled();
  await expect(card.getByRole("combobox", { name: "Record from" })).toBeVisible();
  await card.getByLabel("Mode").selectOption("loop");
  await expect(card.getByRole("button", { name: "SYNC", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: /Nudge/ })).toHaveCount(0);
  await expect(card.locator(".sample-tempo")).toHaveCount(0);
  // One row: Play, Rec, From, SYNC, bend share a y band, in that x order.
  const boxes = [];
  for (const loc of [
    card.getByRole("button", { name: "Play", exact: true }),
    card.getByRole("button", { name: "Add layer", exact: true }),
    card.getByRole("combobox", { name: "Record from" }),
    card.getByRole("button", { name: "SYNC", exact: true }),
    card.getByRole("combobox", { name: "Sync launch quantize" }),
    card.getByRole("button", { name: "Bend tempo down" }),
    card.getByRole("button", { name: "Bend tempo up" }),
  ]) boxes.push((await loc.boundingBox())!);
  for (let i = 1; i < boxes.length; i++) {
    expect(Math.abs(boxes[i].y - boxes[0].y)).toBeLessThan(6);
    expect(boxes[i].x).toBeGreaterThan(boxes[i - 1].x);
  }
  expect((await strip.boundingBox())!.height).toBeLessThan(70);
  const heightBefore = (await card.boundingBox())!.height;
  // Toggling SYNC does not shift card height.
  await card.getByRole("button", { name: "SYNC", exact: true }).click();
  expect(Math.abs((await card.boundingBox())!.height - heightBefore)).toBeLessThan(2);
  await page.screenshot({ path: "test-results/transport-strip.png" });
});

test("selected ring uses the card's own color, accent fallback, no geometry shift", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "blue.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  await dropAudio(page, { name: "pink.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 330, seconds: 2 }] })) });
  await dropAudio(page, { name: "plain.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 2 }] })) });
  const blue = page.getByRole("article", { name: "blue.wav" });
  const pink = page.getByRole("article", { name: "pink.wav" });
  const plain = page.getByRole("article", { name: "plain.wav" });
  await expect(plain).toBeVisible();
  await page.getByRole("button", { name: "Fit View" }).click();
  await page.waitForTimeout(400);
  for (const [card, color] of [[blue, "blue"], [pink, "pink"]] as const) {
    await card.getByRole("button", { name: "Card color", exact: true }).click();
    await page.getByRole("button", { name: `Card color ${color}`, exact: true }).click();
    await expect(card.locator(`[data-card-color=${color}]`)).toHaveCount(1);
  }
  const ring = (card: typeof blue) => card.evaluate((el) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return { border: style.borderTopColor, shadow: style.boxShadow,
      width: box.width, height: box.height };
  });
  // Deselect all, measure blue unselected, then select it alone.
  await page.mouse.click(30, 700);
  const unselected = await ring(blue);
  const blueWave = (await blue.locator(".waveform-editor").boundingBox())!;
  await page.mouse.click(blueWave.x + blueWave.width / 2, blueWave.y + blueWave.height / 2);
  await expect(blue.locator("xpath=ancestor::*[contains(concat(' ',normalize-space(@class),' '),' react-flow__node ')]")).toHaveClass(/selected/);
  const selected = await ring(blue);
  expect(selected.border).toBe("rgb(124, 174, 207)"); // blue #7caecf
  expect(selected.shadow).toContain("rgb(124, 174, 207)");
  expect(Math.abs(selected.width - unselected.width)).toBeLessThan(1);
  expect(Math.abs(selected.height - unselected.height)).toBeLessThan(1);
  // Shift-click pink: both selected, each ring its own color.
  const pinkWave = (await pink.locator(".waveform-editor").boundingBox())!;
  await page.keyboard.down("Shift");
  await page.mouse.click(pinkWave.x + pinkWave.width / 2, pinkWave.y + pinkWave.height / 2);
  await page.keyboard.up("Shift");
  expect((await ring(pink)).border).toBe("rgb(217, 154, 184)"); // pink #d99ab8
  expect((await ring(blue)).border).toBe("rgb(124, 174, 207)");
  await page.screenshot({ path: "../../your_files/soundthing-selected-card-color.png" });
  // Uncolored card keeps the theme selected accent.
  const plainWave = (await plain.locator(".waveform-editor").boundingBox())!;
  await page.mouse.click(plainWave.x + plainWave.width / 2, plainWave.y + plainWave.height / 2);
  expect((await ring(plain)).border).toBe("rgb(201, 154, 117)"); // #c99a75
});

test("sample card knob order BPM, Beat Offset, Pitch, Gate, Pan, Width, Level", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "knobs.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.locator(".sample-card").first();
  await expect(card).toBeVisible();
  const labels = await card.locator(".card-performance .card-knob-label").allTextContents();
  expect(labels.slice(0, 7)).toEqual(["BPM", "Beat Offset", "Pitch", "Gate", "Pan", "Width", "Level"]);
  const boxes = [];
  for (const name of ["BPM", "Beat Offset", "Pitch", "Gate", "Pan", "Width", "Level"]) {
    boxes.push(await card.getByRole("slider", { name, exact: true }).boundingBox());
  }
  for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.x).toBeGreaterThan(boxes[i - 1]!.x);
  // The Stretch toggle sits between BPM and Beat Offset, so that one gap
  // is wider; the remaining knob gaps stay even.
  await expect(card.getByRole("button", { name: "Stretch", exact: true })).toBeVisible();
  const gaps = boxes.slice(1).map((box, i) => box!.x - (boxes[i]!.x + boxes[i]!.width));
  for (const gap of gaps.slice(1)) expect(Math.abs(gap - gaps[1])).toBeLessThan(25);
  await card.screenshot({ path: "test-results/knob-order.png" });
});
