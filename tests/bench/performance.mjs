import { chromium } from "playwright";
import { createServer } from "vite";

// Many-card performance fixture: 100 sample cards spread over a large canvas,
// opened from a project file, then measured at a working zoom (not fit-all,
// which would legitimately show every card). Reports rendered DOM, frame
// pacing during a pan, decoded-audio bytes and JS heap where available.
// Usage: node tests/bench/performance.mjs [screenshot.png]
const viewport = { width: 1440, height: 1000 };
const count = 100;
const server = await createServer({
  define: { "import.meta.env.VITE_TEST_HOOKS": JSON.stringify("1") },
  server: { host: "127.0.0.1", port: 0, hmr: false },
});

async function makeProject(page, distinct) {
  const encoded = await page.evaluate(async ({ count, distinct }) => {
    const { encodeWave } = await import("/src/audio/sampleEditing.ts");
    const { createProjectFile } = await import("/src/storage/projectFile.ts");
    const duration = 3;
    const rate = 24_000;
    const sources = Array.from({ length: distinct ? count : 1 }, (_, index) => {
      const channels = [110 + index, 173 + index].map((frequency) =>
        Float32Array.from({ length: duration * rate }, (_, frame) => 0.5 * Math.sin(2 * Math.PI * frequency * frame / rate)));
      const blob = encodeWave(channels, rate);
      return { id: `source-${index}`, name: `Tone ${index + 1}.wav`, mimeType: blob.type, size: blob.size, blob, duration, waveform: [0.5] };
    });
    const cards = Array.from({ length: count }, (_, index) => {
      const source = sources[distinct ? index : 0];
      return {
        id: `card-${index}`, sourceId: source.id, sourceName: `Tone ${index + 1}`,
        waveform: source.waveform, duration, playbackRate: 1, volumeDb: -39, loop: true,
        sampleStart: 0, sampleEnd: duration, loopStart: 0, loopEnd: duration,
        // 10x10 grid at card scale: most cards are off-screen at zoom 1.
        position: { x: (index % 10) * 600, y: Math.floor(index / 10) * 520 },
      };
    });
    const archive = await createProjectFile(cards, sources);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(archive);
    });
  }, { count, distinct });
  return Buffer.from(encoded, "base64");
}

async function snapshot(page) {
  return page.evaluate(async () => {
    const { getDecodedAudio } = await import("/src/audio/engine.ts");
    const sources = window.__soundthingTest.inspectEngine().sources;
    const decodedBytes = sources.reduce((bytes, id) => {
      const buffer = getDecodedAudio(id);
      return bytes + (buffer ? buffer.length * buffer.numberOfChannels * 4 : 0);
    }, 0);
    return {
      zoom: new DOMMatrix(getComputedStyle(document.querySelector(".react-flow__viewport")).transform).a,
      elementsPerCard: document.querySelector(".sound-thing")?.querySelectorAll("*").length,
      closedDetailElements: document.querySelector(".sound-thing")?.querySelectorAll("details:not([open]) > :not(summary), details:not([open]) > :not(summary) *").length,
      renderedNodes: document.querySelectorAll(".react-flow__node").length,
      renderedCards: document.querySelectorAll(".sound-thing").length,
      minimapNodes: document.querySelectorAll(".react-flow__minimap-node").length,
      domElements: document.querySelectorAll("*").length,
      canvases: document.querySelectorAll("canvas").length,
      decodedSources: sources.length,
      decodedMiB: Number((decodedBytes / 2 ** 20).toFixed(2)),
      heapMiB: performance.memory ? Number((performance.memory.usedJSHeapSize / 2 ** 20).toFixed(1)) : null,
    };
  });
}

let browser;
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: ["--autoplay-policy=no-user-gesture-required", "--disable-blink-features=FileSystemAccessLocal"],
  });
  const scenarios = [];
  for (const distinct of [false, true]) {
    const context = await browser.newContext({ viewport });
    try {
      const page = await context.newPage();
      await page.goto(url);
      const buffer = await makeProject(page, distinct);
      const picker = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("button", { name: "Open project", exact: true }).click();
      const importStart = performance.now();
      await (await picker).setFiles({ name: "performance.soundthing", mimeType: "application/zip", buffer });
      await page.waitForFunction(() =>
        window.__soundthingTest && !!document.querySelector('.react-flow__node[data-id^="card-"]'), null, { timeout: 60_000 });
      await page.waitForTimeout(750);
      const openMs = Math.round(performance.now() - importStart);
      // Zoom to a working level so only a few cards are on screen.
      for (let i = 0; i < 6; i += 1) {
        await page.getByRole("button", { name: "Zoom In", exact: true }).click();
        await page.waitForTimeout(300); // Finish each zoom transition before the next.
      }
      await page.waitForTimeout(500);
      const atZoom = await snapshot(page);
      if (!distinct && process.argv[2]) await page.screenshot({ path: process.argv[2] });
      // Pan across the canvas and collect frame intervals + long tasks.
      await page.evaluate(() => {
        window.__perf = { intervals: [], longTasks: 0, longTaskMs: 0 };
        let previous;
        const track = (time) => {
          if (previous !== undefined) window.__perf.intervals.push(time - previous);
          previous = time;
          window.__perf.frame = requestAnimationFrame(track);
        };
        window.__perf.frame = requestAnimationFrame(track);
        try {
          window.__perf.observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              window.__perf.longTasks += 1;
              window.__perf.longTaskMs += entry.duration;
            }
          });
          window.__perf.observer.observe({ entryTypes: ["longtask"] });
        } catch { /* longtask unsupported */ }
      });
      await page.mouse.move(720, 500);
      await page.mouse.down({ button: "middle" });
      for (let frame = 1; frame <= 40; frame += 1) {
        await page.mouse.move(720 - frame * 18, 500 - frame * 7);
        await page.evaluate(() => new Promise(requestAnimationFrame));
      }
      await page.mouse.up({ button: "middle" });
      const pan = await page.evaluate(() => {
        cancelAnimationFrame(window.__perf.frame);
        window.__perf.observer?.disconnect();
        const intervals = [...window.__perf.intervals].sort((a, b) => a - b);
        return {
          frames: intervals.length,
          p95FrameMs: intervals.length ? Number(intervals[Math.ceil(intervals.length * 0.95) - 1].toFixed(2)) : null,
          slowFramesPct: intervals.length
            ? Number((100 * intervals.filter((time) => time > 16.8).length / intervals.length).toFixed(1)) : null,
          longTasks: window.__perf.longTasks,
          longTaskMs: Math.round(window.__perf.longTaskMs),
        };
      });
      const afterPan = await snapshot(page);
      const restored = performance.now();
      await page.reload();
      await page.waitForFunction(() =>
        window.__soundthingTest && !!document.querySelector('.react-flow__node[data-id^="card-"]'), null, { timeout: 60_000 });
      await page.waitForTimeout(750);
      const restoreMs = Math.round(performance.now() - restored);
      scenarios.push({ cards: count, sources: distinct ? count : 1, openMs, restoreMs, atZoom, pan, afterPan });
      console.error(`Measured ${count} cards, ${distinct ? count : 1} source(s).`);
    } finally {
      await context.close();
    }
  }
  console.log(JSON.stringify({ chromium: browser.version(), viewport, scenarios }, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
