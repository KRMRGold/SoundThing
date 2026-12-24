import { describe, expect, it } from "vitest";
import { compressorToLimiter, degradeToDrive, driveToCrush, duckerToGate, eqToFilter, filterToEq, freqToPitch, gateToDucker, limiterToCompressor, noteEchoToPlayer, notePlayerToEcho, pitchToFreq } from "../../src/audio/effectConsolidation";
import { defaultBitcrush } from "../../src/audio/bespokeEffects";
import { defaultCompressor, defaultDistortion, defaultLimiter } from "../../src/audio/dynamics";
import { defaultEq } from "../../src/audio/eq";
import { defaultFreqShift } from "../../src/audio/experimentalEffects";
import { defaultNoteEcho } from "../../src/audio/noteEcho";
import { defaultNoteFx } from "../../src/audio/noteFx";
import { defaultDucker, defaultFilter } from "../../src/audio/routing";
import { defaultGate, defaultPitchShift } from "../../src/audio/utilityFx";

describe("easy card merges", () => {
  it("converts every merged family carrying shared fields", () => {
    expect(notePlayerToEcho({ ...defaultNoteFx, bypass: true }).type).toBe("noteEcho");
    expect(noteEchoToPlayer({ ...defaultNoteEcho, beats: 2 }).beats).toBe(1);
    expect(pitchToFreq({ ...defaultPitchShift, semitones: 12 }).shiftHz).toBe(440);
    expect(freqToPitch({ ...defaultFreqShift, shiftHz: 440 }).semitones).toBe(12);
    expect(driveToCrush({ ...defaultDistortion, mix: 40 }).mix).toBe(40);
    expect(degradeToDrive({ ...defaultBitcrush, mix: 30 }).mix).toBe(30);
    expect(filterToEq(defaultFilter).type).toBe("eq");
    expect(eqToFilter(defaultEq).type).toBe("lowpass");
    expect(compressorToLimiter({ ...defaultCompressor, threshold: -6 }).ceiling).toBe(-6);
    expect(limiterToCompressor({ ...defaultLimiter, ceiling: -3 }).threshold).toBe(defaultCompressor.threshold);
    expect(compressorToLimiter(defaultCompressor).ceiling).toBe(defaultLimiter.ceiling);
    expect(gateToDucker(defaultGate, "rhythm").mode).toBe("rhythm");
    expect(duckerToGate(defaultDucker).family).toBe("gate");
  });
});
