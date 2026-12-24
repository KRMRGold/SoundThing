import { describe, expect, it } from "vitest";
import { fillRackPadEuclidean, fillSequencerRowEuclidean, invertSequencerRow,
  isPianoRoll, isRackSequence, isSequencerSettings, normalizePianoRoll,
  normalizeRackSequence, normalizeSequencerSettings, rackPadHasRoll, rackPadRoll,
  rackPadRollDivision, resizeSequencer, rollStepStarts,
  seedPianoRoll, seedRackPadRoll, seedRackRoll, setRackStep, setSequencerStep, setSequencerStepMeta,
  shiftRackSequencePads, snapRollStep, updateRackEuclid, updateRackPadRoll, updateRackRoll,
  updateSequencerEuclid, updateSequencerRoll } from "../../src/audio/sequencer";
import { normalizeStoredSoundThing } from "../../src/storage/workspace";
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
    // Same pitch never overlaps itself: earlier note truncates
    // where the next starts; chords and other pads are untouched.
    expect(normalizePianoRoll([
      { step: 0, midi: 60, length: 8 }, { step: 4, midi: 60, length: 2 },
      { step: 2, midi: 64, length: 8 }, { step: 1, midi: 60, pad: 1, length: 8 },
    ], 16)).toEqual([
      { step: 0, midi: 60, length: 4 }, { step: 1, midi: 60, pad: 1, length: 8 },
      { step: 2, midi: 64, length: 8 }, { step: 4, midi: 60, length: 2 },
    ]);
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
  it("divisions snap, rack roll seeds/shifts, ownSequence stores self-only", () => {
    expect(snapRollStep(5, 4)).toBe(4);
    expect(snapRollStep(6, 4)).toBe(8);
    const groove = normalizeRackSequence({ length: 16,
      steps: Array.from({ length: 16 }, (_, step) => step % 4 === 0 ? [0] : step === 2 ? [1] : []) })!;
    const rolled = updateRackRoll(groove, seedRackRoll(groove), 4)!;
    expect(rolled.roll).toHaveLength(5);
    expect(rackPadRollDivision(rolled, 0)).toBe(4);
    expect(isRackSequence(rolled)).toBe(true);
    const shifted = shiftRackSequencePads(rolled, 1)!;
    expect(shifted.roll?.some((note) => note.pad === 2 && note.midi === 60)).toBe(true);
    const base: StoredSoundThing = { id: "me", sourceId: "tone", sourceName: "tone.wav",
      duration: 1, waveform: [0.25], position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6,
      loop: true, sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1 };
    const own = normalizeStoredSoundThing({ ...base, ownSequence: { length: 16, rows: [{
      cardId: "someone-else", steps: Array.from({ length: 16 }, (_, step) => step === 0),
      roll: [{ step: 0, midi: 60, length: 4 }], rollDivision: 4 }] } });
    expect(own.ownSequence?.rows[0].cardId).toBe("me");
    expect(own.ownSequence?.rows[0].rollDivision).toBe(4);
    const empty = normalizeStoredSoundThing({ ...base,
      ownSequence: { length: 16, rows: [] } });
    expect(empty.ownSequence).toBeUndefined();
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
    expect(manifest.version).toBe(106);
    const read = await readProjectFile(archive);
    expect(read.soundThings[1].sequencer?.rows[0].roll).toHaveLength(2);
  });
  it("steps and roll are one pattern (FL-style sync)", () => {
    const base = normalizeSequencerSettings({ length: 16, rows: [{
      cardId: "a", steps: Array.from({ length: 16 }, (_, step) => step % 4 === 0) }] });
    // Drawing/moving notes lights exactly their start steps;
    // a long note does not light the steps it holds over.
    let settings = updateSequencerRoll(base, 0, [
      { step: 0, midi: 60, length: 4 }, { step: 4, midi: 64, length: 1, velocity: 0.5 },
      { step: 4, midi: 67, length: 2 }]);
    expect(settings.rows[0].steps).toEqual(rollStepStarts(settings.rows[0].roll, 16));
    expect(settings.rows[0].steps.filter(Boolean)).toHaveLength(2);
    expect(settings.rows[0].velocities?.[4]).toBe(0.5);
    // Painting a step on adds a root note; painting it off removes
    // every note starting there (the chord at step 5).
    settings = setSequencerStep(settings, 0, 8, true, 62);
    expect(settings.rows[0].roll).toContainEqual({ step: 8, midi: 62, length: 1 });
    expect(settings.rows[0].steps[8]).toBe(true);
    settings = setSequencerStep(settings, 0, 4, false);
    expect(settings.rows[0].roll?.some((note) => note.step === 4)).toBe(false);
    expect(settings.rows[0].steps[4]).toBe(false);
    // Step velocity and roll velocity are the same value.
    settings = setSequencerStepMeta(settings, 0, 8, { velocity: 0.25 });
    expect(settings.rows[0].roll?.find((note) => note.step === 8)?.velocity).toBe(0.25);
    // Deleting the last notes turns the steps off too (no stored
    // pattern resurfaces), and Clear empties both views.
    settings = updateSequencerRoll(settings, 0, []);
    expect(settings.rows[0].roll).toBeUndefined();
    expect(settings.rows[0].steps.some(Boolean)).toBe(false);
    // Division survives an empty roll and still validates.
    settings = updateSequencerRoll(settings, 0, [], 4);
    expect(settings.rows[0].rollDivision).toBe(4);
    expect(isSequencerSettings(settings)).toBe(true);
    // Old unsynced files match up on load: steps derive from roll.
    const legacy = normalizeSequencerSettings({ length: 16, rows: [{
      cardId: "a", steps: Array.from({ length: 16 }, () => true),
      roll: [{ step: 2, midi: 60, length: 1 }] }] });
    expect(legacy.rows[0].steps.filter(Boolean)).toHaveLength(1);
    expect(legacy.rows[0].steps[2]).toBe(true);
    // Euclid and Invert rewrite the roll with the steps.
    let generated = updateSequencerRoll(base, 0, seedPianoRoll(base.rows[0], 65));
    generated = fillSequencerRowEuclidean(
      updateSequencerEuclid(generated, 0, { hits: 3 }), 0);
    expect(generated.rows[0].steps).toEqual(rollStepStarts(generated.rows[0].roll, 16));
    expect(generated.rows[0].roll?.every((note) => note.midi === 65)).toBe(true);
    generated = invertSequencerRow(generated, 0);
    expect(generated.rows[0].steps).toEqual(rollStepStarts(generated.rows[0].roll, 16));
    // Opening an empty row invents nothing.
    expect(seedPianoRoll({ cardId: "a", steps: Array(16).fill(false) })).toEqual([]);
    expect(seedRackRoll(undefined)).toEqual([]);
  });
  it("rack groove steps and pad roll sync, polymeter kept", () => {
    const groove = normalizeRackSequence({ length: 16,
      padLengths: { 1: 24 },
      steps: Array.from({ length: 24 }, (_, step) =>
        [...(step % 4 === 0 && step < 16 ? [0] : []), ...(step === 20 ? [1] : [])]) })!;
    // Seed does not tile the 16-step pad into the 24-step cycle.
    const seeded = seedRackRoll(groove);
    expect(seeded.filter((note) => note.pad === 0)).toHaveLength(4);
    expect(seeded.every((note) => note.midi === 60)).toBe(true);
    let sequence = updateRackRoll(groove, seeded)!;
    expect(sequence.steps[0]).toEqual([0]);
    expect(sequence.steps[20]).toEqual([1]);
    // Painting pad 1's step adds/removes its roll note only.
    sequence = setRackStep(sequence, 2, 0, true)!;
    expect(sequence.roll).toContainEqual({ step: 2, midi: 60, pad: 0, length: 1 });
    sequence = setRackStep(sequence, 0, 0, false)!;
    expect(sequence.roll?.some((note) => note.step === 0 && note.pad === 0)).toBe(false);
    expect(sequence.roll?.some((note) => note.pad === 1)).toBe(true);
    // Drawing past a pad's cycle extends that pad so views match.
    sequence = updateRackRoll(sequence,
      [...(sequence.roll ?? []), { step: 18, midi: 67, pad: 0, length: 2 }])!;
    expect(sequence.padLengths?.[0]).toBe(24);
    expect(sequence.steps[18]).toContain(0);
    expect(isRackSequence(sequence)).toBe(true);
    // Euclid fill for one pad rewrites only that pad's notes.
    sequence = fillRackPadEuclidean(updateRackEuclid(sequence, 0, { hits: 3 }), 0)!;
    const pad0Steps = sequence.steps.flatMap((pads, step) => pads.includes(0) ? [step] : []);
    expect(sequence.roll?.filter((note) => note.pad === 0).map((note) => note.step))
      .toEqual(pad0Steps);
    expect(sequence.roll?.some((note) => note.pad === 1)).toBe(true);
    // Clear empties groove and roll together.
    sequence = updateRackRoll(sequence, [])!;
    expect(sequence.roll).toBeUndefined();
    expect(sequence.steps.some((pads) => pads.length)).toBe(false);
  });
});

describe("each drum pad owns its piano roll", () => {
  it("editing, dividing and clearing one pad leaves the others alone", () => {
    let sequence = normalizeRackSequence({ length: 16, padLengths: { 1: 24 },
      steps: Array.from({ length: 24 }, (_, step) =>
        [...(step % 4 === 0 && step < 16 ? [0] : []), ...(step === 2 || step === 20 ? [1] : [])]) })!;
    // A pad without a roll shows just its own steps as seed notes.
    expect(seedRackPadRoll(sequence, 0)).toHaveLength(4);
    expect(rackPadRoll(sequence, 1).map((note) => note.step)).toEqual([2, 20]);
    expect(rackPadHasRoll(sequence, 0)).toBe(false);
    // Draw on pad 1's roll (1/4 division): pad 2's steps survive,
    // no roll is invented for it, and painting its step stays a step.
    sequence = updateRackPadRoll(sequence, 0,
      [...rackPadRoll(sequence, 0), { step: 6, midi: 72, pad: 0, length: 2, velocity: 0.5 }], 4)!;
    expect(sequence.rollPads).toEqual([0]);
    // Pitched notes stay pitched on their own pad (C5 here).
    expect(rackPadRoll(sequence, 0)).toContainEqual(
      { step: 6, midi: 72, pad: 0, length: 2, velocity: 0.5 });
    expect(rackPadRollDivision(sequence, 0)).toBe(4);
    expect(rackPadRollDivision(sequence, 1)).toBeUndefined();
    expect(sequence.steps[2]).toContain(1);
    expect(sequence.steps[20]).toContain(1);
    sequence = setRackStep(sequence, 4, 1, true)!;
    expect(sequence.steps[4]).toContain(1);
    expect(sequence.roll?.some((note) => note.pad === 1)).toBe(false);
    // Painting pad 1's step paints its roll note; pad 2 untouched.
    sequence = setRackStep(sequence, 8, 0, false)!;
    expect(rackPadRoll(sequence, 0).some((note) => note.step === 8)).toBe(false);
    expect(sequence.steps[4]).toContain(1);
    // Pad 2 gets its own roll + division without disturbing pad 1.
    sequence = updateRackPadRoll(sequence, 1, rackPadRoll(sequence, 1), 2)!;
    expect(sequence.rollPads).toEqual([0, 1]);
    expect(rackPadRollDivision(sequence, 0)).toBe(4);
    expect(rackPadRollDivision(sequence, 1)).toBe(2);
    expect(isRackSequence(sequence)).toBe(true);
    expect(normalizeRackSequence(sequence)).toEqual(sequence);
    // Clear empties only that pad; its empty roll stays its own.
    sequence = updateRackPadRoll(sequence, 0, [], 4)!;
    expect(rackPadRoll(sequence, 0)).toEqual([]);
    expect(rackPadHasRoll(sequence, 0)).toBe(true);
    expect(sequence.steps.some((pads) => pads.includes(0))).toBe(false);
    expect(rackPadRoll(sequence, 1).length).toBeGreaterThan(0);
    // Slice insert shifts ownership and divisions with the pads.
    const shifted = shiftRackSequencePads(sequence, 1)!;
    expect(shifted.rollPads).toEqual([0, 2]);
    expect(rackPadRollDivision(shifted, 2)).toBe(2);
  });
  it("legacy shared roll migrates to the pads that had notes", () => {
    const sequence = normalizeRackSequence({ length: 16, rollDivision: 4,
      steps: Array.from({ length: 16 }, (_, step) => step === 2 ? [1] : []),
      roll: [{ step: 0, midi: 36, length: 4 }] })!;
    expect(sequence.rollPads).toEqual([0]);
    // Legacy MIDI 36+pad becomes natural pitch C4 on that pad.
    expect(sequence.roll).toEqual([{ step: 0, midi: 60, pad: 0, length: 4 }]);
    expect(rackPadRollDivision(sequence, 0)).toBe(4);
    expect(sequence.rollDivision).toBeUndefined();
    expect(sequence.steps[2]).toContain(1);
    expect(isRackSequence(sequence)).toBe(true);
  });
});
