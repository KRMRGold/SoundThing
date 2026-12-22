import { tapeLengthSeconds } from "../audio/recorder";
import { defaultInstrument } from "../audio/instrumentSettings";
import type { RoutingGraph } from "../audio/routing";
import type { Scene } from "../audio/scenes";
import type { StoredSoundThing } from "./workspace";

// Recorder card retirement (0.232.0): the standalone OP-1-style deck is
// gone from Add/demo/playground, but old projects, autosaves, snapshots
// and device patches may still carry one. On load each Recorder becomes
// ordinary sound cards — one per recorded track — keeping the loop
// region, level, pan, mute, color, device parent and outgoing audio
// wires, so recorded tape audio is never lost. Empty decks simply
// disappear. Incoming wires (the recording feed), modulation/CC links
// and effect-row locks aimed at the deck are dropped: they have no
// meaning on a sound card. The first converted track keeps the deck's
// id so scenes/sequencer rows/crossfader groups still resolve.

export type RecorderMigration<T extends {
  soundThings: StoredSoundThing[];
  routing?: RoutingGraph;
  scenes?: Scene[];
}> = { value: T; converted: number; dropped: number };

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export function migrateRecorderCards<T extends {
  soundThings: StoredSoundThing[];
  routing?: RoutingGraph;
  scenes?: Scene[];
}>(input: T): RecorderMigration<T> {
  const recorders = input.routing?.recorders ?? [];
  if (!recorders.length) return { value: input, converted: 0, dropped: 0 };

  const routing = input.routing!;
  const convertedCards: StoredSoundThing[] = [];
  const replacementIds = new Map<string, string[]>();
  let converted = 0;
  let dropped = 0;

  for (const deck of recorders) {
    const { settings } = deck;
    const recorded = settings.tracks
      .map((track, index) => ({ track, index }))
      .filter(({ track }) => track.sourceId);
    if (!recorded.length) {
      dropped += 1;
      replacementIds.set(deck.id, []);
      continue;
    }
    const ids: string[] = [];
    recorded.forEach(({ track, index }, order) => {
      const id = order === 0 ? deck.id : `${deck.id}-track-${index + 1}`;
      ids.push(id);
      const gain = Math.max(0.0001, (track.level / 100) * (settings.mix / 100));
      convertedCards.push({
        id,
        sourceId: track.sourceId!,
        sourceName: recorded.length > 1
          ? `${deck.name} track ${index + 1}`
          : deck.name,
        ...(deck.color && { color: deck.color }),
        ...(deck.deviceParentId && { deviceParentId: deck.deviceParentId }),
        ...(track.pan && { pan: track.pan / 100 }),
        ...(track.muted && { muted: true }),
        duration: tapeLengthSeconds,
        waveform: track.peaks?.length ? track.peaks : [],
        position: { x: deck.position.x, y: deck.position.y + order * 840 },
        playbackRate: clamp(Math.abs(settings.speed) / 100 || 1, 0.05, 4),
        volumeDb: clamp(Math.round((20 * Math.log10(gain)
          + (settings.outputGainDb ?? 0)) * 10) / 10, -30, 6),
        loop: settings.loop,
        sampleStart: settings.loopStart,
        sampleEnd: settings.loopEnd,
        loopStart: settings.loopStart,
        loopEnd: settings.loopEnd,
        mode: "sound",
        instrument: { ...defaultInstrument },
      } as StoredSoundThing);
      converted += 1;
    });
    replacementIds.set(deck.id, ids);
  }

  const isRecorder = (id: string) => replacementIds.has(id);
  const firstReplacement = (id: string) => replacementIds.get(id)?.[0];

  // Outgoing deck wires move to every converted track (they were the
  // deck's mix); incoming recording feeds are dropped.
  const routes = routing.routes.flatMap((route) => {
    if (isRecorder(route.filterId)) return [];
    if (isRecorder(route.soundId)) {
      return (replacementIds.get(route.soundId) ?? [])
        .map((soundId) => ({ soundId, filterId: route.filterId }));
    }
    return [route];
  });
  const masterSends = (routing.masterSends ?? []).flatMap((id) =>
    isRecorder(id) ? replacementIds.get(id) ?? [] : [id]);
  const modulations = (routing.modulations ?? [])
    .filter((link) => !isRecorder(link.targetId));
  const midiCcBindings = (routing.midiCcBindings ?? [])
    .filter((binding) => !isRecorder(binding.targetId));
  const controls = (routing.controls ?? [])
    .filter((link) => !isRecorder(link.sourceId) && !isRecorder(link.targetId));
  const noteLinks = (routing.noteLinks ?? [])
    .filter((link) => !isRecorder(link.sourceId) && !isRecorder(link.targetId));

  const { recorders: _retired, ...restRouting } = routing;
  const nextRouting: RoutingGraph = {
    ...restRouting,
    routes,
    ...(masterSends.length ? { masterSends } : { masterSends: undefined }),
    ...(modulations.length ? { modulations } : { modulations: undefined }),
    ...(midiCcBindings.length ? { midiCcBindings } : { midiCcBindings: undefined }),
    ...(controls.length ? { controls } : { controls: undefined }),
    ...(noteLinks.length ? { noteLinks } : { noteLinks: undefined }),
  };

  // Sequencer effect rows / crossfader groups / scenes that named the
  // deck now name its first track (same id, so this is mostly the
  // empty-deck cleanup).
  const soundThings = input.soundThings.map((card) => {
    let next = card;
    if (card.sequencer?.rows.some((row) => isRecorder(row.cardId))) {
      next = { ...next, sequencer: { ...card.sequencer,
        rows: card.sequencer.rows.flatMap((row) => {
          if (!isRecorder(row.cardId)) return [row];
          const target = firstReplacement(row.cardId);
          // Effect-row locks have no sound-card meaning; keep the row
          // as a plain trigger of the converted track.
          return target ? [{ ...row, cardId: target, effect: undefined }] : [];
        }) } };
    }
    if (card.crossfader) {
      const remapGroup = (ids: string[]) => ids.flatMap((id) =>
        isRecorder(id) ? replacementIds.get(id) ?? [] : [id]);
      next = { ...next, crossfader: { ...card.crossfader, a: remapGroup(card.crossfader.a),
        b: remapGroup(card.crossfader.b) } };
    }
    if (card.pattern?.columns.some((column) =>
      column.cells.some((cell) => cell.cardId && isRecorder(cell.cardId)))) {
      next = { ...next, pattern: { ...card.pattern,
        columns: card.pattern.columns.map((column) => ({ ...column,
          cells: column.cells.map((cell) => cell.cardId && isRecorder(cell.cardId)
            ? { ...cell, cardId: firstReplacement(cell.cardId) ?? null }
            : cell) })) } };
    }
    return next;
  });

  const scenes = input.scenes?.map((scene) => ({
    ...scene,
    cards: scene.cards.flatMap((id) =>
      isRecorder(id) ? replacementIds.get(id) ?? [] : [id]),
  }));

  return {
    value: {
      ...input,
      soundThings: [...soundThings, ...convertedCards],
      routing: nextRouting,
      ...(scenes && { scenes }),
    },
    converted,
    dropped,
  };
}
