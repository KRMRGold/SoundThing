import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

declare global {
  interface Window {
    midiTest: { send: (bytes: number[]) => void };
  }
}

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 2 }] });

async function installMidi(page: Page) {
  await page.addInitScript(() => {
    const access = new EventTarget();
    const input = {
      id: "main", name: "Main keyboard", type: "input", state: "connected",
      onmidimessage: null as ((event: { data: Uint8Array }) => void) | null,
    };
    Object.defineProperty(access, "inputs", { value: new Map([["main", input]]) });
    Object.defineProperty(navigator, "requestMIDIAccess", {
      configurable: true, value: async () => access,
    });
    window.midiTest = { send: (bytes) => input.onmidimessage?.({ data: Uint8Array.from(bytes) }) };
  });
}

async function linkNotes(page: Page, from: Locator, targetName: string) {
  await from.locator(".sound-thing-heading strong").click();
  await page.getByRole("button", { name: "Zoom selection", exact: true }).click();
  await from.getByText(/Notes ·/).first().click();
  await from.getByLabel(targetName, { exact: true }).check();
  await from.getByText(new RegExp(`Notes · .*${targetName.replace(".", "\\.")}`)).first().click();
  await page.getByRole("button", { name: /fit view/i }).click();
}

test("note echo repeats a held note to a downstream card", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, [
    { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) },
    { name: "tone2.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) },
  ]);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("NotePlayer");
  await page.locator(".noteFx-card").getByLabel("Note FX mode").getByRole("button", { name: "Echo" }).click();
  const echo = page.locator(".noteEcho-card");
  await expect(echo).toBeVisible();
  await echo.getByLabel("Note echo time").selectOption("0.5");
  await expect(echo.getByLabel("Note Echo state")).toHaveText("3 repeats · 250 ms");
  const knobNames = await echo.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames).toEqual(["Repeats", "Decay", "Transpose"]);
  await echo.screenshot({ path: "../../your_files/soundthing-note-echo-card.png" });

  const source = page.getByRole("article", { name: "tone.wav", exact: true });
  const target = page.getByRole("article", { name: "tone2.wav", exact: true });
  await page.getByRole("button", { name: /fit view/i }).click();
  await linkNotes(page, source, "Note FX 1");
  await linkNotes(page, echo, "tone2.wav");
  await expect(page.locator(".note-wire")).toHaveCount(2);

  await source.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await target.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await source.getByRole("button", { name: "Arm", exact: true }).press("Enter");
  await page.keyboard.down("k");
  // Source + target dry first, then 3 repeats at 250ms intervals.
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices),
    { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices),
    { timeout: 10_000 }).toBe(5);
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.01);
  await page.keyboard.up("k");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices),
    { timeout: 10_000 }).toBe(0);
});

test("record movement loops knob gesture; MIDI Learn CC drives the armed card", async ({ page }) => {
  test.setTimeout(90_000);
  await installMidi(page);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();
  await card.locator(".sound-thing-heading strong").click();
  await page.getByRole("button", { name: "Zoom selection", exact: true }).click();
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.01);

  // Record one bar of Level movement.
  const level = card.getByRole("slider", { name: "Level", exact: true });
  await level.click({ button: "right" });
  await page.getByRole("button", { name: "Record movement", exact: true }).click();
  await expect(page.getByText(/Recording Level movement/).first()).toBeVisible();
  await level.focus();
  await level.press("End");
  await page.waitForTimeout(700);
  await level.press("Home");
  await expect(page.getByText(/Recorded Level movement/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("article", { name: "Automation 1", exact: true })).toBeVisible();
  // Gesture playback: the live modulated Level readout moves over the bar.
  const seen = new Set<string>();
  for (let i = 0; i < 22; i++) {
    const live = await page.evaluate(() =>
      document.querySelector("[data-modulation-value]")?.getAttribute("data-modulation-value") ?? null);
    if (live) seen.add(live);
    await page.waitForTimeout(100);
  }
  expect(seen.size).toBeGreaterThan(1);
  await page.screenshot({ path: "../../your_files/soundthing-gesture-midi.png" });

  // MIDI Learn a CC onto Pan of the armed card.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("region", { name: "MIDI", exact: true });
  await panel.getByRole("button", { name: "Enable MIDI", exact: true }).click();
  await expect(panel.getByRole("checkbox", { name: "MIDI input Main keyboard" })).toBeChecked();
  await page.getByRole("button", { name: "Close settings" }).click();
  const pan = card.getByRole("slider", { name: "Pan", exact: true });
  await pan.click({ button: "right" });
  await page.getByRole("button", { name: "MIDI Learn CC", exact: true }).click();
  await expect(page.getByText(/MIDI Learn: move a controller knob for Pan/).first()).toBeVisible();
  await page.evaluate(() => window.midiTest.send([0xB0, 20, 127]));
  await expect(page.getByText(/Ch 1 CC 20 → Pan/)).toBeVisible();
  await page.evaluate(() => window.midiTest.send([0xB0, 20, 0]));
  await expect(pan).toHaveValue("-1");
  await page.evaluate(() => window.midiTest.send([0xB0, 20, 127]));
  await expect(pan).toHaveValue("1");
});
