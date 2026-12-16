import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

const modulePath = process.env.SOUNDTHING_STRETCH_MODULE;
if (!modulePath) throw new Error("Set SOUNDTHING_STRETCH_MODULE to the local SignalsmithStretch.mjs package file.");
const stretchModule = await readFile(resolve(modulePath));
const audioDirectory = process.env.SOUNDTHING_PITCH_LOCK_AUDIO_DIRECTORY;
const compareSlices = process.argv.includes("--sliced-drums");
const server = await createServer({
  plugins: [{
    name: "serve-local-stretch-module",
    configureServer({ middlewares }) {
      middlewares.use("/bench-signalsmith.mjs", (_request, response) => {
        response.setHeader("Content-Type", "text/javascript");
        response.end(stretchModule);
      });
    },
  }],
  server: { host: "127.0.0.1", port: 0, hmr: false },
});

let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"],
  });
  const page = await browser.newPage();
  const origin = server.resolvedUrls.local[0];
  await page.route("**/*", (route) => new URL(route.request().url()).origin === new URL(origin).origin ? route.continue() : route.abort());
  await page.goto(origin);
  console.log(JSON.stringify({ browser: browser.version(), platform: process.platform }));
  const cases = compareSlices ? [
    ["stretch", 8, 0.24, undefined, true],
    ["sliced", 8, 0.24, undefined, false],
    ["sliced", 8, 0.24, undefined, true],
    ["sliced", 8, 0.04, undefined, true],
    ["sliced", 16, 0.04, undefined, true],
  ] : [
    ["repitch", 4, 0.24, undefined],
    ["stretch", 4, 0.24, undefined],
    ["stretch", 8, 0.24, undefined],
    ["stretch", 4, 0.02, undefined],
    ["stretch", 8, 0.24, 60],
    ["stretch", 4, 0.02, 60],
  ];
  for (const [method, voices, lead, blockMs, swing] of cases) {
    const comparisonMix = compareSlices ? voices === 8 && swing === true : voices === 4 && blockMs === undefined;
    const exportAudio = Boolean(audioDirectory && comparisonMix && lead === 0.24);
    let timer;
    let result;
    try {
      result = await Promise.race([
        page.evaluate(async (options) => {
          const { runLivePitchLock } = await import("/tests/bench/livePitchLock.ts");
          return runLivePitchLock(options);
        }, { method, voices, lead, blockMs, swing, exportAudio }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Live render timed out: ${method}, ${voices} loops`)), 35_000); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    const { audio, ...measurements } = result;
    console.log(JSON.stringify(measurements));
    if (audio) await writeFile(join(audioDirectory, `pitch-lock-${method}${swing ? "-swing" : ""}.wav`), Buffer.from(audio, "base64"));
  }
} finally {
  await browser?.close();
  server.httpServer.closeAllConnections();
  await server.close();
}
