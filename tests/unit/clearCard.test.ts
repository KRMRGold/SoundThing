import { expect, test } from "vitest";
import { canClearCard, clearedCard, clearSequencer } from "../../src/audio/clearCard";
import { isSequencerSettings } from "../../src/audio/sequencer";

test("sequencer clear empties every row at once, settings stay", () => {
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
  expect(cleared.rows[1].steps).toHaveLength(8);
  for (const row of cleared.rows) {
    expect(row.steps.some(Boolean)).toBe(false);
    expect(row.roll).toBeUndefined();
    expect(row.velocities).toBeUndefined();
  }
  // Pattern only: row settings and groove are not settings to reset.
  expect(cleared.rows[0].muted).toBe(true);
  expect(cleared.rows[0].chance).toBe(50);
  expect(cleared.rows[2].effect?.locks?.every((lock) => lock === null)).toBe(true);
  expect(cleared.groove).toBeDefined();
});

test("rack clear empties groove steps/rolls, pads and BPM/Stretch stay", () => {
  const cleared = clearedCard({ rack: {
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
  expect(rack.playbackBpm).toBe(140);
  expect(rack.stretch).toBe(true);
});

test("sample card clear touches only its bottom sequence", () => {
  const cleared = clearedCard({
    ownSequence: { length: 16, rows: [{ cardId: "self", steps: Array(16).fill(true) }] } });
  expect(Object.keys(cleared)).toEqual(["ownSequence"]);
  const own = cleared.ownSequence as { rows: { steps: boolean[] }[] };
  expect(own.rows[0].steps.some(Boolean)).toBe(false);
});

test("only pattern cards get Clear", () => {
  expect(canClearCard({ sequencer: { length: 16, rows: [] } })).toBe(true);
  expect(canClearCard({ ownSequence: { length: 16, rows: [] } })).toBe(true);
  expect(canClearCard({ rack: {} as never })).toBe(true);
  // Effect/modulator/blank/sample-without-sequence/Chain: no button.
  expect(canClearCard({})).toBe(false);
  expect(clearedCard({})).toEqual({});
});
