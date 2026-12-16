import { chromium } from "playwright";
import { createServer } from "vite";

const variants = ["silence", "native", "toneTrimmed", "toneFull"];
const groups = 5;
const repeats = 12;
const median = (values) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);
  const cdp = await browser.newBrowserCDPSession();
  const batch = (variant, count) => page.evaluate(async ({ variant, count }) => {
    const benchmark = await import("/tests/bench/voiceBenchmark.ts");
    return benchmark.measureBatch(variant, count);
  }, { variant, count });
  const processSnapshot = async () => {
    const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
    return new Map(processInfo.map(({ id, cpuTime }) => [id, cpuTime]));
  };
  const evidence = await page.evaluate(async (variants) => {
    const benchmark = await import("/tests/bench/voiceBenchmark.ts");
    const behavior = {};
    for (const variant of variants) behavior[variant] = await benchmark.measureBehavior(variant);
    return { behavior, memory: benchmark.measureMemory(), lookAhead: await benchmark.measureLookAhead() };
  }, variants.slice(1));
  const batches = Object.fromEntries(variants.map((variant) => [variant, []]));
  for (const variant of variants) await batch(variant, 3);
  for (let group = 0; group < groups; group += 1) {
    for (let position = 0; position < variants.length; position += 1) {
      const variant = variants[(position + group) % variants.length];
      const before = await processSnapshot();
      const times = await batch(variant, repeats);
      const after = await processSnapshot();
      let cpuSeconds = 0;
      for (const [id, time] of after) {
        if (before.has(id)) cpuSeconds += Math.max(0, time - before.get(id));
      }
      batches[variant].push({ ...times, browserCpuMs: cpuSeconds * 1000 / repeats });
    }
  }
  const comparison = {};
  for (const [variant, measurements] of Object.entries(batches)) {
    comparison[variant] = Object.fromEntries(Object.keys(measurements[0]).map((key) => [
      key, Number(median(measurements.map((measurement) => measurement[key])).toFixed(3)),
    ]));
  }
  console.log(JSON.stringify({ chromium: browser.version(), groups, repeats, ...evidence, comparison }, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
