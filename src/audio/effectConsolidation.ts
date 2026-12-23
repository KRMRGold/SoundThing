import { defaultBitcrush, defaultMultitap, defaultNoisify, type BitcrushSettings, type MultitapSettings, type NoisifySettings } from "./bespokeEffects";
import { defaultGranularDelay, defaultSpectral, type GranularDelaySettings, type SpectralSettings } from "./experimentalEffects";
import { defaultDistortion, type DistortionSettings } from "./dynamics";
import { defaultRepeater, defaultWavefolder, type RepeaterSettings, type WavefolderSettings } from "./experimentalEffects";
import { delayDivisions, defaultDelay, type DelaySettings, type EffectSettings, type RoutingGraph } from "./routing";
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
 * The underlying settings types and audio engines are unchanged, so
 * old projects load as-is; switching mode converts the settings,
 * preserving the shared fields (chance/reverse, feedback/mix,
 * drive/tone/mix, bypass, output gain). Default card names migrate
 * on load (Shuffler 1 → Slicer 1, …); user-renamed cards keep names.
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

const renamedDefaults: Record<string, string> = {
  Shuffler: "Slicer", Repeater: "Slicer", "Buffer repeater": "Slicer",
  Multitap: "Delay", Distortion: "Drive", Wavefolder: "Drive",
  Arpeggiator: "Note Player", NoteEcho: "Note Echo",
  Spectral: "Delay", "Spectral delay": "Delay", "Granular delay": "Delay",
  Bitcrush: "Degrade", Noisify: "Degrade", Envelope: "Envelope follower",
};

/** Migrate untouched default names ("Shuffler 1" → "Slicer 1"),
 * renumbering within the consolidated family so two merged cards
 * never collide. Custom names are left alone. */
export function migrateConsolidatedNames(routing: RoutingGraph | undefined): RoutingGraph | undefined {
  if (!routing) return routing;
  const groups = [routing.filters, routing.delays, routing.reverbs, routing.duckers,
    routing.dynamics, routing.eqs, routing.resonators, routing.tapes, routing.synths,
    routing.shufflers, routing.granulators, routing.multitaps, routing.bitcrushes,
    routing.noisifies, routing.noteEchoes, routing.noteFxs, routing.vocoders,
    routing.spectrals, routing.wavefolders, routing.repeaters, routing.freqShifters, routing.granularDelays, routing.crossSynths, routing.physicals, routing.buses, routing.modulators]
    .filter((group) => Boolean(group)) as { name: string }[][];
  const taken = new Set(groups.flatMap((group) => group.map((card) => card.name)));
  let changed = false;
  const next = { ...routing };
  const renameGroup = <T extends { name: string }>(group: T[] | undefined): T[] | undefined =>
    group?.map((card) => {
      const match = /^(.+?) (\d+)$/.exec(card.name);
      const base = match && renamedDefaults[match[1]];
      if (!base) return card;
      let index = Number(match[2]);
      while (taken.has(`${base} ${index}`)) index += 1;
      taken.delete(card.name);
      taken.add(`${base} ${index}`);
      changed = true;
      return { ...card, name: `${base} ${index}` };
    });
  next.filters = renameGroup(routing.filters)!;
  next.delays = renameGroup(routing.delays);
  next.reverbs = renameGroup(routing.reverbs);
  next.duckers = renameGroup(routing.duckers);
  next.dynamics = renameGroup(routing.dynamics);
  next.eqs = renameGroup(routing.eqs);
  next.resonators = renameGroup(routing.resonators);
  next.tapes = renameGroup(routing.tapes);
  next.synths = renameGroup(routing.synths);
  next.shufflers = renameGroup(routing.shufflers);
  next.granulators = renameGroup(routing.granulators);
  next.multitaps = renameGroup(routing.multitaps);
  next.bitcrushes = renameGroup(routing.bitcrushes);
  next.noisifies = renameGroup(routing.noisifies);
  next.noteEchoes = renameGroup(routing.noteEchoes);
  next.noteFxs = renameGroup(routing.noteFxs);
  next.vocoders = renameGroup(routing.vocoders);
  next.spectrals = renameGroup(routing.spectrals);
  next.wavefolders = renameGroup(routing.wavefolders);
  next.repeaters = renameGroup(routing.repeaters);
  next.freqShifters = renameGroup(routing.freqShifters);
  next.granularDelays = renameGroup(routing.granularDelays);
  next.crossSynths = renameGroup(routing.crossSynths);
  next.physicals = renameGroup(routing.physicals);
  next.buses = renameGroup(routing.buses);
  next.modulators = renameGroup(routing.modulators);
  return changed ? next : routing;
}

export type { EffectSettings };
