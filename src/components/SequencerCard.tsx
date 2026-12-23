import { Handle, Position, useReactFlow } from "@xyflow/react";
import { Fragment, useContext, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  addSequencerRow, clearSequencerRow, duplicateSequencerRow, effectRowModes, fillSequencerRowEuclidean,
  invertSequencerRow, maxSequencerRows, removeSequencerRow, resizeSequencerRow, rotateSequencerRow,
  sequencerRowLength, setSequencerStep, setSequencerStepMeta, seedPianoRoll, toggleSequencerRowMuted,
  toggleSequencerRowSolo, toggleSequencerStep, updateSequencerEffectRow, updateSequencerRoll,
  updateSequencerEuclid, updateSequencerRowControl, type EffectRowMode, type SequencerSettings,
} from "../audio/sequencer";
import { defaultEffectParameter, effectRowModeLabels } from "../audio/effectSequencer";
import { parameterRegistry, type ParameterId } from "../audio/modulation";
import { cardColorHex } from "../audio/cardPresentation";
import { cardAudioType, carriesAudio } from "./audioDrop";
import CardHeading, { CardIdentity } from "./CardHeading";
import { patternSourcesContext } from "./PatternCard";
import DjSyncStrip from "./DjSyncStrip";
import TimingControls from "./TimingControls";
import EuclidControls from "./EuclidControls";
import { midiNoteName } from "../audio/noteInputFeedback";

/** Number field that commits on blur/Enter (Chance/Every/Seed). */
function SeqNumberInput({ label, value, min, max, onCommit }: {
  label: string; value: number; min: number; max: number; onCommit: (value: number) => void;
}) {
  const text = value.toString();
  const [draft, setDraft] = useState(text);
  useEffect(() => { setDraft(text); }, [text]);
  return <input type="number" aria-label={label} min={min} max={max} step={1} value={draft}
    onChange={(event) => setDraft(event.target.value)}
    onBlur={(event) => {
      if (event.target.value === text) return;
      const next = event.target.valueAsNumber;
      setDraft(text);
      if (Number.isFinite(next)) onCommit(next);
    }}
    onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />;
}

/**
 * FL-style channel rack: each row is a drum rack, sound, or effect
 * card. Sound/rack steps trigger it (groove restart / root note);
 * effect steps gate, toggle, or parameter-lock the effect. Pattern
 * cards stay the loop launcher; this is the step layer.
 */
export default function SequencerCard({ id, name, settings, playing, currentStep, armed, onChange, onPlay, onStop, onDuplicate, onArm, onDjNudge, onDjBend, onAudition }: {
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
  /** Hear this row's target once, without starting the Sequencer. */
  onAudition?: (rowIndex: number) => void;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const sources = useContext(patternSourcesContext)
    .filter((source) => source.kind === "Drum rack" || source.kind === "Sound" || source.kind === "Effect" || source.kind === "Device" || source.playable);
  const names = new Map(sources.map((source) => [source.id, source]));
  const available = sources; // already-added cards stay pickable: duplicate rows are allowed
  const stepPaint = useRef<boolean | undefined>(undefined);
  const [openRoll, setOpenRoll] = useState<number | null>(null);
  const [selectedStep, setSelectedStep] = useState<{ row: number; step: number } | null>(null);
  const [rollBase, setRollBase] = useState(48);
  const [rollSelected, setRollSelected] = useState<{ step: number; midi: number } | null>(null);
  const rollDrag = useRef<{ rowIndex: number; step: number; midi: number } | undefined>(undefined);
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
  const addRow = (cardId: string) => {
    const source = names.get(cardId);
    if (!source) return;
    // Playable effects (Synth/Resonator/Cross/Physical) and Devices
    // are note rows with a Roll, not effect-gate rows.
    onChange(addSequencerRow(settings, cardId,
      source.effect && !source.playable
        ? { mode: "gate", parameter: defaultEffectParameter(source.effect) } : undefined));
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
        addRow(cardId);
      }}>
      <Handle type="target" position={Position.Left} id="event-in" className="event-port"
        aria-label={`Event input for ${name}`} title="A loop event can play, stop, toggle or randomize this Sequencer" />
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
          <small>{settings.rows.length} {settings.rows.length === 1 ? "row" : "rows"}{settings.rows.length
            ? ` · ${[...new Set(settings.rows.map((row) => sequencerRowLength(settings, row)))].join("/")} steps` : ""}</small>
        </CardHeading>
      </div>

      <div className="transport nodrag nopan nowheel pattern-transport">
        <button type="button" className={playing ? "transport-button active" : "transport-button"}
          disabled={!settings.rows.length && !playing} onClick={() => playing ? onStop() : onPlay()}>
          {playing ? "Stop" : "Play"}
        </button>
      </div>

      <DjSyncStrip sync={settings.djSync} onNudge={onDjNudge} onBend={onDjBend}
        onChange={(djSync) => onChange({ ...settings, djSync })} />
      <TimingControls timing={settings.timing}
        onChange={(timing) => onChange({ ...settings, timing })} />
      {settings.groove && <div className="groove-strip nodrag nopan nowheel" aria-label="Extracted groove">
        <span title="Timing offsets extracted from audio: bars right of center play late, left early">
          Groove{settings.groove.name ? ` · ${settings.groove.name}` : ""}</span>
        <span className="groove-offsets" aria-hidden="true">
          {settings.groove.offsets.map((offset, step) => <span key={step} className="groove-offset"
            style={{ transform: `translateX(${offset * 14}px)`,
              opacity: 0.35 + Math.min(0.65, Math.abs(offset) * 1.6) }} />)}
        </span>
        <label>Amount
          <input type="range" min={0} max={150} step={5}
            value={Math.round(settings.groove.amount * 100)}
            aria-label="Groove amount"
            title="0% = straight grid, 100% = as extracted, 150% = exaggerated"
            onChange={(event) => onChange({ ...settings, groove: {
              ...settings.groove!, amount: Number(event.currentTarget.value) / 100 } })} />
          <span>{Math.round(settings.groove.amount * 100)}%</span>
        </label>
        <button type="button" className="card-action" aria-label="Clear groove"
          title="Remove the extracted timing offsets (steps and velocities stay)"
          onClick={() => onChange({ ...settings, groove: undefined })}>×</button>
      </div>}
      <div className="sequencer-rows nodrag nopan nowheel">
        {settings.rows.map((row, rowIndex) => {
          const source = names.get(row.cardId);
          const baseLabel = source ? source.name : "Missing card";
          const occurrence = settings.rows.slice(0, rowIndex)
            .filter((entry) => entry.cardId === row.cardId && entry.note === row.note && entry.pad === row.pad).length;
          const suffix = row.pad !== undefined ? ` · Pad ${row.pad + 1}`
            : row.note !== undefined ? ` · ${midiNoteName(row.note)}` : "";
          const label = `${baseLabel}${suffix}${occurrence ? ` ${occurrence + 1}` : ""}`;
          const tint = source?.color ? cardColorHex[source.color] : undefined;
          const effectRow = row.effect;
          const lockParameters = (source?.parameters ?? []).filter((parameter) => parameter !== "delayTime");
          const lockParameter = effectRow?.parameter && (lockParameters as readonly ParameterId[]).includes(effectRow.parameter)
            ? effectRow.parameter
            : source?.effect ? defaultEffectParameter(source.effect) : undefined;
          return (
            <div key={rowIndex} className={`sequencer-row${row.muted ? " sequencer-row-muted" : ""}${effectRow ? " sequencer-row-effect" : ""}`}
              style={tint ? { "--cell-tint": tint } as CSSProperties : undefined}>
              <span className="sequencer-row-name" title={source ? `${source.kind} · ${label}` : label}>
                {tint && <span className="pattern-cell-dot" aria-hidden="true" />}{label}
              </span>
              <span className="sequencer-row-controls">
              {effectRow && (
                <span className="sequencer-effect-controls">
                  <select aria-label={`${label} effect mode`} value={effectRow.mode}
                    title="Gate: effect on only on steps · Toggle: step flips bypass · Lock: step sets a parameter · Send: only the chosen input feeds the effect on steps, tails ring on"
                    onChange={(event) => onChange(updateSequencerEffectRow(settings, rowIndex,
                      { mode: event.currentTarget.value as EffectRowMode, parameter: lockParameter }))}>
                    {effectRowModes.map((mode) => (
                      <option key={mode} value={mode}>{effectRowModeLabels[mode]}</option>
                    ))}
                  </select>
                  {effectRow.mode === "send" && (
                    <select aria-label={`${label} send input`} value={effectRow.sendSourceId ?? ""}
                      title="Which input feeds this effect on on-steps (wire that card into the effect; keep its Master send for the dry sound). Tails ring past off-steps."
                      onChange={(event) => onChange(updateSequencerEffectRow(settings, rowIndex,
                        { sendSourceId: event.currentTarget.value || undefined }))}>
                      <option value="">All inputs</option>
                      {sources.filter((entry) => entry.id !== row.cardId).map((entry) => (
                        <option key={entry.id} value={entry.id}>{entry.kind} · {entry.name}</option>
                      ))}
                    </select>
                  )}
                  {effectRow.mode === "lock" && lockParameter && (<>
                    <select aria-label={`${label} lock parameter`} value={lockParameter}
                      onChange={(event) => onChange(updateSequencerEffectRow(settings, rowIndex,
                        { parameter: event.currentTarget.value as ParameterId }))}>
                      {lockParameters.map((parameter) => (
                        <option key={parameter} value={parameter}>{parameterRegistry[parameter].label}</option>
                      ))}
                    </select>
                    <input type="range" min={0} max={100} step={1} value={effectRow.lockValue ?? 75}
                      aria-label={`${label} lock value`}
                      title={`Paint value: ${effectRow.lockValue ?? 75}% of ${parameterRegistry[lockParameter].label} range`}
                      onChange={(event) => onChange(updateSequencerEffectRow(settings, rowIndex,
                        { lockValue: Number(event.currentTarget.value) }))} />
                    <span className="sequencer-lock-value">{effectRow.lockValue ?? 75}</span>
                  </>)}
                </span>
              )}
              {!effectRow && (
                <button type="button" className="card-action sequencer-roll-toggle"
                  aria-label={`Piano roll for ${label}`} aria-pressed={openRoll === rowIndex}
                  title={source?.kind === "Drum rack"
                    ? "Top-down piano roll for pads: time falls down, pads run left to right"
                    : "Top-down piano roll: time falls down, pitch runs left to right"}
                  onClick={() => {
                    if (openRoll === rowIndex) { setOpenRoll(null); return; }
                    const rack = source?.kind === "Drum rack";
                    if (!row.roll?.length) onChange(updateSequencerRoll(settings, rowIndex,
                      seedPianoRoll(row, rack ? 36 + (row.pad ?? 0) : source?.rootNote)));
                    // Open on the notes that exist (captured rows can
                    // sit far from C3), not a fixed octave.
                    const seedMidi = row.roll?.length
                      ? Math.min(...row.roll.map((note) => note.midi))
                      : rack ? 36 + (row.pad ?? 0) : row.note ?? source?.rootNote ?? 60;
                    setRollBase(rack
                      ? 36 + Math.floor(Math.max(0, seedMidi - 36) / 12) * 12
                      : Math.max(12, Math.min(96, Math.floor(seedMidi / 12) * 12 - 12)));
                    setOpenRoll(rowIndex);
                  }}>Roll{row.roll?.length ? ` ${row.roll.length}` : ""}</button>
              )}
              <label className="sequencer-row-steps">Steps
                <select aria-label={`Steps for ${label} row`} value={sequencerRowLength(settings, row)}
                  title="This row's own cycle length, any 1–64 (odd lengths polymeter against the others)"
                  onChange={(event) => onChange(resizeSequencerRow(settings, rowIndex, Number(event.currentTarget.value)))}>
                  {Array.from({ length: 64 }, (_, at) => at + 1)
                    .map((length) => <option key={length} value={length}>{length}</option>)}
                </select>
              </label>
              <EuclidControls label={label} length={sequencerRowLength(settings, row)} settings={row.euclid}
                onUpdate={(update) => onChange(updateSequencerEuclid(settings, rowIndex, update))}
                onFill={() => onChange(fillSequencerRowEuclidean(
                  row.euclid ? settings : updateSequencerEuclid(settings, rowIndex, {}), rowIndex))} />
              <span className="sequencer-row-tools">
                <button type="button" className="card-action" aria-label={`Rotate ${label} row left`}
                  title="Rotate the pattern one step earlier"
                  onClick={() => onChange(rotateSequencerRow(settings, rowIndex, -1))}>◀</button>
                <button type="button" className="card-action" aria-label={`Rotate ${label} row right`}
                  title="Rotate the pattern one step later"
                  onClick={() => onChange(rotateSequencerRow(settings, rowIndex, 1))}>▶</button>
                <button type="button" className="card-action" aria-label={`Invert ${label} row`}
                  title="Flip every step on/off"
                  onClick={() => onChange(invertSequencerRow(settings, rowIndex))}>Invert</button>
                <button type="button" className="card-action" aria-label={`Clear ${label} row`}
                  title="Clear this row's steps (the row stays)"
                  onClick={() => onChange(clearSequencerRow(settings, rowIndex))}>Clear</button>
                <label className="euclid-field">Chance
                  <SeqNumberInput label={`Chance for ${label} row`} value={row.chance ?? 100} min={0} max={100}
                    onCommit={(value) => onChange(updateSequencerRowControl(settings, rowIndex, "chance", value))} />%
                </label>
                <label className="euclid-field">Every
                  <SeqNumberInput label={`Every for ${label} row`} value={row.every ?? 1} min={1} max={8}
                    onCommit={(value) => onChange(updateSequencerRowControl(settings, rowIndex, "every", value))} />
                </label>
                <label className="euclid-field">Seed
                  <SeqNumberInput label={`Seed for ${label} row`} value={row.seed ?? 0} min={0} max={9999}
                    onCommit={(value) => onChange(updateSequencerRowControl(settings, rowIndex, "seed", value))} />
                </label>
              </span>
              {selectedStep?.row === rowIndex && selectedStep.step < sequencerRowLength(settings, row) && (
                <span className="sequencer-step-editor" aria-label={`Step ${selectedStep.step + 1} editor for ${label}`}>
                  <span>Step {selectedStep.step + 1}</span>
                  <label>Vel
                    <input type="range" min={5} max={100} step={5}
                      aria-label={`Velocity for ${label} step ${selectedStep.step + 1}`}
                      value={Math.round((row.velocities?.[selectedStep.step] ?? 1) * 100)}
                      onChange={(event) => {
                        const next = setSequencerStepMeta(latestSettings.current, rowIndex,
                          selectedStep.step, { velocity: Number(event.currentTarget.value) / 100 });
                        latestSettings.current = next; onChange(next);
                      }} />
                    <span>{Math.round((row.velocities?.[selectedStep.step] ?? 1) * 100)}%</span>
                  </label>
                  <label>Gate
                    <input type="range" min={5} max={100} step={5}
                      aria-label={`Gate for ${label} step ${selectedStep.step + 1}`}
                      value={row.gates?.[selectedStep.step] ?? 100}
                      onChange={(event) => {
                        const next = setSequencerStepMeta(latestSettings.current, rowIndex,
                          selectedStep.step, { gate: Number(event.currentTarget.value) });
                        latestSettings.current = next; onChange(next);
                      }} />
                    <span>{row.gates?.[selectedStep.step] ?? 100}%</span>
                  </label>
                </span>
              )}
              </span>
              <div className="step-grid" role="group" aria-label={`Steps for ${label}`}>
                {row.steps.map((on, step) => {
                  const lock = effectRow?.mode === "lock" ? effectRow.locks?.[step] ?? null : null;
                  // Gate/Loop pad rows hold across consecutive on-steps.
                  const tied = on && row.pad !== undefined && !row.durations?.some(Boolean)
                    && source?.padModes?.[row.pad] !== undefined
                    && source.padModes[row.pad] !== "trigger"
                    && row.steps[(step + row.steps.length - 1) % row.steps.length];
                  const velocity = row.velocities?.[step] ?? null;
                  const gate = row.gates?.[step] ?? null;
                  return (
                  <button key={step} type="button"
                    className={`step-button${step % 4 === 0 ? " step-beat" : ""}${tied ? " step-tie" : ""}${playing && currentStep !== undefined && currentStep % sequencerRowLength(settings, row) === step ? " step-current" : ""}${lock !== null ? " step-lock" : ""}${velocity !== null || gate !== null ? " step-meta" : ""}${selectedStep?.row === rowIndex && selectedStep.step === step ? " step-selected" : ""}`}
                    style={{ ...(lock !== null && { "--lock-height": `${Math.max(12, lock)}%` }),
                      ...(velocity !== null && { "--vel-height": `${Math.max(12, velocity * 100)}%` }),
                      ...(gate !== null && { "--gate-width": `${gate}%` }) } as CSSProperties}
                    aria-label={`${label} step ${step + 1}`} aria-pressed={on}
                    title={lock !== null
                      ? `${label} · step ${step + 1} · ${lockParameter ? parameterRegistry[lockParameter].label : "Lock"} ${lock}% · click-drag to paint`
                      : `${label} · step ${step + 1}${row.velocities?.[step] != null
                        ? ` · velocity ${Math.round(row.velocities[step]! * 100)}%` : ""}${
                        row.offsets?.[step]
                          ? ` · played ${row.offsets[step]! > 0 ? "late" : "early"}` : ""}${
                        row.durations?.[step] ? ` · held ${row.durations[step]!.toFixed(2)} beats` : ""}${
                        row.gates?.[step] ? ` · gate ${row.gates[step]}%` : ""} · click-drag to paint, Vel/Gate below`}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      setSelectedStep({ row: rowIndex, step });
                      const next = !on;
                      stepPaint.current = next;
                      paintStep(rowIndex, step, next);
                    }}
                    onPointerEnter={(event) => {
                      if (stepPaint.current === undefined || !(event.buttons & 1)) return;
                      paintStep(rowIndex, step, stepPaint.current);
                    }}
                    onPointerUp={() => { stepPaint.current = undefined; }}
                    onClick={(event) => { if (event.detail === 0) {
                      setSelectedStep({ row: rowIndex, step });
                      onChange(toggleSequencerStep(settings, rowIndex, step));
                    } }} />
                  );
                })}
              </div>
              <button type="button" className="card-action sequencer-row-audition"
                aria-label={`Audition ${label} row`}
                title="Hear this row's card once, without starting the Sequencer"
                onClick={() => onAudition?.(rowIndex)}>▶</button>
              <button type="button" className="card-action sequencer-row-solo"
                aria-label={`Solo ${label} row`} aria-pressed={Boolean(row.solo)}
                title={row.solo ? "Soloed — click to hear every row again" : "Solo: only solo rows sound"}
                onClick={() => onChange(toggleSequencerRowSolo(settings, rowIndex))}>S</button>
              <button type="button" className="card-action sequencer-row-mute"
                aria-label={`Mute ${label} row`} aria-pressed={Boolean(row.muted)}
                title={row.muted ? "Muted — click to unmute" : "Mute just this row"}
                onClick={() => onChange(toggleSequencerRowMuted(settings, rowIndex))}>M</button>
              <button type="button" className="card-action sequencer-row-duplicate" aria-label={`Duplicate ${label} row`}
                title="Duplicate this row as an independent copy"
                onClick={() => onChange(duplicateSequencerRow(settings, rowIndex))}>⧉</button>
              <button type="button" className="card-action sequencer-row-remove" aria-label={`Remove ${label} row`}
                onClick={() => {
                  if (openRoll === rowIndex) setOpenRoll(null);
                  else if (openRoll !== null && openRoll > rowIndex) setOpenRoll(openRoll - 1);
                  onChange(removeSequencerRow(settings, rowIndex));
                }}>×</button>
              {openRoll === rowIndex && row.roll && (() => {
                const rackRoll = source?.kind === "Drum rack";
                const columnLabel = (midi: number) => rackRoll ? `Pad ${midi - 35}` : midiNoteName(midi);
                const notes = row.roll;
                const midis = Array.from({ length: 25 }, (_, index) => rollBase + index);
                const selectedNote = rollSelected
                  ? notes.find((note) => note.step === rollSelected.step && note.midi === rollSelected.midi) : undefined;
                const setNotes = (next: typeof notes) => {
                  const updated = updateSequencerRoll(latestSettings.current, rowIndex, next);
                  latestSettings.current = updated;
                  onChange(updated);
                };
                return (
                <div className="piano-roll" aria-label={`Piano roll editor for ${label}`}>
                  <div className="piano-roll-tools">
                    <span>Roll · time ↓ · {rackRoll ? "pads" : "pitch"} →</span>
                    <button type="button" className="card-action" aria-label={rackRoll ? "Roll pads down" : "Roll octave down"}
                      onClick={() => setRollBase((base) => Math.max(rackRoll ? 36 : 12, base - 12))}>{rackRoll ? "Pads −" : "Oct −"}</button>
                    <button type="button" className="card-action" aria-label={rackRoll ? "Roll pads up" : "Roll octave up"}
                      onClick={() => setRollBase((base) => Math.min(rackRoll ? 103 : 96, base + 12))}>{rackRoll ? "Pads +" : "Oct +"}</button>
                    <label>Vel
                      <input type="range" min={5} max={100} step={5} disabled={!selectedNote}
                        aria-label="Selected roll note velocity"
                        value={Math.round((selectedNote?.velocity ?? 1) * 100)}
                        onChange={(event) => selectedNote && setNotes(notes.map((note) =>
                          note === selectedNote ? { ...note, velocity: Number(event.currentTarget.value) / 100 } : note))} />
                    </label>
                    <button type="button" className="card-action" aria-label="Clear roll notes"
                      title="Clear the roll; the row triggers from its steps again"
                      onClick={() => { setNotes([]); setOpenRoll(null); }}>Clear</button>
                  </div>
                  <div className="piano-roll-scroll nowheel">
                    <div className="piano-roll-grid" role="group" aria-label={`Roll notes for ${label}`}>
                      <span className="piano-roll-corner" />
                      {midis.map((midi) => (
                        <span key={midi} aria-hidden="true"
                          className={`piano-roll-key${!rackRoll && [1, 3, 6, 8, 10].includes(midi % 12) ? " piano-roll-black" : ""}${!rackRoll && midi % 12 === 0 ? " piano-roll-c" : ""}`}>
                          {rackRoll ? ((midi - 36) % 4 === 0 ? midi - 35 : "") : midi % 12 === 0 ? midiNoteName(midi) : ""}
                        </span>
                      ))}
                      {Array.from({ length: sequencerRowLength(settings, row) }, (_, step) => (<Fragment key={step}>
                        <span key={`n${step}`} aria-hidden="true" className="piano-roll-stepnum">
                          {step % 4 === 0 ? step + 1 : ""}
                        </span>
                        {midis.map((midi) => {
                          const start = notes.find((note) => note.step === step && note.midi === midi);
                          const covered = notes.find((note) => note.midi === midi
                            && step > note.step && step < note.step + note.length);
                          return (
                            <button key={`${step}-${midi}`} type="button"
                              className={`piano-roll-cell${!rackRoll && [1, 3, 6, 8, 10].includes(midi % 12) ? " piano-roll-black" : ""}${step % 16 === 0 && step > 0 ? " piano-roll-bar" : step % 4 === 0 ? " piano-roll-beat" : ""}${start ? " piano-roll-note" : covered ? " piano-roll-held" : ""}${playing && currentStep !== undefined && currentStep % sequencerRowLength(settings, row) === step ? " piano-roll-current" : ""}`}
                              aria-label={`${label} roll step ${step + 1} ${columnLabel(midi)}`}
                              aria-pressed={Boolean(start)}
                              title={`${columnLabel(midi)} · step ${step + 1}${start ? ` · ${start.length} steps · click deletes, drag down lengthens` : " · click draws, drag down lengthens"}`}
                              onContextMenu={(event) => {
                                event.preventDefault();
                                const hit = start ?? covered;
                                if (hit) setNotes(notes.filter((note) => note !== hit));
                              }}
                              onPointerDown={(event) => {
                                if (event.button !== 0) return;
                                if (start) { setNotes(notes.filter((note) => note !== start)); setRollSelected(null); return; }
                                if (covered) { setRollSelected({ step: covered.step, midi }); return; }
                                rollDrag.current = { rowIndex, step, midi };
                                setRollSelected({ step, midi });
                                setNotes([...notes, { step, midi, length: 1 }]);
                              }}
                              onPointerEnter={(event) => {
                                const drag = rollDrag.current;
                                if (!drag || drag.rowIndex !== rowIndex || drag.midi !== midi
                                  || !(event.buttons & 1) || step < drag.step) return;
                                const current = latestSettings.current.rows[rowIndex]?.roll ?? [];
                                setNotes(current.map((note) => note.step === drag.step && note.midi === midi
                                  ? { ...note, length: step - drag.step + 1 } : note));
                              }}
                              onPointerUp={() => { rollDrag.current = undefined; }}
                              onClick={(event) => {
                                // Keyboard Enter/Space (detail 0) toggles a note.
                                if (event.detail !== 0) return;
                                if (start) { setNotes(notes.filter((note) => note !== start)); setRollSelected(null); }
                                else if (!covered) { setRollSelected({ step, midi });
                                  setNotes([...notes, { step, midi, length: 1 }]); }
                              }} />
                          );
                        })}
                      </Fragment>))}
                    </div>
                  </div>
                </div>
                );
              })()}
            </div>
          );
        })}
        {settings.rows.length < maxSequencerRows && (
          <select aria-label="Add row" value="" disabled={available.length === 0}
            title={available.length ? "Add a drum rack, sound, Synth/Resonator/Device note row, or effect row" : "No drum racks, sounds, or effects yet"}
            onChange={(event) => addRow(event.currentTarget.value)}>
            <option value="" disabled hidden>+ Row</option>
            {available.map((source) => (
              <option key={source.id} value={source.id}>{source.kind} · {source.name}</option>
            ))}
          </select>
        )}
      </div>

      <p className="pattern-hint nodrag nopan nowheel">
        Rows run on their steps at the master BPM, each row looping at its own Steps length: a rack row restarts its groove,
        a sound row plays its root note, an effect row gates, toggles, locks,
        or sends one input into its effect (Send lets tails ring past off-steps;
        Lock paints the slider value per step). Timing Tightness/Swing shape
        recorded feel without rewriting it. Euclid Fill spreads
        hits evenly over the steps; Prob thins them by Seed, repeatably.
        Roll opens a top-down piano roll on sound, drum-rack,
        Synth/Resonator/Cross-synthesis/Physical and Device rows
        (time falls down; pitch left to right, pads on a rack row;
        drag down to lengthen, right-click deletes) and replaces that
        row's step triggering until you Clear it. Arm for MIDI — note
        36 is row 1. S solos a row (only solo rows sound), ▶ auditions it;
        click a step to edit its Vel/Gate below the row. Chance/Every
        thin a row per step/cycle — set a Seed and the rolls repeat
        every Play and in fast export. Steps takes any length 1–64.
      </p>
    </article>
  );
}
