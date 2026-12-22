import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { SoundThingNode } from "./cardTypes";
import type { StoredEffect, EffectSettings, RoutingGraph } from "./audio/routing";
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
    configureCardMixer(active, mixerEffects, routing?.routes ?? [], masterBpm, getDecodedAudio,
      routing?.controls, modulation, mix, routing?.masterSends, faders, envelopes);
  }, [cardContents, mixerEffects, routing, masterBpm, decodedVersion]);

  return setEffectOverrides;
}
