import { defaultBitcrush, defaultMultitap, defaultNoisify, type BitcrushSettings, type MultitapSettings, type NoisifySettings } from "./bespokeEffects";
import { defaultFreqShift, defaultGranularDelay, defaultSpectral, type FreqShiftSettings, type GranularDelaySettings, type SpectralSettings } from "./experimentalEffects";
import { defaultCompressor, defaultDistortion, defaultLimiter, type CompressorSettings, type DistortionSettings, type LimiterSettings } from "./dynamics";
import { defaultEq, type EqSettings } from "./eq";
import { defaultNoteEcho, type NoteEchoSettings } from "./noteEcho";
import { defaultNoteFx, type NoteFxSettings } from "./noteFx";
import { defaultGate, defaultPitchShift, type UtilityFxSettings } from "./utilityFx";
import { defaultRepeater, defaultWavefolder, type RepeaterSettings, type WavefolderSettings } from "./experimentalEffects";
import { delayDivisions, defaultDelay, defaultDucker, defaultFilter, type DelaySettings, type DuckerSettings, type EffectSettings, type FilterSettings } from "./routing";
import { defaultShuffler, type ShufflerSettings } from "./shuffler";

/**
 * Effect-card consolidation (0.243.0). Four pairs that were separate
 * Add-menu entries are now one card each with a mode:
 *  - Arpeggiator + Note Player → Note Player (already one card; the
 *    duplicate Add entry is gone, arp behavior when notes are wired).
 *  - Shuffler + Buffer repeater → Slicer (Shuffle / Stutter modes).
 *  - Delay + Multitap → Delay with a Taps knob (1 = classic delay,
 *    2–8 = multi-tap heads).
 *  - Distortion + Wavefolder → Drive (Clip / Fold modes).
 *  - Delay + Spectral delay + Granular delay → one Delay card
 *    (Echo / Spectral / Granular modes; Echo keeps the Taps knob).
 *  - Bitcrush + Noisify → Degrade (Crush / Noise modes).
 * The underlying settings types and audio engines are unchanged;
 * switching mode converts the settings, preserving the shared fields
 * (chance/reverse, feedback/mix, drive/tone/mix, bypass, output gain).
 */

export function slicerToStutter(settings: ShufflerSettings): RepeaterSettings {
  return { ...defaultRepeater, chance: settings.chance, reverse: settings.reverse,
    mix: settings.mix, outputGainDb: settings.outputGainDb, bypass: settings.bypass };
}
export function slicerToShuffle(settings: RepeaterSettings): ShufflerSettings {
  return { ...defaultShuffler, chance: settings.chance, reverse: settings.reverse,
    mix: settings.mix, outputGainDb: settings.outputGainDb, bypass: settings.bypass };
}

/** Delay → multi-tap: spacing keeps the echo time, feedback/mix carry. */
export function delayToMultitap(settings: DelaySettings, taps: number): MultitapSettings {
  return { ...defaultMultitap, taps: Math.min(8, Math.max(2, Math.round(taps))),
    spacing: Math.min(2, Math.max(0.125, settings.beats)),
    feedback: Math.min(85, settings.feedback), mix: settings.mix,
    outputGainDb: settings.outputGainDb, bypass: settings.bypass };
}
/** Multi-tap → classic delay at Taps 1: nearest division to spacing. */
export function multitapToDelay(settings: MultitapSettings): DelaySettings {
  const beats = delayDivisions.reduce((best, division) =>
    Math.abs(division.beats - settings.spacing) < Math.abs(best - settings.spacing)
      ? division.beats : best, delayDivisions[0].beats as DelaySettings["beats"]);
  return { ...defaultDelay, beats, feedback: settings.feedback, mix: settings.mix,
    outputGainDb: settings.outputGainDb, bypass: settings.bypass };
}

/** Clip → Fold: drive dB (0–36) maps to fold percent, tone/mix carry. */
export function driveToFold(settings: DistortionSettings): WavefolderSettings {
  return { ...defaultWavefolder, drive: Math.round(settings.drive / 36 * 100),
    tone: settings.tone, mix: settings.mix,
    outputGainDb: settings.outputGainDb, bypass: settings.bypass };
}
export function driveToClip(settings: WavefolderSettings): DistortionSettings {
  return { ...defaultDistortion, drive: Math.round(settings.drive / 100 * 36),
    tone: settings.tone, mix: settings.mix,
    outputGainDb: settings.outputGainDb, bypass: settings.bypass };
}

/** Delay family: Echo (delay/multitap) / Spectral / Granular modes.
 * Conversions keep feedback/mix/gain/bypass and approximate the echo
 * time (beats at a 120 BPM reference = 500 ms per beat). */
export type DelayMode = "echo" | "spectral" | "granular";
export type DelayFamilySettings = DelaySettings | MultitapSettings | SpectralSettings | GranularDelaySettings;
export function delayModeOf(settings: DelayFamilySettings): DelayMode {
  return settings.type === "spectral" ? "spectral" : settings.type === "granularDelay" ? "granular" : "echo";
}
function delayTimeMs(settings: DelayFamilySettings): number {
  return settings.type === "delay" ? settings.beats * 500
    : settings.type === "multitap" ? settings.spacing * 500 : settings.time;
}
export function convertDelayMode(settings: DelayFamilySettings, mode: DelayMode): DelayFamilySettings {
  if (delayModeOf(settings) === mode) return settings;
  const shared = { feedback: Math.min(85, settings.feedback), mix: settings.mix,
    outputGainDb: settings.outputGainDb, bypass: settings.bypass };
  const ms = delayTimeMs(settings);
  if (mode === "spectral") return { ...defaultSpectral, ...shared, time: Math.min(1500, Math.max(10, Math.round(ms))) };
  if (mode === "granular") return { ...defaultGranularDelay, ...shared, feedback: settings.feedback,
    time: Math.min(4000, Math.max(20, Math.round(ms))) };
  const beats = delayDivisions.reduce((best, division) =>
    Math.abs(division.beats * 500 - ms) < Math.abs(best * 500 - ms) ? division.beats : best,
    delayDivisions[0].beats as DelaySettings["beats"]);
  return { ...defaultDelay, ...shared, beats };
}

/** Degrade: Crush (bitcrush) / Noise (noisify) modes. Mix/gain/bypass
 * carry; the character knob maps rate↔color brightness. */
export function degradeToNoise(settings: BitcrushSettings): NoisifySettings {
  return { ...defaultNoisify, color: Math.min(16000, Math.max(200, settings.rate)),
    mix: settings.mix, outputGainDb: settings.outputGainDb, bypass: settings.bypass };
}
export function degradeToCrush(settings: NoisifySettings): BitcrushSettings {
  return { ...defaultBitcrush, rate: Math.min(48000, Math.max(500, settings.color)),
    mix: settings.mix, outputGainDb: settings.outputGainDb, bypass: settings.bypass };
}

export type { EffectSettings };

/** 0.292.0 easy merges: related cards become modes of one card.
 * Engines/settings types stay; switching converts and carries shared
 * fields (mix/gain/bypass and the closest musical equivalent). */
export function notePlayerToEcho(s: NoteFxSettings): NoteEchoSettings {
  return { ...defaultNoteEcho, beats: s.beats as NoteEchoSettings["beats"], bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function noteEchoToPlayer(s: NoteEchoSettings): NoteFxSettings {
  return { ...defaultNoteFx, beats: (s.beats > 1 ? 1 : s.beats) as NoteFxSettings["beats"], bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function pitchToFreq(s: UtilityFxSettings): FreqShiftSettings {
  const hz = Math.round(440 * (2 ** ((s.semitones + s.fine / 100) / 12) - 1));
  return { ...defaultFreqShift, shiftHz: Math.max(-2000, Math.min(2000, hz)), mix: s.mix, bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function freqToPitch(s: FreqShiftSettings): UtilityFxSettings {
  const semitones = Math.max(-12, Math.min(12, Math.round(12 * Math.log2(Math.max(20, 440 + s.shiftHz) / 440))));
  return { ...defaultPitchShift, semitones, mix: s.mix, bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function driveToCrush(s: DistortionSettings): BitcrushSettings {
  return { ...defaultBitcrush, mix: s.mix, bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function driveToNoise(s: DistortionSettings): NoisifySettings {
  return { ...defaultNoisify, mix: s.mix, bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function degradeToDrive(s: BitcrushSettings | NoisifySettings): DistortionSettings {
  return { ...defaultDistortion, mix: s.mix, bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function filterToEq(s: FilterSettings): EqSettings {
  return { ...structuredClone(defaultEq), bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function eqToFilter(s: EqSettings): FilterSettings {
  return { ...defaultFilter, bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function compressorToLimiter(s: CompressorSettings): LimiterSettings {
  return { ...defaultLimiter, ceiling: s.threshold >= -12 ? s.threshold : defaultLimiter.ceiling, release: s.release, bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function limiterToCompressor(s: LimiterSettings): CompressorSettings {
  return { ...defaultCompressor, threshold: s.ceiling <= -12 ? s.ceiling : defaultCompressor.threshold, release: s.release, bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function gateToDucker(s: UtilityFxSettings, mode: "sidechain" | "rhythm"): DuckerSettings {
  return { ...defaultDucker, mode, amount: Math.min(100, s.range), releaseMs: Math.max(10, Math.min(2000, s.release)), bypass: s.bypass, outputGainDb: s.outputGainDb };
}
export function duckerToGate(s: DuckerSettings): UtilityFxSettings {
  return { ...defaultGate, range: Math.min(80, s.amount), release: Math.max(5, Math.min(2000, s.releaseMs)), bypass: s.bypass, outputGainDb: s.outputGainDb };
}
