import { expect, test } from "vitest";
import {
  isClockRate, isTimeSignature, meterBeatsPerBar, normalizeClockRate,
  normalizeTimeSignature, planLoopStart, TempoClock,
} from "../../src/audio/tempo";
import { normalizeRackSequence, normalizeSequencerSettings, isSequencerSettings, isRackSequence } from "../../src/audio/sequencer";
import { pairedWindow } from "../../src/audio/pairedCapture";
import { planOfflineEvents } from "../../src/audio/offlineEvents";

test("odd meters: 7/8 bars are 3.5 beats for launch, count-in and capture windows", () => {
  expect(meterBeatsPerBar({ beats: 7, unit: 8 })).toBe(3.5);
  expect(meterBeatsPerBar({ beats: 3, unit: 4 })).toBe(3);
  expect(isTimeSignature({ beats: 7, unit: 8 })).toBe(true);
  expect(isTimeSignature({ beats: 7, unit: 3 })).toBe(false);
  expect(normalizeTimeSignature({ beats: 99, unit: 4 })).toEqual({ beats: 4, unit: 4 });

  const clock = new TempoClock(120);
  clock.setMeter({ beats: 7, unit: 8 });
  clock.anchor(0);
  // Bar launch lands on 3.5-beat boundaries, not 4.
  expect(clock.launch(0.1, "bar")).toEqual({ time: 1.75, beat: 3.5 });
  expect(clock.launch(1.8, "bar").beat).toBe(7);
  const planned = planLoopStart(clock, 0.1, 1, true);
  expect(planned.beat % 3.5).toBe(0);
  expect(planned.countInTimes.length).toBe(7); // eighth-note clicks across the 7/8 bar
  expect(pairedWindow(10.4, 2, 3.5)).toEqual({ startBeat: 3.5, endBeat: 10.5 });
});

test("tempo ramp preserves phase: beatAt/timeAt stay exact inverses through the glide", () => {
  const clock = new TempoClock(120);
  clock.anchor(0);
  clock.rampTo(60, 8, 0); // 120 -> 60 over 8 beats
  expect(clock.bpmAtBeat(0)).toBe(120);
  expect(clock.bpmAtBeat(4)).toBe(90);
  expect(clock.bpmAtBeat(8)).toBe(60);
  expect(clock.bpmAtBeat(20)).toBe(60);
  for (const beat of [0, 1, 2.5, 4, 7.9, 8, 12]) {
    expect(clock.beatAt(clock.timeAt(beat))).toBeCloseTo(beat, 9);
  }
  // Slowing down: 8 beats take longer than 4s (120bpm) and the
  // relationship between positions never jumps.
  expect(clock.timeAt(8)).toBeGreaterThan(4);
  expect(clock.timeAt(8)).toBeCloseTo(60 / -7.5 * Math.log(60 / 120), 9);
  // Bar launch during the ramp still lands on the grid.
  const launch = clock.launch(clock.timeAt(5.2), "bar");
  expect(launch.beat).toBe(8);
  expect(launch.time).toBeCloseTo(clock.timeAt(8), 9);
  // Instant change mid-ramp keeps the current beat.
  const at = clock.timeAt(4);
  clock.change(100, at);
  expect(clock.beatAt(at)).toBeCloseTo(4, 9);
  expect(clock.ramping).toBe(false);
});

test("independent clock rates normalize, validate and survive settings round-trips", () => {
  expect(isClockRate(3 / 4)).toBe(true);
  expect(isClockRate(0.8)).toBe(false);
  expect(normalizeClockRate(1)).toBeUndefined();
  const seq = normalizeSequencerSettings({ rows: [], length: 16, clockRate: 3 / 4 });
  expect(seq.clockRate).toBe(0.75);
  expect(isSequencerSettings(seq)).toBe(true);
  expect(normalizeSequencerSettings({ rows: [], length: 16, clockRate: 0.8 }).clockRate).toBeUndefined();
  const rack = normalizeRackSequence({
    length: 16, clockRate: 2 / 3,
    steps: Array.from({ length: 16 }, (_, step) => step === 0 ? [0] : []),
  });
  expect(rack?.clockRate).toBeCloseTo(2 / 3);
  expect(isRackSequence(rack)).toBe(true);
});

test("fast export honors a sequencer clock rate (3/4 clock = longer steps)", () => {
  const buffer = { duration: 1, sampleRate: 48000, numberOfChannels: 1,
    getChannelData: () => new Float32Array(48000) } as unknown as AudioBuffer;
  const sound = { id: "s1", position: { x: 0, y: 0 }, data: {
    sourceId: "src", sourceName: "hit.wav", duration: 1, waveform: [],
    sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1, loop: false,
    playbackRate: 1, volumeDb: 0, instrument: { rootNote: 60 },
  } } as never;
  const seqNode = (clockRate?: number) => ({ id: "seq", position: { x: 0, y: 0 }, data: {
    sourceId: "", sourceName: "Sequencer", duration: 0, waveform: [],
    sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0, loop: false,
    playbackRate: 1, volumeDb: 0, sequencePlaying: true,
    sequencer: { length: 16, ...(clockRate && { clockRate }),
      rows: [{ cardId: "s1", steps: Array.from({ length: 16 }, (_, i) => i % 4 === 0) }] },
  } }) as never;
  const plain = planOfflineEvents([sound, seqNode()], 2, 120, () => buffer, true);
  const slow = planOfflineEvents([sound, seqNode(3 / 4)], 2, 120, () => buffer, true);
  const times = (plan: typeof plain) => plan.events.map((event) => event.time).sort((a, b) => a - b);
  expect(times(plain).slice(0, 3)).toEqual([0, 0.5, 1]);
  // 3/4 clock at 120 BPM = 90 BPM steps: quarter notes every 2/3s.
  expect(times(slow)[1]).toBeCloseTo(2 / 3, 9);
  expect(times(slow)[2]).toBeCloseTo(4 / 3, 9);
});
