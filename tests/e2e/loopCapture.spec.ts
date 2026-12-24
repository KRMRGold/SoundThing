import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { expectRecordingSignal } from "../fixtures/recordingPreview";
import { dropAudio, projectAction } from "../fixtures/canvasActions";

async function setUp(page: Page) {
  await page.goto("/");
  const tone = makeToneWav({ segments: [{ freq: 440, seconds: 2 }] });
  await dropAudio(page, { name: "backing.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  const backing = page.getByRole("article", { name: "backing.wav", exact: true });
  await backing.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await backing.getByRole("button", { name: "Play", exact: true }).click();
  await expect(backing.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  await page.getByRole("button", { name: "Fit View" }).click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await blank.getByRole("button", { name: "Record", exact: true }).click();
  return { backing, blank };
}

test("resample captures the master and leaves the new loop stopped", async ({ page }) => {
  const { backing, blank } = await setUp(page);
  await blank.getByLabel("Loop input").selectOption("resample");
  await blank.getByRole("button", { name: "Start resampling", exact: true }).click();
  await expectRecordingSignal(blank, 0.4);
  await blank.getByRole("button", { name: "Stop and save", exact: true }).click();
  const result = page.getByRole("article", { name: "Resampled mix.wav", exact: true });
  await expect(result.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await backing.getByRole("button", { name: "Stop", exact: true }).click();
  await result.getByRole("button", { name: "Play", exact: true }).click();
  await hearTone(page, 440);
});

const captured = (page: Page) => page.getByRole("article", { name: "Recorded loop.wav", exact: true });
async function hearTone(page: Page, pitch: number) {
  await expect.poll(() => page.evaluate((target) => {
    const hook = window.__soundthingTest!;
    return hook.rms() > 0.01 && Math.abs(hook.dominantFrequency() - target) < 12;
  }, pitch)).toBe(true);
}

async function loopDuration(page: Page, card: Locator) {
  const id = await card.locator("xpath=ancestor::*[@data-id][1]").getAttribute("data-id");
  return page.evaluate(async (cardId) => {
    const engine = await import("/src/audio/engine.ts");
    const sources = window.__soundthingTest!.inspectEngine();
    const part = sources.playing.find((voice) => voice.id === cardId);
    const sync = sources.synced.find((voice) => voice.id === cardId);
    const audio = engine.getDecodedAudio(sources.sources.at(-1)!)!;
    return { duration: audio.duration, frames: audio.length, rate: audio.sampleRate, loop: part?.settings.loop, sync: sync?.rate };
  }, id);
}

test("manual capture records a playing mix into the same card and starts it looping", async ({ page }) => {
  const { backing, blank } = await setUp(page);
  // One Record button on the blank card, waveform area above it.
  await expect(blank.getByRole("img", { name: "Recording waveform", exact: true })).toBeVisible();
  await expect(blank.getByText("● Record", { exact: true })).toBeVisible();
  await blank.getByRole("button", { name: "Start loop recording", exact: true }).click();
  await expect(blank.getByText("Recording loop…", { exact: true })).toBeVisible();
  await expect(blank.getByText("■ Stop", { exact: true })).toBeVisible();
  await expect(backing.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(blank).toHaveAttribute("data-capture-phase", "recording");
  await expectRecordingSignal(blank, 0.4);
  await blank.getByRole("button", { name: "Stop and loop", exact: true }).click();

  const loop = captured(page);
  await expect(loop.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(loop.getByRole("group", { name: "Recording preview", exact: true })).toHaveCount(0);
  await expect(page.locator(".sound-thing")).toHaveCount(2);
  await expect(loop.getByRole("combobox", { name: "Mode" })).toHaveValue("loop");
  const take = await loopDuration(page, loop);
  expect(take.loop).toBe(true);
  expect(take.duration).toBeGreaterThan(0.35);
  expect(take.duration).toBeLessThan(3);
  await backing.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  await hearTone(page, 440);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(blank).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length)).toBe(0);
});

test("fixed capture keeps its full bar count, starts in sync, and survives project reopen", async ({ page }, testInfo) => {
  test.setTimeout(50_000);
  const { backing, blank } = await setUp(page);
  const bpm = page.getByRole("spinbutton", { name: "Master BPM" });
  await bpm.fill("240");
  await bpm.press("Enter");
  await blank.getByRole("combobox", { name: "Loop length" }).selectOption("2");
  await blank.getByRole("button", { name: "Arm loop", exact: true }).click();
  await expect(bpm).toBeDisabled();
  await expect(backing.getByRole("button", { name: "Pause", exact: true })).toBeVisible();

  const loop = captured(page);
  await expect(loop.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  const take = await loopDuration(page, loop);
  expect(take.sync).toBeCloseTo(1);
  expect(take.frames).toBe(take.rate * 2);
  await expect(bpm).toBeEnabled();
  await backing.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  await hearTone(page, 440);

  const save = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = testInfo.outputPath("captured-loop.soundthing");
  await (await save).saveAs(path);
  const context = await page.context().browser()!.newContext();
  try {
    const fresh = await context.newPage();
    await fresh.goto(page.url());
    const picker = fresh.waitForEvent("filechooser");
    await projectAction(fresh, "Open project");
    await (await picker).setFiles(path);
    const imported = captured(fresh);
    await expect(imported.getByRole("combobox", { name: "Mode" })).toHaveValue("loop");
    await imported.getByRole("button", { name: "Play", exact: true }).press("Enter");
    await hearTone(fresh, 440);
  } finally {
    await context.close();
  }
});

test("cancelling a loop take releases capture and keeps other cards playing", async ({ page }) => {
  const { backing, blank } = await setUp(page);
  await blank.getByRole("button", { name: "Start loop recording", exact: true }).click();
  await expect(blank.getByText("Recording loop…", { exact: true })).toBeVisible();
  await blank.getByRole("button", { name: "Cancel take", exact: true }).click();
  await expect(blank.getByRole("button", { name: "Start loop recording", exact: true })).toBeVisible();
  await expect(blank.getByRole("group", { name: "Recording preview", exact: true })).toHaveCount(0);
  await expect(captured(page)).toHaveCount(0);
  await expect(backing.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
});

test("audio-input capture leaves the input unmonitored and releases the stream", async ({ page }) => {
  await page.addInitScript(() => {
    const context = new AudioContext();
    const feed = context.createMediaStreamDestination();
    const oscillator = context.createOscillator();
    oscillator.frequency.value = 660;
    const level = context.createGain();
    level.gain.value = 0.25;
    oscillator.connect(level).connect(feed);
    oscillator.start();
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        await context.resume();
        return feed.stream;
      },
    });
    Object.defineProperty(window, "loopInputTrack", { value: feed.stream.getAudioTracks()[0] });
  });
  const { backing, blank } = await setUp(page);
  await blank.getByRole("combobox", { name: "Loop input" }).selectOption("mic");
  await blank.getByRole("button", { name: "Start loop recording", exact: true }).click();
  await expect(blank.getByText("Recording loop…", { exact: true })).toBeVisible();
  await hearTone(page, 440);
  await backing.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.001);
  await expectRecordingSignal(blank);
  await blank.getByRole("button", { name: "Stop and loop", exact: true }).click();
  await expect(captured(page).getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await hearTone(page, 660);
  expect(await page.evaluate(() => (window as unknown as { loopInputTrack: MediaStreamTrack }).loopInputTrack.readyState)).toBe("ended");
});


test("count-in waits before a one-bar loop and metronome stays out of the mix", async ({ page }) => {
  const { backing, blank } = await setUp(page);
  const bpm = page.getByRole("spinbutton", { name: "Master BPM" });
  await bpm.fill("240"); await bpm.press("Enter");
  await page.getByRole("button", { name: "Metronome", exact: true }).click();
  await expect(page.getByRole("button", { name: "Metronome", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Recording count-in", exact: true }).click();
  await expect(blank.getByRole("combobox", { name: "Loop length" })).toBeVisible();
  await blank.getByRole("combobox", { name: "Loop length" }).selectOption("1");
  await blank.getByRole("button", { name: "Arm loop", exact: true }).click();
  await expect(blank.getByText("Count-in · 1 bar…", { exact: true })).toBeVisible();
  await expect(bpm).toBeDisabled();
  await expect(blank.getByText("Recording loop…", { exact: true })).toBeVisible();
  const loop = captured(page);
  await expect(loop.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  const take = await loopDuration(page, loop);
  expect(take.frames).toBe(take.rate);
  await backing.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  await hearTone(page, 440);
  await page.getByRole("button", { name: "Metronome", exact: true }).click();
  await expect(page.getByRole("button", { name: "Metronome", exact: true })).toHaveAttribute("aria-pressed", "false");
});


test("metronome settings select click volume and count-in length", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const volume = page.getByRole("slider", { name: "Metronome volume" });
  const length = page.getByRole("combobox", { name: "Count-in length" });
  await volume.fill("40");
  await length.selectOption("2");
  await page.getByRole("button", { name: "Close settings" }).click();
  await expect(page.getByRole("button", { name: "Recording count-in" })).toHaveAttribute("title", "2 bars before recording a new loop");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(volume).toHaveValue("40");
  await expect(length).toHaveValue("2");
});

test("chosen recording device and channel feed the blank card alone", async ({ page }) => {
  await page.addInitScript(() => {
    const context = new AudioContext();
    const feed = context.createMediaStreamDestination();
    const oscillator = context.createOscillator();
    oscillator.frequency.value = 660;
    const level = context.createGain();
    level.gain.value = 0.25;
    oscillator.connect(level).connect(feed);
    oscillator.start();
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      value: async () => [{ kind: "audioinput", deviceId: "dev-1", label: "Fake Interface", groupId: "g" }],
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async (constraints: MediaStreamConstraints) => {
        Object.defineProperty(window, "recordConstraints", { value: constraints, configurable: true });
        await context.resume();
        return feed.stream;
      },
    });
  });
  const { backing, blank } = await setUp(page);
  await blank.getByRole("combobox", { name: "Loop input" }).selectOption("mic");
  await expect(blank.getByRole("combobox", { name: "Recording device" })).toBeVisible();
  await blank.getByRole("combobox", { name: "Recording device" }).selectOption("dev-1");
  await blank.getByRole("combobox", { name: "Recording channel" }).selectOption("left");
  await blank.getByRole("button", { name: "Start loop recording", exact: true }).click();
  await expect(blank.getByText("Recording loop…", { exact: true })).toBeVisible();
  const constraints = await page.evaluate(() =>
    (window as unknown as { recordConstraints: MediaStreamConstraints }).recordConstraints);
  expect(constraints.audio).toMatchObject({ deviceId: { exact: "dev-1" } });
  await backing.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  await expectRecordingSignal(blank);
  await blank.getByRole("button", { name: "Stop and loop", exact: true }).click();
  await expect(captured(page).getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await hearTone(page, 660);
});

test("browser tab audio records into the blank card", async ({ page }) => {
  await page.addInitScript(() => {
    const context = new AudioContext();
    const feed = context.createMediaStreamDestination();
    const oscillator = context.createOscillator();
    oscillator.frequency.value = 550;
    const level = context.createGain();
    level.gain.value = 0.25;
    oscillator.connect(level).connect(feed);
    oscillator.start();
    Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", {
      value: async () => {
        await context.resume();
        return feed.stream;
      },
    });
    Object.defineProperty(window, "tabTrack", { value: feed.stream.getAudioTracks()[0] });
  });
  const { backing, blank } = await setUp(page);
  await blank.getByRole("combobox", { name: "Loop input" }).selectOption("tab");
  await expect(blank.getByText(/Share tab audio/)).toBeVisible();
  await blank.getByRole("button", { name: "Start loop recording", exact: true }).click();
  await expect(blank.getByText("Recording loop…", { exact: true })).toBeVisible();
  await backing.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  await expectRecordingSignal(blank);
  await blank.getByRole("button", { name: "Stop and loop", exact: true }).click();
  await expect(captured(page).getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await hearTone(page, 550);
  expect(await page.evaluate(() => (window as unknown as { tabTrack: MediaStreamTrack }).tabTrack.readyState)).toBe("ended");
});
