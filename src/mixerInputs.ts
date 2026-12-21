import type { SoundThingNode } from "./cardTypes";
import type { RoutingGraph } from "./audio/routing";
import type { LiveMix } from "./audio/cardMixer";
import type { Crossfader } from "./audio/crossfader";
import type { ModulationClock, ParameterId } from "./audio/modulation";

type BaseValue = { base: number; min?: number; max?: number };

// Derive audio inputs from the whole patch, including hidden device children.
// Only patches with modulation links need the per-sound parameter maps.
export function mixerInputs(cards: readonly SoundThingNode[], routing: RoutingGraph | undefined,
  masterBpm: number, readClock: () => ModulationClock) {
  const links = routing?.modulations ?? [];
  const sources = routing?.modulators ?? [];
  const active = new Set<string>();
  const mix = new Map<string, LiveMix>();
  const faders = new Map<string, Crossfader>();
  const levels = new Map<string, number>();
  const values = new Map<string, Map<ParameterId, BaseValue>>();

  for (const { id, data } of cards) {
    if (data.crossfader) faders.set(id, data.crossfader);
    if (!data.sourceId) continue;
    active.add(id);
    const rate = data.loop && data.tempo?.sync === "repitch"
      ? masterBpm / data.tempo.originalBpm : data.playbackRate;
    mix.set(id, {
      stretchSemitones: data.stretch && !data.rack ? -12 * Math.log2(rate) : 0,
      pan: data.pan, width: data.width, muted: data.muted, solo: data.solo,
      samplePitch: data.rack ? undefined : data.samplePitch,
    });
    if (!links.length) continue;
    levels.set(id, data.volumeDb);
    const params = new Map<ParameterId, BaseValue>([
      ["sampleStart", { base: data.sampleStart, min: 0, max: data.duration }],
      ["sampleEnd", { base: data.sampleEnd, min: 0, max: data.duration }],
    ]);
    const instrument = data.instrument;
    if (instrument) {
      params.set("attack", { base: instrument.attack * 1000 });
      params.set("decay", { base: instrument.decay * 1000 });
      params.set("sustain", { base: instrument.sustain * 100 });
      params.set("envRelease", { base: instrument.release * 1000 });
      params.set("gateLength", { base: instrument.gateLength ?? 100 });
    }
    values.set(id, params);
  }
  const connected = new Set(links.map(link => link.sourceId));
  const clocked = sources.some(({ id, settings }) => connected.has(id)
    && (settings.type === "pattern" || settings.rateMode === "sync"));
  const modulation = links.length ? { links, sources, levels, values,
    clock: clocked ? readClock() : { time: 0, beat: 0, bpm: masterBpm } } : undefined;
  return { active, modulation, mix, faders };
}
