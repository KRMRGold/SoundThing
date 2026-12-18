import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

test("inputs panel meters fake devices, persists selection, stops streams on close", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const context = new AudioContext();
    const gains: Record<string, number> = { "usb-1": 0.7, "usb-2": 0.25, mic: 0 };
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
        oscillator.frequency.value = 440;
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

  await panel.getByRole("radio", { name: /USB Interface Ch 2/ }).check();
  await expect(panel.getByText("Recording", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("soundthing-audio-input-device"))).toBe("usb-2");

  // Recording opens the selected device exactly.
  const constraint = await page.evaluate(async () => {
    const { openSelectedAudioInput } = await import("/src/audio/audioInput.ts");
    const stream = await openSelectedAudioInput();
    stream.getTracks().forEach((track) => track.stop());
    const calls = (window as unknown as { __inputCalls: { audio: { deviceId?: { exact: string } } }[] }).__inputCalls;
    return calls[calls.length - 1];
  });
  expect(constraint.audio.deviceId?.exact).toBe("usb-2");

  // Closing Settings stops every meter stream.
  await page.getByRole("button", { name: "Close settings", exact: true }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { __inputTracks: MediaStreamTrack[] }).__inputTracks
      .every((track) => track.readyState === "ended"))).toBe(true);

  // Selection survives reload.
  await page.reload();
  await readyCanvas(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("radio", { name: /USB Interface Ch 2/ })).toBeChecked();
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
