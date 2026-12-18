import { expect, test, type Page } from "@playwright/test";
import { createProjectFile } from "../../src/storage/projectFile";
import type { AudioSourceRecord, StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, projectAction, readyCanvas, showSettings } from "../fixtures/canvasActions";

function source(id: string, name: string, frequency: number | null): AudioSourceRecord {
  const bytes = frequency === null
    ? new TextEncoder().encode("This is not audio.")
    : makeToneWav({ segments: [{ freq: frequency, seconds: 3 }] });
  return {
    id, name, mimeType: "audio/wav", size: bytes.length,
    blob: new Blob([bytes], { type: "audio/wav" }), duration: 3, waveform: [0.25],
  };
}

function card(source: AudioSourceRecord, index = 0): StoredSoundThing {
  return {
    id: `card-${source.id}`, sourceId: source.id, sourceName: source.name,
    duration: source.duration, waveform: source.waveform, position: { x: 130 + 560 * index, y: 160 },
    playbackRate: 1, volumeDb: -6, loop: false,
    sampleStart: 0, sampleEnd: 3, loopStart: 0, loopEnd: 3,
  };
}

async function project(name: string, sources: AudioSourceRecord[]) {
  const archive = await createProjectFile(sources.map(card), sources);
  return { name, mimeType: "application/zip", buffer: Buffer.from(await archive.arrayBuffer()) };
}

async function openProject(page: Page, archive: Awaited<ReturnType<typeof project>>) {
  const chooser = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await chooser).setFiles(archive);
}

async function importAudio(page: Page, audio: AudioSourceRecord) {
  await dropAudio(page, {
    name: audio.name, mimeType: audio.mimeType, buffer: Buffer.from(await audio.blob.arrayBuffer()),
  });
  // Article role, not card text: every card's Record-from select also
  // lists this name as an option once a second card exists (0.140).
  await expect(page.getByRole("article", { name: audio.name, exact: true })).toBeVisible();
  await readyCanvas(page);
}

async function inventory(page: Page) {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("soundthing-workspace");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction(["audio-sources", "workspaces"]);
      function all<T>(name: string) {
        return new Promise<T[]>((resolve, reject) => {
          const request = transaction.objectStore(name).getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      }
      const [sources, workspaces] = await Promise.all([
        all<{ id: string; contentHash?: string; blob: Blob }>("audio-sources"),
        all<{ id: string; soundThings: StoredSoundThing[]; hasUnsavedChanges?: boolean }>("workspaces"),
      ]);
      return {
        sources: sources.map(({ id, contentHash, blob }) => ({ id, contentHash, fileBacked: blob instanceof File })),
        current: workspaces.find((record) => record.id === "current"),
        previous: workspaces.find((record) => record.id === "previous"),
      };
    } finally {
      database.close();
    }
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
});

test("opening the same multi-source archive five times stores one blob per distinct payload", async ({ page }) => {
  const archive = await project("shared.soundthing", [
    source("first", "first.wav", 440),
    source("copy", "second-name.wav", 440),
    source("unique", "different.wav", 660),
  ]);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await openProject(page, archive);
    await expect(page.getByText(/Opened shared\.soundthing: 3 sound thing\(s\) and 2 audio source\(s\)/)).toBeVisible();
    const state = await inventory(page);
    expect(state.sources).toHaveLength(2);
    const ids = state.current!.soundThings.map((thing) => thing.sourceId);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[0]).not.toBe(ids[2]);
    expect(state.current!.soundThings[1].sourceName).toBe("second-name.wav");
    if (attempt > 0) expect(state.previous!.soundThings.map((thing) => thing.sourceId)).toEqual(ids);
  }
});

test("an unsaved canvas can be kept or recovered exactly after opening a project and reloading", async ({ page }) => {
  await importAudio(page, source("original", "original.wav", 440));
  const item = page.locator(".sound-thing");
  await item.getByRole("slider", { name: "BPM" }).press("End");
  await item.getByRole("slider", { name: "Level" }).press("Home");
  await item.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  const position = await page.locator(".react-flow__node").evaluate((node) => node.style.transform);
  await item.getByRole("button", { name: "Play", exact: true }).click();
  await expect(item.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  const archive = await project("replacement.soundthing", [source("replacement", "replacement.wav", 660)]);

  page.once("dialog", (dialog) => dialog.dismiss());
  await openProject(page, archive);
  await expect(page.getByText("Kept the current workspace.", { exact: true })).toBeVisible();
  await expect(item.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  expect((await inventory(page)).previous).toBeUndefined();

  page.once("dialog", (dialog) => dialog.accept());
  await openProject(page, archive);
  await expect(page.getByText(/Opened replacement\.soundthing/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length)).toBe(0);
  const savedDraft = (await inventory(page)).previous;
  expect(savedDraft!.hasUnsavedChanges).toBe(true);
  await page.reload();
  await showSettings(page);
  const restore = page.getByRole("button", { name: "Restore previous workspace" });
  await expect(restore).toBeEnabled();
  await expect(page.locator(".canvas-hint")).toHaveCount(0);
  await expect(page.getByText(/Restored \d+ sound thing/)).toHaveCount(0);
  await projectAction(page, "Restore previous workspace");
  await expect(page.getByText("Restored the previous workspace.", { exact: true })).toBeVisible();
  await expect(item.getByText("original.wav", { exact: true })).toBeVisible();
  await expect(item.getByRole("slider", { name: "BPM" })).toHaveValue("240");
  await expect(item.getByRole("slider", { name: "Level" })).toHaveValue("-30");
  await expect(item.getByRole("combobox", { name: "Mode" })).toHaveValue("loop");
  await expect.poll(() => page.locator(".react-flow__node").evaluate((node) => node.style.transform)).toBe(position);
  const recovered = (await inventory(page)).current;
  expect(recovered!.soundThings).toEqual(savedDraft!.soundThings);
  expect(recovered!.hasUnsavedChanges).toBe(true);
  await page.reload();
  await expect(item.getByText("original.wav", { exact: true })).toBeVisible();
  page.once("dialog", (dialog) => dialog.dismiss());
  await projectAction(page, "Restore previous workspace");
  await expect(page.getByText("Kept the current workspace.", { exact: true })).toBeVisible();
});

test("invalid audio and an aborted database write leave the project and its recovery slot intact", async ({ page }) => {
  const initial = await project("initial.soundthing", [source("existing", "existing.wav", 440)]);
  await openProject(page, initial);
  await expect(page.getByText(/Opened initial\.soundthing/)).toBeVisible();
  const before = await inventory(page);

  await openProject(page, await project("invalid.soundthing", [
    source("valid", "valid.wav", 330), source("invalid", "unreadable.wav", null),
  ]));
  await expect(page.getByText('Audio in "unreadable.wav" could not be decoded.', { exact: true })).toBeVisible();
  expect(await inventory(page)).toEqual(before);

  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: { id: string }, key?: IDBValidKey) {
      if (this.name === "workspaces" && value.id === "current") {
        IDBObjectStore.prototype.put = original;
        throw new DOMException("Simulated browser storage limit", "QuotaExceededError");
      }
      return original.call(this, value, key);
    };
  });
  await openProject(page, await project("retry.soundthing", [source("different", "different.wav", 550)]));
  await expect(page.getByText("Simulated browser storage limit", { exact: true })).toBeVisible();
  expect(await inventory(page)).toEqual(before);
  await page.reload();
  await expect(page.locator(".sound-thing").getByText("existing.wav", { exact: true })).toBeVisible();
  expect(await inventory(page)).toEqual(before);
});

test("first load upgrades legacy files in place and new matching imports reuse the old ID", async ({ page }) => {
  const legacy = source("legacy-id", "legacy.wav", 440);
  const bytes = Buffer.from(await legacy.blob.arrayBuffer()).toString("base64");
  await page.evaluate(async ({ bytes, legacyCard }) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("soundthing-workspace");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction(["audio-sources", "workspaces"], "readwrite");
      const completed = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
      });
      const data = Uint8Array.from(atob(bytes), (character) => character.charCodeAt(0));
      transaction.objectStore("audio-sources").put({
        id: legacyCard.sourceId, name: legacyCard.sourceName, size: data.length, mimeType: "audio/wav",
        duration: legacyCard.duration, waveform: legacyCard.waveform,
        blob: new File([data], legacyCard.sourceName, { type: "audio/wav" }),
      });
      transaction.objectStore("workspaces").put({ id: "current", soundThings: [legacyCard] });
      await completed;
    } finally {
      database.close();
    }
  }, { bytes, legacyCard: card(legacy) });
  await page.reload();
  await readyCanvas(page);
  expect((await inventory(page)).sources).toEqual([
    { id: "legacy-id", contentHash: expect.stringMatching(/^[a-f0-9]{64}$/), fileBacked: false },
  ]);
  await importAudio(page, source("matching", "renamed.wav", 440));
  const things = page.locator(".sound-thing");
  await expect(things).toHaveCount(2);
  await things.last().getByRole("slider", { name: "BPM" }).press("End");
  await expect(things.first().getByRole("slider", { name: "BPM" })).toHaveValue("120");
  expect((await inventory(page)).sources).toHaveLength(1);
  const downloaded = page.waitForEvent("download");
  await projectAction(page, "Save");
  await downloaded;
  const stored = (await inventory(page)).current!.soundThings;
  expect(stored.map((thing) => thing.sourceId)).toEqual(["legacy-id", "legacy-id"]);
  expect(stored.map((thing) => thing.sourceName)).toEqual(["legacy.wav", "renamed.wav"]);
  expect(stored.map((thing) => thing.playbackRate)).toEqual([1, 2]);
});

test("concurrent imports in two tabs create one source record", async ({ page, context }) => {
  const another = await context.newPage();
  await another.goto(page.url());
  await Promise.all([
    importAudio(page, source("one", "one.wav", 440)),
    importAudio(another, source("two", "two.wav", 440)),
  ]);
  expect((await inventory(page)).sources).toHaveLength(1);
});

for (const granted of [true, false]) {
  test(`the storage protection control shows when the browser ${granted ? "grants" : "denies"} the request`, async ({ page }) => {
    await page.addInitScript((result) => {
      Object.defineProperty(navigator.storage, "persisted", { value: async () => false });
      Object.defineProperty(navigator.storage, "persist", { value: async () => result });
    }, granted);
    await page.reload();
    // Not in the footer; it lives in Settings beside Save/Save As.
    await expect(page.locator(".statusbar").getByRole("button", { name: "Protect local storage" })).toHaveCount(0);
    await showSettings(page);
    await page.getByRole("button", { name: "Protect local storage" }).click();
    await expect(page.locator(".storage-status").getByRole("status")).toContainText(granted ? "Local storage protected from auto-clear" : "Browser declined storage protection");
    // Footer warns only when storage is at risk (denied), not when granted.
    await expect(page.locator(".statusbar .storage-warning")).toHaveCount(granted ? 0 : 1);
  });
}

test("a long stereo file can be declined before SoundThing stores it", async ({ page }) => {
  // Low-rate 8-bit PCM keeps the fixture and file upload small. Its duration still triggers the guard.
  const sampleRate = 8000;
  const channels = 2;
  const samples = sampleRate * channels * 600;
  const wav = Buffer.alloc(44 + samples, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(channels, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * channels, 28);
  wav.writeUInt16LE(channels, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples, 40);

  const response = page.waitForEvent("dialog").then(async (dialog) => {
    const message = dialog.message();
    await dialog.dismiss();
    return message;
  });
  await dropAudio(page, { name: "long.wav", mimeType: "audio/wav", buffer: wav });
  expect(await response).toMatch(/long\.wav.*MB of decoded audio memory/);
  await expect(page.getByText("Skipped long.wav.", { exact: true })).toBeVisible();
  expect((await inventory(page)).sources).toHaveLength(0);
});

async function removeCard(page: Page, name: string) {
  // By article role: other cards' Record-from selects list this name as
  // an option too (0.140), so text matching finds every node.
  const card = page.getByRole("article", { name, exact: true });
  const node = page.locator(".react-flow__node", { has: card });
  await card.getByText(name, { exact: true }).click();
  await expect(node).toHaveClass(/\bselected\b/);
  await page.keyboard.press("Backspace");
  await expect(node).toHaveCount(0);
}

async function save(page: Page) {
  const download = page.waitForEvent("download");
  await projectAction(page, "Save");
  await download;
}

async function clean(page: Page) {
  const settings = page.getByRole("button", { name: "Settings", exact: true });
  if (await settings.getAttribute("aria-expanded") !== "true") await settings.click();
  await page.getByRole("button", { name: "Clean unused audio", exact: true }).click();
}

test("cleanup keeps shared and recovery audio and removes only a confirmed unused source", async ({ page }) => {
  await openProject(page, await project("previous.soundthing", [
    source("previous", "recovery-only.wav", 330), source("early-shared", "earlier-shared.wav", 440),
  ]));
  await expect(page.getByText(/Opened previous\.soundthing/)).toBeVisible();
  const recoveryIds = (await inventory(page)).current!.soundThings.map((thing) => thing.sourceId).sort();

  await openProject(page, await project("current.soundthing", [
    source("keep", "keep.wav", 440), source("drop-copy", "drop-copy.wav", 440), source("unused", "unused.wav", 660),
  ]));
  await expect(page.getByText(/Opened current\.soundthing/)).toBeVisible();
  await page.getByRole("button", { name: /fit view/i }).click();
  expect((await inventory(page)).sources).toHaveLength(3);
  await removeCard(page, "drop-copy.wav");
  await removeCard(page, "unused.wav");

  await clean(page);
  await expect(page.getByText(/There is no unused audio to remove/)).toBeVisible();
  expect((await inventory(page)).sources).toHaveLength(3);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("article", { name: "unused.wav", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(page.getByRole("article", { name: "unused.wav", exact: true })).toHaveCount(0);
  await save(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  page.once("dialog", (dialog) => dialog.dismiss());
  await clean(page);
  await expect(page.getByText(/Kept the unused audio/)).toBeVisible();
  expect((await inventory(page)).sources).toHaveLength(3);

  let downloaded = false;
  page.on("download", () => { downloaded = true; });
  page.once("dialog", async (dialog) => {
    await dialog.accept();
  });
  await clean(page);
  await expect(page.getByText(/Removed 1 unused audio source/)).toBeVisible();
  const after = await inventory(page);
  expect(downloaded).toBe(false);
  await expect(page.locator("[data-unused-audio]")).toHaveText("0 B");
  expect(after.sources.map((record) => record.id).sort()).toEqual(recoveryIds);
  expect(after.current!.soundThings.map((thing) => thing.sourceName)).toEqual(["keep.wav"]);
  expect(after.previous!.soundThings.map((thing) => thing.sourceId).sort()).toEqual(recoveryIds);

  await projectAction(page, "Restore previous workspace");
  await expect(page.getByText("Restored the previous workspace.", { exact: true })).toBeVisible();
  const recovered = page.getByRole("article", { name: "recovery-only.wav", exact: true });
  await recovered.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect(recovered.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
});

test("two simultaneous cleanup requests preserve the other tab’s sources", async ({ page, context }) => {
  await importAudio(page, source("main", "main.wav", 440));
  const other = await context.newPage();
  await other.goto(page.url());
  await importAudio(other, source("other", "other.wav", 660));
  expect((await inventory(page)).sources).toHaveLength(2);

  await Promise.all([clean(page), clean(other)]);
  for (const tab of [page, other]) {
    await expect(tab.getByText(/Close the other SoundThing tabs to clean unused audio/)).toBeVisible();
  }
  expect((await inventory(page)).sources).toHaveLength(2);
  // Autosave makes the other tab's canvas the shared current workspace, so
  // its source stays protected until that card is deleted there.
  // Settings overlays the canvas since 0.129 and covers the card; close it first.
  await other.getByRole("button", { name: "Close settings", exact: true }).click();
  await other.getByRole("article", { name: "other.wav", exact: true })
    .getByRole("button", { name: "Delete card" }).click();
  await expect(other.locator(".sound-thing")).toHaveCount(1);
  await expect.poll(async () => (await inventory(page)).current!.soundThings
    .map((thing) => thing.sourceName)).toEqual(["main.wav"]);
  await other.close();
  await expect.poll(async () => page.evaluate(async () => {
    const snapshot = await navigator.locks.query();
    return snapshot.held?.filter((lock) => lock.name === "soundthing-workspace").length;
  })).toBe(1);
  page.once("dialog", (dialog) => dialog.accept());
  await clean(page);
  await expect(page.getByText(/Removed 1 unused audio source/)).toBeVisible();
  expect((await inventory(page)).sources).toHaveLength(1);
});

test("cleanup keeps its source inventory while a sound plays or is paused", async ({ page }) => {
  await openProject(page, await project("play.soundthing", [
    source("playing", "playing.wav", 440), source("unused", "unused.wav", 660),
  ]));
  await expect(page.getByText(/Opened play\.soundthing/)).toBeVisible();
  await removeCard(page, "unused.wav");
  const card = page.locator(".sound-thing");
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();

  await clean(page);
  await expect(page.getByText(/Stop playback, including paused sounds/)).toBeVisible();
  expect((await inventory(page)).sources).toHaveLength(2);
  await card.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(card.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
  await clean(page);
  await expect(page.getByText(/Stop playback, including paused sounds/)).toBeVisible();
  expect((await inventory(page)).sources).toHaveLength(2);

  await card.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await removeCard(page, "playing.wav");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length)).toBe(0);
  await save(page);
  await page.reload();
  await expect(page.locator(".sound-thing")).toHaveCount(0);
  page.once("dialog", (dialog) => dialog.accept());
  await clean(page);
  await expect(page.getByText(/Removed 2 unused audio sources/)).toBeVisible();
  expect((await inventory(page)).sources).toHaveLength(0);
});

test("an interrupted cleanup rolls back earlier deletions and can be retried", async ({ page }) => {
  await openProject(page, await project("cleanup.soundthing", [
    source("keep", "keep.wav", 440), source("first", "first.wav", 660), source("second", "second.wav", 880),
  ]));
  await expect(page.getByText(/Opened cleanup\.soundthing/)).toBeVisible();
  await removeCard(page, "first.wav");
  await removeCard(page, "second.wav");
  await save(page);
  await page.reload();
  await expect(page.locator(".sound-thing")).toHaveCount(1);
  const before = (await inventory(page)).sources;
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.delete;
    let deletions = 0;
    IDBObjectStore.prototype.delete = function (key: IDBValidKey | IDBKeyRange) {
      if (this.name === "audio-sources" && ++deletions === 2) {
        IDBObjectStore.prototype.delete = original;
        throw new DOMException("Simulated interruption", "AbortError");
      }
      return original.call(this, key);
    };
  });
  page.once("dialog", (dialog) => dialog.accept());
  await clean(page);
  await expect(page.getByText(/Audio cleanup could not finish/)).toBeVisible();
  expect((await inventory(page)).sources).toEqual(before);

  page.once("dialog", (dialog) => dialog.accept());
  await clean(page);
  await expect(page.getByText(/Removed 2 unused audio sources/)).toBeVisible();
  expect((await inventory(page)).sources).toHaveLength(1);
});

test("a browser without workspace locks can save without collecting audio", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "locks", { value: undefined }));
  await page.reload();
  await importAudio(page, source("unused", "unused.wav", 440));
  await removeCard(page, "unused.wav");
  await clean(page);
  await expect(page.getByText(/Audio cleanup is unavailable in this browser/)).toBeVisible();
  expect((await inventory(page)).sources).toHaveLength(1);
});

test("autosave restores un-made drawing and staged tool after reload, then Make works", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await expect(blank).toBeVisible();
  const box = (await blank.getByRole("img", { name: "Draw waveform" }).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.05, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.15, { steps: 6 });
  await page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.5, { steps: 6 });
  await page.mouse.up();
  await expect(blank.getByRole("button", { name: "Make sample card →", exact: true })).toBeEnabled();
  // No explicit save: autosave alone must survive the reload.
  await page.waitForTimeout(1200);
  await page.reload();
  await readyCanvas(page);
  const restored = page.getByRole("article", { name: "Blank sound", exact: true });
  await expect(restored).toBeVisible();
  await expect(restored.getByRole("button", { name: "Make sample card →", exact: true })).toBeEnabled();
  await page.screenshot({ path: "../../your_files/soundthing-autosave-restored-drawing.png" });
  await restored.getByRole("button", { name: "Make sample card →", exact: true }).click();
  await expect(page.getByRole("article", { name: "Drawn waveform.wav" })).toBeVisible();
});

test("New confirms, clears to a blank project, and keeps the old canvas recoverable", async ({ page }) => {
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  await expect(page.getByRole("article", { name: "Blank sound", exact: true })).toBeVisible();
  await page.waitForTimeout(1200); // autosaved, still unsaved to a project file
  // Toolbar New, cancel: canvas kept.
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("group", { name: "Project", exact: true })
    .getByRole("button", { name: "New", exact: true }).click();
  await expect(page.getByRole("article", { name: "Blank sound", exact: true })).toBeVisible();
  // Settings New, confirm: blank project.
  page.once("dialog", (dialog) => dialog.accept());
  await projectAction(page, "New");
  await expect(page.getByRole("heading", { name: "Make a sound thing." })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
  // Blank survives reload (autosave replaced, not just the view).
  await page.reload();
  await readyCanvas(page);
  await expect(page.getByRole("heading", { name: "Make a sound thing." })).toBeVisible();
  // Old canvas is in the recovery slot.
  await projectAction(page, "Restore previous workspace");
  await expect(page.getByRole("article", { name: "Blank sound", exact: true })).toBeVisible();
});
