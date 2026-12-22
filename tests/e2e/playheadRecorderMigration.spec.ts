import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, projectAction, readyCanvas } from "../fixtures/canvasActions";

test("Playhead knob sits after End and seeks; Recorder is gone from Add", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "seek.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [
      { freq: 220, seconds: 2 }, { freq: 880, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "seek.wav", exact: true });
  await expect(card).toBeVisible();

  const labels = await card.locator(".sample-trim .card-knob-label").allTextContents();
  expect(labels.slice(0, 3)).toEqual(["Start", "End", "Playhead"]);

  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  await expect(add.locator("option", { hasText: "Recorder" })).toHaveCount(0);

  // Start/End bound the selection; Playhead is where the sample starts
  // inside it. Seek to 3s while stopped: Play starts in the 880 Hz half,
  // and the selection itself does not move.
  const playhead = card.getByRole("slider", { name: "Playhead", exact: true });
  await playhead.fill("3");
  await expect(card.locator(".sampler-readout")).toContainText("SELECTION");
  await expect(card.locator(".sampler-readout")).toContainText("PLAYHEAD");
  expect(await card.getByRole("slider", { name: "Start", exact: true }).inputValue()).toBe("0");
  expect(await card.getByRole("slider", { name: "End", exact: true }).inputValue()).toBe("4");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  const freq = () => page.evaluate(() => window.__soundthingTest!.dominantFrequency());
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await expect.poll(async () => Math.abs(await freq() - 880), { timeout: 15_000 })
    .toBeLessThan(80);
  await card.screenshot({ path: "../../your_files/soundthing-playhead-knob.png" });

  // Stop returns to the Playhead start point: Play starts at 880 again,
  // not back at the selection Start.
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await expect.poll(async () => Math.abs(await freq() - 880), { timeout: 15_000 })
    .toBeLessThan(80);

  // Seek back to Start while playing: the 220 Hz half returns.
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await playhead.focus();
  await playhead.press("Home");
  await expect.poll(async () => Math.abs(await freq() - 220), { timeout: 15_000 })
    .toBeLessThan(60);
  await card.getByRole("button", { name: "Stop", exact: true }).click();
});

test("old project with a Recorder opens as converted sound cards", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  const download = page.waitForEvent("download");
  await page.evaluate(async () => {
    const load = (path: string) => import(path);
    const { createProjectFile } = await load("/src/storage/projectFile.ts");
    const { defaultRecorder } = await load("/src/audio/recorder.ts");
    const { defaultInstrument } = await load("/src/audio/instrumentSettings.ts");
    const blob = await (await fetch("/src/demoProject.ts")).blob().catch(() => new Blob());
    void blob;
    // A 2-second 440 Hz WAV built inline.
    const rate = 48000, frames = rate * 2;
    const buffer = new ArrayBuffer(44 + frames * 2);
    const view = new DataView(buffer);
    const write = (offset: number, text: string) => {
      for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
    };
    write(0, "RIFF"); view.setUint32(4, 36 + frames * 2, true); write(8, "WAVEfmt ");
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true); write(36, "data");
    view.setUint32(40, frames * 2, true);
    for (let i = 0; i < frames; i++) {
      view.setInt16(44 + i * 2, Math.round(Math.sin(2 * Math.PI * 440 * i / rate) * 16000), true);
    }
    const wav = new Blob([buffer], { type: "audio/wav" });
    const source = { id: "tape-src", name: "tape.wav", mimeType: "audio/wav",
      size: wav.size, blob: wav, duration: 30, waveform: [0.5] };
    const routing = {
      filters: [],
      recorders: [{ id: "deck", name: "Recorder 1", position: { x: 0, y: 0 }, color: "green",
        settings: { ...defaultRecorder, loopStart: 0, loopEnd: 2,
          tracks: defaultRecorder.tracks.map((track: object, index: number) => index === 0
            ? { ...track, sourceId: "tape-src", peaks: [0.5] } : track) } }],
      routes: [],
    };
    void defaultInstrument;
    const file = await createProjectFile([], [source], 120, routing);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = "legacy.soundthing";
    a.click();
  });
  const path = await (await download).path();
  const picker = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await picker).setFiles(path!);
  const converted = page.getByRole("article", { name: "Recorder 1", exact: true });
  await expect(converted).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".recorder-card")).toHaveCount(0);
  await expect(converted.getByRole("slider", { name: "Playhead", exact: true })).toBeVisible();
  await converted.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 15_000 }).toBeGreaterThan(0.01);
});
