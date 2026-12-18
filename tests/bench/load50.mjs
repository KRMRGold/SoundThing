// 50 distinct sounds loading benchmark: 50 stereo 10s WAV sources in one
// project. Reports decode/waveform split, project-open time to first card,
// autosave-restore time to first card, decoded vs lazy source counts, and
// first-play-after-restore (must decode exactly one source and sound).
// Target: open and restore each under 3s. Usage: node tests/bench/load50.mjs
import { chromium } from "playwright";
import { createServer } from "vite";
const count = 50, duration = 10, rate = 44100;
const server = await createServer({ define: { "import.meta.env.VITE_TEST_HOOKS": JSON.stringify("1") }, server: { host: "127.0.0.1", port: 0, hmr: false } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--disable-blink-features=FileSystemAccessLocal"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(url);
  await page.waitForFunction(() => window.__soundthingTest);
  // Split: encode 50 distinct stereo 10s WAVs, time decode (4-parallel like restore) vs waveform describe.
  const split = await page.evaluate(async ({ count, duration, rate }) => {
    const { encodeWave } = await import("/src/audio/sampleEditing.ts");
    const { describeAudio } = await import("/src/audio/engine.ts");
    const blobs = [];
    let t = performance.now();
    for (let i = 0; i < count; i++) {
      const chans = [110 + i * 3, 173 + i * 5].map(f => Float32Array.from({ length: duration * rate }, (_, n) => 0.5 * Math.sin(2 * Math.PI * f * n / rate) * (0.5 + 0.5 * Math.sin(2 * Math.PI * n / rate))));
      blobs.push(encodeWave(chans, rate));
    }
    const encodeMs = performance.now() - t;
    const ctx = new AudioContext();
    const buffers = new Array(count); let next = 0;
    t = performance.now();
    await Promise.all(Array.from({ length: 4 }, async () => { while (next < count) { const i = next++; buffers[i] = await ctx.decodeAudioData(await blobs[i].arrayBuffer()); } }));
    const decodeMs = performance.now() - t;
    t = performance.now();
    for (const b of buffers) describeAudio(b);
    const waveformMs = performance.now() - t;
    const { createProjectFile } = await import("/src/storage/projectFile.ts");
    const sources = blobs.map((blob, i) => ({ id: `s${i}`, name: `Tone ${i}.wav`, mimeType: blob.type, size: blob.size, blob, duration, waveform: describeAudio(buffers[i]).waveform }));
    const cards = sources.map((s, i) => ({ id: `c${i}`, sourceId: s.id, sourceName: `Tone ${i}`, waveform: s.waveform, duration, playbackRate: 1, volumeDb: -39, loop: true, sampleStart: 0, sampleEnd: duration, loopStart: 0, loopEnd: duration, position: { x: (i % 10) * 600, y: Math.floor(i / 10) * 520 } }));
    const archive = await createProjectFile(cards, sources);
    const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.split(",")[1]); r.onerror = rej; r.readAsDataURL(archive); });
    return { encodeMs: Math.round(encodeMs), decodeMs: Math.round(decodeMs), waveformMs: Math.round(waveformMs), archiveMiB: +(archive.size / 2 ** 20).toFixed(1), b64 };
  }, { count, duration, rate });
  const { b64, ...splitOut } = split;
  console.log("split", JSON.stringify(splitOut));
  const buffer = Buffer.from(b64, "base64");
  const { writeFileSync } = await import("node:fs"); writeFileSync("/tmp/bench50.soundthing", buffer);
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  let t = performance.now();
  await (await picker).setFiles("/tmp/bench50.soundthing");
  await page.waitForFunction(() => document.querySelector(".react-flow__node"), null, { timeout: 120000 });
  const firstCardMs = Math.round(performance.now() - t);
  await page.waitForFunction(() => document.body.innerText.includes("Opened bench50"), null, { timeout: 120000 }).catch(() => {});
  const openMs = Math.round(performance.now() - t);
  const state1 = await page.evaluate(() => ({ sources: window.__soundthingTest.inspectEngine().sources.length, lazy: window.__soundthingTest.inspectEngine().lazySources.length, nodes: document.querySelectorAll(".react-flow__node").length }));
  t = performance.now();
  await page.reload();
  await page.waitForFunction(() => document.querySelector(".react-flow__node"), null, { timeout: 120000 });
  const restoreFirstCardMs = Math.round(performance.now() - t);
  await page.waitForTimeout(500);
  const state2 = await page.evaluate(() => ({ sources: window.__soundthingTest?.inspectEngine().sources.length, lazy: window.__soundthingTest?.inspectEngine().lazySources.length, nodes: document.querySelectorAll(".react-flow__node").length }));
  // First play after lazy restore must decode that one source and sound.
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  await page.waitForFunction(() => window.__soundthingTest.inspectEngine().sources.length === 1 && window.__soundthingTest.rms() > 0.001, null, { timeout: 15000 });
  const firstPlay = await page.evaluate(() => ({ decoded: window.__soundthingTest.inspectEngine().sources.length, lazy: window.__soundthingTest.inspectEngine().lazySources.length, rms: +window.__soundthingTest.rms().toFixed(3) }));
  console.log(JSON.stringify({ firstCardMs, openMs, restoreFirstCardMs, state1, state2, firstPlay }));
} finally { await browser.close(); await server.close(); }
