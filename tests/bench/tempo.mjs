import { chromium } from "playwright";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const page = await browser.newPage();
  await page.route("**/*", (route) => new URL(route.request().url()).origin === new URL(server.resolvedUrls.local[0]).origin ? route.continue() : route.abort());
  await page.goto(server.resolvedUrls.local[0]);
  const stretchModule = process.env.SOUNDTHING_STRETCH_MODULE;
  for (const method of ["repitch", "grain", ...(stretchModule ? ["wasm"] : [])]) {
    const result = await page.evaluate(async ({ method, stretchModule }) => {
      const { compare } = await import("/tests/bench/tempoBenchmark.ts");
      return Promise.race([compare(method, stretchModule), new Promise((_, reject) => setTimeout(() => reject(new Error(`Render timed out: ${method}`)), 8_000))]);
    }, { method, stretchModule });
    console.log(JSON.stringify(result));
  }
} finally {
  await browser?.close();
  await server.close();
}
