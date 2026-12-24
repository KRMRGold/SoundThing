import { expect, test } from "@playwright/test";
import { writeMidiFile } from "../../src/audio/midiFile";
import { dropAudio, readyCanvas, showSettings } from "../fixtures/canvasActions";

test("MIDI import makes Synth + Sequencer, external output sends notes, Export MIDI queues a file", async ({ page }) => {
  test.setTimeout(60_000);
  // Fake Web MIDI with one output that records what SoundThing sends.
  await page.addInitScript(() => {
    const sent: number[][] = [];
    (window as unknown as { __midiSent: number[][] }).__midiSent = sent;
    const output = { id: "fake-out", name: "Fake Synth", state: "connected", type: "output",
      send: (data: number[]) => { sent.push([...data]); } };
    const access = { inputs: new Map(), outputs: new Map([[output.id, output]]),
      addEventListener: () => {}, removeEventListener: () => {} };
    Object.defineProperty(navigator, "requestMIDIAccess",
      { value: async () => access, configurable: true });
  });
  await page.goto("/");
  await readyCanvas(page);
  const bytes = writeMidiFile([
    { name: "Lead", notes: [
      { beat: 0, lengthBeats: 0.5, midi: 60, velocity: 0.9, channel: 0 },
      { beat: 1, lengthBeats: 0.5, midi: 64, velocity: 0.8, channel: 0 },
      { beat: 2, lengthBeats: 1, midi: 67, velocity: 0.8, channel: 0 },
    ] },
    { name: "Bass", notes: [
      { beat: 0, lengthBeats: 1, midi: 36, velocity: 1, channel: 1 },
      { beat: 2, lengthBeats: 1, midi: 38, velocity: 1, channel: 1 },
    ] },
  ], { bpm: 132, meter: { numerator: 4, denominator: 4 } });
  await dropAudio(page, { name: "song.mid", mimeType: "audio/midi", buffer: bytes });

  const sequencer = page.locator(".sequencer-card");
  await expect(sequencer).toContainText("song");
  await expect(sequencer.locator(".sequencer-row")).toHaveCount(2);
  await expect(page.getByText(/Imported song\.mid: 2 tracks at 132 BPM/)).toBeVisible();

  // Enable MIDI + external output in Settings.
  await showSettings(page);
  const settings = page.getByRole("complementary", { name: "Settings", exact: true });
  await settings.getByRole("button", { name: "Enable MIDI", exact: true }).click();
  await expect(settings.getByLabel("MIDI output", { exact: true })).toBeVisible();
  await settings.getByRole("button", { name: "Output off", exact: true }).click();
  await expect(settings.getByRole("button", { name: "Output on", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await settings.getByRole("button", { name: "Close settings", exact: true }).click();

  // Playing the Sequencer sends note-ons to the fake synth.
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => page.evaluate(() =>
    (window as unknown as { __midiSent: number[][] }).__midiSent
      .filter((data) => (data[0] & 0xf0) === 0x90).map((data) => data[1])))
    .toContain(60);
  await page.getByRole("button", { name: "Emergency mute", exact: true }).click();
  await expect.poll(async () => page.evaluate(() =>
    (window as unknown as { __midiSent: number[][] }).__midiSent
      .some((data) => (data[0] & 0xf0) === 0xb0 && data[1] === 123))).toBe(true);

  if (process.env.SOUNDTING_SCREENSHOT) {
    await page.screenshot({ path: process.env.SOUNDTING_SCREENSHOT });
  }

  // Export MIDI queues a .mid download in Files.
  await page.getByRole("button", { name: "Files", exact: true }).click();
  const files = page.getByRole("complementary", { name: "Files", exact: true });
  await files.getByRole("button", { name: "Export MIDI", exact: true }).click();
  await expect(files.getByText(/soundthing-.*\.mid/)).toBeVisible();
});
