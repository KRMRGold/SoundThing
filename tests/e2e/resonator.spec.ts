import { expect, test, type Page } from "@playwright/test";
import { encodeWave } from "../../src/audio/sampleEditing";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

// Hat-like noise bursts: real transients carry the energy that excites
// the bank (a single-sample click rings ~-88 dB, inaudible).
const clicks = (() => {
  const rate = 44_100;
  const samples = new Float32Array(2 * rate);
  let seed = 424242;
  for (const start of [0, 0.5, 1, 1.5]) {
    for (let i = 0; i < 0.04 * rate; i++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      samples[Math.floor(start * rate) + i] = (seed / 1073741824 - 1) * 0.6 * Math.exp(-i / rate * 70);
    }
  }
  return encodeWave([samples], rate);
})();

// Goertzel level at an exact frequency (same approach as routing.spec).
function levelAt(page: Page, frequency: number) {
  return page.evaluate(async (frequency) => {
    const { analyser, context } = window.__soundthingTest!;
    const samples = new Float32Array(analyser.fftSize);
    const estimates: number[] = [];
    const phase = 2 * Math.PI * frequency / context.sampleRate;
    for (let attempt = 0; attempt < 5; attempt++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 40));
      analyser.getFloatTimeDomainData(samples);
      let real = 0, imaginary = 0, weight = 0;
      for (let index = 0; index < samples.length; index++) {
        const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * index / (samples.length - 1));
        const sample = samples[index] * window;
        real += sample * Math.cos(phase * index);
        imaginary += sample * Math.sin(phase * index);
        weight += window;
      }
      estimates.push(20 * Math.log10(Math.max(1e-9, 2 * Math.hypot(real, imaginary) / weight)));
    }
    return estimates.sort((a, b) => a - b)[2];
  }, frequency);
}

test("resonator rings a fixed chord from transients and follows a MIDI chord", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const access = new EventTarget();
    const input = { id: "main", name: "Main keyboard", type: "input", state: "connected",
      onmidimessage: null as ((event: { data: Uint8Array }) => void) | null };
    Object.defineProperty(access, "inputs", { value: new Map([[ "main", input ]]) });
    Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: async () => access });
    (window as unknown as { midiSend: (bytes: number[]) => void }).midiSend =
      (bytes) => input.onmidimessage?.({ data: Uint8Array.from(bytes) });
  });
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "clicks.wav", mimeType: "audio/wav", buffer: Buffer.from(await clicks.arrayBuffer()) });
  const card = page.getByRole("article", { name: "clicks.wav", exact: true });
  await expect(card).toBeVisible();

  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Resonator");
  const resonator = page.locator(".resonator-card");
  await expect(resonator).toBeVisible();
  await expect(resonator.getByLabel("Resonator mode").getByRole("button", { name: "Chord" })).toHaveAttribute("aria-pressed", "true");
  await expect(resonator.getByLabel("Resonator notes")).toHaveText("A3 C4 E4");
  const knobNames = await resonator.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames).toEqual(["Decay", "Damping", "Brightness", "Mix", "Gain"]);

  // Route clicks only into the resonator (first effect route replaces Master).
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: "Resonator 1", exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");

  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  // Transients excite the A-minor chord: A3 rings well above its neighbour.
  await expect.poll(async () => (await levelAt(page, 220)) - (await levelAt(page, 233.08)),
    { timeout: 15_000 }).toBeGreaterThan(6);
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 10_000 }).toBeGreaterThan(0.002);

  // Harmonic mode retunes the bank to the root's series.
  await resonator.getByLabel("Resonator mode").getByRole("button", { name: "Harmonic" }).click();
  await expect(resonator.getByLabel("Resonator notes")).toHaveText("A3");

  // MIDI chord mode: arm, enable MIDI, hold C major — readout + ring follow.
  await resonator.getByLabel("Resonator mode").getByRole("button", { name: "MIDI" }).click();
  await resonator.getByRole("button", { name: "Arm", exact: true }).click();
  await expect(resonator.getByRole("button", { name: "Arm", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Enable MIDI", exact: true }).click();
  await page.getByRole("button", { name: "Close settings" }).click();
  await page.evaluate(() => {
    const send = (window as unknown as { midiSend: (b: number[]) => void }).midiSend;
    [60, 64, 67].forEach((note) => send([0x90, note, 110]));
  });
  await expect(resonator.getByLabel("Resonator notes")).toHaveText("C4 E4 G4");
  await expect.poll(async () => (await levelAt(page, 261.63)) - (await levelAt(page, 277.18)),
    { timeout: 15_000 }).toBeGreaterThan(6);
  await page.evaluate(() => {
    const send = (window as unknown as { midiSend: (b: number[]) => void }).midiSend;
    [60, 64, 67].forEach((note) => send([0x80, note, 0]));
  });
  await expect(resonator.getByLabel("Resonator notes")).toHaveText("A3");
});
