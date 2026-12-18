import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const red = "rgb(192, 57, 43)";

test("UI fixes: red Arm/Bypass, visible envelope, MIDI label, outside-click pickers, overlay panels", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  await page.getByRole("button", { name: "Create instrument" }).click();
  const card = page.getByRole("article", { name: "Instrument tone.wav" });
  await expect(card).toBeVisible();

  // Envelope + velocity always visible, MIDI text beside Hold.
  await expect(card.getByRole("slider", { name: "Velocity sensitivity" })).toBeVisible();
  await expect(card.getByRole("img", { name: /Envelope graph/ })).toBeVisible();
  await expect(card.locator(".instrument-midi")).toHaveText("MIDI");
  const hold = await card.getByRole("combobox", { name: "Hold" }).boundingBox();
  const midi = await card.locator(".instrument-midi").boundingBox();
  expect(Math.abs((hold?.y ?? 0) - (midi?.y ?? 0))).toBeLessThan(30);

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
