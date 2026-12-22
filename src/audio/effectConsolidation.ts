import { defaultMultitap, type MultitapSettings } from "./bespokeEffects";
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

const renamedDefaults: Record<string, string> = {
  Shuffler: "Slicer", Repeater: "Slicer", "Buffer repeater": "Slicer",
  Multitap: "Delay", Distortion: "Drive", Wavefolder: "Drive",
  Arpeggiator: "Note Player", NoteEcho: "Note Echo",
  Spectral: "Spectral delay", Envelope: "Envelope follower",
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
    routing.spectrals, routing.wavefolders, routing.repeaters, routing.freqShifters, routing.granularDelays, routing.modulators]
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
  next.modulators = renameGroup(routing.modulators);
  return changed ? next : routing;
}

export type { EffectSettings };
