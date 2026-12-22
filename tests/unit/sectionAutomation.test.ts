import { expect, test } from "vitest";
import {
  moveSectionAutomation, normalizeSectionAutomation, resizeSectionAutomation,
  sectionAutomationValue, setSectionAutomationPoint, sectionLevelRange,
  validSectionAutomation, type SectionAutomation,
} from "../../src/audio/sectionAutomation";
import { prepareLoopBuffer } from "../../src/audio/loopBuffer";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { encodeWave } from "../../src/audio/sampleEditing";

const automation: SectionAutomation = {
  start: 0.5,
  end: 1.5,
  level: [{ x: 0, value: -12 }, { x: 1, value: -12 }],
  pitch: [{ x: 0, value: 12 }, { x: 1, value: 12 }],
};

test("section automation validates, moves and resizes with points attached", () => {
  expect(validSectionAutomation(automation)).toBe(true);
  expect(validSectionAutomation({ ...automation, level: [{ x: 0, value: 99 }, { x: 1, value: 0 }] })).toBe(false);
  expect(validSectionAutomation({ ...automation, pitch: [{ x: 0.2, value: 0 }, { x: 1, value: 0 }] })).toBe(false);
  // Flat zero automation stores as nothing.
  expect(normalizeSectionAutomation({
    start: 0, end: 1,
    level: [{ x: 0, value: 0 }, { x: 1, value: 0 }],
    pitch: [{ x: 0, value: 0 }, { x: 1, value: 0 }],
  }, 2)).toBeUndefined();
  const moved = moveSectionAutomation(automation, 0.25, 2);
  expect([moved.start, moved.end]).toEqual([0.25, 1.25]);
  expect(moved.level).toEqual(automation.level);
  expect(moveSectionAutomation(automation, 5, 2).end).toBe(2);
  expect(resizeSectionAutomation(automation, "start", 0.75, 2).start).toBe(0.75);
  expect(resizeSectionAutomation(automation, "end", 1.25, 2).end).toBe(1.25);
  expect(sectionAutomationValue(automation.level, automation, 0.25)).toBe(0);
  expect(sectionAutomationValue(automation.level, automation, 1)).toBe(-12);
  const points = setSectionAutomationPoint(automation.level, 0.5, -6, sectionLevelRange);
  expect(points).toHaveLength(3);
  expect(points[1]).toEqual({ x: 0.5, value: -6 });
});

class FakeAudioBuffer {
  numberOfChannels: number;
  length: number;
  sampleRate: number;
  duration: number;
  private channels: Float32Array[];
  constructor(options: { length: number; numberOfChannels: number; sampleRate: number }) {
    this.length = options.length;
    this.numberOfChannels = options.numberOfChannels;
    this.sampleRate = options.sampleRate;
    this.duration = options.length / options.sampleRate;
    this.channels = Array.from({ length: options.numberOfChannels }, () => new Float32Array(options.length));
  }
  getChannelData(channel: number) { return this.channels[channel]; }
}

function rms(samples: Float32Array, from: number, to: number) {
  let sum = 0;
  for (let index = from; index < to; index++) sum += samples[index] * samples[index];
  return Math.sqrt(sum / (to - from));
}

function zeroCrossings(samples: Float32Array, from: number, to: number) {
  let crossings = 0;
  for (let index = from + 1; index < to; index++) {
    if ((samples[index - 1] < 0) !== (samples[index] < 0)) crossings++;
  }
  return crossings;
}

test("prepared buffer hears the section level drop and pitch rise, outside untouched", () => {
  const rate = 48000;
  const source = new FakeAudioBuffer({ length: rate * 2, numberOfChannels: 1, sampleRate: rate });
  const samples = source.getChannelData(0);
  for (let index = 0; index < samples.length; index++) {
    samples[index] = 0.7 * Math.sin(2 * Math.PI * 440 * index / rate);
  }
  const previous = globalThis.AudioBuffer;
  globalThis.AudioBuffer = FakeAudioBuffer as unknown as typeof AudioBuffer;
  try {
    const prepared = prepareLoopBuffer(source as unknown as AudioBuffer, 0, 2,
      { loop: true, loopCrossfadeMs: 0, sectionAutomation: automation })!;
    const rendered = prepared.audio.getChannelData(0);
    // Outside the section: original level and pitch.
    expect(rms(rendered, rate * 0.1, rate * 0.4)).toBeGreaterThan(0.45);
    expect(zeroCrossings(rendered, rate * 0.1, rate * 0.4)).toBeGreaterThan(240);
    expect(zeroCrossings(rendered, rate * 0.1, rate * 0.4)).toBeLessThan(290);
    // Inside: -12 dB (about a quarter) and +12 st (about double crossings).
    expect(rms(rendered, rate * 0.8, rate * 1.2)).toBeLessThan(0.16);
    expect(zeroCrossings(rendered, rate * 0.8, rate * 1.2)).toBeGreaterThan(650);
    // Duration preserved, so loop timing does not move.
    expect(prepared.audio.duration).toBe(2);
    // No automation + no fades still returns the shared source.
    expect(prepareLoopBuffer(source as unknown as AudioBuffer, 0, 2,
      { loop: true, loopCrossfadeMs: 0 })).toBeUndefined();
  } finally {
    globalThis.AudioBuffer = previous;
  }
});

test("section automation projects save at format 88 and reject below it", async () => {
  const card: StoredSoundThing = {
    id: "sound-1", sourceId: "source-1", sourceName: "tone.wav", duration: 2, waveform: [0.5],
    position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: true,
    sampleStart: 0, sampleEnd: 2, loopStart: 0, loopEnd: 2, sectionAutomation: automation,
  };
  const blob = encodeWave([new Float32Array(96000)], 48000);
  const source = {
    id: "source-1", name: "tone.wav", mimeType: "audio/wav", size: blob.size,
    blob, duration: 2, waveform: [0.5],
  };
  const file = await createProjectFile([card], [source], 120);
  const restored = await readProjectFile(new File([file], "section.soundthing"));
  expect(restored.soundThings[0].sectionAutomation).toEqual(automation);
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import("fflate");
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(88);
  manifest.version = 87;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  const downgraded = new File([zipSync(archive)], "old.soundthing");
  await expect(readProjectFile(downgraded)).rejects.toThrow(/format 88/);
});

test("saved playhead start projects save at format 89 and reject below it", async () => {
  const card: StoredSoundThing = {
    id: "sound-1", sourceId: "source-1", sourceName: "tone.wav", duration: 4, waveform: [0.5],
    position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: true,
    sampleStart: 0, sampleEnd: 4, loopStart: 0, loopEnd: 4, playheadStart: 3,
  };
  const blob = encodeWave([new Float32Array(192000)], 48000);
  const source = {
    id: "source-1", name: "tone.wav", mimeType: "audio/wav", size: blob.size,
    blob, duration: 4, waveform: [0.5],
  };
  const file = await createProjectFile([card], [source], 120);
  const restored = await readProjectFile(new File([file], "playhead.soundthing"));
  expect(restored.soundThings[0].playheadStart).toBe(3);
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import("fflate");
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(89);
  manifest.version = 88;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  const downgraded = new File([zipSync(archive)], "old.soundthing");
  await expect(readProjectFile(downgraded)).rejects.toThrow(/format 89/);
});
