import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio } from "../fixtures/canvasActions";

const wav = makeToneWav({ segments: [{ freq: 440, seconds: 4 }] });
const masterRms = (page: Page) => page.evaluate(() => window.__soundthingTest!.rms());

// Goertzel level at an exact frequency (same approach as synth.spec).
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

test("port click opens connect menu: connect, search, disconnect", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, { name: "menu-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const sound = page.getByRole("article", { name: "menu-tone.wav", exact: true });
  await expect(sound).toBeVisible();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await page.getByRole("button", { name: "Fit View" }).click();
  const wires = page.locator(".react-flow__edge.audio-wire");

  // Click the output port, pick the compatible input. No header title
  // and no create-and-wire entries — just search, chips and the list.
  await sound.locator('[data-handleid="audio-out"]').click();
  let menu = page.getByRole("menu", { name: "Connect", exact: true });
  await expect(menu).toBeVisible();
  await expect(menu.locator("strong")).toHaveCount(0);
  await expect(menu.getByRole("button", { name: /New (Filter|Delay|LFO)/ })).toHaveCount(0);
  await expect(menu.getByRole("menuitemcheckbox", { name: /Filter 1/ })).toBeVisible();
  await page.screenshot({ path: "test-results/connect-menu.png" });
  // Search narrows, Enter connects the top match.
  await menu.getByLabel("Search connections").fill("filt");
  await page.keyboard.press("Enter");
  await expect(wires).toHaveCount(1);
  await expect(menu.getByRole("menuitemcheckbox", { name: /Filter 1/ })).toHaveAttribute("aria-checked", "true");

  // Click the Filter input, checked entry disconnects. Close the menu
  // first: in Firefox it can cover the Filter port.
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  await filter.locator('[data-handleid="audio-in"]').click();
  menu = page.getByRole("menu", { name: "Connect", exact: true });
  await menu.getByRole("menuitemcheckbox", { name: /menu-tone\.wav/ }).click();
  await expect(wires).toHaveCount(0);
});

test("sample note wire to Synth sounds from the sample card's keys", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, { name: "keys-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const sound = page.getByRole("article", { name: "keys-tone.wav", exact: true });
  await expect(sound).toBeVisible();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Synth");
  await page.getByRole("button", { name: "Fit View" }).click();
  const synth = page.locator(".synth-card");
  await expect(synth).toBeVisible();
  // The Synth has a real note port to land on.
  await expect(synth.locator('[data-handleid="note-in"]')).toHaveCount(1);

  // Wire notes sample -> Synth through the connect menu.
  await sound.locator('[data-handleid="note-out"]').click();
  const menu = page.getByRole("menu", { name: "Connect", exact: true });
  await menu.getByRole("menuitemcheckbox", { name: /Synth 1/ }).click();
  await expect(page.locator(".react-flow__edge.note-wire")).toHaveCount(1);
  await page.keyboard.press("Escape");

  // Hold A3 on the SAMPLE card's keys. The sample itself sounds at
  // 440 Hz pitched down to ~370 Hz; 220 Hz can only be the Synth.
  const key = sound.getByRole("button", { name: "Play A3", exact: true });
  const box = (await key.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(synth.getByLabel("Synth notes")).toHaveText("A3");
  const at220 = await levelAt(page, 220);
  expect(at220).toBeGreaterThan(-35);
  expect(at220).toBeGreaterThan((await levelAt(page, 233.08)) + 8);
  await page.mouse.up();
  await expect(synth.getByLabel("Synth notes")).toHaveText("—");
});

test("Mute flushes multitap heads so sound does not restart", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, { name: "mute-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const sound = page.getByRole("article", { name: "mute-tone.wav", exact: true });
  await expect(sound).toBeVisible();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Delay");
  await page.locator(".delay-card").getByRole("slider", { name: "Taps", exact: true }).fill("4");
  await page.getByRole("button", { name: "Fit View" }).click();
  const tap = page.getByRole("article", { name: "Delay 1", exact: true });
  // Wire via the connect menu.
  await sound.locator('[data-handleid="audio-out"]').click();
  await page.getByRole("menu", { name: "Connect", exact: true })
    .getByRole("menuitemcheckbox", { name: /Delay 1/ }).click();
  await page.keyboard.press("Escape");
  await tap.getByRole("slider", { name: "Spacing", exact: true }).fill("2");
  await tap.getByRole("slider", { name: "Feedback", exact: true }).fill("80");
  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.01);
  await page.waitForTimeout(1200); // heads store seconds of tone

  await page.getByRole("button", { name: "Emergency mute", exact: true }).click();
  await expect.poll(() => masterRms(page), { timeout: 3000 }).toBeLessThan(0.005);
  // Stored head audio used to emerge after the wet mute lifted.
  await page.waitForTimeout(2500);
  expect(await masterRms(page)).toBeLessThan(0.005);
});
