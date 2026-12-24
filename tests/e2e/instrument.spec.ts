import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, projectAction } from "../fixtures/canvasActions";

declare global {
  interface Window {
    midiTest: {
      requested: MIDIOptions[];
      send: (bytes: number[], id?: string) => void;
      change: (id: string, state: "connected" | "disconnected") => void;
    };
  }
}

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 2 }] });

async function openMidiSettings(page: Page, card?: Locator) {
  await (card ? card.getByRole("button", { name: "MIDI settings", exact: true })
    : page.getByRole("button", { name: "Settings", exact: true })).click();
  return page.getByRole("region", { name: "MIDI", exact: true });
}

function closeSettings(page: Page) {
  return page.getByRole("button", { name: "Close settings" }).click();
}

async function enableMidiInSettings(page: Page, card?: Locator, keepOpen = false) {
  const panel = await openMidiSettings(page, card);
  await panel.getByRole("button", { name: "Enable MIDI", exact: true }).click();
  await expect(panel.getByRole("checkbox", { name: "MIDI input Main keyboard" })).toBeChecked();
  await expect(panel.getByRole("checkbox", { name: "MIDI input Spare keyboard" })).toBeChecked();
  if (!keepOpen) await closeSettings(page);
}

async function installMidi(page: Page, remember = false) {
  await page.addInitScript((remember) => {
    const access = new EventTarget();
    const inputs = new Map(["main", "spare"].map((id) => [id, {
      id, name: id === "main" ? "Main keyboard" : "Spare keyboard", type: "input", state: "connected",
      onmidimessage: null as ((event: { data: Uint8Array }) => void) | null,
    }]));
    const requested: MIDIOptions[] = [];
    Object.defineProperty(access, "inputs", { value: inputs });
    const query = navigator.permissions.query.bind(navigator.permissions);
    Object.defineProperty(navigator.permissions, "query", { configurable: true, value: (descriptor: PermissionDescriptor) => {
      if (descriptor.name !== "midi") return query(descriptor);
      const state = remember && localStorage.getItem("test-midi-permission") === "granted" ? "granted" : "prompt";
      return Promise.resolve(Object.assign(new EventTarget(), { state }));
    } });
    Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: async (options: MIDIOptions) => {
      requested.push(options);
      if (remember) localStorage.setItem("test-midi-permission", "granted");
      return access;
    } });
    window.midiTest = {
      requested,
      send: (bytes, id = "main") => inputs.get(id)?.onmidimessage?.({ data: Uint8Array.from(bytes) }),
      change: (id, state) => {
        const port = inputs.get(id)!;
        port.state = state;
        const event = new Event("statechange");
        Object.defineProperty(event, "port", { value: port });
        access.dispatchEvent(event);
      },
    };
  }, remember);
}

async function addInstrument(page: Page) {
  await page.goto("/");
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  // Merged card: duplicate so tests keep a separate loop card + keys card.
  await page.getByRole("button", { name: "Duplicate with settings" }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const card = page.getByRole("article", { name: "tone.wav", exact: true }).nth(1);
  await card.locator(".sound-thing-heading").click();
  return card;
}

async function voices(page: Page, count: number) {
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices)).toBe(count);
}

async function frequency(page: Page, pitch: number) {
  await expect.poll(() => page.evaluate((target) => {
    const analyser = window.__soundthingTest!;
    return analyser.rms() > 0.015 && Math.abs(analyser.dominantFrequency() - target) < 12;
  }, pitch)).toBe(true);
}

async function send(page: Page, bytes: number[], id?: string) {
  await page.evaluate(({ bytes, id }) => window.midiTest.send(bytes, id), { bytes, id });
}

test("one MIDI button records and overdubs a loop without relearning", async ({ page }) => {
  test.setTimeout(55_000);
  await installMidi(page);
  const instrument = await addInstrument(page);
  await instrument.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await instrument.getByRole("button", { name: "Arm", exact: true }).press("Enter");
  const backing = page.getByRole("article", { name: "tone.wav", exact: true }).first();
  await backing.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await backing.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await frequency(page, 440);
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  await page.getByRole("button", { name: "Fit View", exact: true }).click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await blank.getByRole("button", { name: "Record", exact: true }).click();
  await blank.getByText("MIDI Learn", { exact: true }).click();
  await enableMidiInSettings(page, blank);
  const learn = blank.getByRole("button", { name: "Learn Record", exact: true });
  await learn.click();
  await expect(blank.getByText("Press a MIDI key, pad, or momentary button.", { exact: true })).toBeVisible();
  await send(page, [0xB1, 44, 127]);
  await expect(learn).toHaveText("Ch 2 · CC 44");
  await expect(blank.getByRole("button", { name: "Start loop recording", exact: true })).toBeVisible();
  await send(page, [0xB1, 44, 0]);
  await send(page, [0xB1, 44, 127]);
  await expect(blank.getByText("Recording loop…", { exact: true })).toBeVisible();
  await send(page, [0xB1, 44, 110]);
  await expect(blank.getByText("Recording loop…", { exact: true })).toBeVisible();
  await page.waitForTimeout(250);
  await send(page, [0xB1, 44, 0]);
  await send(page, [0xB1, 44, 127]);

  const take = page.getByRole("article", { name: "Recorded loop.wav", exact: true });
  await expect(take.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(backing.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await backing.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  await frequency(page, 440);
  const overdub = take.getByRole("button", { name: "Add layer", exact: true });
  const undoLayer = take.getByRole("button", { name: "Undo last layer", exact: true });
  await expect(overdub).toBeEnabled();
  await send(page, [0xB1, 44, 110]);
  await expect(overdub).toBeEnabled();
  await send(page, [0x90, 67, 127]);
  await voices(page, 1);
  await send(page, [0xB1, 44, 0]);
  await send(page, [0xB1, 44, 127]);
  await expect(undoLayer).toBeVisible({ timeout: 7500 });
  await send(page, [0x80, 67, 0]);
  await voices(page, 0);
  const layerLevel = () => page.evaluate(() => {
    const { analyser, context } = window.__soundthingTest!;
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(spectrum);
    const bin = Math.round(659.25 * analyser.fftSize / context.sampleRate);
    return Math.max(...spectrum.slice(bin - 2, bin + 3));
  });
  await expect.poll(layerLevel).toBeGreaterThan(-48);

  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect.poll(layerLevel).toBeLessThan(-55);
  await expect(take.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await blank.getByRole("button", { name: "Record", exact: true }).press("Enter");
  await blank.getByText("MIDI Learn", { exact: true }).press("Enter");
  await expect(learn).toHaveText("Ch 2 · CC 44");
});

test("a saved blank-card MIDI binding arms a full fixed-bar microphone take after reopening", async ({ page }, testInfo) => {
  test.setTimeout(50_000);
  await installMidi(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const bpm = page.getByRole("spinbutton", { name: "Master BPM" });
  await bpm.fill("240");
  await bpm.press("Enter");
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await blank.getByRole("button", { name: "Record", exact: true }).click();
  await blank.getByRole("combobox", { name: "Loop input" }).selectOption("mic");
  await blank.getByRole("combobox", { name: "Loop length" }).selectOption("1");
  await blank.getByText("MIDI Learn", { exact: true }).click();
  await enableMidiInSettings(page, blank);
  const learn = blank.getByRole("button", { name: "Learn Record", exact: true });
  await learn.click();
  await send(page, [0x92, 44, 100]);
  await expect(learn).toHaveText("Ch 3 · Note 44");
  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("blank-midi-record.soundthing");
  await (await download).saveAs(path);

  const context = await page.context().browser()!.newContext();
  try {
    const fresh = await context.newPage();
    await installMidi(fresh);
    await fresh.addInitScript(() => {
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        value: async () => {
          const context = new AudioContext();
          const tone = context.createOscillator();
          const gain = context.createGain();
          const output = context.createMediaStreamDestination();
          tone.frequency.value = 660;
          gain.gain.value = 0.25;
          tone.connect(gain).connect(output);
          tone.start();
          await context.resume();
          return output.stream;
        },
      });
    });
    await fresh.goto(page.url());
    const chooser = fresh.waitForEvent("filechooser");
    await projectAction(fresh, "Open project");
    await (await chooser).setFiles(path);
    const reopened = fresh.getByRole("article", { name: "Blank sound", exact: true });
    await reopened.getByRole("button", { name: "Record", exact: true }).click();
    await expect(reopened.getByRole("combobox", { name: "Loop input" })).toHaveValue("mic");
    await expect(reopened.getByRole("combobox", { name: "Loop length" })).toHaveValue("1");
    await reopened.getByText("MIDI Learn", { exact: true }).click();
    await enableMidiInSettings(fresh, reopened);
    const recordBinding = reopened.getByRole("button", { name: "Learn Record", exact: true });
    await expect(recordBinding).toBeEnabled();
    await expect(recordBinding).toHaveText("Ch 3 · Note 44");
    await send(fresh, [0x92, 44, 100]);
    await expect(reopened.getByText("Recording loop…", { exact: true })).toBeVisible();
    await send(fresh, [0x82, 44, 0]);
    await send(fresh, [0x92, 44, 100]);
    const take = fresh.getByRole("article", { name: "Recorded loop.wav", exact: true });
    await expect(take.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect(take.getByText("LENGTH 1.00s", { exact: true })).toBeVisible();
    await frequency(fresh, 660);
    await expect(take.getByRole("combobox", { name: "Record from" })).toHaveValue("mic");
    await take.getByText("MIDI Learn", { exact: true }).press("Enter");
    await expect(take.getByRole("button", { name: "Learn Overdub", exact: true })).toHaveText("Ch 3 · Note 44");
    await expect(take.getByRole("button", { name: "Add layer", exact: true })).toBeEnabled();
    await send(fresh, [0x82, 44, 0]);
    await send(fresh, [0x92, 44, 100]);
    await expect(take.getByRole("button", { name: "Undo last layer", exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("learned MIDI buttons play, overdub, and undo a loop alongside instrument notes", async ({ page }, testInfo) => {
  test.setTimeout(55_000);
  await installMidi(page);
  const instrument = await addInstrument(page);
  await instrument.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await instrument.getByRole("button", { name: "Arm", exact: true }).click();
  const loop = page.getByRole("article", { name: "tone.wav", exact: true }).first();
  const button = (name: string) => loop.getByRole("button", { name, exact: true });
  await loop.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await loop.getByRole("combobox", { name: "Record from" }).selectOption({ label: "Sound card · tone.wav (2)" });
  // Mode=Loop grows the card (DJ sync strip + overdub controls), pushing
  // MIDI Learn under the bottom-left minimap, which intercepts the click
  // until the test times out; open it by keyboard, as elsewhere in this
  // file. (Fit View does not help: both cards already fit the viewport.)
  await loop.getByText("MIDI Learn", { exact: true }).press("Enter");
  await enableMidiInSettings(page, loop, true);
  await page.getByRole("combobox", { name: "MIDI channel" }).selectOption("1");
  await closeSettings(page);

  await button("Learn Play / Stop").click();
  await send(page, [0xB1, 42, 127]);
  await expect(button("Learn Play / Stop")).toHaveText("Ch 2 · CC 42");
  await expect(button("Play")).toBeVisible();
  await send(page, [0xB1, 42, 0]);
  await button("Learn Overdub").click();
  await send(page, [0x90, 40, 100]);
  await expect(button("Learn Overdub")).toHaveText("Ch 1 · Note 40");
  await send(page, [0x80, 40, 0]);
  await button("Learn Undo overdub").press("Enter");
  await send(page, [0xB1, 43, 127]);
  await expect(button("Learn Undo overdub")).toHaveText("Ch 2 · CC 43");
  await send(page, [0xB1, 43, 0]);
  await voices(page, 0);
  // Multi-controller: the spare keyboard's learned button works too.
  await send(page, [0xB1, 42, 127], "spare");
  await expect(button("Pause")).toBeVisible();
  await send(page, [0xB1, 42, 0], "spare");
  await send(page, [0xB1, 42, 127]);
  await expect(button("Play")).toBeVisible();
  await send(page, [0xB1, 42, 0]);
  await send(page, [0xB1, 42, 127]);
  await expect(button("Pause")).toBeVisible();
  await send(page, [0xB1, 42, 110]);
  await expect(button("Pause")).toBeVisible();
  await send(page, [0xB1, 42, 0]);
  await send(page, [0x90, 40, 100]);
  await expect(loop.getByText("Recording layer · one loop", { exact: true })).toBeVisible();
  await voices(page, 0);
  await send(page, [0x90, 67, 110]);
  await voices(page, 1);
  await expect(button("Undo last layer")).toBeVisible({ timeout: 6500 });
  await send(page, [0x80, 67, 0]);
  await voices(page, 0);

  const layerLevel = (target: Page) => target.evaluate(() => {
    const { analyser, context } = window.__soundthingTest!;
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(spectrum);
    const center = Math.round(659.25 * analyser.fftSize / context.sampleRate);
    return Math.max(...spectrum.slice(center - 2, center + 3));
  });
  await expect.poll(() => layerLevel(page)).toBeGreaterThan(-48);

  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("midi-loop.soundthing");
  await (await download).saveAs(path);
  await send(page, [0xB1, 43, 127]);
  await expect(button("Undo last layer")).toHaveCount(0);
  await expect(button("Pause")).toBeVisible();
  await send(page, [0xB1, 42, 127]);
  await expect(button("Play")).toBeVisible();

  const context = await page.context().browser()!.newContext();
  try {
    const fresh = await context.newPage();
    await installMidi(fresh);
    await fresh.goto(page.url());
    const chooser = fresh.waitForEvent("filechooser");
    await projectAction(fresh, "Open project");
    await (await chooser).setFiles(path);
    const reopened = fresh.getByRole("article", { name: "tone.wav", exact: true }).first();
    await expect(reopened.getByRole("combobox", { name: "Record from" }).locator("option:checked"))
      .toHaveText("Sound card · tone.wav (2)");
    await reopened.getByText("MIDI Learn", { exact: true }).press("Enter");
    await enableMidiInSettings(fresh, reopened);
    const learnedOverdub = reopened.getByRole("button", { name: "Learn Overdub", exact: true });
    await expect(learnedOverdub).toHaveText("Ch 1 · Note 40");
    await expect(learnedOverdub).toBeEnabled();
    await send(fresh, [0xB1, 42, 127]);
    await expect(reopened.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect.poll(() => layerLevel(fresh)).toBeGreaterThan(-48);
    await send(fresh, [0xB1, 43, 127]);
    await expect.poll(() => layerLevel(fresh)).toBeLessThan(-55);
    await expect(reopened.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await reopened.getByRole("button", { name: "Clear Play / Stop binding", exact: true }).click();
    await send(fresh, [0xB1, 42, 0]);
    await send(fresh, [0xB1, 42, 127]);
    await expect(reopened.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("a saved browser MIDI grant reconnects after reload without asking again", async ({ page }) => {
  await installMidi(page, true);
  const card = await addInstrument(page);
  await card.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await expect(page.locator(".toolbar").getByRole("button", { name: "Enable MIDI" })).toHaveCount(0);
  await enableMidiInSettings(page);
  const saved = page.waitForEvent("download");
  await projectAction(page, "Save");
  await saved;
  await page.reload();
  const midiSettings = await openMidiSettings(page);
  await expect(midiSettings.getByRole("checkbox", { name: "MIDI input Main keyboard" })).toBeChecked();
  await expect(midiSettings.getByRole("button", { name: "Enable MIDI" })).toHaveCount(0);
  await closeSettings(page);
  expect(await page.evaluate(() => window.midiTest.requested)).toEqual([{ sysex: false }]);
  await page.getByRole("button", { name: /fit view/i }).click();
  await card.getByRole("button", { name: "Arm" }).click();
  await send(page, [0x90, 60, 127]);
  await frequency(page, 440);
  await send(page, [0x80, 60, 0]);
  await voices(page, 0);
});

test("creates a shared-source instrument, plays it from computer keys, and keeps sampler playback quiet in the UI", async ({ page }) => {
  const card = await addInstrument(page);
  await expect(card.getByText("Keys", { exact: true })).toBeVisible();
  await expect(card.locator("details[open]")).toHaveCount(0);
  await card.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await page.keyboard.down("k");
  await expect(card.locator('[data-note="72"]')).toHaveAttribute("data-held", "true");
  await expect(card.locator(".waveform-activity")).toBeVisible();
  await expect(card.getByLabel("Last note")).toHaveText("K · C5");
  await frequency(page, 880);
  await page.keyboard.up("k");
  await expect(card.locator('[data-note="72"]')).not.toHaveAttribute("data-held", "true");
  await voices(page, 0);
  await expect(card.locator(".waveform-activity")).toHaveCount(0);
  expect(await page.evaluate(() => window.__soundthingTest!.inspectEngine().sources.length)).toBe(1);
  const sample = page.getByRole("article", { name: "tone.wav", exact: true }).first();
  await sample.getByRole("button", { name: "Play", exact: true }).click();
  await expect(sample.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(sample.locator(".waveform-activity")).toBeVisible();
  await expect(page.getByText(/Audio starts only after/)).toHaveCount(0);
});

test("WASD pans the canvas even with an instrument armed and never plays it", async ({ page }) => {
  const card = await addInstrument(page);
  await card.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await card.getByRole("button", { name: "Arm", exact: true }).click();
  // Piano strip claims only the surviving computer keys.
  const claimed = await card.locator(".instrument-keys kbd").allTextContents();
  expect(claimed.map((key) => key.trim()).filter(Boolean)).toEqual(["E", "F", "T", "G", "Y", "H", "U", "J", "K"]);
  const transform = () => page.locator(".react-flow__viewport").evaluate(
    (el) => (el as HTMLElement).style.transform);
  for (const key of ["w", "a", "s", "d"]) {
    const before = await transform();
    await page.keyboard.press(key);
    await expect.poll(transform).not.toBe(before);
    await voices(page, 0);
    await expect(card.locator('[data-held="true"]')).toHaveCount(0);
  }
  // Other keys still play their old notes.
  await page.keyboard.down("e");
  await expect(card.locator('[data-note="63"]')).toHaveAttribute("data-held", "true");
  await expect(card.getByLabel("Last note")).toHaveText("E · D♯4");
  await page.keyboard.up("e");
  await voices(page, 0);
});

test("the on-card piano plays its own instrument and releases held notes", async ({ page }) => {
  const first = await addInstrument(page);
  await first.getByRole("button", { name: "Create another sound thing" }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const second = page.getByRole("article", { name: "tone.wav", exact: true }).nth(2);
  await second.getByRole("button", { name: "Play C3", exact: true }).click({ modifiers: ["Alt"] });
  await second.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await first.getByRole("button", { name: "Arm" }).click();

  const key = second.getByRole("button", { name: "Play C4", exact: true });
  await key.hover();
  await page.mouse.down();
  await expect(key).toHaveAttribute("data-held", "true");
  await expect(second.getByLabel("Last note")).toHaveText("Piano · C4");
  await expect(second.locator(".waveform-activity")).toBeVisible();
  await expect(first.locator(".waveform-activity")).toHaveCount(0);
  await frequency(page, 880);
  await page.mouse.move(4, 4);
  await page.mouse.up();
  await expect(key).not.toHaveAttribute("data-held", "true");
  await voices(page, 0);
  await expect(second.locator(".waveform-activity")).toHaveCount(0);
  await expect(first.getByRole("button", { name: "Arm" })).toHaveAttribute("aria-pressed", "true");

  await key.focus();
  await page.keyboard.down("Space");
  await expect(key).toHaveAttribute("data-held", "true");
  await frequency(page, 880);
  await page.keyboard.up("Space");
  await voices(page, 0);
  await expect(key).not.toHaveAttribute("data-held", "true");
});

test("the instrument Pitch knob retunes a held note and MIDI bend applies on top", async ({ page }) => {
  await installMidi(page);
  const card = await addInstrument(page);
  await card.getByRole("button", { name: "Play D4", exact: true }).click({ modifiers: ["Alt"] });
  await expect(card.locator('[data-note="62"]')).toHaveAttribute("data-root", "true");
  await card.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await card.getByRole("slider", { name: "Fade In", exact: true }).press("ArrowRight");
  await expect(card.locator(".waveform-fade-line.in")).toBeVisible();
  await enableMidiInSettings(page);
  await send(page, [0x90, 62, 127]);
  await expect(card.getByLabel("Last note")).toHaveText("MIDI · D4");
  await expect(card.locator(".waveform-activity")).toBeVisible();
  await frequency(page, 440);
  const pitch = card.getByRole("slider", { name: "Pitch", exact: true });
  await pitch.press("ArrowRight");
  await expect(pitch).toHaveValue("1");
  await frequency(page, 440 * 2 ** (1 / 12));
  await expect(card.locator('[data-note="62"]')).toHaveAttribute("data-held", "true");
  await send(page, [0xe0, 127, 127]);
  await frequency(page, 440 * 2 ** (3 / 12));
  await expect(pitch).toHaveValue("1");
  await send(page, [0xe0, 0, 64]);
  await frequency(page, 440 * 2 ** (1 / 12));
  await send(page, [0x80, 62, 0]);
  await voices(page, 0);
});

test("MIDI follows the armed instrument first, then selection, and velocity-zero releases the note", async ({ page }) => {
  await installMidi(page);
  const instruments = await addInstrument(page);
  await instruments.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await instruments.getByRole("button", { name: "Create another sound thing" }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const all = page.getByRole("article", { name: "tone.wav", exact: true });
  const first = all.nth(1);
  const second = all.nth(2);
  await second.getByRole("button", { name: "Play C3", exact: true }).click({ modifiers: ["Alt"] });
  await first.getByRole("button", { name: "Arm" }).click();
  await second.locator(".sound-thing-heading").click();
  expect(await page.evaluate(() => window.midiTest.requested)).toEqual([]);
  await enableMidiInSettings(page);
  // Since 0.82 the header is stable: every instrument shows the MIDI/Keys
  // badge and only the receiver's badge is active.
  await expect(first.locator(".instrument-receiver.active")).toHaveText("MIDI");
  await expect(second.locator(".instrument-receiver.active")).toHaveCount(0);
  expect(await page.evaluate(() => window.midiTest.requested)).toEqual([{ sysex: false }]);

  await send(page, [0x90, 60, 127]);
  await frequency(page, 440);
  await first.getByRole("button", { name: "Arm" }).click();
  await page.locator(".react-flow__pane").click({ position: { x: 20, y: 80 } });
  await second.locator(".sound-thing-heading strong").click();
  await voices(page, 0);
  await expect(second.locator(".instrument-receiver.active")).toHaveText("MIDI");
  await expect(first.locator(".instrument-receiver.active")).toHaveCount(0);
  await send(page, [0x90, 60, 127]);
  await frequency(page, 880);
  await send(page, [0x90, 60, 0]);
  await voices(page, 0);
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.001);
  await page.locator(".react-flow__pane").click({ position: { x: 20, y: 80 } });
  await openMidiSettings(page);
  await expect(page.getByText("Select or arm a sound card")).toBeVisible();
  await send(page, [0x90, 60, 127]);
  await voices(page, 0);
});

test("filters channels, preserves hardware MIDI across blur and hidden tabs, and releases on disconnect and page hide", async ({ page }) => {
  await installMidi(page);
  const card = await addInstrument(page);
  await card.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await card.getByRole("combobox", { name: "Polyphony" }).selectOption("4");
  await enableMidiInSettings(page, undefined, true);
  const channel = page.getByRole("combobox", { name: "MIDI channel" });
  await expect(channel).toHaveValue("0");
  await channel.selectOption("2");
  await send(page, [0x90, 60, 100]);
  await voices(page, 0);
  await page.evaluate(() => [60, 64, 67, 65, 69, 72].forEach((note) => window.midiTest.send([0x91, note, 100])));
  await voices(page, 4);
  await page.evaluate(() => window.midiTest.change("main", "disconnected"));
  await voices(page, 0);
  // Multi-controller: main disconnects, spare stays checked; main
  // reconnecting rejoins alongside spare instead of replacing it.
  await expect(page.getByRole("checkbox", { name: "MIDI input Main keyboard" })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "MIDI input Spare keyboard" })).toBeChecked();
  await page.evaluate(() => window.midiTest.change("main", "connected"));
  await expect(page.getByRole("checkbox", { name: "MIDI input Main keyboard" })).toBeChecked();
  await closeSettings(page);
  await send(page, [0x91, 60, 100], "spare");
  await voices(page, 1);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await voices(page, 1);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await voices(page, 1);
  await send(page, [0x81, 60, 0], "spare");
  await voices(page, 0);
  await send(page, [0x91, 64, 100], "spare");
  await voices(page, 1);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  await voices(page, 0);
});

test("restores instrument settings across reload and portable reopen", async ({ page }) => {
  const card = await addInstrument(page);
  await card.getByRole("button", { name: "Play D3", exact: true }).click({ modifiers: ["Alt"] });
  await card.getByRole("combobox", { name: "Polyphony" }).selectOption("3");
  await card.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await card.getByRole("slider", { name: "Pitch", exact: true }).press("ArrowLeft");
  await card.getByRole("slider", { name: "Fade Out", exact: true }).press("ArrowRight");
  await expect(card.getByRole("img", { name: /Envelope graph: attack 5 milliseconds/ })).toBeVisible();
  await card.getByRole("slider", { name: "Decay" }).press("End");
  await card.getByRole("slider", { name: "Sustain" }).press("Home");
  await expect(card.getByRole("img", { name: /Envelope graph:.*decay 2000 milliseconds, sustain 0 percent/ })).toBeVisible();
  await card.getByRole("slider", { name: "Velocity", exact: true }).press("Home");
  const pendingDownload = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = await (await pendingDownload).path();
  await page.reload();
  await expect(card.getByLabel("Root note", { exact: true })).toHaveText("D3");
  await expect(card.getByRole("combobox", { name: "Polyphony" })).toHaveValue("3");
  const picker = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await picker).setFiles({ name: "instrument.soundthing", mimeType: "application/zip", buffer: await readFile(path) });
  await expect(page.getByText(/Opened instrument\.soundthing/)).toBeVisible();
  await expect(card.getByRole("combobox", { name: "Hold" })).toHaveValue("loop");
  await expect(card.getByRole("slider", { name: "Pitch", exact: true })).toHaveValue("-1");
  await expect(card.getByRole("slider", { name: "Fade Out", exact: true })).toHaveValue("0.005");
  await expect(card.getByRole("slider", { name: "Decay", exact: true })).toHaveValue("2");
  await expect(card.getByRole("slider", { name: "Sustain" })).toHaveValue("0");
  await expect(card.getByRole("slider", { name: "Velocity", exact: true })).toHaveValue("0");
});

test("reports unavailable MIDI and still lets a computer key play", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "requestMIDIAccess", { value: undefined }));
  await addInstrument(page);
  const panel = await openMidiSettings(page);
  await panel.getByRole("button", { name: "Enable MIDI" }).click();
  await expect(page.getByText("MIDI input is unavailable in this browser.")).toBeVisible();
  await closeSettings(page);
  await page.keyboard.press("k");
  await frequency(page, 880);
  await voices(page, 0);
});

test("MIDI velocity changes the level and sensitivity zero gives a fixed level", async ({ page }) => {
  await installMidi(page);
  const card = await addInstrument(page);
  await card.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await enableMidiInSettings(page);
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await send(page, [0x90, 60, 20]);
  await expect.poll(rms).toBeGreaterThan(0.005);
  expect(await rms()).toBeLessThan(0.025);
  await send(page, [0x80, 60, 0]);
  await voices(page, 0);
  await card.getByRole("slider", { name: "Velocity", exact: true }).press("Home");
  await send(page, [0x90, 60, 20]);
  await expect.poll(rms).toBeGreaterThan(0.045);
  await send(page, [0x80, 60, 0]);
  await voices(page, 0);
});

 test("instrument pitch supports saving and recalling its knob position", async ({ page }) => {
  await installMidi(page);
  const card = await addInstrument(page);
  const pitch = card.getByRole("slider", { name: "Pitch", exact: true });
  await pitch.press("ArrowRight");
  await pitch.press("Alt+b");
  await pitch.press("ArrowRight");
  await card.getByRole("button", { name: "Recall Pitch bookmark 1" }).click();
  await expect(pitch).toHaveValue("1");
});

test("note wire layers two sound cards from one keyboard", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, [
    { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) },
    { name: "tone2.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) },
  ]);
  await page.getByRole("button", { name: /fit view/i }).click();
  const first = page.getByRole("article", { name: "tone.wav", exact: true });
  const second = page.getByRole("article", { name: "tone2.wav", exact: true });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  // At fit zoom the tall merged card's Notes picker opens under the
  // MiniMap, which intercepts the checkbox click; zoom to the card
  // first so the picker is clear of it.
  await first.locator(".sound-thing-heading strong").click();
  await page.getByRole("button", { name: "Zoom selection", exact: true }).click();
  // Link first -> second through the Notes picker.
  await first.getByText(/Notes ·/).click();
  await first.getByLabel("tone2.wav", { exact: true }).check();
  await expect(first.getByText("Notes · tone2.wav")).toBeVisible();
  await expect(page.locator(".note-wire")).toHaveCount(1);
  await first.getByText("Notes · tone2.wav").click();
  await page.screenshot({ path: "../../your_files/soundthing-note-wires.png" });
  // Back to fit so the second card is mounted for its Hold control.
  await page.getByRole("button", { name: /fit view/i }).click();
  await first.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await second.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await first.getByRole("button", { name: "Arm", exact: true }).press("Enter");
  await page.keyboard.down("k");
  await voices(page, 2);
  await page.keyboard.up("k");
  await voices(page, 0);
});
