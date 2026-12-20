import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { readyCanvas } from "../fixtures/canvasActions";

const sampleRate = 24_000;
const tones = makeToneWav({ segments: [440, 880, 1320].map((freq) => ({ freq, seconds: 1 })) });

async function renderNotes(page: Page, scenario: "pitch" | "hold" | "polyphony" | "early-release" | "future-steal" | "adsr" | "fades" | "gate" | "tempo", note = 60) {
  return page.evaluate(async ({ bytes, sampleRate, scenario, note }) => {
    const { createNoteVoiceBank, disposeAudioEngine, hasAudioInUse, registerAudioSource } = await import("/src/audio/engine.ts");
    const wav = new Blob([Uint8Array.from(atob(bytes), (character) => character.charCodeAt(0))], { type: "audio/wav" });
    let bank!: ReturnType<typeof createNoteVoiceBank>;
    let countAtStart = 0;
    let usedWhileScheduled = false;
    try {
      const rendered = await window.__soundthingTest!.renderOffline(async () => {
        await registerAudioSource("voice-source", wav);
        bank = createNoteVoiceBank("voice-source", {
          rootNote: 60, sampleStart: scenario === "hold" ? 1.8 : 1.1,
          sampleEnd: scenario === "hold" ? 2 : scenario === "pitch" || scenario === "tempo" ? 1.4 : 1.3,
          loop: scenario !== "pitch" && scenario !== "fades" && scenario !== "tempo",
          ...(scenario === "tempo" && { tempoRate: 2 }), polyphony: scenario === "future-steal" ? 1 : 16, release: 0.04,
          attack: scenario === "early-release" ? 0.1 : 0.005,
          ...(scenario === "adsr" && { attack: 0.05, decay: 0.15, sustain: 0.25 }),
          ...(scenario === "fades" && { attack: 0, fadeIn: 0.06, fadeOut: 0.06 }),
          ...(scenario === "gate" && { gateLength: 25 }),
        });
        switch (scenario) {
          case "pitch":
          case "tempo":
          case "fades":
            bank.noteOn(note, 0.75, 0.05);
            break;
          case "hold": {
            const first = bank.noteOn(60, 0.6, 0.05);
            const second = bank.noteOn(60, 0.3, 0.05);
            first.release(0.37);
            second.release(0.56);
            break;
          }
          case "polyphony": {
            const voices = Array.from({ length: 16 }, (_, index) => bank.noteOn(52 + index, 0.025, 0.05));
            countAtStart = bank.activeVoiceCount;
            bank.noteOn(68, 0.025, 0.28);
            voices[0].release(0.31);
            bank.releaseAll(0.5);
            bank.noteOn(68, 0.025, 0.7).release(0.6);
            break;
          }
          case "early-release": {
            const voice = bank.noteOn(60, 0.75, 0.05);
            voice.release(0.3);
            bank.releaseAll(0.09);
            break;
          }
          case "future-steal":
            bank.noteOn(60, 0.75, 0.05);
            bank.noteOn(61, 0.75, 0.7);
            bank.releaseAll(0.3);
            break;
          case "gate":
            // Looping 0.2s region, never released: gate 25% releases at
            // 0.05 + 0.05, then the 0.04 release stage ends by 0.14.
            bank.noteOn(60, 0.75, 0.05);
            break;
          case "adsr":
            bank.noteOn(60, 1, 0.05).release(0.39);
            bank.noteOn(60, 1, 0.50).release(0.62);
            break;
        }
        usedWhileScheduled = hasAudioInUse();
      }, 0.85, 1, sampleRate);
      // Native ended events arrive via the page event loop after offline rendering.
      const deadline = performance.now() + 1_000;
      while (bank.activeVoiceCount > 0 && performance.now() < deadline) {
        await new Promise<void>((resolve) => setTimeout(resolve, 10));
      }
      const samples = Array.from(rendered.getChannelData(0));
      rendered.dispose();
      return { samples, countAtStart, usedWhileScheduled, voicesAfter: bank.activeVoiceCount, usedAfter: hasAudioInUse() };
    } finally {
      disposeAudioEngine();
    }
  }, { bytes: Buffer.from(tones).toString("base64"), sampleRate, scenario, note });
}

function rms(samples: number[], from: number, to: number) {
  const window = samples.slice(Math.round(from * sampleRate), Math.round(to * sampleRate));
  return Math.sqrt(window.reduce((sum, value) => sum + value * value, 0) / window.length);
}

function amplitude(samples: number[], frequency: number, from: number, to: number) {
  const first = Math.round(from * sampleRate);
  const end = Math.round(to * sampleRate);
  let real = 0;
  let imaginary = 0;
  for (let i = first; i < end; i += 1) {
    const phase = 2 * Math.PI * frequency * i / sampleRate;
    real += samples[i] * Math.cos(phase);
    imaginary += samples[i] * Math.sin(phase);
  }
  return 2 * Math.hypot(real, imaginary) / (end - first);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await page.waitForFunction(() => Boolean(window.__soundthingTest));
});

test("note voices apply the sample fades at both edges of a one-shot", async ({ page }) => {
  const { samples } = await renderNotes(page, "fades");
  expect(amplitude(samples, 880, 0.054, 0.063)).toBeLessThan(0.045);
  expect(amplitude(samples, 880, 0.13, 0.17)).toBeGreaterThan(0.15);
  expect(amplitude(samples, 880, 0.235, 0.245)).toBeLessThan(0.045);
});

for (const note of [48, 67, 72]) {
  test(`MIDI ${note} plays only the selected region at the expected pitch and duration`, async ({ page }) => {
    const { samples, voicesAfter, usedAfter } = await renderNotes(page, "pitch", note);
    const ratio = 2 ** ((note - 60) / 12);
    const expectedEnd = 0.05 + 0.3 / ratio;
    const spectrum = Array.from({ length: 25 }, (_, i) => 880 * ratio - 12 + i)
      .map((frequency) => ({ frequency, level: amplitude(samples, frequency, 0.065, expectedEnd - 0.01) }));
    const dominant = spectrum.reduce((peak, value) => value.level > peak.level ? value : peak);
    expect(dominant.frequency).toBeCloseTo(880 * ratio, 0);
    expect(dominant.level).toBeGreaterThan(0.1);
    expect(amplitude(samples, 440 * ratio, 0.065, expectedEnd - 0.01)).toBeLessThan(0.02);
    expect(amplitude(samples, 1320 * ratio, 0.065, expectedEnd - 0.01)).toBeLessThan(0.02);
    expect(rms(samples, 0, 0.049)).toBeLessThan(0.0005);
    expect(rms(samples, expectedEnd - 0.01, expectedEnd - 0.002)).toBeGreaterThan(0.07);
    expect(rms(samples, expectedEnd + 0.004, 0.84)).toBeLessThan(0.0005);
    expect(voicesAfter).toBe(0);
    expect(usedAfter).toBe(false);
  });
}

test("held notes wrap within the region and two presses of the same pitch release independently", async ({ page }) => {
  const { samples, voicesAfter, usedWhileScheduled } = await renderNotes(page, "hold");
  const together = rms(samples, 0.29, 0.35);
  const oneHeld = rms(samples, 0.43, 0.54);
  expect(usedWhileScheduled).toBe(true);
  expect(together).toBeGreaterThan(0.1);
  expect(oneHeld / together).toBeCloseTo(1 / 3, 1);
  expect(amplitude(samples, 880, 0.43, 0.54)).toBeGreaterThan(0.06);
  expect(amplitude(samples, 1320, 0.43, 0.54)).toBeLessThan(0.02);
  expect(rms(samples, 0.565, 0.575)).toBeGreaterThan(rms(samples, 0.585, 0.595) * 2);
  expect(rms(samples, 0.604, 0.83)).toBeLessThan(0.0005);
  expect(voicesAfter).toBe(0);
});

test("16 voices overlap, the next note steals the oldest, and all voices end", async ({ page }) => {
  const { samples, countAtStart, voicesAfter, usedAfter } = await renderNotes(page, "polyphony");
  const frequency = (note: number) => 880 * 2 ** ((note - 60) / 12);
  expect(countAtStart).toBe(16);
  for (let note = 52; note < 68; note += 1) {
    expect(amplitude(samples, frequency(note), 0.08, 0.23)).toBeGreaterThan(0.005);
  }
  expect(amplitude(samples, frequency(52), 0.33, 0.48)).toBeLessThan(0.002);
  expect(amplitude(samples, frequency(53), 0.33, 0.48)).toBeGreaterThan(0.005);
  expect(amplitude(samples, frequency(68), 0.33, 0.48)).toBeGreaterThan(0.005);
  expect(rms(samples, 0.545, 0.84)).toBeLessThan(0.0005);
  expect(voicesAfter).toBe(0);
  expect(usedAfter).toBe(false);
});

test("an earlier release interrupts an attack at its current level", async ({ page }) => {
  const { samples, voicesAfter } = await renderNotes(page, "early-release");
  expect(rms(samples, 0.080, 0.088)).toBeGreaterThan(0.045);
  expect(rms(samples, 0.092, 0.100)).toBeCloseTo(rms(samples, 0.080, 0.088), 2);
  expect(rms(samples, 0.114, 0.122)).toBeLessThan(rms(samples, 0.092, 0.100) / 2);
  expect(rms(samples, 0.134, 0.84)).toBeLessThan(0.0005);
  expect(voicesAfter).toBe(0);
});

test("release all silences a voice before a scheduled handoff and cancels the replacement", async ({ page }) => {
  const { samples, voicesAfter, usedAfter } = await renderNotes(page, "future-steal");
  expect(rms(samples, 0.15, 0.28)).toBeGreaterThan(0.07);
  expect(rms(samples, 0.344, 0.84)).toBeLessThan(0.0005);
  expect(voicesAfter).toBe(0);
  expect(usedAfter).toBe(false);
});

test("instrument envelopes decay to sustain and release from the current stage", async ({ page }) => {
  const { samples, voicesAfter } = await renderNotes(page, "adsr");
  const peak = rms(samples, 0.100, 0.109);
  expect(rms(samples, 0.059, 0.069)).toBeLessThan(peak * 0.5);
  expect(rms(samples, 0.139, 0.149)).toBeLessThan(peak * 0.85);
  expect(rms(samples, 0.27, 0.35) / peak).toBeCloseTo(0.25, 1);
  expect(rms(samples, 0.395, 0.403)).toBeGreaterThan(rms(samples, 0.415, 0.423) * 2);
  const duringDecay = rms(samples, 0.614, 0.620);
  expect(rms(samples, 0.620, 0.626)).toBeGreaterThan(duringDecay * 0.8);
  expect(rms(samples, 0.628, 0.637)).toBeLessThan(duringDecay * 0.85);
  expect(rms(samples, 0.664, 0.84)).toBeLessThan(0.0005);
  expect(voicesAfter).toBe(0);
});

test("evicting a decoded source disposes only its attached banks", async ({ page }) => {
  const result = await page.evaluate(async ({ bytes }) => {
    const { createNoteVoiceBank, hasAudioInUse, registerAudioSource, releaseAudioSources, disposeAudioEngine } = await import("/src/audio/engine.ts");
    const wav = new Blob([Uint8Array.from(atob(bytes), (character) => character.charCodeAt(0))], { type: "audio/wav" });
    try {
      await registerAudioSource("removed", wav);
      await registerAudioSource("kept", wav);
      const removed = createNoteVoiceBank("removed");
      const kept = createNoteVoiceBank("kept");
      removed.noteOn(60, 1, 3);
      kept.noteOn(60, 1, 3);
      releaseAudioSources(["removed"]);
      return { removed: removed.activeVoiceCount, kept: kept.activeVoiceCount, busy: hasAudioInUse() };
    } finally {
      disposeAudioEngine();
    }
  }, { bytes: Buffer.from(tones).toString("base64") });
  expect(result).toEqual({ removed: 0, kept: 1, busy: true });
});

test("live notes use the immediate clock, reach the master output, and release to silence", async ({ page }) => {
  await page.mouse.click(400, 250);
  const result = await page.evaluate(async ({ bytes }) => {
    const { createNoteVoiceBank, registerAudioSource, resumeAudioEngine, disposeAudioEngine } = await import("/src/audio/engine.ts");
    const wav = new Blob([Uint8Array.from(atob(bytes), (character) => character.charCodeAt(0))], { type: "audio/wav" });
    const hooks = window.__soundthingTest!;
    async function waitFor(predicate: () => boolean) {
      const deadline = performance.now() + 2_000;
      while (!predicate() && performance.now() < deadline) {
        await new Promise<void>((resolve) => setTimeout(resolve, 20));
      }
      return predicate();
    }
    try {
      await resumeAudioEngine();
      await registerAudioSource("live-note", wav);
      const bank = createNoteVoiceBank("live-note", { sampleStart: 1.1, sampleEnd: 1.3, loop: true, release: 0.03 });
      const pressedAt = hooks.analyser.context.currentTime;
      const voice = bank.noteOn(60, 0.75);
      const played = await waitFor(() => hooks.rms() > 0.03 && Math.abs(hooks.dominantFrequency() - 880) < 12);
      voice.release();
      const stopped = await waitFor(() => bank.activeVoiceCount === 0 && hooks.rms() < 0.001);
      return { delay: voice.startedAt - pressedAt, played, stopped };
    } finally {
      disposeAudioEngine();
    }
  }, { bytes: Buffer.from(tones).toString("base64") });
  expect(result.delay).toBeGreaterThanOrEqual(0);
  expect(result.delay).toBeLessThanOrEqual(0.03);
  expect(result.played).toBe(true);
  expect(result.stopped).toBe(true);
});

test("gate length caps a held looping voice into its release stage", async ({ page }) => {
  const { samples, voicesAfter } = await renderNotes(page, "gate");
  expect(rms(samples, 0.06, 0.09)).toBeGreaterThan(0.07);
  expect(rms(samples, 0.2, 0.84)).toBeLessThan(0.0005);
  expect(voicesAfter).toBe(0);
});

test("card tempo rate scales note duration and pitch like the loop side", async ({ page }) => {
  // Root note, 0.3s region at 880Hz, tempoRate 2 (BPM knob doubled):
  // sounds at 1760Hz and ends after 0.15s instead of 0.3s.
  const { samples, voicesAfter } = await renderNotes(page, "tempo");
  expect(amplitude(samples, 1760, 0.065, 0.19)).toBeGreaterThan(0.1);
  expect(amplitude(samples, 880, 0.065, 0.19)).toBeLessThan(0.02);
  expect(rms(samples, 0.185, 0.198)).toBeGreaterThan(0.07);
  expect(rms(samples, 0.21, 0.84)).toBeLessThan(0.0005);
  expect(voicesAfter).toBe(0);
});
