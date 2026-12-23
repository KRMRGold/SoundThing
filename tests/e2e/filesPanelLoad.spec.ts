import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 0.2 }] });

test("files panel sections do not overlap with many files, snapshots, canvas sounds and devices", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const devices = Array.from({ length: 30 }, (_, i) => ({
      id: `device-${i}`,
      name: `Saved device ${i + 1} with a fairly long name`,
      savedAt: Date.now() - i,
      soundThings: [{}],
    }));
    localStorage.setItem("soundthing-devices-v1", JSON.stringify(devices));
    Object.defineProperty(window, "showDirectoryPicker", {
      value: async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Samples"),
    });
    // Seed recent projects.
    const request = indexedDB.open("soundthing-recent-projects", 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("recent"))
        request.result.createObjectStore("recent", { keyPath: "key" });
    };
    request.onsuccess = () => {
      const tx = request.result.transaction("recent", "readwrite");
      const store = tx.objectStore("recent");
      for (let i = 0; i < 10; i++)
        store.put({ key: `project ${i}`, name: `Recent project ${i + 1} with a long name.soundthing`, at: Date.now() - i });
    };
  });
  await page.goto("/");
  await page.evaluate(async (bytes) => {
    const root = await navigator.storage.getDirectory();
    const samples = await root.getDirectoryHandle("Samples", { create: true });
    for (let i = 0; i < 60; i++) {
      const handle = await samples.getFileHandle(`sample-${String(i).padStart(2, "0")}-with-a-long-file-name.wav`, { create: true });
      const writer = await handle.createWritable();
      await writer.write(Uint8Array.from(bytes));
      await writer.close();
    }
  }, [...tone]);
  await page.getByRole("button", { name: "Files", exact: true }).click();
  const files = page.getByRole("complementary", { name: "Files", exact: true });
  await expect(files).toBeVisible();
  await files.getByRole("button", { name: "Choose folder…" }).click();
  await expect(files.getByRole("list", { name: "Folder contents" }).getByRole("button")).toHaveCount(120);
  // Many canvas sounds: add a dozen folder files as cards.
  for (let i = 0; i < 12; i++) {
    await files.getByRole("list", { name: "Folder contents" })
      .getByRole("button", { name: `sample-${String(i).padStart(2, "0")}-with-a-long-file-name.wav`, exact: true }).click();
  }
  await expect(files.getByRole("list", { name: "Sounds in canvas" }).getByRole("button")).toHaveCount(12);
  // Many snapshots via the real button.
  for (let i = 0; i < 25; i++) {
    await files.getByRole("button", { name: "Take snapshot" }).click();
  }
  await expect(files.getByRole("list", { name: "Snapshot timeline" }).getByRole("button")).toHaveCount(25);
  await expect(files.getByRole("list", { name: "Saved devices" }).getByRole("button")).toHaveCount(60);

  const report = await files.evaluate((panel) => {
    const overlaps: string[] = [];
    const describe = (el: Element) =>
      `${el.tagName.toLowerCase()}.${(el as HTMLElement).className} "${(el.textContent ?? "").trim().slice(0, 40)}"`;
    // Direct children stacked in scroll coordinates must not overlap.
    const children = [...panel.children].filter((el) => (el as HTMLElement).offsetParent !== null || el.getBoundingClientRect().height > 0);
    let previous: { el: Element; bottom: number } | undefined;
    for (const child of children) {
      const rect = child.getBoundingClientRect();
      if (!rect.height) continue;
      const top = rect.top + panel.scrollTop;
      if (previous && top < previous.bottom - 1)
        overlaps.push(`panel child ${describe(child)} top ${top} < previous ${describe(previous.el)} bottom ${previous.bottom}`);
      previous = { el: child, bottom: top + rect.height };
    }
    // Every list's items stacked without overlap; entries inside panel horizontally.
    const panelRect = panel.getBoundingClientRect();
    for (const list of panel.querySelectorAll("ul, ol")) {
      let prevBottom = -Infinity;
      for (const item of list.children) {
        const rect = item.getBoundingClientRect();
        if (!rect.height) continue;
        const top = rect.top + (list as HTMLElement).scrollTop;
        if (top < prevBottom - 1)
          overlaps.push(`list item ${describe(item)} overlaps previous in ${list.getAttribute("aria-label")}`);
        prevBottom = Math.max(prevBottom, top + rect.height);
        if (rect.right > panelRect.right + 1 || rect.left < panelRect.left - 1)
          overlaps.push(`list item ${describe(item)} sticks out horizontally (${rect.left}..${rect.right} vs panel ${panelRect.left}..${panelRect.right})`);
      }
    }
    return {
      overlaps,
      panelScrollHeight: panel.scrollHeight,
      panelClientHeight: panel.clientHeight,
      panelScrollWidth: panel.scrollWidth,
      panelClientWidth: panel.clientWidth,
      lists: [...panel.querySelectorAll("ul, ol")].map((list) => ({
        label: list.getAttribute("aria-label"),
        clientHeight: (list as HTMLElement).clientHeight,
        scrollHeight: (list as HTMLElement).scrollHeight,
      })),
    };
  });
  // Screenshot with the Snapshots section in view: the branch-indented
  // entries used to stick out past the panel's right edge.
  await files.evaluate((panel) => {
    const snapshots = panel.querySelector(".snapshots-section") as HTMLElement;
    panel.scrollTop = snapshots.offsetTop - 12;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: "../../your_files/soundthing-files-panel-loaded.png" });
  expect(report.overlaps).toEqual([]);
  expect(report.panelScrollWidth).toBeLessThanOrEqual(report.panelClientWidth + 1);
  // Each list scrolls inside its own cap instead of growing the panel.
  for (const list of report.lists) {
    if (list.label === "Folder contents") expect(list.clientHeight).toBeLessThanOrEqual(361);
    else expect(list.clientHeight).toBeLessThanOrEqual(181);
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
  }
});
