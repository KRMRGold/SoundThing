import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { SoundThingNode } from "./cardTypes";
import type { StoredEffect, EffectSettings, RoutingGraph } from "./audio/routing";
import { configureCardMixer, getRecorderEngine } from "./audio/cardMixer";
import { getDecodedAudio, getModulationClock, prefetchAudioSource } from "./audio/engine";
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
    const { active, modulation, mix, faders } = mixerInputs(cardContents, routing, masterBpm, getModulationClock);
    // Recorder track audio loads lazily like card audio; decode
    // arrival bumps decodedVersion, which reconfigures the mixer.
    for (const effect of mixerEffects) {
      if (effect.settings.type === "recorder") {
        for (const track of effect.settings.tracks) prefetchAudioSource(track.sourceId ?? "");
      }
    }
    configureCardMixer(active, mixerEffects, routing?.routes ?? [], masterBpm, getDecodedAudio,
      routing?.controls, modulation, mix, routing?.masterSends, faders);
    // Keep commits working in overview, even when no Recorder editor is mounted.
    for (const { id, data } of cardContents) {
      if (data.effect?.type === "recorder") getRecorderEngine(id)?.setCommitHandler(
        (track, channels, peaks, sampleRate) => data.onRecorderCommit?.(id, track, channels, peaks, sampleRate));
    }
  }, [cardContents, mixerEffects, routing, masterBpm, decodedVersion]);

  return setEffectOverrides;
}
