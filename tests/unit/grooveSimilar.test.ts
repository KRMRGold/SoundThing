import { describe, expect, it } from "vitest";
import { detectOnsets, extractGroove } from "../../src/audio/groove";
import { analyzeSound, soundCharacter, soundSimilarity } from "../../src/audio/similarSounds";
import {
  grooveStepDelayMs, isSequencerSettings, normalizeSequencerSettings, resizeSequencer,
} from "../../src/audio/sequencer";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";

const sr = 44100;
function clicks(times: number[], seconds: number, decay = 0.03, freq = 180) {
  const samples = new Float32Array(Math.round(seconds * sr));
  for (const time of times) {
    const start = Math.round(time * sr);
    for (let i = 0; i < decay * sr && start + i < samples.length; i++)
      samples[start + i] += Math.sin(2 * Math.PI * freq * i / sr) * Math.exp(-i / (decay * sr / 3));
  }
  return samples;
}

describe("groove extraction", () => {
  it("detects swung hits and keeps their offsets + velocities", () => {
    // 120 BPM, 1 bar = 2s, 16ths = 125ms. Offbeat 16ths played 30ms late.
    const times = [0, 0.155, 0.25, 0.405, 0.5, 0.655, 0.75, 0.905,
      1, 1.155, 1.25, 1.405, 1.5, 1.655, 1.75, 1.905];
    const extracted = extractGroove(clicks(times, 2), sr, { bpm: 120, name: "swing" });
    expect(extracted).toBeDefined();
    expect(extracted!.length).toBe(16);
    expect(extracted!.steps.every(Boolean)).toBe(true);
    expect(extracted!.groove.offsets[0]).toBeCloseTo(0, 1);
    expect(extracted!.groove.offsets[1]).toBeGreaterThan(0.12); // late
    expect(extracted!.groove.offsets[2]).toBeCloseTo(0, 1);
    expect(extracted!.velocities[0]).toBeGreaterThan(0.5);
    expect(grooveStepDelayMs(extracted!.groove, 1, 120)).toBeGreaterThan(15);
    expect(grooveStepDelayMs({ ...extracted!.groove, amount: 0 }, 1, 120)).toBe(0);
  });

  it("finds no groove in silence and onsets in a sparse pattern", () => {
    expect(extractGroove(new Float32Array(sr), sr, { bpm: 120 })).toBeUndefined();
    expect(detectOnsets(clicks([0.1, 0.6, 1.1], 1.5), sr)).toHaveLength(3);
  });

  it("normalizes, validates and resizes groove + velocities", () => {
    const settings = normalizeSequencerSettings({
      length: 16,
      rows: [{ cardId: "a", steps: [true], velocities: [0.5, 2, null] }],
      groove: { name: "x", amount: 2, offsets: [0.2, -0.9] },
    });
    expect(settings.groove).toEqual({ name: "x", amount: 1.5,
      offsets: [0.2, -0.45, ...Array(14).fill(0)] });
    expect(settings.rows[0].velocities?.slice(0, 3)).toEqual([0.5, 1, null]);
    expect(isSequencerSettings(settings)).toBe(true);
    const resized = resizeSequencer(settings, 32);
    expect(resized.groove?.offsets).toHaveLength(32);
    expect(resized.groove?.offsets[16]).toBe(0.2);
    expect(resized.rows[0].velocities?.[16]).toBe(0.5);
    // All-zero offsets are no groove.
    expect(normalizeSequencerSettings({ length: 16, rows: [],
      groove: { amount: 1, offsets: Array(16).fill(0) } }).groove).toBeUndefined();
  });

  it("groove projects round-trip at format 81 and reject below", async () => {
    const thing: StoredSoundThing = {
      id: "seq", sourceId: "", sourceName: "Groove seq", duration: 0, waveform: [],
      position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: false,
      sampleStart: 0, sampleEnd: 0.01, loopStart: 0, loopEnd: 0.01,
      mode: "sequencer",
      sequencer: { length: 16, groove: { name: "swing", amount: 1,
          offsets: [0, 0.24, ...Array(14).fill(0)] },
        rows: [{ cardId: "gone", steps: [true, true, ...Array(14).fill(false)],
          velocities: [1, 0.6, ...Array(14).fill(null)] }] },
    };
    const blob = await createProjectFile([thing], [], 120);
    const imported = await readProjectFile(new File([blob], "g.soundthing"));
    expect(imported.soundThings[0].sequencer?.groove?.offsets[1]).toBe(0.24);
    expect(imported.soundThings[0].sequencer?.rows[0].velocities?.[1]).toBe(0.6);
    // Same manifest stamped format 80 must be rejected.
    const { unzipSync, zipSync, strFromU8, strToU8 } = await import("fflate");
    const archive = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
    expect(manifest.version).toBe(81);
    manifest.version = 80;
    archive["manifest.json"] = strToU8(JSON.stringify(manifest));
    const downgraded = zipSync(archive);
    await expect(readProjectFile(new File([downgraded], "g.soundthing")))
      .rejects.toThrow(/format 81/);
  });
});

describe("similar sounds", () => {
  const tone = (freq: number, seconds: number) => {
    const samples = new Float32Array(Math.round(seconds * sr));
    for (let i = 0; i < samples.length; i++)
      samples[i] = Math.sin(2 * Math.PI * freq * i / sr) * 0.8;
    return samples;
  };
  it("separates dark/long from bright/short and scores similarity", () => {
    const bass = analyzeSound(tone(60, 1.5), sr);
    const hat = analyzeSound(clicks([0], 0.08, 0.05, 7000), sr);
    const bass2 = analyzeSound(tone(70, 1.2), sr);
    expect(bass.brightness).toBeLessThan(0.35);
    expect(hat.brightness).toBeGreaterThan(bass.brightness + 0.25);
    expect(bass.length).toBeGreaterThan(hat.length + 0.3);
    expect(soundSimilarity(bass, bass2)).toBeGreaterThan(soundSimilarity(bass, hat));
    expect(soundSimilarity(bass, bass)).toBe(1);
    expect(soundCharacter(bass)).toMatch(/Bass|Dark|Pads|Loops/);
  });
});
