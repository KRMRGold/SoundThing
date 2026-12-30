import { expect, test } from "vitest";
import { canClearCard, clearedCard, clearEffect, clearSequencer } from "../../src/audio/clearCard";
import { defaultDelay, defaultFilter } from "../../src/audio/routing";
import { isSequencerSettings } from "../../src/audio/sequencer";

test("sequencer clear empties every row at once, rows and lengths stay", () => {
  const cleared = clearSequencer({
    length: 16,
    groove: { amount: 1, offsets: Array(16).fill(0.1) },
    rows: [
      { cardId: "a", steps: [true, false, true, ...Array(13).fill(false)],
        velocities: [0.5, null, 0.8, ...Array(13).fill(null)], muted: true, chance: 50 },
      { cardId: "b", length: 8, steps: Array(8).fill(true),
        roll: [{ step: 0, length: 2, midi: 60, velocity: 1 }] },
      { cardId: "c", steps: Array(16).fill(true),
        effect: { mode: "lock", parameter: "feedback", lockValue: 40,
          locks: Array(16).fill(70) } },
    ],
  });
  expect(isSequencerSettings(cleared)).toBe(true);
  expect(cleared.rows).toHaveLength(3);
  expect(cleared.rows.map((row) => row.cardId)).toEqual(["a", "b", "c"]);
  expect(cleared.rows[1].steps).toHaveLength(8);
  for (const row of cleared.rows) {
    expect(row.steps.some(Boolean)).toBe(false);
    expect(row.roll).toBeUndefined();
    expect(row.velocities).toBeUndefined();
  }
  expect(cleared.rows[0].muted).toBeUndefined();
  expect(cleared.rows[0].chance).toBeUndefined();
  expect(cleared.rows[2].effect?.mode).toBe("lock");
  expect(cleared.rows[2].effect?.locks?.every((lock) => lock === null)).toBe(true);
  expect(cleared.groove).toBeUndefined();
});

test("effect clear resets knobs to factory, keeps type/mode and custom impulse", () => {
  expect(clearEffect({ ...defaultDelay, feedback: 90, mix: 80, bypass: true,
    outputGainDb: 4 })).toEqual(defaultDelay);
  const comb = clearEffect({ type: "comb", cutoff: 300, resonance: 4, bypass: true,
    comb: { frequency: 110, feedback: 95, damping: 90, polarity: -1,
      mode: "feedforward", mix: 20 } });
  expect(comb.type).toBe("comb");
  expect(comb.bypass).toBe(false);
  if (comb.type === "comb") expect(comb.comb?.frequency).toBe(220);
  const reverb = clearEffect({ type: "reverb",
    impulse: { sourceId: "hall", name: "hall.wav", start: 0, end: 2 },
    decay: 20, preDelayMs: 90, mix: 90, bypass: true });
  expect(reverb.type).toBe("reverb");
  if (reverb.type === "reverb") {
    expect(reverb.impulse).toEqual({ sourceId: "hall", name: "hall.wav", start: 0, end: 2 });
    expect(reverb.mix).toBe(30);
  }
  expect(clearEffect({ ...defaultFilter, cutoff: 200 })).toEqual(defaultFilter);
});

test("rack clear empties the groove, pads and sounds stay", () => {
  const cleared = clearedCard({ sourceId: "src", duration: 2, rack: {
    mode: "manual", sensitivity: 60, bpm: 120, beatDivision: 1, regions: 4,
    pads: [], playbackBpm: 140, stretch: true,
    samples: { 5: { sourceId: "kick", name: "kick.wav", start: 0, end: 0.4, volumeDb: 0 } },
    sequence: { length: 16, steps: [[0], [], [5], ...Array(13).fill([])],
      roll: [{ step: 0, length: 1, midi: 60, velocity: 1, pad: 0 }] },
  } });
  const rack = cleared.rack as { sequence: { steps: number[][]; roll?: unknown };
    samples?: unknown; playbackBpm?: number; stretch?: boolean };
  expect(rack.sequence.steps.every((step) => step.length === 0)).toBe(true);
  expect(rack.sequence.roll).toBeUndefined();
  expect(rack.samples).toBeDefined();
  expect(rack.playbackBpm).toBeUndefined();
  expect(rack.stretch).toBeUndefined();
});

test("sample clear resets playback/instrument, keeps root note and clears own sequence", () => {
  const cleared = clearedCard({ sourceId: "src", duration: 4,
    instrument: { rootNote: 45, polyphony: 2, hold: "gate", attack: 0.5,
      decay: 1, sustain: 0.2, release: 1, velocitySensitivity: 0.5, tune: 3 },
    ownSequence: { length: 16, rows: [{ cardId: "self", steps: Array(16).fill(true) }] } });
  expect(cleared.sampleStart).toBe(0);
  expect(cleared.sampleEnd).toBe(4);
  expect(cleared.playbackRate).toBe(1);
  expect(cleared.volumeDb).toBe(-6);
  const instrument = cleared.instrument as { rootNote: number; tune?: number; hold: string };
  expect(instrument.rootNote).toBe(45);
  expect(instrument.tune).toBeUndefined();
  expect(instrument.hold).toBe("play-through");
  const own = cleared.ownSequence as { rows: { steps: boolean[] }[] };
  expect(own.rows[0].steps.some(Boolean)).toBe(false);
});

test("chain clear empties cells, lanes stay; device/morph/crossfader get no button", () => {
  const cleared = clearedCard({ sourceId: "", duration: 0, pattern: {
    columns: [{ cells: [{ cardId: "a", beats: 1 }], lengthBeats: 4, stopped: true }],
    speed: 150, swing: 20, bpm: 128 } });
  const pattern = cleared.pattern as { columns: { cells: unknown[]; lengthBeats: number }[];
    speed?: number; bpm?: number };
  expect(pattern.columns[0].cells).toEqual([]);
  expect(pattern.columns[0].lengthBeats).toBe(4);
  expect(pattern.speed).toBeUndefined();
  expect(pattern.bpm).toBe(128);
  expect(canClearCard({ sourceId: "", duration: 0 })).toBe(true);
  expect(canClearCard({ sourceId: "", duration: 0, device: {} })).toBe(false);
  expect(canClearCard({ sourceId: "", duration: 0, morph: {} })).toBe(false);
  expect(canClearCard({ sourceId: "", duration: 0, crossfader: {} })).toBe(false);
});
