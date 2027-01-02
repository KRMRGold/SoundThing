import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test.setTimeout(60_000);

// Every visible card pair must be disjoint after Arrange, whatever
// the zoom fitView landed on (overlap is scale-invariant).
async function expectNoOverlaps(page: import("@playwright/test").Page) {
  const boxes = await page.getByRole("article").evaluateAll((els) =>
    els.map((el) => { const r = el.getBoundingClientRect();
      return { name: el.getAttribute("aria-label"), x: r.x, y: r.y, width: r.width, height: r.height }; })
      .filter((box) => box.width > 0 && box.height > 0));
  expect(boxes.length).toBeGreaterThan(3);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    const overlap = a.x < b.x + b.width - 1 && a.x + a.width - 1 > b.x
      && a.y < b.y + b.height - 1 && a.y + a.height - 1 > b.y;
    expect(overlap, `${a.name} overlaps ${b.name}`).toBe(false);
  }
}


test("Arrange: sound groups grid left, modulators right, effects below modulators", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await expect(page.getByText(/modulators right · effects below modulators/)).toBeVisible();
  await page.waitForTimeout(1200);
  await expectNoOverlaps(page);
  const box = async (name: string) =>
    (await page.getByRole("article", { name }).boundingBox())!;
  const bass = await box("Demo bass.wav");
  const hats = await box("Demo hats.wav");
  const arp = await box("Demo arp.wav");
  const pattern = await box("Chain 1");
  const lfo = await box("LFO 1");
  const filter = await box("Filter 1");
  // Delay/Granulator live inside the Dream Pluck device, so the
  // visible effect grid is Filter/Tape/Slicer/Chorus.
  const tape = await box("Tape 1");
  await page.screenshot({ path: "../../your_files/soundthing-arrange-grid-actual.png" });
  const soundRight = Math.max(bass.x + bass.width, hats.x + hats.width,
    arp.x + arp.width, pattern.x + pattern.width);
  // Right column sits right of every sound card.
  expect(lfo.x).toBeGreaterThan(soundRight - 2);
  expect(filter.x).toBeGreaterThan(soundRight - 2);
  // Effect grid sits below the modulator grid; 4 visible effects
  // = 2x2 (Filter/Tape, then Slicer/Chorus).
  expect(filter.y).toBeGreaterThan(lfo.y + lfo.height - 2);
  expect(Math.abs(tape.y - filter.y)).toBeLessThan(2);
  expect(tape.x).toBeGreaterThan(filter.x + filter.width - 2);
  expect(Math.abs(filter.x - lfo.x)).toBeLessThan(2);
  await page.screenshot({ path: "../../your_files/soundthing-arrange-grid-actual.png" });
});

test("Arrange: a 4-card color group becomes a 2x2 grid", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  for (const [name, freq] of [["g1.wav", 440], ["g2.wav", 330], ["g3.wav", 262], ["g4.wav", 196]] as const) {
    await dropAudio(page, { name, mimeType: "audio/wav",
      buffer: makeToneWav({ segments: [{ freq, seconds: 1 }] }) });
    await expect(page.getByRole("article", { name })).toBeVisible();
  }
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await page.waitForTimeout(1200);
  const boxes = await Promise.all(["g1.wav", "g2.wav", "g3.wav", "g4.wav"].map(async (name) =>
    (await page.getByRole("article", { name }).boundingBox())!));
  // Two columns: g1/g3 share a left edge, g2/g4 sit right of them.
  expect(Math.abs(boxes[0].x - boxes[2].x)).toBeLessThan(2);
  expect(Math.abs(boxes[1].x - boxes[3].x)).toBeLessThan(2);
  expect(boxes[1].x).toBeGreaterThan(boxes[0].x + boxes[0].width - 2);
  // Two rows: g1/g2 share a top edge, g3/g4 sit below them.
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
  expect(Math.abs(boxes[2].y - boxes[3].y)).toBeLessThan(2);
  expect(boxes[2].y).toBeGreaterThan(boxes[0].y + boxes[0].height - 2);
  await page.screenshot({ path: "../../your_files/soundthing-arrange-grid-2x2.png" });
});

test("Arrange: modulators and effects follow the count-sized grid rule", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  for (let i = 0; i < 4; i++) {
    await page.getByRole("button", { name: "Modulator", exact: true }).click();
    await expect(page.getByRole("article", { name: `LFO ${i + 1}` })).toBeVisible();
  }
  for (const [kind, name] of [["Filter", "Filter 1"], ["Delay", "Delay 1"], ["Reverb", "Reverb 1"], ["Filter", "Filter 2"], ["Gate", "Gate 1"], ["Drive", "Drive 1"]] as const) {
    await page.getByLabel("Add effects or modulation").selectOption(kind);
    await expect(page.getByRole("article", { name })).toBeVisible();
  }
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await page.waitForTimeout(700);
  await expectNoOverlaps(page);
  const box = async (name: string) =>
    (await page.getByRole("article", { name }).boundingBox())!;
  const lfos = await Promise.all([1, 2, 3, 4].map(i => box(`LFO ${i}`)));
  // 4 modulators = 2x2 grid.
  expect(Math.abs(lfos[0].x - lfos[2].x)).toBeLessThan(2);
  expect(Math.abs(lfos[1].x - lfos[3].x)).toBeLessThan(2);
  expect(lfos[1].x).toBeGreaterThan(lfos[0].x + lfos[0].width - 2);
  expect(Math.abs(lfos[0].y - lfos[1].y)).toBeLessThan(2);
  expect(lfos[2].y).toBeGreaterThan(lfos[0].y + lfos[0].height - 2);
  const effects = await Promise.all(
    ["Filter 1", "Delay 1", "Reverb 1", "Filter 2", "Gate 1", "Drive 1"].map(box));
  // 6 effects = 3x2 grid, below the modulator grid.
  expect(effects[0].y).toBeGreaterThan(lfos[2].y + lfos[2].height - 2);
  expect(Math.abs(effects[0].y - effects[1].y)).toBeLessThan(2);
  expect(Math.abs(effects[0].y - effects[2].y)).toBeLessThan(2);
  expect(effects[1].x).toBeGreaterThan(effects[0].x + effects[0].width - 2);
  expect(effects[2].x).toBeGreaterThan(effects[1].x + effects[1].width - 2);
  expect(Math.abs(effects[3].x - effects[0].x)).toBeLessThan(2);
  expect(effects[3].y).toBeGreaterThan(effects[0].y + effects[0].height - 2);
  await page.screenshot({ path: "../../your_files/soundthing-arrange-mod-effect-grid.png" });
});
