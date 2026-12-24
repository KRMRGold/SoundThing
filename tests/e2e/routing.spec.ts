import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, projectAction } from "../fixtures/canvasActions";

const wav = makeToneWav({ segments: [{ freq: 440, seconds: 4 }] });

async function importTone(page: Page, name = "route-tone.wav", audio = wav) {
  await dropAudio(page, { name, mimeType: "audio/wav", buffer: Buffer.from(audio) });
  const card = page.getByRole("article", { name, exact: true });
  await expect(card).toBeVisible();
  return card;
}


async function chooseOutput(card: Locator, label: string) {
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  // Keyboard path: after Fit, the taller merged card can put this
  // summary/panel partly under the MiniMap (see fixBundle chooseOutput).
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: label, exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");
}

async function fit(page: Page) {
  await page.getByRole("button", { name: "Fit View" }).click();
  // Wait for the viewport to stop moving: on a slow CI runner the fit
  // animation outlasts the click, and bounding boxes taken mid-flight
  // make the following synthetic drag miss its port/body (CI #461).
  await expect.poll(async () => {
    const read = () => page.locator(".react-flow__viewport")
      .evaluate((el: HTMLElement) => el.style.transform);
    const first = await read();
    await page.waitForTimeout(150);
    return (await read()) === first;
  }, { timeout: 10_000 }).toBe(true);
}

// Drag a port onto a card body. On a slow CI runner pointermove
// events can be coalesced or processed late, so do not release until
// the app acknowledges the drop: the target card itself (not just
// any card) must carry the wire-drop-target highlight. Keep nudging
// inside the body — re-reading its box each time, since reveal/
// separation layout may still be moving it — until it does. The
// assertion stays the same: highlight, then a live wire.
async function dragWireToBody(page: Page, source: Locator, handleId: string, target: Locator) {
  const edges = page.locator(".react-flow__edge");
  const before = await edges.count();
  const targetId = await target.evaluate(
    (el) => el.closest(".react-flow__node")?.getAttribute("data-id"));
  const highlightedTarget = () => page.evaluate((id) =>
    document.querySelector(".react-flow__node.wire-drop-target")
      ?.getAttribute("data-id") === id, targetId);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await fit(page);
    const handle = source.locator(`[data-handleid="${handleId}"]`);
    // Wait until the handle center actually hit-tests to the handle:
    // a neighbouring card/port label over it means mouse.down drags
    // the card instead of starting a wire (note-out, CI #473).
    await expect.poll(async () => {
      const box = await handle.boundingBox();
      if (!box) return false;
      return page.evaluate(({ x, y, id }) =>
        document.elementFromPoint(x, y)?.closest("[data-handleid]")
          ?.getAttribute("data-handleid") === id,
        { x: box.x + box.width / 2, y: box.y + box.height / 2, id: handleId });
    }, { timeout: 10_000 }).toBe(true);
    const from = (await handle.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2, { steps: 4 });
    await page.waitForTimeout(300);
    await page.mouse.down();
    let acknowledged = false;
    const deadline = Date.now() + 12_000;
    for (let nudge = 0; nudge < 40 && !acknowledged && Date.now() < deadline; nudge++) {
      const body = await target.boundingBox();
      if (!body) { await page.waitForTimeout(200); continue; }
      // Wander slightly inside the body so each move is a fresh
      // pointermove the app must re-evaluate.
      const dx = (nudge % 5 - 2) * 4;
      const dy = (Math.floor(nudge / 5) % 5 - 2) * 4;
      await page.mouse.move(body.x + body.width / 2 + dx, body.y + body.height / 2 + dy,
        { steps: 8 });
      acknowledged = await expect.poll(highlightedTarget, { timeout: 500 })
        .toBe(true).then(() => true, () => false);
    }
    // Settle: a final small move + pause lets React Flow process the
    // drag state before release; releasing immediately after the
    // highlight poll can leave the connection drag dangling on a
    // slow runner (pointerup never ends it, CI #471).
    const body = await target.boundingBox();
    if (body) {
      await page.mouse.move(body.x + body.width / 2 + 2, body.y + body.height / 2 + 2, { steps: 4 });
      await page.waitForTimeout(400);
      await page.mouse.move(body.x + body.width / 2, body.y + body.height / 2, { steps: 4 });
      await page.waitForTimeout(200);
    }
    await page.mouse.up();
    const connected = await expect.poll(() => edges.count(), { timeout: 3_000 })
      .toBeGreaterThan(before).then(() => true, () => false);
    if (connected) return;
    await page.waitForTimeout(300);
  }
  await expect(edges).toHaveCount(before + 1);
}

function masterRms(page: Page) {
  return page.evaluate(() => window.__soundthingTest!.rms());
}

function scopeHeight(canvas: Locator) {
  return canvas.evaluate((node: HTMLCanvasElement) => {
    const { width, height } = node;
    const image = node.getContext("2d")!.getImageData(0, 0, width, height).data;
    let top = height;
    let bottom = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (image[(y * width + x) * 4 + 3] >= 128) {
          top = Math.min(top, y);
          bottom = y;
          break;
        }
      }
    }
    return bottom - top + 1;
  });
}

async function wireCards(page: Page, source: Locator, target: Locator, fromKind = "audio", toKind = fromKind) {
  const from = (await source.locator(`[data-handleid="${fromKind}-out"]`).boundingBox())!;
  const to = (await target.locator(`[data-handleid="${toKind}-in"]`).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
}

// Measure the fixture's exact frequency rather than the nearest FFT bin.
// A Hann window rejects energy from the other tone; a median rejects a loop
// seam or a partially populated analyser buffer without relaxing dB tolerances.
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

async function readOutputPeaks(page: Page, soundIds: string[], threshold = 0.012) {
  return page.evaluate(async ({ soundIds, threshold }) => {
    const { getCardInput } = await import("/src/audio/cardMixer.ts");
    const { analyser, context } = window.__soundthingTest!;
    await context.resume();
    const raw = context.rawContext as AudioContext;
    const name = `output-probe-${crypto.randomUUID()}`;
    const url = URL.createObjectURL(new Blob([`
      class OutputProbe extends AudioWorkletProcessor {
        constructor({ processorOptions: { start, length } }) {
          super();
          this.start = start;
          this.samples = new Float32Array(length);
          this.done = false;
        }
        process(inputs, outputs) {
          if (this.done) return false;
          const bus = inputs[0]?.[0];
          const frames = outputs[0][0].length;
          for (let i = 0; bus && i < frames; i++) {
            const index = currentFrame + i - this.start;
            if (index >= 0 && index < this.samples.length) this.samples[index] = bus[i];
          }
          if (currentFrame + frames < this.start + this.samples.length) return true;
          this.done = true;
          this.port.postMessage(this.samples, [this.samples.buffer]);
          return false;
        }
      }
      registerProcessor("${name}", OutputProbe);
    `], { type: "text/javascript" }));
    try {
      await raw.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const sampleRate = raw.sampleRate;
    const audio = raw.createBuffer(1, Math.round(sampleRate * 0.008), sampleRate);
    const wave = audio.getChannelData(0);
    for (let index = 0; index < wave.length; index++) {
      wave[index] = 0.4 * Math.sin(2 * Math.PI * 440 * index / sampleRate) * Math.sin(Math.PI * index / wave.length) ** 2;
    }
    const source = raw.createBufferSource();
    source.buffer = audio;
    const at = raw.currentTime + 0.15;
    const monitor = context.createAudioWorkletNode(name, {
      outputChannelCount: [1],
      processorOptions: { start: Math.round((at - 0.02) * sampleRate), length: Math.round(sampleRate * 1.22) },
    });
    try {
      const data = new Promise<Float32Array>((resolve, reject) => {
        monitor.port.onmessage = ({ data }) => resolve(data);
        monitor.onprocessorerror = () => reject(new Error("Could not capture the mixer output."));
      });
      analyser.connect(monitor);
      monitor.connect(raw.destination);
      for (const id of soundIds) source.connect(getCardInput(id) as AudioNode);
      source.start(at);
      const samples = await data;
      const peaks: { time: number; amplitude: number }[] = [];
      let last = -Infinity;
      for (let index = 0; index < samples.length; index++) {
        const amplitude = Math.abs(samples[index]);
        if (amplitude < threshold) continue;
        const time = index / sampleRate - 0.02;
        if (time - last > 0.025) peaks.push({ time, amplitude });
        else if (amplitude > peaks[peaks.length - 1].amplitude) peaks[peaks.length - 1] = { time, amplitude };
        last = time;
      }
      return peaks;
    } finally {
      analyser.disconnect(monitor);
      monitor.disconnect();
      monitor.port.close();
      source.disconnect();
    }
  }, { soundIds, threshold });
}

test("distortion adds harmonics, compressor controls level and their chain reopens", async ({ page }, testInfo) => {
  await page.goto("/");
  const source = await importTone(page);
  await source.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  await add.selectOption("Drive");
  await add.selectOption("Compressor");
  const distortion = page.getByRole("article", { name: "Drive 1", exact: true });
  const compressor = page.getByRole("article", { name: "Compressor 1", exact: true });
  const knob = (card: Locator, name: string) => card.getByRole("slider", { name, exact: true });
  const output = (card: Locator) => card.locator("details.card-output summary[aria-label='Audio output']");
  await chooseOutput(source, "Drive 1");
  await knob(distortion, "Drive").fill("30");
  await knob(distortion, "Tone").fill("16000");
  await knob(distortion, "Output level").fill("-12");
  const mix = knob(distortion, "Wet / dry");
  await mix.fill("100");
  await fit(page);
  await source.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => levelAt(page, 1320)).toBeGreaterThan(-35);
  await mix.fill("0");
  await expect.poll(() => levelAt(page, 1320)).toBeLessThan(-65);
  await mix.fill("80");

  const bypass = distortion.getByRole("button", { name: "Bypass", exact: true });
  await bypass.press("Enter");
  const dry = 0.25 * 10 ** (-6 / 20) / Math.SQRT2;
  await expect.poll(async () => Math.abs(await masterRms(page) - dry)).toBeLessThan(0.008);
  await chooseOutput(distortion, "Compressor 1");
  await knob(compressor, "Threshold").fill("-36");
  await knob(compressor, "Ratio").fill("10");
  await knob(compressor, "Attack").fill("5");
  await knob(compressor, "Release").fill("180");
  await expect.poll(() => masterRms(page)).toBeLessThan(dry / 2);
  await knob(compressor, "Makeup gain").fill("12");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(dry * 0.55);
  await expect(source.getByRole("button", { name: "Pause", exact: true })).toBeVisible();

  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  const archivePath = testInfo.outputPath("dynamics.soundthing");
  await (await download).saveAs(archivePath);
  const stored = await readProjectFile(new File([new Uint8Array(await readFile(archivePath))], "dynamics.soundthing"));
  expect(stored.routing?.dynamics?.map(card => card.settings.type)).toEqual(["distortion", "compressor"]);
  expect(stored.routing?.routes).toHaveLength(2);
  const chooser = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await chooser).setFiles(archivePath);
  await expect(page.getByText(/Opened dynamics\.soundthing/)).toBeVisible();
  await expect(knob(distortion, "Wet / dry")).toHaveValue("80");
  await expect(knob(compressor, "Makeup gain")).toHaveValue("12");
  await expect(output(source)).toContainText("Drive 1");
  await expect(output(distortion)).toContainText("Compressor 1");
});

test("wires a playing sampler to an audible filter and restores saved routing", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const sound = await importTone(page);
  await sound.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await fit(page);
  const effect = page.getByRole("article", { name: "Filter 1", exact: true });
  const cutoff = effect.getByRole("slider", { name: "Cutoff" });
  await cutoff.press("Home");
  await expect(cutoff).toHaveAttribute("aria-valuetext", "20 Hz");
  await sound.getByRole("button", { name: "Play", exact: true }).click();
  const dry = 0.25 * 10 ** (-6 / 20) / Math.SQRT2;
  await expect.poll(async () => Math.abs(await masterRms(page) - dry)).toBeLessThan(0.01);

  await wireCards(page, sound, effect);
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(1);
  await expect(sound.locator("details.card-output summary[aria-label='Audio output']")).toContainText("Filter 1");
  await expect.poll(() => masterRms(page)).toBeLessThan(dry / 20);
  await expect(sound.getByRole("button", { name: "Pause", exact: true })).toBeVisible();

  await effect.getByRole("button", { name: "Bypass" }).click();
  await expect.poll(async () => Math.abs(await masterRms(page) - dry)).toBeLessThan(0.015);
  await effect.getByRole("button", { name: "Bypass" }).click();
  await effect.getByRole("button", { name: "Delete card" }).click();
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(0);
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.04);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(1);
  await expect.poll(() => masterRms(page)).toBeLessThan(dry / 20);
  await sound.getByRole("button", { name: "Stop", exact: true }).click();

  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("fixture-routing.soundthing");
  await (await download).saveAs(path);
  await page.reload();
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(1);
  await expect(cutoff).toHaveAttribute("aria-valuetext", "20 Hz");

  const context = await page.context().browser()!.newContext();
  try {
    const fresh = await context.newPage();
    await fresh.goto(page.url());
    const picker = fresh.waitForEvent("filechooser");
    await projectAction(fresh, "Open project");
    await (await picker).setFiles(path);
    await expect(fresh.locator(".react-flow__edge.audio-wire")).toHaveCount(1);
    await expect(fresh.getByRole("slider", { name: "Cutoff" })).toHaveAttribute("aria-valuetext", "20 Hz");
    await expect(fresh.getByRole("combobox", { name: "Filter type" })).toHaveValue("lowpass");
    await fit(fresh);
    await fresh.getByRole("button", { name: "Play", exact: true }).click();
    await expect(fresh.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect.poll(() => masterRms(fresh)).toBeLessThan(dry / 20);
    await fresh.getByRole("button", { name: "Bypass" }).click();
    await expect.poll(() => masterRms(fresh)).toBeGreaterThan(0.04);
  } finally {
    await context.close();
  }
});

test("deleting two selected filters reroutes a live loop to Master and Undo restores both wires", async ({ page }) => {
  await page.goto("/");
  const sound = await importTone(page);
  await sound.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  await add.selectOption("Filter");
  await add.selectOption("Filter");
  await fit(page);
  const first = page.getByRole("article", { name: "Filter 1", exact: true });
  const second = page.getByRole("article", { name: "Filter 2", exact: true });
  const output = sound.locator("details.card-output summary[aria-label='Audio output']");
  const wires = page.locator(".react-flow__edge.audio-wire");
  await first.getByRole("slider", { name: "Cutoff" }).press("Home");
  await chooseOutput(sound, "Filter 1");
  await chooseOutput(first, "Filter 2");
  await expect(wires).toHaveCount(2);
  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect(sound.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await first.locator(".sound-thing-heading").click();
  await second.locator(".sound-thing-heading").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(2);
  await page.keyboard.press("Delete");
  await expect(wires).toHaveCount(0);
  await expect(output).toHaveCount(0);
  await expect(page.locator(".react-flow__node")).toHaveCount(1);
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.04);
  await page.keyboard.press("Control+z");
  await expect(wires).toHaveCount(2);
  await expect(output).toContainText("Filter 1");
  await expect(sound.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect.poll(() => masterRms(page)).toBeLessThan(0.005);
});

test("dropping a wire on a card body connects it, with a drop-target highlight", async ({ page }) => {
  await page.goto("/");
  const sound = await importTone(page);
  await sound.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await fit(page);
  const effect = page.getByRole("article", { name: "Filter 1", exact: true });
  await effect.getByRole("slider", { name: "Cutoff" }).press("Home");
  await sound.getByRole("button", { name: "Play", exact: true }).click();
  const dry = 0.25 * 10 ** (-6 / 20) / Math.SQRT2;
  await expect.poll(async () => Math.abs(await masterRms(page) - dry)).toBeLessThan(0.01);

  // Drag the audio output onto the middle of the effect card body,
  // nowhere near its input port.
  await dragWireToBody(page, sound, "audio-out", effect);
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(1);
  await expect(sound.locator("details.card-output summary[aria-label='Audio output']")).toContainText("Filter 1");
  // The wire is live: the 20 Hz filter swallows the playing tone.
  await expect.poll(() => masterRms(page)).toBeLessThan(dry / 20);
});

test("dropping a note wire on another card body connects it", async ({ page }) => {
  await page.goto("/");
  const first = await importTone(page, "note-one.wav");
  const second = await importTone(page, "note-two.wav");
  await fit(page);
  await dragWireToBody(page, first, "note-out", second);
  await expect(page.locator(".react-flow__edge.note-wire")).toHaveCount(1);
});

test("chains filters live, allows protected feedback, and restores the chain on reopen", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const sound = await importTone(page);
  await sound.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  await add.selectOption("Filter");
  await add.selectOption("Filter");
  await fit(page);
  const first = page.getByRole("article", { name: "Filter 1", exact: true });
  const second = page.getByRole("article", { name: "Filter 2", exact: true });
  const output = (card: Locator) => card.locator("details.card-output summary[aria-label='Audio output']");
  const bypass = (card: Locator) => card.getByRole("button", { name: "Bypass", exact: true });
  const wires = page.locator(".react-flow__edge.audio-wire");
  await first.getByRole("slider", { name: "Cutoff" }).press("Home");
  await second.getByRole("slider", { name: "Cutoff" }).press("Home");
  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.04);
  await chooseOutput(sound, "Filter 1");
  await wireCards(page, first, second);
  await expect(wires).toHaveCount(2);
  await expect(output(first)).toContainText("Filter 2");
  await wireCards(page, second, first);
  await expect(wires).toHaveCount(3);
  await expect(output(second)).toContainText("Master + Filter 1");
  await expect.poll(() => masterRms(page)).toBeLessThan(0.005);
  await bypass(first).press("Enter");
  await expect.poll(() => masterRms(page)).toBeLessThan(0.005);
  await bypass(second).press("Enter");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.04);
  await bypass(first).press("Enter");
  await expect.poll(() => masterRms(page)).toBeLessThan(0.005);
  await bypass(second).press("Enter");

  await first.getByRole("button", { name: "Delete card", exact: true }).press("Enter");
  await expect(wires).toHaveCount(1);
  await expect(output(sound)).toContainText("Filter 2");
  await expect.poll(() => masterRms(page)).toBeLessThan(0.005);
  await expect(sound.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(wires).toHaveCount(3);
  await expect(output(first)).toContainText("Filter 2");

  const saved = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("filter-chain.soundthing");
  await (await saved).saveAs(path);
  await page.reload();
  await expect(wires).toHaveCount(3);
  const chooser = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await chooser).setFiles(path);
  await expect(page.getByText(/Opened filter-chain\.soundthing/)).toBeVisible();
  await expect(output(first)).toContainText("Filter 2");
  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await bypass(first).press("Enter");
  await expect.poll(() => masterRms(page)).toBeLessThan(0.005);
  await bypass(second).press("Enter");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.04);
});

test("a Delay in an effects chain repeats on the master beat and restores its settings", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const sound = await importTone(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Delay");
  await fit(page);
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  const delay = page.getByRole("article", { name: "Delay 1", exact: true });
  const time = delay.getByRole("combobox", { name: "Delay time", exact: true });
  const readout = delay.getByLabel("Delay interval", { exact: true });
  const feedback = delay.getByRole("slider", { name: "Feedback", exact: true });
  const mix = delay.getByRole("slider", { name: "Mix", exact: true });
  const bypass = delay.getByRole("button", { name: "Bypass", exact: true });
  await chooseOutput(sound, "Filter 1");
  await wireCards(page, filter, delay);
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(2);
  await expect(delay.locator("details.card-output summary[aria-label='Audio output']")).toContainText("Master");
  await feedback.fill("50");
  await mix.fill("50");

  const soundId = await sound.evaluate((node) => node.closest(".react-flow__node")!.getAttribute("data-id")!);
  const expectEchoes = async (interval: number) => {
    const peaks = await readOutputPeaks(page, [soundId]);
    expect(peaks.length).toBeGreaterThanOrEqual(3);
    expect(Math.abs(peaks[0].time)).toBeLessThan(0.015);
    expect(peaks[1].time - peaks[0].time).toBeCloseTo(interval, 2);
    expect(peaks[2].time - peaks[1].time).toBeCloseTo(interval, 2);
    expect(peaks[2].amplitude / peaks[1].amplitude).toBeCloseTo(0.5, 1);
  };
  await expect(readout).toHaveText("250 ms");
  await expectEchoes(0.25);

  const bpm = page.getByRole("spinbutton", { name: "Master BPM" });
  await bpm.fill("100");
  await bpm.press("Enter");
  await expect(readout).toHaveText("300 ms");
  await expectEchoes(0.3);
  await bypass.press("Enter");
  const dry = await readOutputPeaks(page, [soundId]);
  expect(dry).toHaveLength(1);
  expect(Math.abs(dry[0].time)).toBeLessThan(0.015);
  await bypass.press("Enter");
  await time.selectOption({ label: "Dotted 1/8" });
  await expect(readout).toHaveText("450 ms");

  const saved = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("delay.soundthing");
  await (await saved).saveAs(path);
  const picker = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await picker).setFiles(path);
  await expect(page.getByText(/Opened delay\.soundthing/)).toBeVisible();
  await expect(time).toHaveValue("0.75");
  await expect(feedback).toHaveValue("50");
  await expect(mix).toHaveValue("50");
  await expect(readout).toHaveText("450 ms");
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(2);
  await expectEchoes(0.45);
  await delay.getByRole("button", { name: "Delete card", exact: true }).press("Enter");
  await expect(filter.locator("details.card-output summary[aria-label='Audio output']")).toContainText("Master");
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(1);
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(readout).toHaveText("450 ms");
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(2);
});

test("convolution processes two routed sources with bundled and custom impulses", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const sound = await importTone(page);
  const second = await importTone(page, "second.wav", makeToneWav({ segments: [{ freq: 550, seconds: 2 }] }));
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Reverb");
  await fit(page);
  const reverb = page.getByRole("article", { name: "Reverb 1", exact: true });
  const impulse = reverb.getByRole("combobox", { name: "Impulse response", exact: true });
  const mix = reverb.getByRole("slider", { name: "Wet", exact: true });
  const dryLevel = reverb.getByRole("slider", { name: "Dry", exact: true });
  const decay = reverb.getByRole("slider", { name: "Decay", exact: true });
  const bypass = reverb.getByRole("button", { name: "Bypass", exact: true });
  await expect(impulse.locator("option")).toHaveCount(6);
  await wireCards(page, sound, reverb);
  await chooseOutput(second, "Reverb 1");
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(2);
  const ids = await Promise.all([sound, second].map((card) =>
    card.evaluate((node) => node.closest(".react-flow__node")!.getAttribute("data-id")!)));
  const preDelay = reverb.getByRole("slider", { name: "Pre-delay", exact: true });
  await preDelay.fill("40");
  await dryLevel.fill("0");
  await mix.fill("100");
  const room = await readOutputPeaks(page, ids, 0.001);
  expect(room.length).toBeGreaterThan(0);
  expect(room[0].time).toBeGreaterThan(0.04);
  expect(room[0].amplitude).toBeLessThan(1);

  const custom = makeToneWav({ segments: [
    { freq: 0, seconds: 0.18 }, { freq: 440, seconds: 0.007 },
    { freq: 0, seconds: 0.233 }, { freq: 440, seconds: 0.012 }, { freq: 0, seconds: 0.17 },
  ] });
  await reverb.getByLabel("Load impulse file").setInputFiles({ name: "two-reflections.wav", mimeType: "audio/wav", buffer: Buffer.from(custom) });
  await expect(impulse.locator("option:checked")).toHaveText("two-reflections.wav");
  const reflections = await readOutputPeaks(page, ids);
  expect(reflections).toHaveLength(2);
  expect(reflections[0].time).toBeCloseTo(0.23, 1);
  expect(reflections[1].time - reflections[0].time).toBeCloseTo(0.24, 2);
  expect(Math.max(...reflections.map(({ amplitude }) => amplitude))).toBeLessThan(1);
  await decay.fill("50");
  const shortened = await readOutputPeaks(page, ids);
  expect(shortened).toHaveLength(1);
  expect(shortened[0].time).toBeCloseTo(reflections[0].time, 2);
  await bypass.press("Enter");
  const dry = await readOutputPeaks(page, ids);
  expect(dry).toHaveLength(1);
  expect(Math.abs(dry[0].time)).toBeLessThan(0.015);
  expect(dry[0].amplitude).toBeGreaterThan(0.5);
  await bypass.press("Enter");
  await mix.fill("0");
  await dryLevel.fill("100");
  // Peak time jitters by a few ms between live captures (observed 2.9ms),
  // so match the dry peak at 2 digits like the other timing checks here.
  expect(await readOutputPeaks(page, ids)).toEqual(dry.map((peak) => ({
    time: expect.closeTo(peak.time, 2), amplitude: expect.closeTo(peak.amplitude, 2),
  })));

  // A coherent long impulse is a harder case for convolution gain than a room preset.
  const long = makeToneWav({ segments: [{ freq: 440, seconds: 10 }] });
  await reverb.getByLabel("Load impulse file").setInputFiles({ name: "long-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(long) });
  await expect(impulse.locator("option:checked")).toHaveText("long-tone.wav");
  await decay.fill("100");
  await expect(decay).toHaveAttribute("aria-valuetext", /^8\.00 seconds/);
  await dryLevel.fill("0");
  await mix.fill("100");
  const sustained = await readOutputPeaks(page, ids);
  expect(sustained.length).toBeGreaterThan(0);
  expect(Math.max(...sustained.map(({ amplitude }) => amplitude))).toBeLessThan(1);
});

test("a dragged waveform region and its fades survive cleanup, recovery and a fresh project open", async ({ page, browser }, testInfo) => {
  await page.goto("/");
  const sound = await importTone(page);
  const sample = await importTone(page, "region.wav", makeToneWav({ segments: [{ freq: 660, seconds: 3 }] }));
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Reverb");
  await fit(page);
  const reverb = page.getByRole("article", { name: "Reverb 1", exact: true });
  const impulse = reverb.getByRole("combobox", { name: "Impulse response", exact: true });
  await chooseOutput(sound, "Reverb 1");
  await sample.getByRole("slider", { name: "Start", exact: true }).fill("0.4");
  await sample.getByRole("slider", { name: "End", exact: true }).fill("1.2");
  await sample.getByRole("slider", { name: "Fade Out", exact: true }).fill("0.1");
  await sample.getByLabel("Drag selected audio", { exact: true }).dragTo(reverb.getByRole("group", { name: "Impulse response drop target" }));
  await expect(impulse.locator("option:checked")).toHaveText("region.wav");
  await sample.getByRole("button", { name: "Delete card", exact: true }).click();
  await expect(sample).toHaveCount(0);
  await impulse.selectOption("Dark Chamber");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Clean unused audio", exact: true }).click();
  await expect(page.getByText(/There is no unused audio to remove/)).toBeVisible();
  await page.getByRole("button", { name: "Close settings", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(impulse.locator("option:checked")).toHaveText("region.wav");
  const saved = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("convolution.soundthing");
  await (await saved).saveAs(path);
  const archive = await readProjectFile(new File([await readFile(path)], "convolution.soundthing"));
  expect(archive.soundThings).toHaveLength(1);
  expect(archive.audioSources.map(({ name }) => name).sort()).toEqual(["region.wav", "route-tone.wav"]);
  expect(archive.routing?.reverbs?.[0].settings.impulse).toMatchObject({ name: "region.wav", start: 0.4, end: 1.2, fadeOut: 0.1 });

  const fresh = await browser.newContext({ baseURL: "http://127.0.0.1:4173" });
  try {
    const reopened = await fresh.newPage();
    await reopened.goto("/");
    const picker = reopened.waitForEvent("filechooser");
    await projectAction(reopened, "Open project");
    await (await picker).setFiles(path);
    await expect(reopened.getByText(/Opened convolution\.soundthing.*2 audio source/)).toBeVisible();
    const restored = reopened.getByRole("article", { name: "Reverb 1", exact: true });
    await expect(restored.getByRole("combobox", { name: "Impulse response" }).locator("option:checked")).toHaveText("region.wav");
    await expect(restored.getByRole("slider", { name: "Decay" })).toHaveAttribute("aria-valuetext", /^0\.80 seconds/);
    await expect(reopened.locator(".react-flow__edge.audio-wire")).toHaveCount(1);
    const dry = await reopened.getByRole("article", { name: "route-tone.wav", exact: true })
      .evaluate((node) => node.closest(".react-flow__node")!.getAttribute("data-id")!);
    await restored.getByRole("slider", { name: "Dry", exact: true }).fill("0");
    await restored.getByRole("slider", { name: "Wet", exact: true }).fill("100");
    expect((await readOutputPeaks(reopened, [dry], 0.001)).length).toBeGreaterThan(0);
    reopened.once("dialog", (dialog) => dialog.accept());
    await projectAction(reopened, "Restore previous workspace");
    await expect(restored).toHaveCount(0);
    await projectAction(reopened, "Restore previous workspace");
    await expect(restored.getByRole("combobox", { name: "Impulse response" }).locator("option:checked")).toHaveText("region.wav");
    await expect(reopened.locator(".react-flow__edge.audio-wire")).toHaveCount(1);
  } finally {
    await fresh.close();
  }
});

test("sound voices and rack hits can share a filter", async ({ page }) => {
  await page.goto("/");
  const sample = await importTone(page);
  await fit(page);
  await sample.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await fit(page);

  const instrument = page.getByRole("article", { name: "route-tone.wav", exact: true });
  const rack = page.getByRole("article", { name: "Drum rack route-tone.wav" });
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  await filter.getByRole("slider", { name: "Cutoff" }).press("Home");
  await rack.getByRole("combobox", { name: "Slice by" }).selectOption("region");
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("1");
  await rack.getByRole("button", { name: "Slice", exact: true }).click();
  await chooseOutput(instrument, "Filter 1");
  await chooseOutput(rack, "Filter 1");
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(2);

  await instrument.getByRole("button", { name: "Arm", exact: true }).click();
  await page.keyboard.press("k");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices)).toBeGreaterThan(0);
  await expect.poll(() => masterRms(page)).toBeLessThan(0.008);
  await filter.getByRole("button", { name: "Bypass" }).click();
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.025);
  await filter.getByRole("button", { name: "Bypass" }).click();
  await expect.poll(() => masterRms(page)).toBeLessThan(0.008);
  await instrument.getByRole("button", { name: "Arm", exact: true }).click();

  await rack.getByRole("button", { name: "Arm", exact: true }).click();
  await rack.getByRole("button", { name: /^Pad 1,/ }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices)).toBe(1);
  await expect.poll(() => masterRms(page)).toBeLessThan(0.008);
  await filter.getByRole("button", { name: "Bypass" }).click();
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.025);
});

test("a Ducker uses a separate control wire, preserves the trigger audio, and reopens with the same behavior", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const bass = await importTone(page, "bass.wav", makeToneWav({ segments: [{ freq: 220, seconds: 3 }] }));
  const key = await importTone(page, "key.wav", makeToneWav({ segments: [{ freq: 880, seconds: 3 }] }));
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Gate");
  await page.locator(".utilityFx-card").getByLabel("Gate mode").getByRole("button", { name: "Duck" }).click();
  await fit(page);
  const ducker = page.getByRole("article", { name: "Gate 1", exact: true });
  const sidechain = ducker.getByRole("combobox", { name: "Sidechain source" });
  const bypass = ducker.getByRole("button", { name: "Bypass", exact: true });
  await expect(sidechain.getByRole("option", { name: "Gate 1", exact: true })).toHaveCount(0);
  await chooseOutput(bass, "Gate 1");
  await ducker.getByRole("slider", { name: "Amount", exact: true }).fill("80");
  await ducker.getByRole("slider", { name: "Release", exact: true }).fill("240");
  for (const card of [bass, key]) {
    await card.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
    await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  }
  await expect.poll(() => levelAt(page, 220)).toBeGreaterThan(-35);
  await expect.poll(() => levelAt(page, 880)).toBeGreaterThan(-35);
  // Wait until both tones have filled the analyser window before recording
  // their un-ducked baseline. The original attenuation assertions remain.
  const expectedLevel = 20 * Math.log10(0.25) - 6;
  await expect.poll(() => levelAt(page, 220)).toBeCloseTo(expectedLevel, 0);
  await expect.poll(() => levelAt(page, 880)).toBeCloseTo(expectedLevel, 0);
  const bassLevel = await levelAt(page, 220);
  const keyLevel = await levelAt(page, 880);
  await wireCards(page, key, ducker, "audio", "control");
  await expect(page.locator(".react-flow__edge.control-wire")).toHaveCount(0);
  // The invalid exact-port drop must not body-drop onto audio-in either:
  // only the bass -> Ducker audio wire exists.
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  await expect(sidechain).toHaveValue("");
  await wireCards(page, key, ducker, "control");
  await expect(sidechain.locator("option:checked")).toHaveText("Sound card · key.wav");
  await expect(page.locator(".react-flow__edge.control-wire")).toHaveCount(1);
  await expect.poll(() => levelAt(page, 220)).toBeLessThan(bassLevel - 8);
  await expect.poll(() => levelAt(page, 880)).toBeCloseTo(keyLevel, 0);
  await expect(key.locator("details.card-output summary[aria-label='Audio output']")).toContainText("Master");
  await sidechain.selectOption("");
  await expect(page.locator(".react-flow__edge.control-wire")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(sidechain.locator("option:checked")).toHaveText("Sound card · key.wav");
  await expect(page.locator(".react-flow__edge.control-wire")).toHaveCount(1);

  await bypass.press("Enter");
  await expect.poll(() => levelAt(page, 220)).toBeCloseTo(bassLevel, 0);
  await bypass.press("Enter");
  await expect.poll(() => levelAt(page, 220)).toBeLessThan(bassLevel - 8);
  await key.getByRole("button", { name: "Pause", exact: true }).press("Enter");
  await expect.poll(() => levelAt(page, 220)).toBeCloseTo(bassLevel, 0);
  await key.getByRole("button", { name: "Resume", exact: true }).press("Enter");
  await expect.poll(() => levelAt(page, 220)).toBeLessThan(bassLevel - 8);

  const saved = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("ducker.soundthing");
  await (await saved).saveAs(path);
  const chooser = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await chooser).setFiles(path);
  await expect(page.getByText(/Opened ducker\.soundthing/)).toBeVisible();
  await expect(sidechain.locator("option:checked")).toHaveText("Sound card · key.wav");
  await expect(ducker.getByRole("slider", { name: "Amount" })).toHaveValue("80");
  await expect(ducker.getByRole("slider", { name: "Release" })).toHaveValue("240");
  await expect(page.locator(".react-flow__edge.control-wire")).toHaveCount(1);
  for (const card of [bass, key]) await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => levelAt(page, 880)).toBeGreaterThan(-35);
  await expect.poll(() => levelAt(page, 220)).toBeLessThan(bassLevel - 8);
  await key.getByRole("button", { name: "Delete card", exact: true }).press("Enter");
  await expect(sidechain).toHaveValue("");
  await expect(page.locator(".react-flow__edge.control-wire")).toHaveCount(0);
  await expect.poll(() => levelAt(page, 220)).toBeCloseTo(bassLevel, 0);
});

test("a failed sidechain worklet leaves the program audio audible", async ({ page }) => {
  await page.route(/ducker\.worklet\.js/, (route) => route.abort());
  await page.goto("/");
  const sound = await importTone(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Gate");
  await page.locator(".utilityFx-card").getByLabel("Gate mode").getByRole("button", { name: "Duck" }).click();
  const ducker = page.getByRole("article", { name: "Gate 1", exact: true });
  await expect(ducker.getByText("Sidechain unavailable", { exact: true })).toBeVisible();
  await chooseOutput(sound, "Gate 1");
  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.03);
});

test("a rhythm Ducker ducks at the master tempo with no sidechain source", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const sound = await importTone(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Gate");
  await page.locator(".utilityFx-card").getByLabel("Gate mode").getByRole("button", { name: "Duck" }).click();
  await fit(page);
  const ducker = page.getByRole("article", { name: "Gate 1", exact: true });
  await ducker.getByLabel("Gate mode").getByRole("button", { name: "Rhythm" }).click();
  await ducker.getByRole("combobox", { name: "Rhythm division" }).selectOption("1");
  await ducker.getByRole("combobox", { name: "Rhythm shape" }).selectOption("pump");
  await expect(ducker.getByRole("combobox", { name: "Sidechain source" })).toHaveCount(0);
  await chooseOutput(sound, "Gate 1");
  await ducker.getByRole("slider", { name: "Amount", exact: true }).fill("95");
  await ducker.getByRole("slider", { name: "Release", exact: true }).fill("60");
  await sound.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  // 1/4 at the default 120 BPM ducks every 0.5 s: level must swing
  // between near-silence on the beat and full level as it recovers.
  const samples: number[] = [];
  for (let i = 0; i < 40; i++) {
    samples.push(await masterRms(page));
    await page.waitForTimeout(50);
  }
  expect(Math.max(...samples)).toBeGreaterThan(0.03);
  expect(Math.min(...samples)).toBeLessThan(Math.max(...samples) * 0.35);
  await ducker.screenshot({ path: "../../your_files/soundthing-rhythm-ducker.png" });
});

test("one live scope follows Master or the selected output while routing changes", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Live scope" });
  const panel = page.getByRole("region", { name: "Live waveform scope" });
  const display = panel.getByRole("img", { name: "Live waveform" });
  const mode = panel.getByRole("combobox", { name: "Scope source" });
  await expect(panel).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(mode).toHaveValue("master");
  await expect.poll(() => scopeHeight(display)).toBe(2);

  const playing = await importTone(page);
  const silent = await importTone(page, "silent-card.wav");
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await fit(page);
  await playing.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
  await playing.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => scopeHeight(display)).toBeGreaterThan(8);
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.08);
  const peakWithScope = await masterRms(page);

  await silent.getByText("silent-card.wav", { exact: true }).click();
  await mode.selectOption("selected");
  await expect(panel.getByText("silent-card.wav", { exact: true })).toBeVisible();
  await expect.poll(() => scopeHeight(display)).toBe(2);
  expect(await masterRms(page)).toBeCloseTo(peakWithScope, 2);

  await playing.getByText("route-tone.wav", { exact: true }).click();
  await expect(panel.getByText("route-tone.wav", { exact: true })).toBeVisible();
  await expect.poll(() => scopeHeight(display)).toBeGreaterThan(8);
  await chooseOutput(playing, "Filter 1");
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(1);
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  await filter.getByRole("slider", { name: "Cutoff" }).press("Home");
  await expect(filter.getByRole("slider", { name: "Cutoff" })).toHaveAttribute("aria-valuetext", "20 Hz");
  await expect.poll(() => masterRms(page)).toBeLessThan(0.008);
  await expect.poll(() => scopeHeight(display)).toBeGreaterThan(8);
  await filter.getByText("Filter 1", { exact: true }).click();
  await expect(panel.getByText("Filter 1", { exact: true })).toBeVisible();
  await expect.poll(() => scopeHeight(display)).toBeLessThanOrEqual(4);
  await filter.getByRole("button", { name: "Delete card", exact: true }).press("Enter");
  await expect(panel.getByText("Select a sound or effect card")).toBeVisible();
  await expect.poll(() => scopeHeight(display)).toBe(2);
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.08);

  await mode.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await expect(playing.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
});

test("Master scope shows a reverb tail after the one-shot ends and then flattens", async ({ page }) => {
  await page.goto("/");
  const tone = makeToneWav({ segments: [{ freq: 277, seconds: 0.09 }] });
  const sound = await importTone(page, "short-tone.wav", tone);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Reverb");
  await fit(page);
  const reverb = page.getByRole("article", { name: "Reverb 1", exact: true });
  const longImpulse = makeToneWav({ segments: [{ freq: 0, seconds: 0.60 }, { freq: 277, seconds: 1.0 }] });
  await reverb.getByLabel("Load impulse file").setInputFiles({
    name: "delayed-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(longImpulse),
  });
  await expect(reverb.getByRole("combobox", { name: "Impulse response" }).locator("option:checked")).toHaveText("delayed-tone.wav");
  await reverb.getByRole("slider", { name: "Dry", exact: true }).fill("0");
  await reverb.getByRole("slider", { name: "Wet", exact: true }).fill("100");
  await chooseOutput(sound, "Reverb 1");
  await page.getByRole("button", { name: "Live scope" }).click();
  const display = page.getByRole("img", { name: "Live waveform" });
  await expect.poll(() => scopeHeight(display)).toBe(2);

  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect(sound.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect.poll(() => scopeHeight(display)).toBeGreaterThan(5);
  await expect.poll(() => scopeHeight(display)).toBe(2);
});

test("master meter reads the mix and latches an overload until reset", async ({ page }) => {
  await page.goto("/");
  const bass = makeToneWav({ segments: [{ freq: 50, seconds: 3 }] });
  // The synthetic signal is positive so starts at different phases still overload together.
  const pcm = new DataView(bass.buffer, bass.byteOffset, bass.byteLength);
  for (let offset = 44; offset < pcm.byteLength; offset += 2) {
    pcm.setInt16(offset, 8192 + Math.trunc(pcm.getInt16(offset, true) / 4), true);
  }
  const source = { id: "bass", name: "bass.wav", mimeType: "audio/wav", size: bass.length,
    blob: new Blob([bass], { type: "audio/wav" }), duration: 3, waveform: [0.25] };
  const cards = Array.from({ length: 4 }, (_, index) => ({
    id: `meter-${index}`, sourceId: source.id, sourceName: `Bass ${index + 1}`,
    waveform: source.waveform, duration: 3, playbackRate: 1, volumeDb: 6, loop: true,
    sampleStart: 0, sampleEnd: 3, loopStart: 0, loopEnd: 3,
    position: { x: (index % 2) * 340 + 10, y: Math.floor(index / 2) * 440 + 10 },
  }));
  const project = await createProjectFile(cards, [source]);
  const picker = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await picker).setFiles({ name: "levels.soundthing", mimeType: project.type, buffer: Buffer.from(await project.arrayBuffer()) });
  const peak = page.getByRole("meter", { name: "Master peak" });
  const clip = page.getByRole("button", { name: "Reset clip indicator" });
  // Master limiter is on by default and would prevent the overload this
  // test latches; turn it off so the meter sees the raw mix.
  await page.getByRole("button", { name: "Limiter", exact: true }).click();
  await expect(peak).toHaveAttribute("aria-valuetext", "Silence");
  await expect(clip).toBeDisabled();

  await page.getByRole("button", { name: "Play", exact: true }).first().press("Enter");
  await expect.poll(async () => Number(await peak.getAttribute("aria-valuenow"))).toBeGreaterThan(-9);
  await expect(clip).toBeDisabled();
  await page.getByRole("button", { name: "Stop", exact: true }).first().press("Enter");
  await expect(peak).toHaveAttribute("aria-valuetext", "Silence");
  await page.getByRole("button", { name: "Play", exact: true }).evaluateAll((buttons) => buttons.forEach((button) => (button as HTMLElement).click()));
  await expect(clip).toHaveAttribute("data-clipped", "true");
  await page.getByRole("button", { name: "Stop", exact: true }).evaluateAll((buttons) => buttons.forEach((button) => (button as HTMLElement).click()));
  await expect(peak).toHaveAttribute("aria-valuetext", "Silence");
  await expect(clip).toBeEnabled();
  await clip.click();
  await expect(clip).toBeDisabled();
});

 test("drops populated pad audio onto the dedicated convolver target without opening a file picker", async ({ page }) => {
  await page.goto("/");
  const sound = await importTone(page, "pad-impulse.wav", makeToneWav({ segments: [{ freq: 440, seconds: 2 }] }));
  await sound.getByRole("button", { name: "Create drum rack", exact: true }).click();
  const rack = page.getByRole("article", { name: "Drum rack pad-impulse.wav" });
  await expect(rack.getByRole("combobox", { name: "Slice by" })).toBeVisible();
  await rack.getByRole("combobox", { name: "Slice by" }).selectOption("region");
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("2");
  await fit(page);
  await rack.getByRole("button", { name: "Slice", exact: true }).click();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Reverb");
  await fit(page);
  const reverb = page.getByRole("article", { name: "Reverb 1", exact: true });
  let openedPicker = false;
  page.on("filechooser", () => { openedPicker = true; });
  await rack.getByRole("button", { name: /^Pad 1,/ }).dragTo(reverb.getByRole("group", { name: "Impulse response drop target" }));
  await expect(reverb.getByRole("combobox", { name: "Impulse response" }).locator("option:checked")).toHaveText("pad-impulse.wav");
  await expect(rack.getByRole("button", { name: /^Pad 1,/ })).toHaveAttribute("data-empty", "false");
  expect(openedPicker).toBe(false);
});

 test("creates an already connected LFO or automation from the target knob", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  const cutoff = filter.getByRole("slider", { name: "Cutoff", exact: true });
  await cutoff.click({ button: "right" });
  await page.getByRole("dialog", { name: "Cutoff knob menu" }).getByRole("button", { name: "Add LFO", exact: true }).click();
  const lfo = page.getByRole("article", { name: "LFO 1", exact: true });
  await expect(lfo).toContainText("Filter 1 · Cutoff");
  await expect(lfo.getByRole("button", { name: "Bypass", exact: true })).toHaveAttribute("aria-pressed", "true");
  await cutoff.press("Shift+F10");
  await page.getByRole("dialog", { name: "Cutoff knob menu" }).getByRole("button", { name: "Remove modulation" }).click();
  await cutoff.press("Shift+F10");
  await page.getByRole("dialog", { name: "Cutoff knob menu" }).getByRole("button", { name: "Add Automation", exact: true }).click();
  await expect(page.getByRole("article", { name: "Automation 1", exact: true })).toContainText("Filter 1 · Cutoff");
});


test("sound card name, color, mute, solo and pan are independent of playback", async ({ page }) => {
  await page.goto("/");
  const a = await importTone(page, "first.wav");
  const b = await importTone(page, "second.wav");
  await fit(page);
  await a.getByText("first.wav", { exact: true }).dblclick();
  await a.getByRole("textbox", { name: "Card name" }).fill("Lead");
  await a.getByRole("textbox", { name: "Card name" }).press("Enter");
  const lead = page.getByRole("article", { name: "Lead", exact: true });
  await lead.getByRole("button", { name: "Card color", exact: true }).click();
  await lead.getByRole("button", { name: "Card color blue" }).click();
  await expect(lead.locator("[data-card-color=blue]")).toHaveCount(1);
  for (const card of [lead, b]) {
    await card.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
    await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  }
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.03);
  await lead.getByRole("button", { name: "Solo", exact: true }).click();
  await lead.getByRole("button", { name: "Mute", exact: true }).click();
  await expect.poll(() => masterRms(page)).toBeLessThan(0.005);
  await expect(b.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await lead.getByRole("button", { name: "Mute", exact: true }).click();
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.03);
  await lead.getByRole("slider", { name: "Pan", exact: true }).fill("-1");
  await expect(lead.getByRole("slider", { name: "Pan", exact: true })).toHaveValue("-1");
  await lead.getByRole("slider", { name: "Pan", exact: true }).press("0");
  await expect(lead.getByRole("slider", { name: "Pan", exact: true })).toHaveValue("0");
});


test("standard filter modes expose only their applicable gain and resonance controls", async ({ page }) => {
  await page.goto("/");
  const sound = await importTone(page);
  await sound.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await fit(page);
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  const type = filter.getByRole("combobox", { name: "Filter type" });
  for (const mode of ["notch", "allpass", "lowshelf", "highshelf", "peaking"]) {
    await type.selectOption(mode);
    await expect(type).toHaveValue(mode);
    if (["lowshelf", "highshelf", "peaking"].includes(mode)) {
      const band = mode === "peaking" ? "Peak gain" : "Shelf gain";
      await filter.getByRole("slider", { name: band, exact: true }).fill("-6");
      await expect(filter.getByRole("slider", { name: band, exact: true })).toHaveValue("-6");
    }
  }
  await expect(filter.getByRole("slider", { name: "Resonance" })).toBeVisible();
  await type.selectOption("lowshelf");
  await expect(filter.getByRole("slider", { name: "Resonance" })).toHaveCount(0);
  await type.selectOption("notch");
  await expect(filter.getByRole("slider", { name: "Shelf gain", exact: true })).toHaveCount(0);
  await expect(filter.getByRole("slider", { name: "Gain", exact: true })).toBeVisible();
});


test("creative filter modes switch on a live routed sound and preserve their controls", async ({page}) => {
  await page.goto("/");
  const sound = await importTone(page);
  await sound.getByRole("combobox",{name:"Mode"}).selectOption("loop");
  await page.getByRole("combobox",{name:"Add effects or modulation"}).selectOption("Filter");
  const filter = page.getByRole("article",{name:"Filter 1",exact:true});
  const type = filter.getByRole("combobox",{name:"Filter type"});
  await type.selectOption("comb");
  await fit(page);
  await sound.getByRole("button",{name:"Play",exact:true}).press("Enter");
  await wireCards(page,sound,filter);
  await expect(page.locator(".react-flow__edge.audio-wire")).toHaveCount(1);
  await expect(filter.getByRole("slider",{name:"Frequency",exact:true})).toBeVisible();
  await filter.getByRole("slider",{name:"Feedback",exact:true}).fill("90");
  await filter.getByRole("combobox",{name:"Comb polarity"}).selectOption("-1");
  await expect(filter.getByRole("img",{name:"Filter frequency response"})).toBeVisible();
  await expect.poll(()=>masterRms(page)).toBeGreaterThan(0.001);
  await type.selectOption("formant");
  await filter.getByRole("combobox",{name:"Formant vowel"}).selectOption("2");
  await expect(filter.getByRole("slider",{name:"Vowel morph"})).toHaveValue("2");
  await type.selectOption("comb");
  await expect(filter.getByRole("slider",{name:"Feedback",exact:true})).toHaveValue("90");
  await expect(filter.getByRole("combobox",{name:"Comb polarity"})).toHaveValue("-1");
  await type.selectOption("lowpass");
  await expect(filter.getByRole("slider",{name:"Cutoff"})).toBeVisible();
  await expect(sound.getByRole("button",{name:"Pause",exact:true})).toBeVisible();
});


test("comb worklet rings at fractional-sample periods and decays without instability", async ({page}) => {
  await page.goto("/");
  const results = await page.evaluate(async () => {
    const run = async (mode: number, polarity: number, frequency: number) => {
      const offline = new OfflineAudioContext(1, 48000, 48000);
      await offline.audioWorklet.addModule("/src/audio/comb.worklet.js");
      const buffer = offline.createBuffer(1, 48000, 48000);
      buffer.getChannelData(0)[0] = 1;
      const source = offline.createBufferSource(); source.buffer = buffer;
      const node = new AudioWorkletNode(offline,"soundthing-resonant-comb",{outputChannelCount:[1],parameterData:{frequency,feedback:0.9,damping:0,polarity,mode}});
      source.connect(node).connect(offline.destination); source.start();
      const samples = (await offline.startRendering()).getChannelData(0);
      const period = 48000/frequency;
      const echo = (n:number) => {
        const start=Math.max(0,Math.floor(period*n)-n), end=Math.ceil(period*n)+n+1;
        return samples.slice(start,end).reduce((sum,v)=>sum+v,0);
      };
      let peak=0; for(const sample of samples) peak=Math.max(peak,Math.abs(sample));
      return {first:echo(1),second:echo(2),third:echo(3),late:Math.max(...samples.slice(-4800).map(Math.abs)),peak,finite:samples.every(Number.isFinite)};
    };
    return {positive:await run(1,1,440),negative:await run(1,-1,440),feedforward:await run(0,1,440)};
  });
  expect(results.positive.first).toBeCloseTo(0.09,2);
  expect(results.positive.second).toBeCloseTo(0.081,2);
  expect(results.positive.third).toBeGreaterThan(0.06);
  expect(results.negative.first).toBeLessThan(-0.08);
  expect(results.negative.second).toBeGreaterThan(0.07);
  expect(results.feedforward.first).toBeGreaterThan(0.4);
  expect(Math.abs(results.feedforward.second)).toBeLessThan(0.001);
  for(const result of [results.positive,results.negative,results.feedforward]){
    expect(result.finite).toBe(true); expect(result.peak).toBeLessThanOrEqual(1); expect(result.late).toBeLessThan(0.001);
  }
});

test("every effect card has a Gain knob that changes value", async ({ page }) => {
  await page.goto("/");
  await importTone(page);
  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  const merged: [string, string, [string, string]?][] = [
    ["Filter", "Filter 1"], ["Filter", "Filter 2", ["Filter mode", "EQ"]],
    ["Delay", "Delay 1"], ["Reverb", "Reverb 1"],
    ["Gate", "Gate 1", ["Gate mode", "Duck"]], ["Drive", "Drive 1"],
    ["Compressor", "Compressor 1"], ["Compressor", "Compressor 2", ["Compressor mode", "Limit"]],
  ];
  for (const [kind, cardName, mode] of merged) {
    await add.selectOption(kind);
    const card = page.getByRole("article", { name: cardName, exact: true });
    if (mode) await card.getByLabel(mode[0]).getByRole("button", { name: mode[1] }).click();
    const gain = card.getByRole("slider", { name: "Gain", exact: true });
    await expect(gain).toBeVisible();
    // Gain shares the effect's knob grid; no separate gain row.
    await expect(card.locator(".effect-knobs .card-knob:has(input[aria-label='Gain'])")).toHaveCount(1);
    await expect(card.locator(".effect-gain")).toHaveCount(0);
    await expect(gain).toHaveValue("0");
    await gain.fill("6");
    await expect(gain).toHaveValue("6");
    // B4 knob: bipolar Gain arcs out from top center, direction flips with sign.
    const arc = card.locator(".card-knob:has(input[aria-label='Gain']) .card-knob-arc-value");
    await expect(arc).toHaveCount(1);
    const positiveArc = await arc.getAttribute("d");
    await gain.fill("-6");
    await expect(gain).toHaveValue("-6");
    expect(await arc.getAttribute("d")).not.toBe(positiveArc);
    await gain.fill("6");
  }
  await page.screenshot({ path: "test-results/effect-gain-knobs.png" });
});

test("limiter card and master limiter controls work", async ({ page }) => {
  await page.goto("/");
  await importTone(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Compressor");
  await page.locator(".compressor-card").getByLabel("Compressor mode").getByRole("button", { name: "Limit" }).click();
  const limiter = page.getByRole("article", { name: "Compressor 1", exact: true });
  await expect(limiter.getByRole("slider", { name: "Ceiling", exact: true })).toHaveValue("-1");
  await limiter.getByRole("slider", { name: "Ceiling", exact: true }).fill("-6");
  await expect(limiter.getByRole("slider", { name: "Ceiling", exact: true })).toHaveValue("-6");
  await expect(limiter.getByRole("slider", { name: "Gain", exact: true })).toBeVisible();
  await expect(limiter.getByRole("img", { name: /Live waveform through limiter/ })).toBeVisible();
  await expect(limiter.getByRole("meter", { name: "Limiter gain reduction" })).toBeVisible();
  await expect(limiter.locator(".limiter-ceiling-label")).toHaveText("-6 dB");
  const toggle = page.getByRole("button", { name: "Limiter", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const ceiling = page.getByRole("slider", { name: "Master limiter ceiling" });
  await expect(ceiling).toHaveValue("-1");
  await ceiling.fill("-3");
  await expect(ceiling).toHaveValue("-3");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(ceiling).toBeDisabled();
  await page.screenshot({ path: "test-results/limiter-card-master.png" });
});

test("EQ card graph points and knobs edit bands", async ({ page }) => {
  await page.goto("/");
  await importTone(page);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await page.locator(".filter-card").getByLabel("Filter mode").getByRole("button", { name: "EQ" }).click();
  const eq = page.getByRole("article", { name: "Filter 1", exact: true });
  await expect(eq.getByRole("img", { name: /EQ frequency response/ })).toBeVisible();
  await expect(eq.locator(".eq-spectrum")).toBeVisible();
  await expect(eq.getByRole("slider", { name: "Gain", exact: true })).toBeVisible();
  // Drag band 3 point up/right: gain and frequency both move.
  const point = eq.getByRole("slider", { name: "Band 3 Peak 2 point" });
  await expect(point).toHaveAttribute("aria-valuetext", /1\.6 kHz, 0 dB/);
  // Fit first and hover the point: raw mouse coordinates bypass
  // Playwright's hit-target check, so a card still settling (or a point
  // under the minimap/controls on a slower runner) made the drag miss
  // entirely in hosted CI while passing locally.
  await fit(page);
  await point.hover();
  const box = await point.boundingBox();
  if (!box) throw new Error("EQ point has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 - 45, { steps: 8 });
  await page.mouse.up();
  await expect(point).not.toHaveAttribute("aria-valuetext", /1\.6 kHz, 0 dB/);
  await expect(eq.getByRole("slider", { name: "Band gain", exact: true })).not.toHaveValue("0");
  // Knobs edit the selected band; shelf Q is fixed/disabled.
  await eq.getByRole("slider", { name: "Band gain", exact: true }).fill("-6");
  await expect(point).toHaveAttribute("aria-valuetext", /-6 dB/);
  await eq.getByRole("slider", { name: "Band 3 Q", exact: true }).fill("4");
  await expect(eq.getByRole("slider", { name: "Band 3 Q", exact: true })).toHaveValue("4");
  await eq.getByRole("button", { name: "1 Low shelf" }).click();
  await expect(eq.getByRole("slider", { name: "Band 1 Q", exact: true })).toBeDisabled();
  await eq.getByRole("slider", { name: "Band gain", exact: true }).fill("8");
  await expect(eq.getByRole("slider", { name: "Band 1 Low shelf point" })).toHaveAttribute("aria-valuetext", /\+8 dB/);
  await page.screenshot({ path: "test-results/eq-card.png" });
});

test("fan-out to two effects and protected self-feedback delay decays", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const sound = await importTone(page);
  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  await add.selectOption("Filter");
  await add.selectOption("Delay");
  await fit(page);
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  const delay = page.getByRole("article", { name: "Delay 1", exact: true });
  const wires = page.locator(".react-flow__edge.audio-wire");
  // Fan-out: one sound into both effects at once.
  await chooseOutput(sound, "Filter 1");
  await chooseOutput(sound, "Delay 1");
  await expect(wires).toHaveCount(2);
  await expect(sound.locator("details.card-output summary[aria-label='Audio output']")).toContainText("Filter 1 + Delay 1");
  // Self-feedback on the delay via its output picker; Master stays on.
  await chooseOutput(delay, "Delay 1 (itself)");
  await expect(wires).toHaveCount(3);
  await expect(delay.locator("details.card-output summary[aria-label='Audio output']")).toContainText("Master + Delay 1 (itself)");
  await delay.getByRole("slider", { name: "Mix", exact: true }).fill("60");
  await delay.getByRole("slider", { name: "Feedback", exact: true }).fill("0");
  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.01);
  // Bounded: feedback cannot run away past a sane ceiling.
  await page.waitForTimeout(1500);
  expect(await masterRms(page)).toBeLessThan(0.9);
  await sound.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  // Decays away after the source stops instead of latching.
  await expect.poll(() => masterRms(page), { timeout: 8000 }).toBeLessThan(0.005);
  void filter;
});
