import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio } from "../fixtures/canvasActions";

declare global {
  interface Window {
    multiMidi: { send: (bytes: number[], id: string) => void };
  }
}

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 2 }] });

async function voices(page: Page, count: number) {
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices)).toBe(count);
}
async function send(page: Page, bytes: number[], id: string) {
  await page.evaluate(({ bytes, id }) => window.multiMidi.send(bytes, id), { bytes, id });
}

test("every MIDI controller plays at once, unchecking disables one", async ({ page }) => {
  await page.addInitScript(() => {
    const access = new EventTarget();
    const names: Record<string, string> = { keys: "Keys", pads: "Pad controller", knobs: "Knob box" };
    const inputs = new Map(Object.keys(names).map((id) => [id, {
      id, name: names[id], type: "input", state: "connected",
      onmidimessage: null as ((event: { data: Uint8Array }) => void) | null,
    }]));
    Object.defineProperty(access, "inputs", { value: inputs });
    Object.defineProperty(access, "outputs", { value: new Map() });
    Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: async () => access });
    window.multiMidi = { send: (bytes, id) => inputs.get(id)?.onmidimessage?.({ data: Uint8Array.from(bytes) }) };
  });
  await page.goto("/");
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await card.locator(".sound-thing-heading").click();

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("region", { name: "MIDI", exact: true });
  await panel.getByRole("button", { name: "Enable MIDI", exact: true }).click();
  for (const name of ["Keys", "Pad controller", "Knob box"]) {
    await expect(panel.getByRole("checkbox", { name: `MIDI input ${name}` })).toBeChecked();
  }
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "../../your_files/soundthing-multi-midi.png" });
  await page.getByRole("button", { name: "Close settings" }).click();

  // Second controller plays without selecting it first.
  await send(page, [0x90, 60, 100], "pads");
  await voices(page, 1);
  // Same note from the keyboard joins instead of retriggering/cutting:
  // releasing the pads must not stop the held note.
  await send(page, [0x90, 60, 100], "keys");
  await voices(page, 1);
  await send(page, [0x80, 60, 0], "pads");
  await voices(page, 1);
  await send(page, [0x80, 60, 0], "keys");
  await voices(page, 0);
  // A different note from each controller sounds together.
  await send(page, [0x90, 60, 100], "keys");
  await send(page, [0x90, 64, 100], "pads");
  await voices(page, 2);
  await send(page, [0x80, 60, 0], "keys");
  await send(page, [0x80, 64, 0], "pads");
  await voices(page, 0);

  // Unchecking pads silences only that controller; keys keep playing.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await panel.getByRole("checkbox", { name: "MIDI input Pad controller" }).uncheck();
  await page.getByRole("button", { name: "Close settings" }).click();
  await send(page, [0x90, 60, 100], "pads");
  await voices(page, 0);
  await send(page, [0x90, 60, 100], "keys");
  await voices(page, 1);
  await send(page, [0x80, 60, 0], "keys");
  await voices(page, 0);
});
