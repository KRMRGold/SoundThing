import { useEffect, useRef, useState } from "react";
import { previewCrossfade } from "../audio/cardMixer";
import RangeSlider from "./RangeSlider";
import { useReactFlow } from "@xyflow/react";
import { deckOf, type Crossfader, type DeckSettings } from "../audio/crossfader";
import CardKnob from "./CardKnob";
import CardHeading from "./CardHeading";

export function CrossfadeSlider({ id, position, change, overview = false }: {
  id: string; position: number; change: (value: number) => void; overview?: boolean;
}) {
  const [draft, setDraft] = useState<number>();
  const drag = useRef<{ pointer: number; value: number } | null>(null);
  const value = draft ?? position;
  // Clear after the committed position reaches the mixer in App's layout effect.
  useEffect(() => {
    if (draft === undefined) previewCrossfade(id);
  }, [draft, id]);
  useEffect(() => () => previewCrossfade(id), [id]);

  function input(next: number) {
    if (!drag.current) { change(next); return; }
    drag.current.value = next;
    previewCrossfade(id, next);
    setDraft(next);
  }
  function finish(pointer: number, cancel = false) {
    const active = drag.current;
    if (!active || active.pointer !== pointer) return;
    drag.current = null;
    if (!cancel && active.value !== position) change(active.value);
    setDraft(undefined);
    if (cancel || active.value === position) previewCrossfade(id);
  }

  return <div className="blend-control nodrag nopan nowheel" data-overview={overview || undefined}>
    A<RangeSlider className="blend-slider" step={0.1} value={value}
      aria-label={overview ? "Overview crossfade" : "Crossfade"}
      aria-valuetext={value === 50 ? "Center" : Math.abs(Math.round((value - 50) * 20) / 10) + "% toward " + (value < 50 ? "A" : "B")}
      title="Drag to blend · Double-click to center"
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return;
        drag.current = { pointer: e.pointerId, value: position };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onChange={e => input(e.target.valueAsNumber)}
      onPointerUp={e => finish(e.pointerId)}
      onPointerCancel={e => finish(e.pointerId, true)}
      onLostPointerCapture={e => finish(e.pointerId)}
      onDoubleClick={() => change(50)} />B
  </div>;
}


/** One DJ deck: tempo/sync/nudge/key-lock, gain, 3-band EQ with
 * kills, filter sweep, and Cue (pre-fader audition). Shared by the
 * Crossfader card and Perform → Decks; same state, no copies. */
export function DeckPanel({ side, deck, masterBpm, onDeck, onTempo, onNudge }: {
  side: "a" | "b"; deck: DeckSettings; masterBpm: number;
  onDeck: (deck: DeckSettings) => void;
  onTempo?: (deck: DeckSettings) => void;
  onNudge?: (factor: number) => void;
}) {
  const label = side.toUpperCase();
  const bpm = deck.bpm ?? masterBpm;
  const tempo = (next: DeckSettings) => { onDeck(next); onTempo?.(next); };
  const db = (value: number) => value <= -60 ? "KILL" : `${value > 0 ? "+" : ""}${Math.round(value)} dB`;
  const eqKnob = (name: string, key: "lowDb" | "midDb" | "highDb") =>
    <CardKnob label={name} ariaLabel={`Deck ${label} ${name}`} min={-30} max={12} step={1}
      value={Math.max(-30, deck[key])} resetValue={0} display={db(deck[key])}
      onChange={value => onDeck({ ...deck, [key]: value })} />;
  const kill = (name: string, key: "lowDb" | "midDb" | "highDb") =>
    <button type="button" className="card-action deck-kill" aria-pressed={deck[key] <= -60}
      aria-label={`Kill ${name.toLowerCase()} deck ${label}`} title={`Kill deck ${label} ${name.toLowerCase()} band`}
      onClick={() => onDeck({ ...deck, [key]: deck[key] <= -60 ? 0 : -60 })}>{name[0]} kill</button>;
  const nudge = (factor: number) => ({
    onPointerDown: () => onNudge?.(factor),
    onPointerUp: () => onNudge?.(1),
    onPointerLeave: () => onNudge?.(1),
    onPointerCancel: () => onNudge?.(1),
  });
  return <section className="deck-panel nodrag nopan nowheel" aria-label={`Deck ${label} controls`}>
    <div className="deck-head">
      <strong>Deck {label}</strong>
      <button type="button" className="card-action deck-cue" aria-pressed={Boolean(deck.cue)}
        aria-label={`Cue deck ${label}`} title="Cue: hear this deck at full level regardless of the crossfader, to prepare it"
        onClick={() => onDeck({ ...deck, cue: !deck.cue })}>Cue</button>
    </div>
    <div className="deck-knobs">
      <CardKnob label="BPM" ariaLabel={`Deck ${label} BPM`} min={40} max={240} step={0.5}
        value={bpm} resetValue={masterBpm} display={`${Math.round(bpm * 10) / 10} BPM`}
        title="Deck tempo: member loops play at this BPM"
        onChange={value => tempo({ ...deck, bpm: value, sync: false })} />
      <CardKnob label="Gain" ariaLabel={`Deck ${label} gain`} min={-24} max={12} step={1}
        value={deck.gainDb} resetValue={0} display={db(deck.gainDb)}
        onChange={value => onDeck({ ...deck, gainDb: value })} />
      <CardKnob label="Filter" ariaLabel={`Deck ${label} filter`} min={-100} max={100} step={1}
        value={deck.filter} resetValue={0}
        display={deck.filter === 0 ? "Open" : deck.filter < 0 ? `LP ${-deck.filter}%` : `HP ${deck.filter}%`}
        title="Left closes a low-pass, right opens a high-pass"
        onChange={value => onDeck({ ...deck, filter: value })} />
      {eqKnob("Low", "lowDb")}{eqKnob("Mid", "midDb")}{eqKnob("High", "highDb")}
    </div>
    <div className="deck-buttons">
      <button type="button" className="card-action" aria-pressed={Boolean(deck.sync)}
        aria-label={`Sync deck ${label}`} title="Beatmatch this deck to the master BPM"
        onClick={() => tempo(deck.sync ? { ...deck, sync: false } : { ...deck, sync: true, bpm: masterBpm })}>Sync</button>
      <button type="button" className="card-action" aria-pressed={Boolean(deck.keyLock)}
        aria-label={`Key lock deck ${label}`} title="Key lock: tempo changes keep the original pitch (Stretch)"
        onClick={() => tempo({ ...deck, keyLock: !deck.keyLock })}>Key lock</button>
      <button type="button" className="card-action" aria-label={`Nudge deck ${label} down`}
        title="Hold to bend deck tempo down" {...nudge(0.98)}>Nudge −</button>
      <button type="button" className="card-action" aria-label={`Nudge deck ${label} up`}
        title="Hold to bend deck tempo up" {...nudge(1.02)}>Nudge +</button>
      {kill("Low", "lowDb")}{kill("Mid", "midDb")}{kill("High", "highDb")}
    </div>
  </section>;
}

export function CrossfaderCard({ id, name, sources, value, change, masterBpm = 120, onDeckTempo, onDeckNudge }: {
  id: string; name: string; sources: readonly { id: string; name: string; kind?: string }[];
  value: Crossfader; change: (next: Crossfader) => void;
  masterBpm?: number;
  onDeckTempo?: (side: "a" | "b", deck: DeckSettings) => void;
  onDeckNudge?: (side: "a" | "b", factor: number) => void;
}) {
  const setDeck = (side: "a" | "b", deck: DeckSettings) =>
    change({ ...value, decks: { a: deckOf(value, "a"), b: deckOf(value, "b"), [side]: deck } });
  const { deleteElements } = useReactFlow();
  return <article className="sound-thing blend-card" aria-label={name}>
    <div className="sound-thing-top">
      <CardHeading name={name} actions={<button className="card-action nodrag" aria-label="Delete card"
        onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>}>
        <small>DJ decks · equal power</small>
      </CardHeading>
    </div>
    <div className="deck-panels">
      {(["a", "b"] as const).map(side => <DeckPanel key={side} side={side} deck={deckOf(value, side)}
        masterBpm={masterBpm} onDeck={deck => setDeck(side, deck)}
        onTempo={deck => onDeckTempo?.(side, deck)} onNudge={factor => onDeckNudge?.(side, factor)} />)}
    </div>
    <CrossfadeSlider id={id} position={value.position} change={position => change({ ...value, position })} />
    <div className="blend-groups nodrag nopan nowheel">
      {(["a", "b"] as const).map(side => {
        const other = side === "a" ? "b" : "a";
        return <fieldset key={side}><legend>Group {side.toUpperCase()}</legend>
          {sources.map(source => <label key={source.id} title={source.kind ? `${source.kind} · ${source.name}` : source.name}>
            <input type="checkbox" aria-label={side.toUpperCase() + " · " + (source.kind ? `${source.kind} · ${source.name}` : source.name)}
              checked={value[side].includes(source.id)} onChange={e => change({
                ...value, [side]: e.target.checked ? [...value[side], source.id] : value[side].filter(v => v !== source.id),
                [other]: value[other].filter(v => v !== source.id),
              })} />{source.kind ? `${source.kind} · ${source.name}` : source.name}
          </label>)}
        </fieldset>;
      })}
    </div>
    {(!sources.some(s => value.a.includes(s.id)) || !sources.some(s => value.b.includes(s.id))) &&
      <small>Choose a sound or rack on each side to start blending.</small>}
  </article>;
}
