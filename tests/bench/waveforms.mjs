import { chromium } from "playwright";
import { createServer } from "vite";

const viewport = { width: 1440, height: 1000 };
const repeats = process.argv.includes("--quick") ? 1 : 3;
const server = await createServer({
  define: { "import.meta.env.VITE_TEST_HOOKS": JSON.stringify("1") },
  server: { host: "127.0.0.1", port: 0, hmr: false },
});

async function makeProject(page, count, distinct) {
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
        id: `waveform-${index}`, sourceId: source.id, sourceName: `Tone ${index + 1}`,
        waveform: source.waveform, duration, playbackRate: 1, volumeDb: -39, loop: true,
        sampleStart: 0, sampleEnd: duration, loopStart: 0, loopEnd: duration,
        position: { x: (index % 10) * 640, y: Math.floor(index / 10) * 850 },
      };
    });
    const { defaultLfo } = await import("/src/audio/modulation.ts");
    const { defaultDelay } = await import("/src/audio/routing.ts");
    const routing = count === 50 && distinct ? {
      filters: [],
      delays: [{ id: "echo", name: "Delay", position: { x: 1280, y: 4250 }, settings: { ...defaultDelay, feedback: 0 } }],
      routes: [...cards.map(({ id }) => ({ soundId: id, filterId: "echo" })), { soundId: "echo", filterId: "echo" }],
      masterSends: ["echo"],
      modulators: [{ id: "motion", name: "LFO", position: { x: 1920, y: 4250 }, settings: defaultLfo }],
      modulations: cards.map(({ id }) => ({ sourceId: "motion", targetId: id, parameter: "pan" })),
    } : undefined;
    const archive = await createProjectFile(cards, sources, 120, routing);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(archive);
    });
  }, { count, distinct });
  return Buffer.from(encoded, "base64");
}

async function waitForCanvas(page, count, distinct) {
  await page.waitForFunction(({ count, distinct }) =>
    document.querySelectorAll(".waveform-samples").length === count &&
    window.__soundthingTest?.inspectEngine().sources.length === (distinct ? count : 1), { count, distinct }, { timeout: 15000 })
    .catch(async error => {
      console.error(await page.evaluate(() => ({
        mounted: document.querySelectorAll(".waveform-samples").length,
        sources: window.__soundthingTest?.inspectEngine().sources.length,
        transform: document.querySelector(".react-flow__viewport")?.style.transform,
        overview: document.querySelectorAll(".card-overview").length,
      })));
      throw error;
    });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function installMeasurements(page) {
  await page.evaluate(async () => {
    const { analyser, context } = window.__soundthingTest;
    const monitoringCode = `
      class WaveformMonitor extends AudioWorkletProcessor {
        constructor() {
          super();
          this.port.onmessage = ({ data }) => {
            if (data === "start") this.totals = { samples: 0, quiet: 0, longestQuiet: 0, peak: 0 };
            else {
              this.port.postMessage({ ...this.totals, sampleRate });
              this.totals = undefined;
            }
          };
        }
        process(inputs) {
          const bus = inputs[0];
          if (!this.totals || !bus?.length) return true;
          const samples = bus[0].length;
          let peak = 0;
          for (const channel of bus) for (const value of channel) peak = Math.max(peak, Math.abs(value));
          this.totals.samples += samples;
          this.totals.peak = Math.max(this.totals.peak, peak);
          this.totals.quiet = peak < 0.0001 ? this.totals.quiet + samples : 0;
          this.totals.longestQuiet = Math.max(this.totals.longestQuiet, this.totals.quiet);
          return true;
        }
      }
      registerProcessor("waveform-monitor", WaveformMonitor);
    `;
    const workletUrl = URL.createObjectURL(new Blob([monitoringCode], { type: "text/javascript" }));
    try {
      await context.addAudioWorkletModule(workletUrl);
    } finally {
      URL.revokeObjectURL(workletUrl);
    }
    const monitor = context.createAudioWorkletNode("waveform-monitor");
    analyser.connect(monitor);
    monitor.connect(context.rawContext.destination);

    let paints = 0;
    const { clearRect } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.classList.contains("waveform-samples")) paints += 1;
      return clearRect.apply(this, args);
    };
    let frame;
    let previous;
    let intervals;
    let monitorAudio;
    let beforeTransform;
    const transform = () => getComputedStyle(document.querySelector(".react-flow__viewport")).transform;
    const trackFrame = (time) => {
      if (previous !== undefined) intervals.push(time - previous);
      previous = time;
      frame = requestAnimationFrame(trackFrame);
    };
    window.waveformBenchmark = {
      start(playing) {
        monitorAudio = playing;
        beforeTransform = transform();
        paints = 0;
        previous = undefined;
        intervals = [];
        if (playing) monitor.port.postMessage("start");
        frame = requestAnimationFrame(trackFrame);
      },
      async finish() {
        cancelAnimationFrame(frame);
        const audio = monitorAudio ? await new Promise((resolve) => {
          monitor.port.onmessage = ({ data }) => resolve(data);
        monitor.port.postMessage("finish");
        }) : null;
        return { intervals, paints, audio, transformed: beforeTransform !== transform() };
      },
    };
  });
}

async function exerciseCanvas(page, playing) {
  await page.getByRole("button", { name: "Fit View" }).click();
  await page.evaluate((playing) => window.waveformBenchmark.start(playing), playing);
  const blank = await page.locator(".react-flow__pane").evaluate((pane) => {
    const bounds = pane.getBoundingClientRect();
    for (const x of [28, 120, 250, 400, 640]) {
      for (const y of [140, 185, 260, 490]) {
        if (y > bounds.top && document.elementFromPoint(x, y) === pane) return { x, y };
      }
    }
    return null;
  });
  if (!blank) throw new Error("No blank canvas found for middle-drag.");
  await page.mouse.move(blank.x, blank.y);
  await page.mouse.down({ button: "middle" });
  for (let frame = 1; frame <= 32; frame += 1) {
    await page.mouse.move(blank.x + frame * 5, blank.y + frame * 2);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await page.mouse.up({ button: "middle" });
  for (let i = 0; i < 3; i += 1) await page.getByRole("button", { name: "Zoom In", exact: true }).click();
  const names = page.locator(".sample-card + .card-overview .overview-name");
  const index = await names.evaluateAll(buttons => buttons.findIndex(button => {
    const box = button.getBoundingClientRect();
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === button;
  }));
  if (index >= 0) {
    await names.nth(index).click();
    await page.locator(".card-overview").first().waitFor({ state: "detached" });
    await page.waitForTimeout(220);
  }
  const waveform = await page.locator(".waveform-samples").evaluateAll((canvases) => {
    const visible = canvases.map((canvas) => canvas.getBoundingClientRect()).find((box) =>
      box.left > 300 && box.right < innerWidth - 100 && box.top > 140 && box.bottom < innerHeight - 150);
    return visible ? { x: visible.x + visible.width / 2, y: visible.y + visible.height / 2 } : null;
  });
  if (!waveform) throw new Error("No waveform visible after the canvas zoom.");
  await page.mouse.move(waveform.x, waveform.y);
  for (const delta of [-90, -90, -90, 90, 90, 90]) {
    await page.mouse.wheel(0, delta);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  const result = await page.evaluate(() => window.waveformBenchmark.finish());
  if (!result.transformed || result.intervals.length < 15) throw new Error(`Canvas exercise collected ${result.intervals.length} frame intervals, transform changed: ${result.transformed}.`);
  if (playing && (!result.audio.samples || result.audio.peak < 0.001)) throw new Error("Audio monitor did not receive the playing mix.");
  result.intervals.sort((a, b) => a - b);
  const p95 = result.intervals[Math.ceil(result.intervals.length * 0.95) - 1];
  return {
    p95FrameMs: p95,
    slowFramesPct: 100 * result.intervals.filter((time) => time > 16.8).length / result.intervals.length,
    framesOver33Ms: result.intervals.filter((time) => time > 33.3).length,
    paints: result.paints,
    ...(result.audio && {
      monitoredAudioMs: result.audio.samples * 1000 / result.audio.sampleRate,
      longestQuietMs: result.audio.longestQuiet * 1000 / result.audio.sampleRate,
    }),
  };
}

function medianRuns(runs) {
  return Object.fromEntries(Object.keys(runs[0]).map((key) => {
    const sorted = runs.map((run) => run[key]).sort((a, b) => a - b);
    return [key, Number(sorted[Math.floor(sorted.length / 2)].toFixed(2))];
  }));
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
  for (const count of [50, 20]) {
    for (const distinct of [true, false]) {
      const context = await browser.newContext({ viewport });
      try {
        const page = await context.newPage();
        await page.goto(url);
        const buffer = await makeProject(page, count, distinct);
        const picker = page.waitForEvent("filechooser");
        await page.getByRole("button", { name: "Settings", exact: true }).click();
        await page.getByRole("complementary", { name: "Settings" }).getByRole("button", { name: "Open project", exact: true }).click();
        const importStart = performance.now();
        await (await picker).setFiles({ name: "waveforms.soundthing", mimeType: "application/zip", buffer });
        await waitForCanvas(page, count, distinct);
        const openMs = Math.round(performance.now() - importStart);
        const restored = performance.now();
        await page.reload();
        await waitForCanvas(page, count, distinct);
        const restoreMs = Math.round(performance.now() - restored);
        const memory = await page.evaluate(async () => {
          const { getDecodedAudio } = await import("/src/audio/engine.ts");
          const decodedBytes = window.__soundthingTest.inspectEngine().sources.reduce((bytes, id) => {
            const buffer = getDecodedAudio(id);
            return bytes + buffer.length * buffer.numberOfChannels * 4;
          }, 0);
          const canvasBytes = [...document.querySelectorAll(".waveform-samples")]
            .reduce((bytes, canvas) => bytes + canvas.width * canvas.height * 4, 0);
          return { decodedMiB: Number((decodedBytes / 2 ** 20).toFixed(2)), canvasRgbaMiB: Number((canvasBytes / 2 ** 20).toFixed(2)) };
        });
        await installMeasurements(page);
        const idle = [];
        const playing = [];
        for (let repeat = 0; repeat < repeats; repeat += 1) {
          console.error(`Measuring ${count} cards, ${distinct ? count : 1} sources, pass ${repeat + 1}: idle`);
          idle.push(await exerciseCanvas(page, false));
          // Fit before bulk actions so virtualization mounts every card.
          await page.getByRole("button", { name: "Fit View" }).click();
          await waitForCanvas(page, count, distinct);
          await page.locator(".card-overview .overview-toggle").evaluateAll((buttons) => buttons.forEach((button) => button.click()));
          await page.waitForFunction((count) => window.__soundthingTest.inspectEngine().playing.length === count
            && window.__soundthingTest.rms() > 0.001, count);
          console.error(`Playing ${count} loops`);
          playing.push(await exerciseCanvas(page, true));
          if (await page.evaluate(() => window.__soundthingTest.inspectEngine().playing.length) !== count) {
            throw new Error("A looping card stopped during the benchmark.");
          }
          await page.getByRole("button", { name: "Fit View" }).click();
          await waitForCanvas(page, count, distinct);
          await page.locator(".card-overview .overview-toggle").evaluateAll((buttons) => buttons.forEach((button) => button.click()));
          await page.waitForFunction(() => window.__soundthingTest.inspectEngine().playing.length === 0);
        }
        console.error(`Measured ${count} cards with ${distinct ? count : "one"} source${distinct ? "s" : ""}.`);
        scenarios.push({ count, sources: distinct ? count : 1, modulatedFeedback: count === 50 && distinct, openMs, restoreMs, ...memory,
          idle: medianRuns(idle), playing: { ...medianRuns(playing), worstQuietMs: Math.max(...playing.map((run) => run.longestQuietMs)) } });
      } finally {
        await context.close();
      }
    }
  }
  console.log(JSON.stringify({ chromium: browser.version(), viewport, repeats, scenarios }, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
