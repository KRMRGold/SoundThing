import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import type { PlaybackSettings } from "../../src/audio/playback";
import { encodeWave } from "../../src/audio/sampleEditing";
import type { SampleTempo } from "../../src/audio/tempo";
import { dropAudio, projectAction, readyCanvas } from "../fixtures/canvasActions";

const tones = makeToneWav({ segments: [440, 880, 1320].map((freq) => ({ freq, seconds: 1 })) });

async function importSampler(page: Page, wav = tones) {
  await dropAudio(page, { name: "sampler-tones.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const card = page.locator(".sound-thing");
  await expect(card).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  return card;
}

function regionControl(card: Locator, name: "Start" | "End") {
  return card.getByRole("slider", { name, exact: true });
}

async function dragRegion(page: Page, card: Locator, from: number, to: number, edge?: "start" | "end") {
  const waveform = card.getByRole("group", { name: /sample playback region/i });
  const bounds = (await waveform.boundingBox())!;
  const y = bounds.y + bounds.height / 2;
  if (edge) {
    const handle = (await waveform.getByRole("button", { name: `Drag sample ${edge}` }).boundingBox())!;
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  } else {
    await page.mouse.move(bounds.x + bounds.width * from, y);
  }
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * to, y, { steps: 8 });
  await page.mouse.up();
}

async function expectFrequency(page: Page, frequency: number) {
  await expect.poll(() => page.evaluate((target) => {
    const hooks = window.__soundthingTest!;
    return hooks.rms() > 0.01 && Math.abs(hooks.dominantFrequency() - target) < 12;
  }, frequency), { intervals: [40, 60, 90], message: `Expected ${frequency} Hz from the sampler` }).toBe(true);
}

async function renderRegion(page: Page, settings: Partial<PlaybackSettings>, seconds: number, tempo?: SampleTempo) {
  return page.evaluate(async ({ bytes, settings, seconds, tempo }) => {
    const { registerAudioSource, playSoundThing, disposeAudioEngine, normalizePlaybackSettings } = await import("/src/audio/engine.ts");
    const hooks = window.__soundthingTest!;
    const wav = new Blob([Uint8Array.from(atob(bytes), (character) => character.charCodeAt(0))], { type: "audio/wav" });
    const rendered = await hooks.renderOffline(async () => {
      const decoded = await registerAudioSource("offline-source", wav);
      await playSoundThing("offline-card", "offline-source", normalizePlaybackSettings({ ...settings, volumeDb: 0 }, decoded.duration), undefined, tempo);
    }, seconds, 1, 24_000);
    try {
      return Array.from(rendered.getChannelData(0));
    } finally {
      rendered.dispose();
      disposeAudioEngine();
    }
  }, { bytes: Buffer.from(tones).toString("base64"), settings, seconds, tempo });
}

function toneAmplitude(samples: number[], frequency: number, from: number, to: number) {
  const start = Math.round(from * 24_000);
  const end = Math.round(to * 24_000);
  let sine = 0;
  let cosine = 0;
  for (let i = start; i < end; i += 1) {
    const phase = 2 * Math.PI * frequency * i / 24_000;
    sine += samples[i] * Math.sin(phase);
    cosine += samples[i] * Math.cos(phase);
  }
  return 2 * Math.hypot(sine, cosine) / (end - start);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
});

test("loop crossfade smooths the wrap at the same period and reopens with the card", async ({ page }, testInfo) => {
  const seam = await page.evaluate(async () => {
    const { prepareLoopBuffer } = await import("/src/audio/loopBuffer.ts");
    const rate = 12000;
    const source = new AudioBuffer({ length: 1200, sampleRate: rate, numberOfChannels: 2 });
    for (const channel of [0, 1]) {
      const pcm = source.getChannelData(channel);
      pcm.fill(channel === 0 ? 0.4 : 0.3, 0, 600);
      pcm.fill(channel === 0 ? -0.2 : -0.1, 600);
    }
    const prepared = prepareLoopBuffer(source, 0.025, 0.075, { loop: true, loopCrossfadeMs: 10 })!;
    const ends = [0, 1].map(channel => {
      const pcm = prepared.audio.getChannelData(channel);
      return { gap: Math.abs(pcm[0] - pcm[pcm.length - 1]), body: pcm[200] };
    });
    const untouched = source.getChannelData(0)[300];
    source.getChannelData(0).reverse();
    const reverse = prepareLoopBuffer(source, 0, source.duration, { loop: true, loopCrossfadeMs: 250 })!.audio.getChannelData(0);
    return {
      length: prepared.audio.length, offset: prepared.sourceOffset, ends, untouched,
      reversedGap: Math.abs(reverse[0] - reverse[reverse.length - 1]),
      bypass: prepareLoopBuffer(source, 0, source.duration, { loop: true, loopCrossfadeMs: 0 }) === undefined,
      oneShot: prepareLoopBuffer(source, 0, source.duration, { loop: false, loopCrossfadeMs: 10 }) === undefined,
    };
  });
  // Brave adds small privacy perturbations to AudioBuffer data read by scripts.
  const pcmTolerance = /bravesoftware/i.test(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? "") ? 0.002 : 0.000005;
  expect(seam.length).toBe(600);
  expect(seam.offset).toBeCloseTo(0.025, 6);
  expect(Math.abs(seam.ends[0].body - 0.4)).toBeLessThan(pcmTolerance);
  expect(Math.abs(seam.ends[1].body - 0.3)).toBeLessThan(pcmTolerance);
  expect(seam.ends.every(({ gap }) => gap < pcmTolerance)).toBe(true);
  expect(seam.reversedGap).toBeLessThan(pcmTolerance);
  expect(Math.abs(seam.untouched - 0.4)).toBeLessThan(pcmTolerance);
  expect(seam.bypass && seam.oneShot).toBe(true);

  const card = await importSampler(page);
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  const trim = regionControl(card, "Start");
  await trim.fill("0.5");
  const seamControl = card.getByRole("slider", { name: "Loop crossfade", exact: true });
  await expect(seamControl).toHaveAttribute("aria-valuetext", "Auto");
  await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  const playback = () => page.evaluate(() => window.__soundthingTest!.inspectEngine());
  await expect.poll(playback).toMatchObject({ playing: [{ settings: { loop: true, sampleStart: 0.5 } }] });
  await seamControl.fill("25");
  await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect.poll(playback).toMatchObject({ playing: [{ settings: { loop: true, sampleStart: 0.5, loopCrossfadeMs: 25 } }] });
  await expect(trim).toHaveValue("0.5");
  const pendingCrossfade = await page.evaluate(async () => {
    const engine = await import("/src/audio/engine.ts");
    const { sources } = engine.inspectAudioEngine();
    const audio = engine.getDecodedAudio(sources[0])!;
    const id = "pending-loop-test";
    const start = engine.playSoundThing(id, sources[0], engine.normalizePlaybackSettings({ loop: true }, audio.duration));
    engine.updateSoundThingSettings(id, { loopCrossfadeMs: 40 });
    await start;
    const crossfade = engine.inspectAudioEngine().playing.find(player => player.id === id)?.settings.loopCrossfadeMs;
    engine.stopSoundThing(id);
    return crossfade;
  });
  expect(pendingCrossfade).toBe(40);
  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  const archive = testInfo.outputPath("loop-crossfade.soundthing");
  await (await download).saveAs(archive);
  const chooser = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await chooser).setFiles(archive);
  await expect(page.getByText(/Opened loop-crossfade\.soundthing/)).toBeVisible();
  await expect(seamControl).toHaveValue("25");
  await expect(trim).toHaveValue("0.5");
});

test("waveform zoom reveals raw samples while region handles, playhead and panning use source time", async ({ page }) => {
  const card = await importSampler(page);
  const wave = card.getByRole("group", { name: /sample playback region/i });
  const ruler = card.locator(".waveform-ruler > span");
  const pan = card.getByRole("slider", { name: "Pan waveform" });
  const canvas = wave.locator("canvas");
  const bounds = (await wave.boundingBox())!;
  // Scroll zooms the canvas, not the waveform; waveform zoom is buttons.
  await card.getByRole("button", { name: "Zoom waveform in" }).click();
  await card.getByRole("button", { name: "Zoom waveform in" }).click();
  await expect(pan).toBeVisible();
  const visible = async () => (await ruler.allTextContents()).map((value) => Number.parseFloat(value));
  const [start, end] = await pan.evaluate((input: HTMLInputElement) => [input.valueAsNumber, input.valueAsNumber + 3 - Number(input.max)]);
  expect(end - start).toBeCloseTo(0.75, 2);
  await pan.press("ArrowRight");
  await expect.poll(async () => (await visible())[0]).toBeGreaterThan(start);
  await pan.press("ArrowLeft");
  await expect.poll(async () => (await visible())[0]).toBeCloseTo(start, 2);

  await dragRegion(page, card, 0.3, 0.7);
  for (const [edge, fraction] of [["Start", 0.3], ["End", 0.7]] as const) {
    const control = card.getByRole("slider", { name: edge, exact: true });
    await expect.poll(async () => Math.abs(Number(await control.getAttribute("value")) - (start + (end - start) * fraction))).toBeLessThan(0.01);
  }
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect(wave.locator(".waveform-playhead")).toBeVisible();
  await pan.press("End");
  await expect(wave.locator(".waveform-playhead")).toBeHidden();
  await card.getByRole("button", { name: "Zoom to selection", exact: true }).click();
  await expect(wave.locator(".waveform-playhead")).toBeVisible();
  const getSelection = () => Promise.all(["Start", "End"].map((name) => card.getByRole("slider", { name, exact: true }).getAttribute("value")));
  const selection = await getSelection();
  const full = card.getByRole("button", { name: "Full", exact: true });
  await full.click();
  await expect(full).toHaveAttribute("aria-pressed", "true");
  await expect(pan).toBeHidden();
  expect(await visible()).toEqual([0, 3]);
  expect(await getSelection()).toEqual(selection);
  await expect(wave.locator(".waveform-playhead")).toBeVisible();
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await card.getByRole("button", { name: "Zoom to selection", exact: true }).click();

  const zoom = card.getByRole("button", { name: "Zoom waveform in" });
  await zoom.evaluate((button: HTMLButtonElement) => {
    for (let step = 0; step < 13; step += 1) button.click();
  });
  const [detailStart, detailEnd] = await visible();
  expect(detailEnd - detailStart).toBeLessThan(0.002);
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => {
    const { width, height } = element;
    const data = element.getContext("2d")!.getImageData(0, 0, width, height).data;
    let hits = 0;
    let top = height;
    let bottom = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4;
        if (data[offset] < 170 || data[offset + 3] < 100) continue;
        hits += 1;
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    return hits > width / 2 && hits < width * 4 && bottom - top > 3;
  })).toBe(true);
  const originalHeight = await wave.evaluate((element) => element.clientHeight);
  await card.getByRole("button", { name: "Expand waveform" }).click();
  expect(await wave.evaluate((element) => element.clientHeight)).toBeGreaterThan(originalHeight * 2);
  await card.getByRole("button", { name: "Full", exact: true }).click();
  await expect(pan).toBeHidden();
  expect(await visible()).toEqual([0, 3]);
});

test("one combined waveform shows activity from either stereo channel", async ({ page }) => {
  const left = makeToneWav({ segments: [{ freq: 220, seconds: 0.5 }, { freq: 0, seconds: 0.5 }] });
  const right = makeToneWav({ segments: [{ freq: 0, seconds: 0.5 }, { freq: 220, seconds: 0.5 }] });
  const stereo = Buffer.alloc(44 + 2 * (left.length - 44));
  stereo.set(left.subarray(0, 44));
  stereo.writeUInt32LE(stereo.length - 8, 4);
  stereo.writeUInt16LE(2, 22);
  stereo.writeUInt32LE(stereo.readUInt32LE(24) * 4, 28);
  stereo.writeUInt16LE(4, 32);
  stereo.writeUInt32LE(stereo.length - 44, 40);
  for (let index = 44, target = 44; index < left.length; index += 2, target += 4) {
    stereo.set(left.subarray(index, index + 2), target);
    stereo.set(right.subarray(index, index + 2), target + 2);
  }
  await dropAudio(page, { name: "left-right.wav", mimeType: "audio/wav", buffer: stereo });
  const canvas = page.locator(".waveform-samples");
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => {
    const { width, height } = element;
    const pixels = element.getContext("2d")!.getImageData(0, 0, width, height).data;
    const ink = [0, 0, 0, 0];
    for (let y = 0; y < height; y += 1) {
      // Both source channels share the central axis. Ignore the axis itself.
      if (Math.abs(y - height / 2) <= 2) continue;
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4;
        if (pixels[offset] > 170 && pixels[offset + 3] > 100) ink[(y < height / 2 ? 0 : 2) + (x < width / 2 ? 0 : 1)] += 1;
      }
    }
    return ink.every((count) => count > 25);
  })).toBe(true);
});

test("waveform drags and keyboard controls keep the sample inside its source", async ({ page }) => {
  const card = await importSampler(page);
  const start = regionControl(card, "Start");
  const end = regionControl(card, "End");

  await dragRegion(page, card, 0.7, 0.3);
  expect(Number(await start.inputValue())).toBeCloseTo(0.9, 1);
  expect(Number(await end.inputValue())).toBeCloseTo(2.1, 1);
  await dragRegion(page, card, 0, -0.15, "start");
  await expect(start).toHaveValue("0");
  await dragRegion(page, card, 0, 1.15, "end");
  await expect(end).toHaveValue("3");
  await expect(card.getByText("LENGTH 3.00s")).toBeVisible();

  await start.press("End");
  const lastFrame = 3 - Number(await start.inputValue());
  expect(lastFrame).toBeGreaterThan(0);
  expect(lastFrame).toBeLessThan(0.00003);
  await end.press("Home");
  await expect(end).toHaveValue("3");
  await expect(card.getByText("LENGTH " + (lastFrame * 1000).toFixed(3) + "ms")).toBeVisible();
  await start.press("Home");
  await start.press("ArrowRight");
  await end.press("ArrowLeft");
  await expect(start).toHaveValue("0.01");
  await expect(end).toHaveValue("2.99");
  await expect(start).toHaveAttribute("aria-valuetext", "0.01 seconds");
  await expect(end).toHaveAttribute("aria-valuetext", "2.99 seconds");
});

test("selects exact source endpoints from inside the waveform edges", async ({ page }) => {
  const wav = makeToneWav({ segments: [{ freq: 440, seconds: 3.137 }] });
  const sample = await importSampler(page, wav);
  const start = regionControl(sample, "Start");
  const end = regionControl(sample, "End");
  const duration = await end.getAttribute("max");
  const waveform = sample.getByRole("group", { name: /sample playback region/i });
  const bounds = (await waveform.boundingBox())!;
  const y = bounds.y + bounds.height / 2;
  const left = Math.ceil(bounds.x + 1);
  const right = Math.floor(bounds.x + bounds.width - 1);

  await page.mouse.move(bounds.x + bounds.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(left, y, { steps: 6 });
  await page.mouse.up();
  await expect(start).toHaveAttribute("value", "0");

  await dragRegion(page, sample, 0.35, 0.65);
  await page.mouse.move(left, y);
  await page.mouse.down();
  await page.mouse.move(right, y, { steps: 6 });
  await page.mouse.up();
  await expect(start).toHaveAttribute("value", "0");
  await expect(end).toHaveAttribute("value", duration!);
  await end.press("ArrowLeft");
  expect(Number(await end.inputValue())).toBeCloseTo(Number(duration) - 0.01, 5);
  await end.press("End");
  await expect(end).toHaveAttribute("value", duration!);

  const instrument = sample;
  await instrument.getByRole("button", { name: "Zoom waveform in" }).click();
  await instrument.getByRole("slider", { name: "Pan waveform" }).press("End");
  const detail = (await instrument.getByRole("group", { name: /sample playback region/i }).boundingBox())!;
  await dragRegion(page, instrument, 0.45, (Math.floor(detail.x + detail.width - 1) - detail.x) / detail.width);
  expect(Number(await regionControl(instrument, "Start").getAttribute("value"))).toBeGreaterThan(Number(duration) / 2);
  await expect(regionControl(instrument, "End")).toHaveAttribute("value", duration!);
});

test("reaches the final sample when trimming near the visible end on a fitted card", async ({ page }) => {
  const wav = makeToneWav({ segments: [{ freq: 440, seconds: 3.137 }] });
  const sample = await importSampler(page, wav);
  await page.getByRole("button", { name: "Fit View", exact: true }).click();
  await dragRegion(page, sample, 0.25, 0.65);
  const end = regionControl(sample, "End");
  const plot = sample.getByRole("group", { name: /sample playback region/i });
  const { right, scale, centerY } = await plot.evaluate((element: HTMLElement) => {
    const bounds = element.getBoundingClientRect();
    return { right: bounds.right, scale: bounds.width / element.offsetWidth, centerY: bounds.y + bounds.height / 2 };
  });
  const handle = (await plot.getByRole("button", { name: "Drag sample end" }).boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, centerY);
  await page.mouse.down();
  await page.mouse.move(right - 7 * scale, centerY, { steps: 8 });
  await page.mouse.up();
  await expect(end).toHaveAttribute("value", (await end.getAttribute("max"))!);
  const rightLine = (await plot.locator(".waveform-boundary.end").boundingBox())!;
  expect(rightLine.x + rightLine.width).toBeCloseTo(right, 1);
});

for (const mode of ["one-shot", "loop", "repitch"]) {
  test(`dragging both sample edges keeps ${mode} playback running`, async ({ page }) => {
    const wav = makeToneWav({ segments: [440, 880, 1320].map((freq) => ({ freq, seconds: 4 })) });
    const card = await importSampler(page, wav);
    await card.getByRole("combobox", { name: "Mode" }).selectOption(mode === "one-shot" ? "one-shot" : "loop");
    if (mode === "repitch") {
      await card.getByRole("button", { name: "SYNC", exact: true }).press("Enter");
      const original = card.getByRole("spinbutton", { name: "Original BPM", exact: true });
      await original.fill("100"); await original.press("Enter");
    }
    const rate = mode === "repitch" ? 1.2 : 1;
    await card.getByRole("button", { name: "Play", exact: true }).click();
    await expectFrequency(page, 440 * rate);

    const waveform = card.getByRole("group", { name: /sample playback region/i });
    const bounds = (await waveform.boundingBox())!;
    const start = (await waveform.getByRole("button", { name: "Drag sample start" }).boundingBox())!;
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * 0.43, bounds.y + bounds.height / 2, { steps: 8 });
    await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expectFrequency(page, 440 * rate);
    await page.mouse.up();
    await expectFrequency(page, 880 * rate);

    const cardId = (await card.locator("xpath=ancestor::*[@data-id][1]").getAttribute("data-id"))!;
    const position = () => page.evaluate(async (id) => {
      const { getSoundThingPlayhead } = await import("/src/audio/engine.ts");
      return getSoundThingPlayhead(id) ?? -1;
    }, cardId);
    const regionStart = Number(await regionControl(card, "Start").inputValue());
    await expect.poll(position).toBeGreaterThan(regionStart + 0.35);
    const beforeTrim = await position();
    await dragRegion(page, card, 1, 0.64, "end");
    expect(await position()).toBeGreaterThanOrEqual(beforeTrim - 0.03);
    await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expectFrequency(page, 880 * rate);
    expect(Number(await regionControl(card, "Start").inputValue())).toBeGreaterThan(5);
    expect(Number(await regionControl(card, "End").inputValue())).toBeLessThan(8);

    if (mode !== "one-shot") await card.getByRole("button", { name: "Stop", exact: true }).click();
    await expect(card.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  });
}

for (const playbackRate of [0.5, 1, 2]) {
  test(`One-Shot plays only the selected middle tone at ${playbackRate}×`, async ({ page }) => {
    const duration = 1 / playbackRate;
    const samples = await renderRegion(page, { playbackRate, loop: false, sampleStart: 1, sampleEnd: 2 }, Math.max(2.1, duration + 0.1));
    for (const start of [0.05, duration - 0.08]) {
      expect(toneAmplitude(samples, 880 * playbackRate, start, start + 0.05)).toBeGreaterThan(0.18);
      expect(toneAmplitude(samples, 440 * playbackRate, start, start + 0.05)).toBeLessThan(0.02);
      expect(toneAmplitude(samples, 1320 * playbackRate, start, start + 0.05)).toBeLessThan(0.02);
    }
    const lastSignal = samples.findLastIndex((sample) => Math.abs(sample) >= 0.001);
    expect(Math.abs((lastSignal + 1) / 24_000 - duration)).toBeLessThan(0.003);
    const tail = samples.slice(Math.ceil((duration + 0.01) * 24_000));
    expect(tail.every((sample) => Math.abs(sample) < 0.001)).toBe(true);
  });
}

for (const mode of ["One-Shot", "Loop", "Tempo-synced Loop"] as const) {
  test(`${mode} fades the selected audio at both edges`, async ({ page }) => {
    const loop = mode !== "One-Shot";
    const tempo = mode === "Tempo-synced Loop" ? { originalBpm: 120, sync: "repitch", quantize: "none" } as const : undefined;
    const samples = await renderRegion(page, { loop, sampleStart: 1, sampleEnd: 2, fadeIn: 0.2, fadeOut: 0.3 }, loop ? 2.1 : 1.1, tempo);
    for (const pass of loop ? [0, 1] : [0]) {
      expect(toneAmplitude(samples, 880, pass + 0.025, pass + 0.055)).toBeLessThan(0.04);
      expect(toneAmplitude(samples, 880, pass + 0.36, pass + 0.56)).toBeGreaterThan(0.2);
      expect(toneAmplitude(samples, 880, pass + 0.93, pass + 0.98)).toBeLessThan(0.04);
    }
    if (!loop) expect(toneAmplitude(samples, 880, 1.01, 1.09)).toBeLessThan(0.001);
  });
}

test("waveform fade handles preview, commit, undo and reset on samples and instruments", async ({ page }) => {
  const sample = (await importSampler(page)).first();
  await sample.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await sample.getByRole("button", { name: "Play", exact: true }).click();
  const wave = sample.locator(".waveform-editor");
  const width = (await wave.boundingBox())!.width;
  for (const side of ["in", "out"]) {
    const handle = wave.getByRole("button", { name: `Fade ${side} handle` });
    const knob = sample.getByRole("slider", { name: new RegExp(`^Fade ${side}$`, "i") });
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + (side === "in" ? 1 : -1) * width / 6, y, { steps: 6 });
    await expect(wave.locator(`.waveform-fade-line.${side}`)).toBeVisible();
    await expect(knob).toHaveValue("0");
    await page.mouse.up();
    expect(Number(await knob.inputValue())).toBeCloseTo(0.5, 1);
    await expect(wave.locator(".waveform-playhead")).toBeVisible();
  }
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(wave.locator(".waveform-fade-line.out")).toHaveCount(0);
  await expect(wave.locator(".waveform-fade-line.in")).toBeVisible();
  const instrument = sample;
  const handle = instrument.getByRole("button", { name: "Fade out handle" });
  await handle.press("Control+ArrowLeft");
  await expect(instrument.getByRole("slider", { name: "Fade Out" })).toHaveValue("0.001");
  await handle.dblclick();
  await expect(instrument.getByRole("slider", { name: "Fade Out" })).toHaveValue("0");
});

test("fade knobs apply live with playback running and undo leaves the playhead active", async ({ page }) => {
  const card = await importSampler(page);
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const fadeIn = card.getByRole("slider", { name: "Fade In", exact: true });
  const fadeOut = card.getByRole("slider", { name: "Fade Out", exact: true });
  const inGuide = card.locator(".waveform-fade-line.in");
  const outGuide = card.locator(".waveform-fade-line.out");
  const playhead = card.locator(".waveform-playhead");
  await expect(playhead).toBeVisible();
  const bounds = (await fadeIn.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 15, { steps: 4 });
  expect(Number(await fadeIn.inputValue())).toBeGreaterThan(0.2);
  // Knobs apply live since 0.304.0: the guide shows mid-drag, not on release.
  await expect(inGuide).toBeVisible();
  await page.mouse.up();
  await expect(inGuide).toBeVisible();
  await fadeOut.press("ArrowRight");
  await expect(fadeOut).toHaveValue("0.005");
  await expect(outGuide).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(outGuide).toHaveCount(0);
  await expect(playhead).toBeVisible();
});

test("Loop stays in range for four repeats and limits sharp sample jumps at the wrap", async ({ page }) => {
  const loopLength = 0.21;
  const samples = await renderRegion(page, { playbackRate: 1, loop: true, sampleStart: 1.05, sampleEnd: 1.26 }, 0.9);
  for (let repeat = 0; repeat < 4; repeat += 1) {
    const start = repeat * loopLength + 0.05;
    expect(toneAmplitude(samples, 880, start, start + 0.1)).toBeGreaterThan(0.2);
    expect(toneAmplitude(samples, 440, start, start + 0.1)).toBeLessThan(0.01);
    expect(toneAmplitude(samples, 1320, start, start + 0.1)).toBeLessThan(0.01);
  }
  for (let repeat = 1; repeat <= 4; repeat += 1) {
    const seam = Math.round(repeat * loopLength * 24_000);
    const jumps = samples.slice(seam - 6, seam + 6).map((value, index) => Math.abs(value - samples[seam - 7 + index]));
    expect(Math.max(...jumps), `sample jump at wrap ${repeat}`).toBeLessThan(0.09);
  }
});

for (const mode of ["One-Shot", "Loop"] as const) {
  test(`${mode} resumes within the selected region after pause`, async ({ page }) => {
    const card = await importSampler(page);
    await dragRegion(page, card, 0.12, 0.87);
    await card.getByRole("combobox", { name: "Mode" }).selectOption({ label: mode });
    await card.getByRole("button", { name: "Play", exact: true }).click();
    await expectFrequency(page, 440);
    await expectFrequency(page, 880);
    await card.getByRole("button", { name: "Pause" }).click();
    const paused = await page.evaluate(() => window.__soundthingTest!.inspectEngine().paused[0].position);
    expect(paused).toBeGreaterThan(1);
    expect(paused).toBeLessThan(2);
    await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.001);
    await card.getByRole("button", { name: "Resume" }).click();
    const resumed = await page.evaluate(() => window.__soundthingTest!.inspectEngine().playing[0].position);
    expect(resumed).toBeGreaterThanOrEqual(paused);
    expect(resumed).toBeLessThan(paused + 0.4);
    await expectFrequency(page, 880);
  });
}

test("shared audio keeps independent regions, rate and level through playback and save/open", async ({ page, browser }, testInfo) => {
  test.setTimeout(60_000); // long multi-card flow; 30s default flakes under parallel load
  const card = await importSampler(page);
  await card.getByTitle("Create another sound thing").click();
  const first = page.locator(".sound-thing").first();
  const second = page.locator(".sound-thing").last();
  await expect(page.locator(".sound-thing")).toHaveCount(2);
  await page.getByRole("button", { name: "Fit View" }).click();

  await dragRegion(page, first, 0.08, 0.28);
  await expect.poll(async () => Number(await regionControl(first, "End").inputValue())).toBeCloseTo(0.84, 1);
  await dragRegion(page, second, 0.42, 0.59);
  await expect.poll(async () => Number(await regionControl(second, "Start").inputValue())).toBeCloseTo(1.26, 1);
  for (const sampler of [first, second]) await sampler.getByRole("combobox", { name: "Mode" }).selectOption("loop");

  await first.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expectFrequency(page, 440);
  await first.getByRole("button", { name: "Stop" }).press("Enter");
  await second.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expectFrequency(page, 880);
  const originalLevel = await page.evaluate(() => window.__soundthingTest!.rms());
  await second.getByRole("slider", { name: "BPM" }).press("End");
  await expectFrequency(page, 1760);
  await second.getByRole("slider", { name: "Level" }).press("Home");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(originalLevel / 4);
  await expect(first.getByRole("slider", { name: "Level" })).toHaveValue("-6");
  // Derived from the ~0.6s region; drag precision varies by browser.
  await expect.poll(async () =>
    Math.abs(Number(await first.getByRole("slider", { name: "BPM" }).inputValue()) - 100))
    .toBeLessThan(2);
  await first.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length)).toBe(2);
  await expectFrequency(page, 440);
  await first.getByRole("button", { name: "Stop" }).press("Enter");
  await second.getByRole("button", { name: "Stop" }).press("Enter");

  await first.getByRole("slider", { name: "Fade In", exact: true }).press("ArrowRight");
  await second.getByRole("slider", { name: "Fade Out", exact: true }).press("ArrowRight");
  const expected = [first, second];
  const readSettings = (sampler: Locator) => Promise.all([
    regionControl(sampler, "Start").inputValue(),
    regionControl(sampler, "End").inputValue(),
    sampler.getByRole("slider", { name: "BPM" }).inputValue(),
    sampler.getByRole("slider", { name: "Level" }).inputValue(),
    sampler.getByRole("combobox", { name: "Mode" }).inputValue(),
    sampler.getByRole("slider", { name: "Fade In", exact: true }).inputValue(),
    sampler.getByRole("slider", { name: "Fade Out", exact: true }).inputValue(),
  ]);
  const settings = await Promise.all(expected.map(readSettings));
  expect(Number(settings[0][1])).toBeLessThan(Number(settings[1][0]));
  expect(settings.map((fields) => fields.slice(-2))).toEqual([["0.005", "0"], ["0", "0.005"]]);
  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("sampler.soundthing");
  await (await download).saveAs(path);
  await page.reload();
  await expect(page.locator(".sound-thing")).toHaveCount(2);
  expect(await Promise.all(expected.map(readSettings))).toEqual(settings);

  const context = await browser.newContext();
  try {
    const fresh = await context.newPage();
    await fresh.goto(page.url());
    const chooser = fresh.waitForEvent("filechooser");
    await projectAction(fresh, "Open project");
    await (await chooser).setFiles(path);
    await expect(fresh.getByText(/2 sound thing\(s\) and 1 audio source\(s\)/)).toBeVisible();
    const cards = fresh.locator(".sound-thing");
    expect(await Promise.all([cards.first(), cards.last()].map(readSettings))).toEqual(settings);
  } finally {
    await context.close();
  }
});

function playheadPercent(element: Element) {
  const marker = element.getBoundingClientRect();
  const wave = element.parentElement!.getBoundingClientRect();
  return (marker.x + marker.width / 2 - wave.x) / wave.width * 100;
}

test("the waveform playhead is always visible, advances, holds during pause, and returns to its start point when playback ends", async ({ page }) => {
  const card = await importSampler(page);
  await dragRegion(page, card, 0.12, 0.9);
  const marker = card.locator(".waveform-playhead");
  const position = () => marker.evaluate(playheadPercent);
  const play = card.getByRole("button", { name: "Play", exact: true });
  const pause = card.getByRole("button", { name: "Pause", exact: true });

  // The playhead line is always visible, parked at the Playhead start point.
  await expect(marker).toBeVisible();
  const parked = await position();
  await play.click();
  await expect(marker).toBeVisible();
  await expect(marker).toHaveCSS("pointer-events", "none");
  const initial = await position();
  await expect.poll(position).toBeGreaterThan(initial + 5);

  await pause.press("Enter");
  await expect(card.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
  const held = await position();
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
  const later = await position();
  expect(later).toBe(held);

  await card.getByRole("button", { name: "Resume", exact: true }).press("Enter");
  await expect.poll(position).toBeGreaterThan(held + 3);
  await card.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  await expect(marker).toBeVisible();
  await expect.poll(async () => Math.abs(await position() - parked)).toBeLessThan(2);

  await dragRegion(page, card, 0.2, 0.42);
  const restart = await position();
  await play.click();
  await expect(marker).toBeVisible();
  await expect(play).toBeVisible();
  await expect(marker).toBeVisible();
  await expect.poll(async () => Math.abs(await position() - restart)).toBeLessThan(2);
});

test("an offscreen playhead catches up when its card comes back into view", async ({ page }) => {
  const card = await importSampler(page);
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const marker = card.locator(".waveform-playhead");
  await expect(marker).toBeInViewport();

  // Merged card is taller: one 810px pan leaves its top edge in view
  // (node not virtualized), so pan twice to move it fully off-screen.
  for (let i = 0; i < 2; i++) {
    await page.mouse.move(25, 130);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(25, 940, { steps: 8 });
    await page.mouse.up({ button: "middle" });
  }
  await expect(marker).not.toBeInViewport();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  await expect(marker).toHaveCount(0); // virtualized while off-screen
  await expect.poll(() => page.evaluate(() =>
    window.__soundthingTest!.inspectEngine().playing[0]?.position ?? -1)).toBeGreaterThan(0.4);

  await page.getByRole("button", { name: "Fit View" }).click();
  await expect(marker).toBeInViewport();
  await expect.poll(() => page.evaluate(() => {
    const marker = document.querySelector(".waveform-playhead")!;
    const head = marker.getBoundingClientRect();
    const wave = marker.parentElement!.getBoundingClientRect();
    const displayed = (head.x + head.width / 2 - wave.x) / wave.width * 3;
    const audible = window.__soundthingTest!.inspectEngine().playing[0]?.position ?? -1;
    return Math.abs(displayed - audible);
  })).toBeLessThan(0.09);
});

test("simultaneous playheads follow their own regions and playback rates", async ({ page }) => {
  const card = await importSampler(page);
  await card.getByTitle("Create another sound thing").click();
  const first = page.locator(".sound-thing").first();
  const second = page.locator(".sound-thing").last();
  await expect(page.locator(".sound-thing")).toHaveCount(2);
  await dragRegion(page, first, 0.1, 0.38);
  await dragRegion(page, second, 0.62, 0.84);
  await first.getByRole("slider", { name: "BPM" }).press("End");
  await second.getByRole("slider", { name: "BPM" }).press("Home");

  const regions = [];
  for (const sound of [first, second]) {
    const start = Number(await regionControl(sound, "Start").inputValue()) / 3 * 100;
    const end = Number(await regionControl(sound, "End").inputValue()) / 3 * 100;
    regions.push({ start, end });
    await sound.getByRole("combobox", { name: "Mode" }).selectOption("loop");
    await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  }
  const markers = page.locator(".waveform-playhead");
  await expect(markers).toHaveCount(2);
  await expect.poll(() => page.evaluate(() =>
    window.__soundthingTest!.inspectEngine().playing.map(({ settings }) => settings.playbackRate))).toEqual([2, 0.5]);

  const trace = await markers.evaluateAll(async (elements) => {
    const trace: { positions: number[]; enginePositions: number[]; perfTier: number }[] = [];
    const start = performance.now();
    do {
      await new Promise(requestAnimationFrame);
      trace.push({
        positions: elements.map((element) => {
          const marker = element.getBoundingClientRect();
          const wave = element.parentElement!.getBoundingClientRect();
          return (marker.x + marker.width / 2 - wave.x) / wave.width * 100;
        }),
        enginePositions: window.__soundthingTest!.inspectEngine().playing.map(({ position }) => position / 3 * 100),
        perfTier: Number(document.documentElement.dataset.perfTier ?? 0),
      });
    } while (performance.now() - start < 1600);
    return trace;
  });

  for (const [index, { start, end }] of regions.entries()) {
    const positions = trace.map((frame) => frame.positions[index]);
    expect(Math.min(...positions)).toBeGreaterThanOrEqual(start - 0.4);
    expect(Math.max(...positions)).toBeLessThanOrEqual(end + 0.4);
    const deltas = positions.slice(1).map((position, frame) => position - positions[frame]);
    expect(Math.max(...positions) - Math.min(...positions)).toBeGreaterThan(8);
    if (index === 0) expect(deltas.filter((delta) => delta < 0).length).toBeGreaterThanOrEqual(2);
    // A frame can straddle a loop wrap. Measure distance along the selected loop.
    // Adaptive performance mode intentionally paints playheads at a
    // 50/100/200ms floor under load (tiers 1-3), so allow one paint
    // interval of staleness at this card's rate on top of the 2% base.
    const paintFloors = [0, 50, 100, 200];
    const rate = index === 0 ? 2 : 0.5;
    const aligned = trace.filter((frame) => {
      const distance = Math.abs(frame.positions[index] - frame.enginePositions[index]);
      const tolerance = 2 + rate / 3 * 100 * (paintFloors[frame.perfTier] ?? 0) / 1000;
      return Math.min(distance, Math.abs(end - start - distance)) < tolerance;
    });
    expect(aligned.length / trace.length).toBeGreaterThan(0.9);
  }
});

 test("BPM is a rotary control and resets to original tempo", async ({ page }) => {
  const card = await importSampler(page, makeToneWav({ segments: [{ freq: 440, seconds: 2 }] }));
  const rate = card.getByRole("slider", { name: "BPM", exact: true });
  await expect(rate).toHaveValue("120");
  await rate.press("ArrowRight");
  await expect(rate).toHaveValue("121");
  await rate.dblclick();
  await expect(rate).toHaveValue("120");
});

test("level knob keeps its position when the readout changes width", async ({ page }) => {
  const card = await importSampler(page, makeToneWav({ segments: [{ freq: 440, seconds: 2 }] }));
  const level = card.getByRole("slider", { name: "Level", exact: true });
  await level.press("Home");
  const before = (await level.boundingBox())!;
  await level.press("End");
  const after = (await level.boundingBox())!;
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
});

test("Level boosts playback and Normalize keeps the selection and supports Undo", async ({ page }) => {
  const card = await importSampler(page);
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await regionControl(card, "Start").fill("1");
  await regionControl(card, "End").fill("2");
  const level = card.getByRole("slider", { name: "Level", exact: true });
  await level.fill("0");
  await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(rms).toBeGreaterThan(0.16);
  const originalLevel = await rms();
  await level.press("End");
  await expect(level).toHaveValue("6");
  await expect.poll(rms).toBeGreaterThan(originalLevel * 1.8);
  await level.fill("0");

  await card.getByRole("button", { name: "Normalize", exact: true }).press("Enter");
  await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(rms).toBeGreaterThan(0.55); // Firefox reads ~0.56, Chromium >0.6
  await expect(regionControl(card, "Start")).toHaveValue("1");
  await expect(regionControl(card, "End")).toHaveValue("2");
  await expectFrequency(page, 880);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(rms).toBeCloseTo(originalLevel, 2);
});

 test("trim knobs reveal the corresponding source-edge handles while zoomed", async ({ page }) => {
  const card = await importSampler(page, makeToneWav({ segments: [{ freq: 440, seconds: 3.137 }] }));
  const start = regionControl(card, "Start");
  const end = regionControl(card, "End");
  await start.fill("0.5");
  await end.fill("2");
  await card.getByRole("button", { name: "Zoom to selection" }).click();
  await start.press("Home");
  await expect(card.getByRole("button", { name: "Drag sample start" })).toBeVisible();
  await end.press("End");
  await expect(card.getByRole("button", { name: "Drag sample end" })).toBeVisible();
});

test("continuous fade gesture, one-frame trim and stretch playback", async ({ page }) => {
  const card = await importSampler(page, makeToneWav({ segments: [{ freq: 440, seconds: 4 }] }));
  const handle = card.getByRole("button", { name: "Fade in handle" });
  await handle.hover();
  const r = (await handle.boundingBox())!;
  await handle.hover({ position: { x: 5, y: 4 } });
  await page.mouse.down();
  await page.mouse.move(r.x + 130, r.y + 4, { steps: 5 });
  await expect(card.locator(".fade-readout")).toContainText("ms");
  await page.mouse.up();
  const curve = card.locator(".waveform-curve-handle").first();
  const c = (await curve.boundingBox())!;
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width / 2, c.y - 8, { steps: 5 });
  await expect(card.locator(".fade-readout")).toContainText("%");
  await page.mouse.up();
  expect(Number(await curve.getAttribute("data-fade-curve"))).toBeGreaterThan(0);
  await handle.dblclick();
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await card.getByRole("slider", { name: "BPM", exact: true }).fill("180");
  await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expectFrequency(page, 660);
  await card.getByText("Stretch", { exact: true }).click();
  await expect.poll(() => page.evaluate(() => {
    const hook = window.__soundthingTest!;
    return hook.rms() > 0.01 ? Math.abs(hook.dominantFrequency() - 440) : 440;
  })).toBeLessThan(12);
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  const end = regionControl(card, "End");
  await end.press("Home");
  const length = Number((await end.getAttribute("aria-valuetext"))!.split(" ")[0]);
  expect(length).toBeGreaterThan(0);
  expect(length).toBeLessThan(0.00003);
});

test("sample Pitch shifts audible pitch without changing playback rate", async ({ page }) => {
  const card = await importSampler(page, makeToneWav({ segments: [{ freq: 440, seconds: 4 }] }));
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  const rate = card.getByRole("slider", { name: "BPM", exact: true });
  const pitch = card.getByRole("slider", { name: "Pitch", exact: true });
  await pitch.fill("12");
  await expect(rate).toHaveValue("120");
  await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expectFrequency(page, 880);
  await pitch.fill("-12");
  await expectFrequency(page, 220);
  await pitch.press("0");
  await expectFrequency(page, 440);
  await expect(rate).toHaveValue("120");
});

test("stereo Width adjusts the side signal, preserves mono and reopens with the project", async ({ page }, testInfo) => {
  test.setTimeout(60_000); // RMS polls below need headroom when audio rendering is starved under parallel CI load
  const rate = 44_100;
  const left = Float32Array.from({ length: rate * 2 }, (_, i) => 0.2 * Math.sin(2 * Math.PI * 440 * i / rate));
  const stereo = await encodeWave([left, new Float32Array(left.length)], rate).arrayBuffer();
  const card = await importSampler(page, new Uint8Array(stereo));
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  const width = card.getByRole("slider", { name: "Width", exact: true });
  await expect(width).toHaveValue("100");

  async function measure(sound: Locator) {
    const id = await sound.evaluate(node => node.closest(".react-flow__node")!.getAttribute("data-id")!);
    return page.evaluate(async (id) => {
      const mixer = await import("/src/audio/cardMixer.ts");
      const output = mixer.getCardOutput(id)!;
      const context = output.context;
      const splitter = context.createChannelSplitter(2);
      output.connect(splitter);
      const analysers = [0, 1].map(channel => {
        const analyser = context.createAnalyser();
        // A long window keeps the RMS of a 440 Hz tone phase-stable between
        // the sequential left/right reads.
        analyser.fftSize = 8192;
        splitter.connect(analyser, channel);
        return analyser;
      });
      try {
        await new Promise(resolve => window.setTimeout(resolve, 220));
        const data = new Float32Array(8192);
        return analysers.map(analyser => {
          analyser.getFloatTimeDomainData(data);
          return Math.sqrt(data.reduce((sum, sample) => sum + sample ** 2, 0) / data.length);
        });
      } finally {
        output.disconnect(splitter);
        splitter.disconnect();
      }
    }, id);
  }

  // Single RMS reads dip when audio rendering is starved under load, so
  // poll each reading until it reaches the expected level (still fails if
  // the gain is genuinely wrong).
  async function measureWhen(sound: Locator, ok: (levels: number[]) => boolean) {
    let levels: number[] = [];
    await expect.poll(async () => { levels = await measure(sound); return ok(levels); },
      { timeout: 30_000 }).toBe(true);
    return levels;
  }
  const close = (value: number, expected: number) => Math.abs(value - expected) < 0.005;

  await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  const expectedLeft = 0.2 * 10 ** (-6 / 20) / Math.SQRT2;
  const [originalLeft, originalRight] = await measureWhen(card,
    ([left, right]) => close(left, expectedLeft) && right < 0.002);
  expect(originalLeft).toBeCloseTo(expectedLeft, 2);
  expect(originalRight).toBeLessThan(0.002);
  await width.fill("0");
  const [centerLeft, centerRight] = await measureWhen(card,
    ([left, right]) => close(left, originalLeft / 2) && Math.abs(right - left) < 0.0005);
  expect(centerLeft).toBeCloseTo(originalLeft / 2, 2);
  expect(centerRight).toBeCloseTo(centerLeft, 3);
  await width.fill("200");
  const [wideLeft, wideRight] = await measureWhen(card,
    ([left, right]) => close(left, originalLeft * 1.5) && close(right, originalLeft / 2));
  expect(wideLeft).toBeCloseTo(originalLeft * 1.5, 2);
  expect(wideRight).toBeCloseTo(originalLeft / 2, 2);

  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  const archive = testInfo.outputPath("width.soundthing");
  await (await download).saveAs(archive);
  const chooser = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await chooser).setFiles(archive);
  await expect(page.getByText(/Opened width\.soundthing/)).toBeVisible();
  await expect(width).toHaveValue("200");

  await dropAudio(page, { name: "mono.wav", mimeType: "audio/wav",
    buffer: makeToneWav({ segments: [{ freq: 440, seconds: 2 }] }) });
  const mono = page.getByRole("article", { name: "mono.wav", exact: true });
  await mono.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await mono.getByRole("button", { name: "Play", exact: true }).press("Enter");
  const [monoOriginal] = await measureWhen(mono, ([left]) => left > 0.07);
  expect(monoOriginal).toBeGreaterThan(0.05);
  await mono.getByRole("slider", { name: "Width" }).fill("200");
  const [monoLeft, monoRight] = await measureWhen(mono,
    ([left, right]) => close(left, monoOriginal) && Math.abs(right - left) < 0.0005);
  expect(monoLeft).toBeCloseTo(monoOriginal, 2);
  expect(monoRight).toBeCloseTo(monoLeft, 3);
});

 test("waveform exposes separate editable fade curve handles", async ({ page }) => {
  const card = await importSampler(page);
  await card.getByRole("slider", { name: "Fade In", exact: true }).fill("0.5");
  const curve = card.getByRole("button", { name: "Fade in curve handle", exact: true });
  await expect(curve).toBeVisible();
  await expect(card.locator(".waveform-fade-line")).toBeVisible();
  await curve.press("ArrowUp");
  await expect(curve).toHaveAttribute("data-fade-curve", "fast");
  await curve.press("Home");
  await expect(curve).toHaveAttribute("data-fade-curve", "smooth");
  await expect(card.getByRole("slider", { name: "Fade In", exact: true })).toHaveValue("0.5");
});
