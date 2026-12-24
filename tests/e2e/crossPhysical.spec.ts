import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 2 }] });
const shape = makeToneWav({ segments: [{ freq: 220, seconds: 2 }] });

async function routeTo(page: import("@playwright/test").Page,
  card: import("@playwright/test").Locator, targetName: string) {
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: targetName, exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await summary.press("Enter");
}
async function unmaster(card: import("@playwright/test").Locator) {
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const master = card.getByRole("checkbox", { name: "Master", exact: true });
  if (await master.isChecked()) await master.press("Space");
  await summary.press("Enter");
}

test("cross-synthesis: input wears the shape sound's spectrum", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, [
    { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) },
    { name: "shape.wav", mimeType: "audio/wav", buffer: Buffer.from(shape) },
  ]);
  const toneCard = page.getByRole("article", { name: "tone.wav", exact: true });
  const shapeCard = page.getByRole("article", { name: "shape.wav", exact: true });
  for (const card of [toneCard, shapeCard]) {
    await card.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
  }
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("CrossSynth");
  const cross = page.locator(".crossSynth-card");
  await expect(cross).toBeVisible();
  await expect(cross.getByLabel("Shape input for Cross-synthesis 1")).toBeVisible();
  await expect(cross.getByLabel("Cross-synthesis state"))
    .toHaveText("wire a shape sound into the side port, then play the keys");
  // Bands segmented: active highlighted.
  await expect(cross.getByRole("button", { name: "12", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  await routeTo(page, toneCard, "Cross-synthesis 1");
  await cross.getByLabel("Cross-synthesis shape source").selectOption({ label: "Sound card · shape.wav" });
  await expect(cross.getByLabel("Cross-synthesis state"))
    .toHaveText("12 bands · wearing the shape sound");
  await expect(page.locator(".control-wire")).toHaveCount(1);
  await unmaster(shapeCard);
  // Amount full: shape gates every band.
  await cross.getByRole("slider", { name: "Amount", exact: true }).press("End");

  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  // Tone alone, silent shape: gated to near silence.
  await toneCard.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(900);
  expect(await rms()).toBeLessThan(0.01);
  // Shape playing: the tone sounds through its spectrum.
  await shapeCard.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await page.getByRole("button", { name: /fit view/i }).click();
  await page.screenshot({ path: "../../your_files/soundthing-cross-synthesis.png" });
});

test("physical modeling: input excites a ringing body", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "hit.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  const hit = page.getByRole("article", { name: "hit.wav", exact: true });
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Physical");
  const physical = page.locator(".physical-card");
  await expect(physical).toBeVisible();
  await expect(physical.getByLabel("Physical modeling state"))
    .toHaveText("String · A2 · rings 2.5s · play the keys");
  await expect(physical.getByRole("button", { name: "String", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  // Plate mode segmented switches and highlights.
  await physical.getByRole("button", { name: "Plate", exact: true }).click();
  await expect(physical.getByRole("button", { name: "Plate", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(physical.getByLabel("Physical modeling state"))
    .toHaveText("Plate · A2 · rings 2.5s · play the keys");
  await physical.getByRole("button", { name: "String", exact: true }).click();

  await routeTo(page, hit, "Physical modeling 1");
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  // One-shot hit excites the string; it keeps ringing after the hit ends.
  await hit.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await page.waitForTimeout(2_600);
  expect(await rms()).toBeGreaterThan(0.003);
  await page.getByRole("button", { name: /fit view/i }).click();
  await page.screenshot({ path: "../../your_files/soundthing-physical-modeling.png" });
  // Mute kills the ring.
  await page.getByRole("button", { name: "Emergency mute", exact: true }).click();
  await page.waitForTimeout(700);
  expect(await rms()).toBeLessThan(0.003);
});

test("playable: Physical keys ring, Cross keys wear a sampler shape", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  // Physical: no audio input at all — keys retune + excite the body.
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Physical");
  const physical = page.locator(".physical-card");
  await expect(physical.getByLabel("Note input for Physical modeling 1")).toBeVisible();
  await expect(physical.getByRole("button", { name: "Arm", exact: true })).toBeVisible();
  const physKey = physical.getByRole("button", { name: "Physical modeling C3", exact: true });
  await physKey.dispatchEvent("pointerdown");
  await expect(physKey).toHaveAttribute("aria-pressed", "true");
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.005);
  await physKey.dispatchEvent("pointerup");
  await page.getByRole("button", { name: "Emergency mute", exact: true }).click();
  await page.waitForTimeout(600);
  expect(await rms()).toBeLessThan(0.003);
  await page.getByRole("button", { name: "Emergency mute", exact: true }).click(); // unmute for the shape half

  // Cross-synthesis: sampler loop as shape, keys play the carrier.
  await dropAudio(page, { name: "shape.wav", mimeType: "audio/wav", buffer: Buffer.from(shape) });
  const shapeCard = page.getByRole("article", { name: "shape.wav", exact: true });
  await shapeCard.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("CrossSynth");
  const cross = page.locator(".crossSynth-card");
  await expect(cross.getByLabel("Note input for Cross-synthesis 1")).toBeVisible();
  await cross.getByLabel("Cross-synthesis shape source").selectOption({ label: "Sound card · shape.wav" });
  await unmaster(shapeCard);
  await shapeCard.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(600);
  expect(await rms()).toBeLessThan(0.003);
  const crossKey = cross.getByRole("button", { name: "Cross-synthesis C4", exact: true });
  await crossKey.dispatchEvent("pointerdown");
  await expect(crossKey).toHaveAttribute("aria-pressed", "true");
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.005);
  await page.getByRole("button", { name: /fit view/i }).click();
  await page.screenshot({ path: "../../your_files/soundthing-playable-cross-physical.png" });
  await crossKey.dispatchEvent("pointerup");
  await expect(crossKey).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(800);
  expect(await rms()).toBeLessThan(0.003);
});

test("ringing decays: physical body and cross carrier do not sustain forever", async ({ page }) => {
  await page.goto("/");
  const levels = await page.evaluate(async () => {
    const { createCrossSynth, createPhysical, defaultCrossSynth, defaultPhysical } =
      await import("/src/audio/crossPhysical.ts");
    const sr = 48000;
    const rms = (d: Float32Array, a: number, b: number) => {
      let s = 0;
      for (let i = Math.floor(a * sr); i < b * sr; i++) s += d[i] * d[i];
      return Math.sqrt(s / ((b - a) * sr));
    };
    // Physical: one pluck, no input. The loop must lose energy:
    // a resonant damp peak or >unity clip slope made it ring at
    // constant level forever.
    const physCtx = new OfflineAudioContext(1, sr * 3, sr);
    const physical = createPhysical(physCtx, defaultPhysical);
    physical.output.connect(physCtx.destination);
    void physCtx.suspend(0.01).then(() => { physical.playNote(48, 0.9, true); void physCtx.resume(); });
    const phys = (await physCtx.startRendering()).getChannelData(0);
    // Cross: key released at 0.5s while the shape keeps playing;
    // the carrier/band tail must be gone shortly after.
    const crossCtx = new OfflineAudioContext(1, sr * 2, sr);
    const cross = createCrossSynth(crossCtx, defaultCrossSynth);
    cross.output.connect(crossCtx.destination);
    const shapeOsc = crossCtx.createOscillator();
    shapeOsc.frequency.value = 220;
    const shapeGain = crossCtx.createGain();
    shapeGain.gain.value = 0.5;
    shapeOsc.connect(shapeGain).connect(cross.shapeInput);
    shapeOsc.start(0); shapeOsc.stop(1.8);
    void crossCtx.suspend(0.01).then(() => { cross.playNote(60, 0.9, true); void crossCtx.resume(); });
    void crossCtx.suspend(0.5).then(() => { cross.playNote(60, 0, false); void crossCtx.resume(); });
    const crossData = (await crossCtx.startRendering()).getChannelData(0);
    return {
      physEarly: rms(phys, 0.1, 0.35), physLate: rms(phys, 2, 2.25),
      crossHeld: rms(crossData, 0.25, 0.5), crossTail: rms(crossData, 0.65, 0.9),
    };
  });
  expect(levels.physEarly).toBeGreaterThan(0.01);
  expect(levels.physLate).toBeLessThan(levels.physEarly / 5);
  expect(levels.physLate).toBeLessThan(0.01);
  expect(levels.crossHeld).toBeGreaterThan(0.01);
  expect(levels.crossTail).toBeLessThan(0.001);
});
