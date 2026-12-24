import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { SoundThingNode } from "./cardTypes";
import { wireBypassKey, type StoredEffect, type EffectSettings, type RoutingGraph } from "./audio/routing";
import { configureCardMixer } from "./audio/cardMixer";
import { getDecodedAudio, getModulationClock, getSoundThingPlayhead } from "./audio/engine";
import { mixerInputs } from "./mixerInputs";

export function useCanvasMixer(cardContents: SoundThingNode[], routing: RoutingGraph | undefined,
  effectCards: readonly StoredEffect[], masterBpm: number, decodedVersion: number) {
  // Effect Sequencer rows drive transient mixer overrides, keyed by
  // source (a playing Sequencer, or one MIDI-triggered row). Saved
  // effect settings never change; clearing a source restores the card.
  const [effectStepOverrides, setEffectStepOverrides] = useState<ReadonlyMap<string, EffectSettings>>(new Map());
  const effectOverridesBySource = useRef(new Map<string, Map<string, EffectSettings>>());
  const setEffectOverrides = useCallback((source: string, overrides: Map<string, EffectSettings> | null) => {
    if (overrides?.size) effectOverridesBySource.current.set(source, overrides);
    else effectOverridesBySource.current.delete(source);
    const merged = new Map<string, EffectSettings>();
    for (const entries of effectOverridesBySource.current.values()) {
      for (const [effectId, settings] of entries) merged.set(effectId, settings);
    }
    setEffectStepOverrides((current) =>
      JSON.stringify([...current]) === JSON.stringify([...merged]) ? current : merged);
  }, []);
  const mixerEffects = useMemo(() => effectStepOverrides.size
    ? effectCards.map((effect) => {
        const override = effectStepOverrides.get(effect.id);
        return override ? { ...effect, settings: override } : effect;
      })
    : effectCards, [effectCards, effectStepOverrides]);

  useLayoutEffect(() => {
    const { active, modulation, mix, faders, envelopes } = mixerInputs(cardContents, routing, masterBpm, getModulationClock, getSoundThingPlayhead);
    const bypassed = new Set(routing?.bypassedWires ?? []);
    const liveRoutes = (routing?.routes ?? []).filter((route) => !bypassed.has(wireBypassKey("audio", route.soundId, route.filterId)));
    const liveSources = new Set(liveRoutes.map((route) => route.soundId));
    // A card whose every route is bypassed stays silent instead of
    // falling back to the default master send.
    const silentRouted = [...new Set([
      ...(routing?.routes ?? []).map((route) => route.soundId),
      // Master explicitly unchecked (e.g. a shape/control-only sampler
      // feeding Cross-synthesis) stays silent, no master fallback.
      ...cardContents.filter(({ data }) => data.masterOutput === false).map(({ id }) => id),
    ])].filter((id) => !liveSources.has(id) && !(routing?.masterSends ?? []).includes(id));
    configureCardMixer(active, mixerEffects, liveRoutes,
      masterBpm, getDecodedAudio,
      routing?.controls?.filter((link) => !bypassed.has(wireBypassKey("control", link.sourceId, link.targetId))),
      modulation, mix, routing?.masterSends, faders, envelopes, silentRouted);
  }, [cardContents, mixerEffects, routing, masterBpm, decodedVersion]);

  return setEffectOverrides;
}
