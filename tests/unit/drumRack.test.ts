import { expect, test } from "vitest";
import { detectOnsets, makePad, midiNoteForPad, normalizeDrumRack, padAudible, sameRackVoiceSettings, moveRackPad, insertRackSlice, rackSlices, padForMidiNote, padsPerPage, padStepAction, padUsesGate, rackPadCount, sliceRack, visibleDrumPads } from "../../src/audio/drumRack";

test("detects isolated click attacks across channels to within 10 ms and ignores silence", () => {
  for (const rate of [24_000, 44_100, 48_000]) {
    const stereo = [new Float32Array(rate * 2), new Float32Array(rate * 2)];
    expect(detectOnsets(stereo, rate, 0, 2, 60)).toEqual([]);
    const hits = [0.093, 0.305, 0.637, 1.356, 1.801];
    hits.forEach((time, index) => {
      for (let i = 0; i < rate * 0.005; i += 1) {
        stereo[index % 2][Math.round(time * rate) + i] = Math.sin(2 * Math.PI * i * 660 / rate) * 0.75;
      }
    });
    const markers = detectOnsets(stereo, rate, 0.2, 1.6, 60);
    expect(markers).toHaveLength(3);
    markers.forEach((time, index) => expect(Math.abs(time - hits[index + 1])).toBeLessThan(0.01));
  }
});

test("sensitivity admits quieter attacks and the loudest 15 additional attacks fit the rack", () => {
  const rate = 24_000;
  const samples = new Float32Array(rate * 3);
  for (let index = 1; index <= 20; index += 1) samples[rate * index / 10] = index % 2 === 0 ? 0.75 : 0.25;
  expect(detectOnsets([samples], rate, 0, 3, 0)).toHaveLength(10);
  expect(detectOnsets([samples], rate, 0, 3, 100)).toHaveLength(padsPerPage - 1);
});

test("creates ordered beat and equal markers and clamps imported manual pads", () => {
  const initial = normalizeDrumRack(undefined, 0.25, 2.25);
  const beat = sliceRack({ ...initial, mode: "beat", bpm: 120, beatDivision: 1 }, 0.25, 2.25);
  expect(beat.pads.map(({ start }) => start)).toEqual([0.25, 0.75, 1.25, 1.75]);
  const regions = sliceRack({ ...beat, mode: "region", regions: 3 }, 0.25, 2.25);
  expect(regions.pads[1].start).toBeCloseTo(0.25 + 2 / 3);
  const manual = normalizeDrumRack({ ...regions, mode: "manual", pads: [makePad(2.25), makePad(1.5), makePad(0.75), makePad(0.752), makePad(-20)] }, 0.25, 2.25);
  expect(manual.pads.map(({ start }) => start)).toEqual([0.75, 1.5]);
  expect(normalizeDrumRack({ ...manual, pads: [makePad(0.125), manual.pads[1]] }, 0.25, 2.25)
    .pads.map(({ start }) => start)).toEqual([0.125, 1.5]);
});

test("slicing opens complete banks and preserves existing MIDI notes through pad 92", () => {
  const rack = normalizeDrumRack(undefined, 0, 4);
  const sliced = sliceRack({ ...rack, mode: "region", regions: 20 }, 0, 4);
  expect(sliced.pads).toHaveLength(20);
  expect(rackPadCount(sliced)).toBe(32);
  const sampleRate = 24_000;
  const samples = new Float32Array(sampleRate * 4);
  for (let hit = 1; hit <= 20; hit += 1) samples[hit * 2400] = 0.8;
  const audio = { sampleRate, numberOfChannels: 1, getChannelData: () => samples } as AudioBuffer;
  const detected = sliceRack(rack, 0, 4, audio);
  expect(detected.pads).toHaveLength(21);
  expect(rackPadCount(detected)).toBe(32);
  expect(rackPadCount(normalizeDrumRack({ ...rack, padCount: 92 }, 0, 4))).toBe(96);
  // 32 pads always show: a fresh or legacy 16-pad rack counts 32, larger
  // racks round up to a full visible page, and 32 needs no padCount field.
  expect(visibleDrumPads).toBe(32);
  expect(rackPadCount(rack)).toBe(32);
  expect(rack.padCount).toBeUndefined();
  expect(rackPadCount(normalizeDrumRack({ ...rack, padCount: 16 }, 0, 4))).toBe(32);
  expect(rackPadCount(normalizeDrumRack({ ...rack, padCount: 48 }, 0, 4))).toBe(64);
  const notes = Array.from({ length: 96 }, (_, index) => midiNoteForPad(index));
  expect(notes.slice(0, 92)).toEqual(Array.from({ length: 92 }, (_, index) => index + 36));
  expect(notes.slice(92)).toEqual([32, 33, 34, 35]);
  expect(notes.map(padForMidiNote)).toEqual(Array.from({ length: 96 }, (_, index) => index));
});

test("pads inherit the rack mode unless they explicitly choose Trigger or Gate", () => {
  const rack = normalizeDrumRack(undefined, 0, 1);
  expect(padUsesGate(rack, makePad(0))).toBe(false);
  expect(padUsesGate(rack, { gate: true })).toBe(true);
  expect(padUsesGate({ ...rack, triggerMode: "gate" }, makePad(0))).toBe(true);
  expect(padUsesGate({ ...rack, triggerMode: "gate" }, { gate: false })).toBe(false);
});


test("sequencer steps follow the pad trigger mode", () => {
  // Trigger: fire every on-step, ring through off-steps.
  expect([true, true, false].map((on) => padStepAction("trigger", false, on)))
    .toEqual(["fire", "fire", "none"]);
  // Gate/Loop: fire once, hold across tied on-steps, release on off.
  for (const mode of ["gate", "loop"] as const) {
    expect(padStepAction(mode, false, true)).toBe("fire");
    expect(padStepAction(mode, true, true)).toBe("hold");
    expect(padStepAction(mode, true, false)).toBe("release");
    expect(padStepAction(mode, false, false)).toBe("none");
  }
});

test("pad solo is rack-local, mute wins, and mix settings move with the sound", () => {
  const rack = sliceRack({ ...normalizeDrumRack(undefined, 0, 4), mode: "region", regions: 2 }, 0, 4);
  const mixed = { ...rack, pads: [{ ...rack.pads[0], solo: true }, { ...rack.pads[1], muted: true }] };
  expect(sameRackVoiceSettings(rack, mixed)).toBe(true);
  expect([0, 1].map(i => padAudible(mixed, i, 4))).toEqual([true, false]);
  const moved = moveRackPad(mixed, 0, 1, 4);
  expect([0, 1].map(i => padAudible(moved, i, 4))).toEqual([false, true]);
  expect(padAudible({ ...mixed, pads: [{ ...mixed.pads[0], muted: true }, mixed.pads[1]] }, 0, 4)).toBe(false);
});

test("pad sequence is populated audible pads in slot order with pitch-adjusted timing", async () => {
  const { rackPadSequence } = await import("../../src/audio/drumRack");
  const base = sliceRack({ ...normalizeDrumRack(undefined, 0, 4), mode: "region", regions: 4 }, 0, 4);
  const rack = { ...base, pads: base.pads.map((pad, i) =>
    i === 1 ? { ...pad, muted: true } : i === 2 ? { ...pad, tune: 12 } : pad) };
  const sequence = rackPadSequence(rack, 4, "src");
  expect(sequence.map(({ index }) => index)).toEqual([0, 2, 3]);
  expect(sequence.map(({ seconds }) => seconds)).toEqual([1, 0.5, 1]);
  expect(sequence.every(({ sourceId }) => sourceId === "src")).toBe(true);
  const solo = { ...base, pads: base.pads.map((pad, i) => i === 3 ? { ...pad, solo: true } : pad) };
  expect(rackPadSequence(solo, 4, "src").map(({ index }) => index)).toEqual([3]);
});

test("inserting a slice after pad 2 makes it pad 3 and shifts later pads, samples and groove up", () => {
  const base = sliceRack({ ...normalizeDrumRack(undefined, 0, 4), mode: "region", regions: 4 }, 0, 4);
  const rack = { ...base,
    samples: { 2: { sourceId: "kick", name: "kick.wav", start: 0, end: 0.5, volumeDb: -3, choke: 1 } },
    sequence: { length: 16, steps: Array.from({ length: 16 }, (_, step) =>
      step === 0 ? [1, 2, 3] : []), euclid: { 2: { hits: 3, rotation: 0, probability: 100, seed: 1 } } } };
  const inserted = insertRackSlice(rack, 2, { start: 1.5, end: 2, volumeDb: 0, choke: 0 }, 4);
  expect(Object.values(rackSlices(inserted, 4)).map(({ start, end }) => [start, end]))
    .toEqual([[0, 1], [1, 2], [1.5, 2], [2, 3], [3, 4]]);
  expect(inserted.samples?.[2]).toBeUndefined();
  expect(inserted.samples?.[3]?.name).toBe("kick.wav");
  expect(inserted.sequence?.steps[0]).toEqual([1, 3, 4]);
  expect(inserted.sequence?.euclid?.[3]).toEqual({ hits: 3, rotation: 0, probability: 100, seed: 1 });
});

test("overall rack BPM rates every pad and Stretch persists", async () => {
  const { rackPlaybackBpm, rackTempoRate, rackPadSequence } = await import("../../src/audio/drumRack");
  const base = sliceRack({ ...normalizeDrumRack(undefined, 0, 4), mode: "region", regions: 4, bpm: 120 }, 0, 4);
  expect(rackPlaybackBpm(base)).toBe(120);
  expect(rackTempoRate(base)).toBe(1);
  const faster = normalizeDrumRack({ ...base, playbackBpm: 180, stretch: true }, 0, 4);
  expect(faster.playbackBpm).toBe(180);
  expect(faster.stretch).toBe(true);
  expect(rackTempoRate(faster)).toBe(1.5);
  expect(rackPadSequence(faster, 4, "src").map(({ seconds }) => seconds))
    .toEqual([2 / 3, 2 / 3, 2 / 3, 2 / 3]);
  // Playing at the actual BPM stores nothing; junk values drop.
  expect(normalizeDrumRack({ ...base, playbackBpm: 120 }, 0, 4).playbackBpm).toBeUndefined();
  expect(normalizeDrumRack({ ...base, playbackBpm: 9999 }, 0, 4).playbackBpm).toBeUndefined();
  // Tempo edits are mix edits: they must not choke held pad voices.
  expect(sameRackVoiceSettings(base, faster)).toBe(true);
});
