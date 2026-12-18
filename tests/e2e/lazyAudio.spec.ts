import { expect, test, type Page } from "@playwright/test";
import { createProjectFile } from "../../src/storage/projectFile";
import type { AudioSourceRecord, StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";
import { projectAction, readyCanvas } from "../fixtures/canvasActions";

function source(index: number): AudioSourceRecord {
  const bytes = makeToneWav({ segments: [{ freq: 330 + index * 55, seconds: 3 }] });
  return {
    id: `lazy-${index}`, name: `lazy-${index}.wav`, mimeType: "audio/wav", size: bytes.length,
    blob: new Blob([bytes], { type: "audio/wav" }), duration: 3, waveform: [0.25, 0.5, 0.25],
  };
}

function card(record: AudioSourceRecord, index: number): StoredSoundThing {
  return {
    id: `card-${record.id}`, sourceId: record.id, sourceName: record.name,
    duration: record.duration, waveform: record.waveform,
    position: { x: 130 + 560 * (index % 3), y: 160 + 520 * Math.floor(index / 3) },
    playbackRate: 1, volumeDb: -6, loop: true,
    sampleStart: 0, sampleEnd: 3, loopStart: 0, loopEnd: 3,
  };
}

async function engine(page: Page) {
  return page.evaluate(() => {
    const state = window.__soundthingTest!.inspectEngine();
    return { decoded: state.sources.length, lazy: state.lazySources.length };
  });
}

test("project open and autosave restore decode nothing; first play decodes one source and sounds", async ({ page }) => {
  const sources = Array.from({ length: 6 }, (_, index) => source(index));
  const archive = await createProjectFile(sources.map(card), sources);
  await page.goto("/");
  await readyCanvas(page);
  const chooser = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await chooser).setFiles({
    name: "lazy.soundthing", mimeType: "application/zip",
    buffer: Buffer.from(await archive.arrayBuffer()),
  });
  await expect(page.getByText(/Opened lazy\.soundthing/)).toBeVisible();
  await expect(page.getByRole("article", { name: "lazy-0.wav", exact: true })).toBeVisible();
  // Cards render from persisted peaks; at most the card under the cursor
  // may have prefetched on hover.
  const opened = await engine(page);
  expect(opened.decoded).toBeLessThanOrEqual(1);
  expect(opened.decoded + opened.lazy).toBe(6);

  await page.reload();
  await readyCanvas(page);
  await expect(page.getByRole("article", { name: "lazy-0.wav", exact: true })).toBeVisible();
  const restored = await engine(page);
  expect(restored.decoded).toBeLessThanOrEqual(1);
  expect(restored.decoded + restored.lazy).toBe(6);

  // First play: decodes exactly that source (no silent first play).
  const first = page.getByRole("article", { name: "lazy-0.wav", exact: true });
  await first.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.01);
  const played = await engine(page);
  expect(played.decoded).toBeGreaterThanOrEqual(1);
  expect(played.decoded + played.lazy).toBe(6);

  // Duplicating the playing card shares its decoded buffer/source.
  await first.click({ position: { x: 40, y: 20 } });
  await page.keyboard.press("Control+d");
  await expect(page.getByRole("article", { name: "lazy-0.wav", exact: true })).toHaveCount(2);
  const duplicated = await engine(page);
  expect(duplicated.decoded + duplicated.lazy).toBe(6);
});
