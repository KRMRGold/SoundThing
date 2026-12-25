import type { SoundThingNode } from "./cardTypes";
import { wireBypassKey, type RoutingGraph } from "./audio/routing";
import { rackPlaybackBpm, rackTempoRate } from "./audio/drumRack";
import type { LiveMix } from "./audio/cardMixer";
import type { Crossfader } from "./audio/crossfader";
import type { ModulationClock, ModulationSourceSettings, ParameterId } from "./audio/modulation";

type BaseValue = { base: number; min?: number; max?: number };

// Derive audio inputs from the whole patch, including hidden device children.
// Only patches with modulation links need the per-sound parameter maps.
export function mixerInputs(cards: readonly SoundThingNode[], routing: RoutingGraph | undefined,
  masterBpm: number, readClock: () => ModulationClock,
  readPlayhead: (id: string) => number | null = () => null) {
  const bypassed = new Set(routing?.bypassedWires ?? []);
  const links = (routing?.modulations ?? []).filter((link) =>
    !bypassed.has(wireBypassKey("modulation", link.sourceId, link.targetId)));
  const sources: { id: string; settings: ModulationSourceSettings }[] = [...(routing?.modulators ?? [])];
  const phases = new Map<string, () => number>();
  // Sound cards named as modulation sources emit their loop phase.
  const byId = new Map(cards.map((card) => [card.id, card]));
  for (const { sourceId } of links) {
    const card = byId.get(sourceId);
    if (!card?.data.sourceId || card.data.rack || phases.has(sourceId)) continue;
    sources.push({ id: sourceId, settings: { type: "playhead", bypass: false } });
    phases.set(sourceId, () => {
      const { sampleStart, sampleEnd } = byId.get(sourceId)?.data ?? card.data;
      const position = readPlayhead(sourceId);
      if (position === null || !(sampleEnd > sampleStart)) return 0;
      return Math.max(0, Math.min(1, (position - sampleStart) / (sampleEnd - sampleStart)));
    });
  }
  const active = new Set<string>();
  const mix = new Map<string, LiveMix>();
  const faders = new Map<string, Crossfader>();
  const levels = new Map<string, number>();
  const values = new Map<string, Map<ParameterId, BaseValue>>();

  for (const { id, data } of cards) {
    if (data.crossfader) faders.set(id, data.crossfader);
    // XY Control cards carry both Morph and Macro state; merge into
    // one map so neither side's modulation targets are overwritten.
    if (links.length && (data.morph || data.macroXy)) {
      const params = new Map<ParameterId, BaseValue>();
      if (data.morph) {
        params.set("morphX", { base: data.morph.x, min: 0, max: 100 });
        params.set("morphY", { base: data.morph.y, min: 0, max: 100 });
      }
      if (data.macroXy) {
        params.set("macroX", { base: data.macroXy.x, min: 0, max: 100 });
        params.set("macroY", { base: data.macroXy.y, min: 0, max: 100 });
        (data.macroXy.knobs ?? []).forEach((knob, index) =>
          params.set(`macro${index + 1}` as ParameterId, { base: knob.value, min: 0, max: 100 }));
      }
      values.set(id, params);
    }
    if (links.length && data.device) {
      values.set(id, new Map<ParameterId, BaseValue>(data.device.macros.map((macro, index) =>
        [`macro${index + 1}` as ParameterId, { base: macro.value, min: 0, max: 100 }])));
    }
    if (links.length && data.pattern) {
      values.set(id, new Map<ParameterId, BaseValue>([
        ["chainSpeed", { base: data.pattern.speed ?? 100 }],
        ["chainChance", { base: data.pattern.chance ?? 100 }],
        ["chainSwing", { base: data.pattern.swing ?? 0 }],
        ["chainGate", { base: data.pattern.gate ?? 100 }],
      ]));
    }
    if (links.length && data.modulator?.type === "envelope") {
      values.set(id, new Map<ParameterId, BaseValue>([
        ["envFollowerAttack", { base: data.modulator.attackMs }],
        ["envFollowerRelease", { base: data.modulator.releaseMs }],
        ["envFollowerGain", { base: data.modulator.gain }],
      ]));
    }
    if (links.length && data.effect?.type === "noteFx") {
      values.set(id, new Map<ParameterId, BaseValue>([
        ["noteFxOctaves", { base: data.effect.octaves }],
        ["noteFxGate", { base: data.effect.gate }],
        ["noteFxStrum", { base: data.effect.strumMs ?? 45 }],
        ["noteFxVelocity", { base: data.effect.velocityCurve ?? 0 }],
      ]));
    }
    // Blank card with the Live tool is a live source: it needs a
    // mixer channel even before it has a sample.
    if (!data.sourceId && !(data.live && !data.rack && !data.pattern && !data.sequencer && !data.device && !data.effect && !data.modulator)) continue;
    active.add(id);
    const rate = data.rack ? rackTempoRate(data.rack)
      : data.loop && data.tempo?.sync === "repitch"
      ? masterBpm / data.tempo.originalBpm : data.playbackRate;
    mix.set(id, {
      stretchSemitones: (data.rack ? data.rack.stretch : data.stretch) ? -12 * Math.log2(rate) : 0,
      pan: data.pan, width: data.width, muted: data.muted, solo: data.solo,
      samplePitch: data.rack ? undefined : data.samplePitch,
    });
    if (!links.length || !data.sourceId) continue;
    levels.set(id, data.volumeDb);
    const params = new Map<ParameterId, BaseValue>([
      ["sampleStart", { base: data.sampleStart, min: 0, max: data.duration }],
      ["sampleEnd", { base: data.sampleEnd, min: 0, max: data.duration }],
      ["playheadStart", { base: data.playheadStart ?? data.sampleStart, min: data.sampleStart, max: data.sampleEnd }],
      ["cardBpm", { base: data.rack ? rackPlaybackBpm(data.rack) : (data.tempo?.originalBpm ?? masterBpm) * rate }],
      ["beatOffset", { base: data.tempo?.offsetBeats ?? 0 }],
      ["samplePitch", { base: data.samplePitch ?? 0 }],
    ]);
    (data.playheads ?? []).forEach((head, index) => {
      const h = index + 2;
      params.set(`head${h}Start` as ParameterId, { base: head.start * 100 });
      params.set(`head${h}End` as ParameterId, { base: head.end * 100 });
      params.set(`head${h}Phase` as ParameterId, { base: (head.phase ?? 0) * 100 });
      params.set(`head${h}Speed` as ParameterId, { base: head.speed * 100 });
      params.set(`head${h}Pan` as ParameterId, { base: head.pan });
      params.set(`head${h}Pitch` as ParameterId, { base: head.pitch ?? 0 });
      params.set(`head${h}SpeedEnd` as ParameterId, { base: (head.speedEnd ?? head.speed) * 100 });
    });
    const instrument = data.instrument;
    if (instrument) {
      params.set("attack", { base: instrument.attack * 1000 });
      params.set("decay", { base: instrument.decay * 1000 });
      params.set("sustain", { base: instrument.sustain * 100 });
      params.set("envFollowerRelease", { base: instrument.release * 1000 });
      params.set("gateLength", { base: instrument.gateLength ?? 100 });
    }
    values.set(id, params);
  }
  const connected = new Set(links.map(link => link.sourceId));
  const clocked = sources.some(({ id, settings }) => connected.has(id)
    && (settings.type === "pattern" || (settings.type === "lfo" && settings.rateMode === "sync")));
  const modulation = links.length ? { links, sources, levels, values, phases,
    clock: clocked ? readClock() : { time: 0, beat: 0, bpm: masterBpm } } : undefined;
  const envelopes = (routing?.modulators ?? [])
    .filter((modulator) => modulator.settings.type === "envelope")
    .map((modulator) => ({ id: modulator.id, settings: modulator.settings as Extract<typeof modulator.settings, { type: "envelope" }> }));
  return { active, modulation, mix, faders, envelopes };
}
