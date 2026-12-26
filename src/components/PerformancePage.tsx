import { useEffect, useState } from "react";
import type { Scene } from "../audio/scenes";
import { cardColorHex } from "../audio/cardPresentation";
import type { MorphAction, MorphSettings } from "../audio/morph";
import { MorphPad } from "./MorphCard";
import { CrossfadeSlider, DeckPanel } from "./CrossfaderCard";
import { deckOf, type Crossfader, type DeckSettings } from "../audio/crossfader";
import RangeSlider from "./RangeSlider";
import { maxPerformWidgets, type PerformWidget } from "../performWidgets";

export type PerformanceTab = "scenes" | "decks" | "footswitch" | "custom";
export type PerformCard = { id: string; name: string; playing: boolean };
export type DeckCard = { id: string; name: string; playing: boolean; waveform?: number[] };

/** Performance page: one overlay, three views over the same live
 * engines — A scene pads + Morph macros, B DJ decks + crossfader,
 * C four huge footswitch pads (tap or keys 1-4). No duplicate
 * state: every control calls the same handlers as the canvas. */
export function PerformancePage({ scenes, activeScene, launchScene, morph, onMorph,
  crossfader, onCrossfade, onDeckChange, onDeckTempo, onDeckNudge, deckA, deckB, toggleCard, anyPlaying, transportPlay,
  transportStop, nextScene, recordLoop, recording, undo, canUndo, muted, toggleMute, bpm,
  onBpm, close, widgets, onWidgetsChange, performCards, onWidgetPad, onWidgetValue, widgetValue, widgetActive }: {
  scenes: Scene[]; activeScene?: Scene; launchScene: (scene: Scene) => void;
  morph?: { id: string; name: string; value: MorphSettings };
  onMorph: (id: string, action: MorphAction) => void;
  crossfader?: { id: string; value: Crossfader };
  onCrossfade: (id: string, position: number) => void;
  onDeckChange?: (id: string, value: Crossfader) => void;
  onDeckTempo?: (id: string, side: "a" | "b", deck: DeckSettings) => void;
  onDeckNudge?: (id: string, side: "a" | "b", factor: number) => void;
  deckA: DeckCard[]; deckB: DeckCard[];
  toggleCard: (id: string) => void;
  anyPlaying: boolean; transportPlay: () => void; transportStop: () => void;
  nextScene: () => void; recordLoop: () => void; recording: boolean;
  undo: () => void; canUndo: boolean; muted: boolean; toggleMute: () => void;
  bpm: number; onBpm: (bpm: number) => void; close: () => void;
  widgets: PerformWidget[]; onWidgetsChange: (widgets: PerformWidget[]) => void;
  performCards: PerformCard[];
  onWidgetPad: (action: string) => void;
  onWidgetValue: (parameter: string, value: number) => void;
  widgetValue: (parameter: string) => number | null;
  widgetActive: (action: string) => boolean;
}) {
  const [tab, setTab] = useState<PerformanceTab>(() => {
    try {
      const saved = localStorage.getItem("soundthing-performance-tab");
      return saved === "decks" || saved === "footswitch" || saved === "custom" ? saved : "scenes";
    } catch { return "scenes"; }
  });
  useEffect(() => {
    try { localStorage.setItem("soundthing-performance-tab", tab); } catch { /* private mode */ }
  }, [tab]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") { close(); return; }
      if (tab !== "footswitch" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
      if (event.key === "1") anyPlaying ? transportStop() : transportPlay();
      else if (event.key === "2") nextScene();
      else if (event.key === "3") recordLoop();
      else if (event.key === "4") toggleMute();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [tab, anyPlaying, transportPlay, transportStop, nextScene, recordLoop, toggleMute, close]);

  const deck = (label: string, cards: DeckCard[]) => <section className="perf-deck" aria-label={`Deck ${label}`}>
    <h3>Deck {label}</h3>
    {crossfader && onDeckChange && <DeckPanel side={label.toLowerCase() as "a" | "b"}
      deck={deckOf(crossfader.value, label.toLowerCase() as "a" | "b")} masterBpm={bpm}
      onDeck={next => onDeckChange(crossfader.id, { ...crossfader.value,
        decks: { a: deckOf(crossfader.value, "a"), b: deckOf(crossfader.value, "b"),
          [label.toLowerCase()]: next } })}
      onTempo={next => onDeckTempo?.(crossfader.id, label.toLowerCase() as "a" | "b", next)}
      onNudge={factor => onDeckNudge?.(crossfader.id, label.toLowerCase() as "a" | "b", factor)} />}
    {cards.length ? cards.map(card => <div key={card.id} className="perf-deck-card">
      <span className="perf-deck-name">{card.name}</span>
      {card.waveform?.length ? <svg className="perf-wave" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
        {card.waveform.map((peak, index) => <rect key={index}
          x={index * 100 / card.waveform!.length} width={Math.max(0.6, 60 / card.waveform!.length)}
          y={12 - Math.min(1, peak) * 11} height={Math.max(1, Math.min(1, peak) * 22)} />)}
      </svg> : null}
      <button type="button" className="perf-toggle" aria-pressed={card.playing}
        aria-label={`${card.playing ? "Stop" : "Play"} ${card.name}`}
        onClick={() => toggleCard(card.id)}>{card.playing ? "■" : "▶"}</button>
    </div>) : <p className="perf-empty">No cards on this side yet — assign a Crossfader group, or add sounds.</p>}
  </section>;

  return <div className="performance-page" role="dialog" aria-label="Performance page">
    <header className="perf-head">
      <div className="perf-tabs" role="tablist" aria-label="Performance views">
        {([["scenes", "Scenes"], ["decks", "Decks"], ["footswitch", "Footswitch"], ["custom", "Custom"]] as const).map(([id, label]) =>
          <button key={id} type="button" role="tab" aria-selected={tab === id}
            className="perf-tab" onClick={() => setTab(id)}>{label}</button>)}
      </div>
      <span className="perf-bpm">{Math.round(bpm)} BPM</span>
      <button type="button" className="perf-close" aria-label="Close performance page" onClick={close}>×</button>
    </header>

    {tab === "scenes" && <div className="perf-scenes">
      <section aria-label="Scene pads">
        {scenes.length ? <div className="perf-pads">
          {scenes.map(scene => <button key={scene.name} type="button" className="perf-pad"
            aria-pressed={activeScene?.name === scene.name}
            style={scene.color ? { borderColor: cardColorHex[scene.color],
              background: `color-mix(in srgb, ${cardColorHex[scene.color]} 26%, var(--panel))` } : undefined}
            onClick={() => launchScene(scene)}>{scene.name}</button>)}
        </div> : <p className="perf-empty">No scenes yet — capture one from the Scenes strip, then launch it here.</p>}
      </section>
      <section className="perf-morph" aria-label="Morph">
        {morph ? <>
          <h3>{morph.name}</h3>
          <MorphPad value={morph.value} onMorph={action => onMorph(morph.id, action)} />
          <button type="button" className="perf-wide" onClick={() => onMorph(morph.id, { kind: "mutate" })}>Mutate</button>
        </> : <p className="perf-empty">Add a Morph card to blend captured states here.</p>}
      </section>
      <section className="perf-macros" aria-label="Macros">
        <label>Tempo
          <RangeSlider aria-label="Performance tempo" min={40} max={240} step={1} value={bpm}
            onChange={event => onBpm(event.currentTarget.valueAsNumber)} />
          <span>{Math.round(bpm)}</span>
        </label>
        <button type="button" className="perf-wide" onClick={anyPlaying ? transportStop : transportPlay}>
          {anyPlaying ? "■ Stop" : "▶ Play"}</button>
        <button type="button" className="perf-wide" aria-pressed={muted} onClick={toggleMute}>{muted ? "Muted" : "Mute"}</button>
      </section>
    </div>}

    {tab === "decks" && <div className="perf-decks">
      {deck("A", deckA)}
      <div className="perf-crossfade">
        {crossfader
          ? <CrossfadeSlider id={crossfader.id} position={crossfader.value.position}
              change={position => onCrossfade(crossfader.id, position)} />
          : <p className="perf-empty">Add a Crossfader card to blend A and B.</p>}
      </div>
      {deck("B", deckB)}
    </div>}

    {tab === "footswitch" && <div className="perf-footswitch">
      <button type="button" className="perf-foot" aria-pressed={anyPlaying}
        onClick={anyPlaying ? transportStop : transportPlay}>
        <strong>{anyPlaying ? "■ Stop" : "▶ Play"}</strong><span>1</span></button>
      <button type="button" className="perf-foot" disabled={!scenes.length} onClick={nextScene}>
        <strong>Next scene</strong><span>2</span></button>
      <button type="button" className="perf-foot" aria-pressed={recording} onClick={recordLoop}>
        <strong>{recording ? "● Recording…" : "Record loop"}</strong><span>3</span></button>
      <button type="button" className="perf-foot" aria-pressed={muted} onClick={toggleMute}>
        <strong>{muted ? "Muted" : "Mute"}</strong><span>4</span></button>
      <button type="button" className="perf-undo" disabled={!canUndo} onClick={undo}>Undo</button>
      <p className="perf-empty">Tap, or press 1–4. Esc closes.</p>
    </div>}

    {tab === "custom" && <CustomPerform widgets={widgets} onWidgetsChange={onWidgetsChange}
      cards={performCards} scenes={scenes} onPad={onWidgetPad} onValue={onWidgetValue}
      value={widgetValue} active={widgetActive} />}
  </div>;
}

function CustomPerform({ widgets, onWidgetsChange, cards, scenes, onPad, onValue, value, active }: {
  widgets: PerformWidget[];
  onWidgetsChange: (widgets: PerformWidget[]) => void;
  cards: PerformCard[];
  scenes: Scene[];
  onPad: (action: string) => void;
  onValue: (parameter: string, value: number) => void;
  value: (parameter: string) => number | null;
  active: (action: string) => boolean;
}) {
  const [editing, setEditing] = useState(widgets.length === 0);
  const padOptions: [string, string][] = [
    ["play", "Play"], ["stop", "Stop"], ["mute", "Mute / unmute"],
    ["nextScene", "Next scene"], ["recordLoop", "Record loop"],
    ...cards.map((card): [string, string] => [`card:${card.id}`, `Toggle ${card.name}`]),
    ...scenes.map((scene): [string, string] => [`scene:${scene.name}`, `Scene ${scene.name}`]),
  ];
  const parameterOptions: [string, string][] = [
    ["tempo", "Tempo"], ["crossfade", "Crossfader"],
    ...cards.flatMap((card): [string, string][] => [
      [`level:${card.id}`, `${card.name} level`], [`pan:${card.id}`, `${card.name} pan`]]),
  ];
  const add = (kind: PerformWidget["kind"]) => {
    if (widgets.length >= maxPerformWidgets) return;
    const widget: PerformWidget = kind === "pad"
      ? { id: crypto.randomUUID(), kind, label: "Play", action: "play" }
      : kind === "slider"
        ? { id: crypto.randomUUID(), kind, label: "Tempo", parameter: "tempo" }
        : { id: crypto.randomUUID(), kind, label: "XY", xParameter: "crossfade", yParameter: "tempo" };
    onWidgetsChange([...widgets, widget]);
    setEditing(true);
  };
  const patch = (id: string, changes: Partial<PerformWidget>) =>
    onWidgetsChange(widgets.map((widget) => widget.id === id ? { ...widget, ...changes } : widget));
  const move = (index: number, delta: number) => {
    const next = [...widgets];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onWidgetsChange(next);
  };
  const select = (widget: PerformWidget, label: string, field: "action" | "parameter" | "xParameter" | "yParameter",
    options: [string, string][]) => (
    <label>{label}
      <select aria-label={`${label} for ${widget.label}`} value={widget[field] ?? options[0][0]}
        onChange={(event) => patch(widget.id, { [field]: event.target.value })}>
        {options.map(([optionValue, optionLabel]) =>
          <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
        {widget[field] && !options.some(([optionValue]) => optionValue === widget[field]) &&
          <option value={widget[field]}>Unavailable target</option>}
      </select>
    </label>
  );
  return <div className="perf-custom">
    <div className="perf-custom-head">
      <strong>Your performance page</strong>
      <span>{widgets.length} control{widgets.length === 1 ? "" : "s"} · saved with the project</span>
      <button type="button" className="perf-tab" aria-pressed={editing}
        onClick={() => setEditing((open) => !open)}>{editing ? "Done" : "Edit"}</button>
      {editing && <>
        <button type="button" className="perf-tab" onClick={() => add("pad")}>Add pad</button>
        <button type="button" className="perf-tab" onClick={() => add("slider")}>Add slider</button>
        <button type="button" className="perf-tab" onClick={() => add("xy")}>Add XY</button>
      </>}
    </div>
    {widgets.length === 0 && <p className="perf-empty">
      Build your own page: add pads for cards and scenes, sliders for tempo, levels and the crossfader, and XY pads that move two things at once.</p>}
    <div className="perf-custom-grid">
      {widgets.map((widget, index) => <div className="perf-widget" key={widget.id}>
        {widget.kind === "pad" && <button type="button" className="perf-pad perf-widget-pad"
          aria-pressed={widget.action ? active(widget.action) : false}
          disabled={!widget.action || (widget.action.startsWith("card:")
            && !cards.some((card) => `card:${card.id}` === widget.action))}
          onClick={() => widget.action && onPad(widget.action)}>{widget.label}</button>}
        {widget.kind === "slider" && <label className="perf-widget-slider">{widget.label}
          <input type="range" aria-label={widget.label} min={0} max={1} step={0.001}
            disabled={!widget.parameter || value(widget.parameter) === null}
            value={widget.parameter ? value(widget.parameter) ?? 0 : 0}
            onChange={(event) => widget.parameter && onValue(widget.parameter, event.target.valueAsNumber)} />
        </label>}
        {widget.kind === "xy" && <div className="perf-widget-xy">
          <span>{widget.label}</span>
          <div className="perf-xy-pad" role="group" aria-label={`${widget.label} XY pad`}
            onPointerDown={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const moveTo = (clientX: number, clientY: number) => {
                if (widget.xParameter) onValue(widget.xParameter,
                  Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)));
                if (widget.yParameter) onValue(widget.yParameter,
                  Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height)));
              };
              moveTo(event.clientX, event.clientY);
              const drag = (next: PointerEvent) => moveTo(next.clientX, next.clientY);
              const up = () => {
                window.removeEventListener("pointermove", drag);
                window.removeEventListener("pointerup", up);
              };
              window.addEventListener("pointermove", drag);
              window.addEventListener("pointerup", up);
            }}>
            <span className="perf-xy-dot" style={{
              left: `${(widget.xParameter ? value(widget.xParameter) ?? 0.5 : 0.5) * 100}%`,
              bottom: `${(widget.yParameter ? value(widget.yParameter) ?? 0.5 : 0.5) * 100}%`,
            }} />
          </div>
          <input type="range" aria-label={`${widget.label} X`} min={0} max={1} step={0.001}
            value={widget.xParameter ? value(widget.xParameter) ?? 0 : 0}
            onChange={(event) => widget.xParameter && onValue(widget.xParameter, event.target.valueAsNumber)} />
          <input type="range" aria-label={`${widget.label} Y`} min={0} max={1} step={0.001}
            value={widget.yParameter ? value(widget.yParameter) ?? 0 : 0}
            onChange={(event) => widget.yParameter && onValue(widget.yParameter, event.target.valueAsNumber)} />
        </div>}
        {editing && <div className="perf-widget-edit">
          <label>Label
            <input aria-label={`Label for ${widget.label}`} value={widget.label}
              onChange={(event) => patch(widget.id, { label: event.target.value })} />
          </label>
          {widget.kind === "pad" && select(widget, "Pad does", "action", padOptions)}
          {widget.kind === "slider" && select(widget, "Slider moves", "parameter", parameterOptions)}
          {widget.kind === "xy" && <>
            {select(widget, "X moves", "xParameter", parameterOptions)}
            {select(widget, "Y moves", "yParameter", parameterOptions)}
          </>}
          <span className="perf-widget-move">
            <button type="button" aria-label={`Move ${widget.label} earlier`} disabled={index === 0}
              onClick={() => move(index, -1)}>←</button>
            <button type="button" aria-label={`Move ${widget.label} later`} disabled={index === widgets.length - 1}
              onClick={() => move(index, 1)}>→</button>
            <button type="button" aria-label={`Remove ${widget.label}`}
              onClick={() => onWidgetsChange(widgets.filter((entry) => entry.id !== widget.id))}>×</button>
          </span>
        </div>}
      </div>)}
    </div>
  </div>;
}
