import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

test("inputs panel meters fake devices, multi-enables, mixes recording, stops streams on close", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const context = new AudioContext();
    const gains: Record<string, number> = { "usb-1": 0.7, "usb-2": 0.7, mic: 0 };
    const freqs: Record<string, number> = { "usb-1": 440, "usb-2": 880, mic: 1320 };
    const calls: unknown[] = [];
    const tracks: MediaStreamTrack[] = [];
    Object.assign(window, { __inputCalls: calls, __inputTracks: tracks });
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      value: async () => [
        { kind: "audioinput", deviceId: "usb-1", label: "USB Interface Ch 1", groupId: "usb" },
        { kind: "audioinput", deviceId: "usb-2", label: "USB Interface Ch 2", groupId: "usb" },
        { kind: "audioinput", deviceId: "mic", label: "Built-in Mic", groupId: "mic" },
        { kind: "audiooutput", deviceId: "spk", label: "Speakers", groupId: "spk" },
      ],
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async (constraints: MediaStreamConstraints) => {
        calls.push(JSON.parse(JSON.stringify(constraints)));
        await context.resume();
        const audio = constraints.audio as MediaTrackConstraints;
        const exact = typeof audio === "object" ? (audio.deviceId as { exact?: string } | undefined)?.exact : undefined;
        const feed = context.createMediaStreamDestination();
        const oscillator = context.createOscillator();
        oscillator.frequency.value = freqs[exact ?? "usb-1"] ?? 440;
        const level = context.createGain();
        level.gain.value = gains[exact ?? "usb-1"] ?? 0;
        oscillator.connect(level).connect(feed);
        oscillator.start();
        tracks.push(...feed.stream.getAudioTracks());
        return feed.stream;
      },
    });
  });
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Settings" });
  await expect(panel.getByText("USB Interface Ch 1")).toBeVisible();
  await expect(panel.getByText("USB Interface Ch 2")).toBeVisible();
  await expect(panel.getByText("Built-in Mic")).toBeVisible();
  await expect(panel.getByText("Speakers")).toHaveCount(0);

  // Live meters: loud channel reads high, silent mic reads zero.
  const loud = panel.getByRole("meter", { name: "USB Interface Ch 1 level" });
  await expect.poll(async () => Number(await loud.getAttribute("data-level"))).toBeGreaterThan(0.3);
  const silent = panel.getByRole("meter", { name: "Built-in Mic level" });
  await expect.poll(async () => Number(await silent.getAttribute("data-level"))).toBeLessThan(0.05);

  // Multiple inputs can be enabled at the same time (checkboxes).
  await panel.getByRole("checkbox", { name: /USB Interface Ch 1/ }).check();
  await panel.getByRole("checkbox", { name: /USB Interface Ch 2/ }).check();
  await expect(panel.getByText("Recording", { exact: true })).toHaveCount(2);
  expect(await page.evaluate(() => localStorage.getItem("soundthing-audio-input-devices")))
    .toBe(JSON.stringify(["usb-1", "usb-2"]));

  // Recording opens both enabled devices exactly and mixes them: the
  // mixed stream carries both tones (RMS above either single input at
  // the 1/sqrt(2) mix gain), and stop() ends the underlying tracks.
  const mixed = await page.evaluate(async () => {
    const { openSelectedAudioInputs } = await import("/src/audio/audioInput.ts");
    const before = (window as unknown as { __inputCalls: unknown[] }).__inputCalls.length;
    const input = await openSelectedAudioInputs();
    const context = new AudioContext();
    await context.resume();
    const analyser = context.createAnalyser();
    analyser.fftSize = 4096;
    context.createMediaStreamSource(input.stream).connect(analyser);
    await new Promise((resolve) => setTimeout(resolve, 350));
    const samples = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(samples);
    const rms = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(spectrum);
    const bin = (hz: number) => spectrum[Math.round(hz / (context.sampleRate / analyser.fftSize))];
    const result = { rms, low: bin(440), high: bin(880), silent: bin(1320) };
    input.stop();
    await context.close();
    const calls = (window as unknown as { __inputCalls: { audio: { deviceId?: { exact: string } } }[] }).__inputCalls;
    return { ...result, opened: calls.slice(before).map((call) => call.audio.deviceId?.exact) };
  });
  expect(mixed.opened).toEqual(["usb-1", "usb-2"]);
  expect(mixed.rms).toBeGreaterThan(0.4);
  expect(mixed.low).toBeGreaterThan(mixed.silent + 20);
  expect(mixed.high).toBeGreaterThan(mixed.silent + 20);

  // Closing Settings stops every meter stream.
  await page.getByRole("button", { name: "Close settings", exact: true }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { __inputTracks: MediaStreamTrack[] }).__inputTracks
      .every((track) => track.readyState === "ended"))).toBe(true);

  // Enabled set survives reload; unchecking one keeps the other.
  await page.reload();
  await readyCanvas(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: /USB Interface Ch 1/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /USB Interface Ch 2/ })).toBeChecked();
  await page.getByRole("checkbox", { name: /USB Interface Ch 1/ }).uncheck();
  await expect(page.getByRole("checkbox", { name: /USB Interface Ch 2/ })).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem("soundthing-audio-input-devices")))
    .toBe(JSON.stringify(["usb-2"]));
});

test("inputs panel handles denied permission and no devices", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      value: async () => [{ kind: "audioinput", deviceId: "", label: "", groupId: "" }],
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => { throw new DOMException("denied", "NotAllowedError"); },
    });
  });
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Settings" });
  await panel.getByRole("button", { name: "Enable inputs", exact: true }).click();
  await expect(panel.getByText(/Microphone permission was denied/)).toBeVisible();

});

test("inputs panel handles no devices", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", { value: async () => [] });
  });
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByText(/No audio input found/)).toBeVisible();
});
