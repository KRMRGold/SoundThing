import { describe, expect, it } from "vitest";
import { isPianoRoll, isSequencerSettings, normalizePianoRoll,
  normalizeSequencerSettings, resizeSequencer, seedPianoRoll,
  updateSequencerRoll } from "../../src/audio/sequencer";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

describe("top-down piano roll", () => {
  it("normalizes, dedupes and clamps notes", () => {
    const roll = normalizePianoRoll([
      { step: 4, midi: 64, length: 99, velocity: 2 },
      { step: 4, midi: 64, length: 1 },
      { step: 0, midi: 60, length: 2 },
      { step: 99, midi: 60, length: 1 },
      { step: 1, midi: 999, length: 1 },
    ], 16);
    expect(roll).toEqual([
      { step: 0, midi: 60, length: 2 },
      { step: 4, midi: 64, length: 12 },
    ]);
    expect(isPianoRoll(roll, 16)).toBe(true);
    expect(isPianoRoll([{ step: 15, midi: 60, length: 2 }], 16)).toBe(false);
  });
  it("seeds from on-steps and survives resize/settings validation", () => {
    const settings = normalizeSequencerSettings({ length: 16, rows: [{
      cardId: "a", steps: Array.from({ length: 16 }, (_, step) => step % 4 === 0) }] });
    const seeded = updateSequencerRoll(settings, 0, seedPianoRoll(settings.rows[0]));
    expect(seeded.rows[0].roll).toHaveLength(4);
    expect(isSequencerSettings(seeded)).toBe(true);
    const resized = resizeSequencer(seeded, 8);
    expect(resized.rows[0].roll?.every((note) => note.step < 8)).toBe(true);
    const cleared = updateSequencerRoll(seeded, 0, undefined);
    expect(cleared.rows[0].roll).toBeUndefined();
  });
  it("format 105 round-trips a roll, rejected below", async () => {
    const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
    const source = { id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
      duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }) };
    const sound: StoredSoundThing = { id: "sound", sourceId: "tone", sourceName: "tone.wav",
      duration: 1, waveform: [0.25], position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6,
      loop: true, sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1 };
    const sequencer: StoredSoundThing = { ...sound, id: "seq1", sourceId: "",
      sourceName: "Sequencer", mode: "sequencer", sequencer: { length: 16, rows: [{
        cardId: "sound", steps: Array.from({ length: 16 }, () => false),
        roll: [{ step: 0, midi: 60, length: 4 }, { step: 4, midi: 64, length: 2, velocity: 0.5 }] }] } };
    const archive = await createProjectFile([sound, sequencer], [source], 120);
    const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
    const manifest = JSON.parse(strFromU8(files["manifest.json"]));
    expect(manifest.version).toBe(105);
    const read = await readProjectFile(archive);
    expect(read.soundThings[1].sequencer?.rows[0].roll).toHaveLength(2);
    manifest.version = 104;
    files["manifest.json"] = strToU8(JSON.stringify(manifest));
    await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
      .rejects.toThrow(/format 105/);
  });
});
