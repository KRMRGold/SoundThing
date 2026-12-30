// Clear: header button that empties a card's sequencer/piano-roll
// pattern in one undoable edit. Pattern only (Alex, 0.307.1): steps,
// rolls, velocities, gates and locks go; every setting stays — row
// mute/solo/chance/every, groove, lengths, modes, rack BPM/Stretch,
// sample playback/instrument. Only cards that have a pattern get the
// button: Sequencer, drum rack groove, sample card bottom Sequence.
import type { DrumRackSettings } from "./drumRack";
import {
  clearSequencerRow, emptyRackSequence, type RackSequence, type SequencerSettings,
} from "./sequencer";

/** Every row's steps/roll/vel/gate/locks cleared; rows, lengths,
 * modes, Euclid setup, groove and row mute/solo/chance/every stay. */
export function clearSequencer(settings: SequencerSettings): SequencerSettings {
  let next = settings;
  settings.rows.forEach((_, rowIndex) => { next = clearSequencerRow(next, rowIndex); });
  return next;
}

/** Rack groove steps and pad rolls cleared; pads, sounds, lengths,
 * Euclid setup and groove feel stay. */
export function clearRackSequence(sequence: RackSequence): RackSequence {
  return { ...sequence, steps: sequence.steps.map(() => []), roll: undefined };
}

/** Structural subset of a card's data that clear reads/writes. */
export type ClearableCard = {
  rack?: DrumRackSettings;
  sequencer?: SequencerSettings;
  ownSequence?: SequencerSettings;
};

/** Clear only exists where a sequencer/piano-roll pattern exists. */
export function canClearCard(card: ClearableCard): boolean {
  return Boolean(card.sequencer || card.ownSequence || card.rack);
}

/** One Clear press; returns the pattern fields to merge. Nothing
 * else on the card is touched. */
export function clearedCard(card: ClearableCard): Record<string, unknown> {
  if (card.sequencer) return { sequencer: clearSequencer(card.sequencer) };
  if (card.rack) return {
    rack: { ...card.rack,
      sequence: clearRackSequence(card.rack.sequence ?? emptyRackSequence()) },
  };
  if (card.ownSequence) return { ownSequence: clearSequencer(card.ownSequence) };
  return {};
}
