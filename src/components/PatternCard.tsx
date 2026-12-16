import { useReactFlow } from "@xyflow/react";
import { createContext, useContext, useEffect, useState } from "react";
import {
  addPatternEntry, maxPatternBeats, maxPatternEntries, maxPatternRepeats, minPatternBeats,
  movePatternEntry, patternTotalBeats, removePatternEntry, updatePatternEntry,
  type PatternSettings,
} from "../audio/patternCard";
import { cardAudioType, carriesAudio } from "./audioDrop";
import CardHeading, { CardIdentity } from "./CardHeading";

export type PatternSource = { id: string; name: string; kind: string };

/** Cards a Pattern Card may reference (sound, instrument and drum rack cards). */
export const patternSourcesContext = createContext<readonly PatternSource[]>([]);


/** Number field that commits on blur/Enter, like BpmInput, so typing is not normalized mid-edit. */
function PatternNumberInput({ label, value, min, max, step, onCommit }: {
  label: string; value: number; min: number; max: number; step: number; onCommit: (value: number) => void;
}) {
  const text = value.toString();
  const [draft, setDraft] = useState(text);
  useEffect(() => { setDraft(text); }, [text]);
  return <input type="number" aria-label={label} min={min} max={max} step={step} value={draft}
    onChange={(event) => setDraft(event.target.value)}
    onBlur={(event) => {
      if (event.target.value === text) return;
      const next = event.target.valueAsNumber;
      if (Number.isFinite(next)) onCommit(next);
      else setDraft(text);
    }}
    onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />;
}

export default function PatternCard({ id, name, settings, playing, currentEntry, bpm, onChange, onPlay, onStop, onDuplicate }: {
  id: string;
  name: string;
  settings: PatternSettings;
  playing: boolean;
  currentEntry?: number;
  bpm: number;
  onChange: (settings: PatternSettings) => void;
  onPlay: () => void;
  onStop: () => void;
  onDuplicate: () => void;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const sources = useContext(patternSourcesContext);
  const names = new Map(sources.map((source) => [source.id, source]));
  const totalBeats = patternTotalBeats(settings);

  function addCard(cardId: string) {
    // Only listed sources may be referenced: no Pattern Cards, effects,
    // modulators, blank cards, or this card itself.
    if (!names.has(cardId)) return;
    onChange(addPatternEntry(settings, cardId));
  }

  return (
    <article
      className={`sound-thing pattern-card${compact ? " card-compact" : ""}`}
      aria-label={`Pattern ${name}`}
      onDragOver={(event) => {
        if (!carriesAudio(event.dataTransfer)) return;
        event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(event) => {
        if (!carriesAudio(event.dataTransfer)) return;
        event.preventDefault(); event.stopPropagation();
        addCard(event.dataTransfer.getData(cardAudioType));
      }}
    >
      <div className="sound-thing-top">
        <span className="object-mark" aria-hidden="true">P</span>
        <CardHeading name={name}>
          <small>{settings.entries.length} {settings.entries.length === 1 ? "entry" : "entries"} · {totalBeats} beats</small>
        </CardHeading>
        <button type="button" className="icon-button nodrag nopan nowheel" title="Create another pattern card"
          aria-label="Create another pattern card" onClick={onDuplicate}>+</button>
        <button type="button" className="icon-button delete-card nodrag nopan nowheel" title="Delete card" aria-label="Delete card"
          onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>
      </div>

      <div className="transport nodrag nopan nowheel pattern-transport">
        <button type="button" className={playing ? "transport-button active" : "transport-button"}
          disabled={!settings.entries.length && !playing} onClick={() => playing ? onStop() : onPlay()}>
          {playing ? "Stop" : "Play"}
        </button>
        <span className="pattern-bpm">{bpm} BPM</span>
      </div>

      {settings.entries.length > 0 && (
        <ol className="pattern-entries nodrag nopan nowheel">
          {settings.entries.map((entry, index) => {
            const source = names.get(entry.cardId);
            const label = source ? source.name : "Missing card";
            return (
              <li key={index} className={playing && currentEntry === index ? "pattern-entry pattern-entry-active" : "pattern-entry"}
                aria-current={playing && currentEntry === index ? "true" : undefined}>
                <span className="pattern-entry-name" title={source ? `${source.kind} · ${source.name}` : "This card was deleted"}>
                  {label}
                </span>
                <label className="pattern-entry-field">Beats
                  <PatternNumberInput label={`Beats for entry ${index + 1}`} min={minPatternBeats} max={maxPatternBeats}
                    step={minPatternBeats} value={entry.beats}
                    onCommit={(beats) => onChange(updatePatternEntry(settings, index, { beats }))} />
                </label>
                <label className="pattern-entry-field">Repeats
                  <PatternNumberInput label={`Repeats for entry ${index + 1}`} min={1} max={maxPatternRepeats}
                    step={1} value={entry.repeats}
                    onCommit={(repeats) => onChange(updatePatternEntry(settings, index, { repeats }))} />
                </label>
                <button type="button" className="card-action" aria-label={`Move entry ${index + 1} up`} disabled={index === 0}
                  onClick={() => onChange(movePatternEntry(settings, index, index - 1))}>↑</button>
                <button type="button" className="card-action" aria-label={`Move entry ${index + 1} down`}
                  disabled={index === settings.entries.length - 1}
                  onClick={() => onChange(movePatternEntry(settings, index, index + 1))}>↓</button>
                <button type="button" className="card-action" aria-label={`Remove entry ${index + 1}`}
                  onClick={() => onChange(removePatternEntry(settings, index))}>×</button>
              </li>
            );
          })}
        </ol>
      )}

      <div className="pattern-add nodrag nopan nowheel">
        <label>Add entry
          <select aria-label="Add entry" value="" disabled={settings.entries.length >= maxPatternEntries || sources.length === 0}
            onChange={(event) => addCard(event.currentTarget.value)}>
            <option value="" disabled hidden>{sources.length ? "Choose a card" : "No sound cards yet"}</option>
            {sources.map((source) => (
              <option key={source.id} value={source.id}>{source.kind} · {source.name}</option>
            ))}
          </select>
        </label>
        <p className="pattern-hint">Or drag a card's audio here. Entries play in order and loop.</p>
      </div>
    </article>
  );
}
