import { useReactFlow } from "@xyflow/react";
import { useContext, useRef, type CSSProperties } from "react";
import {
  addSequencerRow, maxSequencerRows, removeSequencerRow, resizeSequencer,
  setSequencerStep, stepLengths, toggleSequencerRowMuted, toggleSequencerStep, type SequencerSettings,
} from "../audio/sequencer";
import { cardColorHex } from "../audio/cardPresentation";
import { cardAudioType, carriesAudio } from "./audioDrop";
import CardHeading, { CardIdentity } from "./CardHeading";
import { patternSourcesContext } from "./PatternCard";
import DjSyncStrip from "./DjSyncStrip";

/**
 * FL-style channel rack: each row is a drum rack or instrument, steps
 * trigger it (rack groove restart / instrument root note). Pattern
 * cards stay the loop launcher; this is the step layer.
 */
export default function SequencerCard({ id, name, settings, playing, currentStep, armed, onChange, onPlay, onStop, onDuplicate, onArm, onDjNudge, onDjBend }: {
  id: string;
  name: string;
  settings: SequencerSettings;
  playing: boolean;
  currentStep?: number;
  armed: boolean;
  onChange: (settings: SequencerSettings) => void;
  onPlay: () => void;
  onStop: () => void;
  onDuplicate: () => void;
  onArm: () => void;
  onDjNudge?: (direction: -1 | 1) => void;
  onDjBend?: (factor: number) => void;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const sources = useContext(patternSourcesContext)
    .filter((source) => source.kind === "Drum rack" || source.kind === "Instrument");
  const names = new Map(sources.map((source) => [source.id, source]));
  const available = sources; // already-added cards stay pickable: duplicate rows are allowed
  const stepPaint = useRef<boolean | undefined>(undefined);
  // Drag-paint can fire pointer-enter faster than React rerenders
  // (notably Firefox): painting from the render closure would overwrite
  // steps painted moments earlier. Paint from a synchronously updated
  // latest-settings ref instead.
  const latestSettings = useRef(settings);
  latestSettings.current = settings;
  const paintStep = (rowIndex: number, step: number, on: boolean) => {
    const next = setSequencerStep(latestSettings.current, rowIndex, step, on);
    latestSettings.current = next;
    onChange(next);
  };

  return (
    <article className={`sound-thing sequencer-card${compact ? " card-compact" : ""}`} aria-label={`Sequencer ${name}`}
      onDragOver={(event) => {
        if (!carriesAudio(event.dataTransfer)) return;
        event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(event) => {
        if (!carriesAudio(event.dataTransfer)) return;
        event.preventDefault(); event.stopPropagation();
        const cardId = event.dataTransfer.getData(cardAudioType);
        if (names.has(cardId)) onChange(addSequencerRow(settings, cardId));
      }}>
      <div className="sound-thing-top">
        <CardHeading name={name} mode={
          <button className="header-glyph header-mode arm-button nodrag nopan nowheel" aria-pressed={armed}
            title="Arm MIDI for this card: notes 36 and up trigger rows" onClick={onArm}>Arm</button>
        } actions={<>
          <button type="button" className="header-glyph nodrag nopan nowheel" title="Create another sequencer card"
            aria-label="Create another sequencer card" onClick={onDuplicate}>+</button>
          <button type="button" className="header-glyph delete-card nodrag nopan nowheel" title="Delete card" aria-label="Delete card"
            onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>
        </>}>
          <small>{settings.rows.length} {settings.rows.length === 1 ? "row" : "rows"} · {settings.length} steps</small>
        </CardHeading>
      </div>

      <div className="transport nodrag nopan nowheel pattern-transport">
        <button type="button" className={playing ? "transport-button active" : "transport-button"}
          disabled={!settings.rows.length && !playing} onClick={() => playing ? onStop() : onPlay()}>
          {playing ? "Stop" : "Play"}
        </button>
        <label className="pattern-bpm">Steps
          <select aria-label="Sequencer steps" value={settings.length}
            onChange={(event) => onChange(resizeSequencer(settings, Number(event.currentTarget.value)))}>
            {stepLengths.map((length) => <option key={length} value={length}>{length}</option>)}
          </select>
        </label>
      </div>

      <DjSyncStrip sync={settings.djSync} onNudge={onDjNudge} onBend={onDjBend}
        onChange={(djSync) => onChange({ ...settings, djSync })} />
      <div className="sequencer-rows nodrag nopan nowheel">
        {settings.rows.map((row, rowIndex) => {
          const source = names.get(row.cardId);
          const baseLabel = source ? source.name : "Missing card";
          const occurrence = settings.rows.slice(0, rowIndex).filter((entry) => entry.cardId === row.cardId).length;
          const label = occurrence ? `${baseLabel} ${occurrence + 1}` : baseLabel;
          const tint = source?.color ? cardColorHex[source.color] : undefined;
          return (
            <div key={rowIndex} className={`sequencer-row${row.muted ? " sequencer-row-muted" : ""}`}
              style={tint ? { "--cell-tint": tint } as CSSProperties : undefined}>
              <span className="sequencer-row-name" title={source ? `${source.kind} · ${label}` : label}>
                {tint && <span className="pattern-cell-dot" aria-hidden="true" />}{label}
              </span>
              <div className="step-grid" role="group" aria-label={`Steps for ${label}`}>
                {row.steps.map((on, step) => (
                  <button key={step} type="button"
                    className={`step-button${step % 4 === 0 ? " step-beat" : ""}${playing && currentStep === step ? " step-current" : ""}`}
                    aria-label={`${label} step ${step + 1}`} aria-pressed={on}
                    title={`${label} · step ${step + 1} · click-drag to paint`}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      const next = !on;
                      stepPaint.current = next;
                      paintStep(rowIndex, step, next);
                    }}
                    onPointerEnter={(event) => {
                      if (stepPaint.current === undefined || !(event.buttons & 1)) return;
                      paintStep(rowIndex, step, stepPaint.current);
                    }}
                    onPointerUp={() => { stepPaint.current = undefined; }}
                    onClick={(event) => { if (event.detail === 0) onChange(toggleSequencerStep(settings, rowIndex, step)); }} />
                ))}
              </div>
              <button type="button" className="card-action sequencer-row-mute"
                aria-label={`Mute ${label} row`} aria-pressed={Boolean(row.muted)}
                title={row.muted ? "Muted — click to unmute" : "Mute just this row"}
                onClick={() => onChange(toggleSequencerRowMuted(settings, rowIndex))}>M</button>
              <button type="button" className="card-action" aria-label={`Remove ${label} row`}
                onClick={() => onChange(removeSequencerRow(settings, rowIndex))}>×</button>
            </div>
          );
        })}
        {settings.rows.length < maxSequencerRows && (
          <select aria-label="Add row" value="" disabled={available.length === 0}
            title={available.length ? "Add a drum rack or instrument row" : "No drum racks or instruments yet"}
            onChange={(event) => onChange(addSequencerRow(settings, event.currentTarget.value))}>
            <option value="" disabled hidden>+ Row</option>
            {available.map((source) => (
              <option key={source.id} value={source.id}>{source.kind} · {source.name}</option>
            ))}
          </select>
        )}
      </div>

      <p className="pattern-hint nodrag nopan nowheel">
        Rows trigger on their steps at the master BPM: a rack row restarts its groove,
        an instrument row plays its root note. Arm for MIDI — note 36 is row 1.
      </p>
    </article>
  );
}
