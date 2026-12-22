import { expect, test } from "vitest";
import { defaultRecorder, isRecorderSettings } from "../../src/audio/recorder";
import { migrateRecorderCards } from "../../src/storage/recorderMigration";
import { normalizePlayhead, playheadPositionAt } from "../../src/audio/playheads";
import type { RoutingGraph } from "../../src/audio/routing";
import type { StoredSoundThing } from "../../src/storage/workspace";

const sound = (id: string): StoredSoundThing => ({
  id, sourceId: `${id}-src`, sourceName: `${id}.wav`, duration: 4, waveform: [0.5],
  position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: true,
  sampleStart: 0, sampleEnd: 4, loopStart: 0, loopEnd: 4, mode: "sound",
} as StoredSoundThing);

test("legacy recorder settings still validate for migration", () => {
  expect(isRecorderSettings(defaultRecorder)).toBe(true);
  expect(isRecorderSettings({ ...defaultRecorder, feedback: 100 })).toBe(false);
});

test("recorded tape tracks become sound cards, empty decks drop", () => {
  const routing: RoutingGraph = {
    filters: [{ id: "filter", name: "Filter 1", position: { x: 900, y: 0 },
      settings: { type: "lowpass", cutoff: 900, resonance: 0.7, bypass: false } }],
    recorders: [
      { id: "deck", name: "Recorder 1", position: { x: 0, y: 900 }, color: "green",
        settings: { ...defaultRecorder, loopStart: 1, loopEnd: 5, speed: 50,
          tracks: defaultRecorder.tracks.map((track, index) => index === 0
            ? { ...track, sourceId: "tape-a", peaks: [0.5], level: 50, pan: -50 }
            : index === 2 ? { ...track, sourceId: "tape-c", peaks: [0.25], muted: true }
            : track) } },
      { id: "empty-deck", name: "Recorder 2", position: { x: 0, y: 1800 },
        settings: { ...defaultRecorder } },
    ],
    routes: [
      { soundId: "bass", filterId: "deck" },
      { soundId: "deck", filterId: "filter" },
      { soundId: "bass", filterId: "empty-deck" },
    ],
    masterSends: ["deck"],
    modulations: [{ sourceId: "lfo", targetId: "deck", parameter: "recorderSpeed" }],
    modulators: [{ id: "lfo", name: "LFO 1", position: { x: 0, y: 0 },
      settings: { type: "lfo", shape: "sine", rate: 1, depth: 50, bypass: false } }],
  };
  const { value, converted, dropped } = migrateRecorderCards({
    soundThings: [sound("bass")], routing,
    scenes: [{ name: "A", cards: ["bass", "deck", "empty-deck"] }],
  });
  expect(converted).toBe(2);
  expect(dropped).toBe(1);
  expect(value.routing?.recorders).toBeUndefined();
  const cards = value.soundThings.filter((card) => card.id.startsWith("deck"));
  expect(cards.map((card) => card.id)).toEqual(["deck", "deck-track-3"]);
  expect(cards[0]).toMatchObject({ sourceId: "tape-a", sampleStart: 1, sampleEnd: 5,
    loop: true, playbackRate: 0.5, pan: -0.5, color: "green" });
  expect(cards[0].volumeDb).toBeCloseTo(-6, 0);
  expect(cards[1]).toMatchObject({ sourceId: "tape-c", muted: true,
    sourceName: "Recorder 1 track 3" });
  // Incoming recording feed dropped; outgoing wires move to both tracks.
  expect(value.routing?.routes).toEqual([
    { soundId: "deck", filterId: "filter" },
    { soundId: "deck-track-3", filterId: "filter" },
  ]);
  expect(value.routing?.masterSends).toEqual(["deck", "deck-track-3"]);
  expect(value.routing?.modulations).toBeUndefined();
  expect(value.scenes?.[0].cards).toEqual(["bass", "deck", "deck-track-3"]);
});

test("extra-head playhead phase normalizes and offsets position", () => {
  const head = normalizePlayhead({ start: 0, end: 1, speed: 1, direction: 1, pan: 0, phase: 0.5 });
  expect(head?.phase).toBe(0.5);
  expect(playheadPositionAt(head!, 4, 0)).toBe(2);
  expect(playheadPositionAt(head!, 4, 1)).toBe(3);
  expect(normalizePlayhead({ start: 0, end: 1, speed: 1, direction: 1, pan: 0, phase: 0 }))
    .not.toHaveProperty("phase");
});
