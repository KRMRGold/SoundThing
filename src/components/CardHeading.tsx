import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { cardColorHex, cardColors, type CardColor, type ColorGroups, type KnobBookmarks } from "../audio/cardPresentation";
import { getCardOutput } from "../audio/cardMixer";
import { watchVisual } from "../visualScheduler";
import { OverviewContext } from "./CardOverview";

export const CardIdentity = createContext<{ cardId?: string; playing?: boolean; color?: CardColor; bookmarks?: KnobBookmarks; setBookmarks?: (bookmarks: KnobBookmarks) => void; compact?: boolean; toggleCompact?: () => void; locked?: boolean; toggleLock?: () => void; scenePinned?: boolean; toggleScenePin?: () => void; randomize?: () => void; clearSettings?: () => void; colorGroups?: ColorGroups; renameColorGroup?: (color: CardColor, name: string) => void; rename: (name: string) => void; recolor: (color?: CardColor) => void }>({
  rename: () => {}, recolor: () => {},
});


/**
 * Header activity: a playing dot plus a mini level meter tapped from the
 * card's output send. Fixed width so headers never shift; paints via refs
 * at the adaptive visual rate, no re-renders. The dot lights while the
 * card is playing or its output is actually sounding (effects, notes).
 */
function CardActivity() {
  const { cardId, playing } = useContext(CardIdentity);
  const overview = useContext(OverviewContext);
  const dot = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  useEffect(() => {
    if (!cardId || overview || !dot.current) return;
    let analyser: AnalyserNode | undefined;
    let tapped: AudioNode | undefined;
    let samples: Float32Array | undefined;
    let level = 0;
    const detach = () => {
      if (analyser && tapped) { try { tapped.disconnect(analyser); } catch { /* already gone */ } }
      tapped = undefined;
      analyser = undefined;
      level = 0;
    };
    const tick = () => {
      const output = getCardOutput(cardId);
      if (output !== tapped) detach();
      if (output && !tapped) {
        analyser = output.context.createAnalyser();
        analyser.fftSize = 256;
        samples = new Float32Array(analyser.fftSize);
        output.connect(analyser);
        tapped = output;
      }
      let peak = 0;
      if (analyser && samples) {
        analyser.getFloatTimeDomainData(samples as Float32Array<ArrayBuffer>);
        for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
      }
      level = Math.max(peak, level * 0.72);
      const width = Math.min(100, Math.round(level * 130)) + "%";
      const active = String(Boolean(playingRef.current || level > 0.015));
      if (fill.current && fill.current.style.width !== width) fill.current.style.width = width;
      if (dot.current && dot.current.dataset.active !== active) dot.current.dataset.active = active;
    };
    return watchVisual(dot.current, tick, 90, detach);
  }, [cardId, overview]);
  return <span className="card-activity" aria-hidden="true" title={playing ? "Playing" : undefined}>
    <span ref={dot} className="card-activity-dot" data-active={String(Boolean(playing))} />
    <span className="card-activity-meter"><span ref={fill} className="card-activity-fill" /></span>
  </span>;
}

/**
 * Card header, option 3 (split row): identity left (filled color dot + title),
 * an optional mode (Arm / Bypass) separated by a divider, then bare-glyph
 * actions right. The header is identical selected or unselected — selection
 * only changes the card border, nothing appears, disappears or shifts.
 */
export default function CardHeading({ name, mode, actions, children }:
  { name: string; mode?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  const { color, rename, recolor, compact, toggleCompact, locked, toggleLock, scenePinned, toggleScenePin, randomize, clearSettings, colorGroups, renameColorGroup } = useContext(CardIdentity);
  const [groupDraft, setGroupDraft] = useState<string>();
  const [draft, setDraft] = useState<string>();
  const [colorsOpen, setColorsOpen] = useState(false);
  const colorWrap = useRef<HTMLSpanElement>(null);
  const heading = useRef<HTMLDivElement>(null);
  // Tint the card root directly; a .sound-thing:has([data-card-color])
  // selector forced style recalc across every card subtree per frame.
  useEffect(() => {
    const card = heading.current?.closest<HTMLElement>(".sound-thing");
    if (!card) return;
    if (color) {
      card.style.setProperty("--card-tint", cardColorHex[color]);
      card.style.borderColor = cardColorHex[color];
    } else {
      card.style.removeProperty("--card-tint");
      card.style.borderColor = "";
    }
  }, [color]);
  useEffect(() => {
    if (!colorsOpen) return;
    const close = (event: PointerEvent) => {
      if (!colorWrap.current?.contains(event.target as Node)) setColorsOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setColorsOpen(false); };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [colorsOpen]);
  function commit() {
    if (draft?.trim() && draft.trim() !== name) rename(draft.trim());
    setDraft(undefined);
  }
  function pick(next?: CardColor) {
    recolor(next);
    setColorsOpen(false);
  }
  return <div ref={heading} className="sound-thing-heading" data-card-color={color}>
    <div className="card-heading-row">
      <span className="card-color-wrap" ref={colorWrap}>
        <button type="button" className="card-color-dot nodrag nopan nowheel" aria-label="Card color" title="Card color"
          aria-haspopup="true" aria-expanded={colorsOpen}
          onClick={() => setColorsOpen(open => !open)}>
          <span aria-hidden="true" style={color ? { background: cardColorHex[color], borderColor: cardColorHex[color] } : undefined} />
        </button>
        {colorsOpen && <span className="card-color-popover nodrag nopan nowheel" role="group" aria-label="Card color choices">
          <strong>Card color</strong>
          <span className="card-color-swatches">
            <button type="button" className="card-color-swatch none" aria-label="No color" title="No color"
              aria-pressed={!color} onClick={() => pick(undefined)}>∅</button>
            {cardColors.map(value => <button key={value} type="button" className="card-color-swatch"
              aria-label={`Card color ${value}`} title={colorGroups?.[value] ?? value[0].toUpperCase() + value.slice(1)}
              aria-pressed={color === value} style={{ background: cardColorHex[value] }}
              onClick={() => pick(value)} />)}
          </span>
          {color && renameColorGroup && <label className="card-color-group-name">Group name
            <input aria-label={`Group name for ${color}`} maxLength={40}
              placeholder={color[0].toUpperCase() + color.slice(1)}
              value={groupDraft ?? colorGroups?.[color] ?? ""}
              onChange={event => setGroupDraft(event.currentTarget.value)}
              onBlur={() => { if (groupDraft !== undefined) renameColorGroup(color, groupDraft); setGroupDraft(undefined); }}
              onKeyDown={event => { event.stopPropagation();
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") { setGroupDraft(undefined); event.currentTarget.blur(); } }} />
          </label>}
        </span>}
      </span>
      {draft !== undefined ? <input className="card-name-input nodrag nopan nowheel" aria-label="Card name" autoFocus
        value={draft} maxLength={120} onFocus={event => event.currentTarget.select()}
        onChange={event => setDraft(event.currentTarget.value)} onBlur={commit}
        onKeyDown={event => {
          event.stopPropagation();
          if (event.key === "Enter") { event.preventDefault(); commit(); }
          if (event.key === "Escape") { event.preventDefault(); setDraft(undefined); }
        }} /> : <strong title="Double-click to rename" tabIndex={0}
          onDoubleClick={event => { event.stopPropagation(); setDraft(name); }}
          onKeyDown={event => { if (event.key === "Enter") { event.stopPropagation(); setDraft(name); } }}>{name}</strong>}
      <CardActivity />
      {mode}
      {mode && <span className="card-header-divider" aria-hidden="true" />}
      {toggleCompact && <button type="button" className="header-glyph nodrag nopan nowheel"
        title={compact ? "Expand card" : "Collapse card"} aria-label={compact ? "Expand card" : "Collapse card"}
        aria-expanded={!compact} onClick={toggleCompact}>{compact ? "+" : "−"}</button>}
      {toggleLock && <button type="button" className="header-glyph nodrag nopan nowheel"
        title={locked ? "Unlock card dragging" : "Lock card dragging"} aria-label="Lock card dragging"
        aria-pressed={Boolean(locked)} onClick={toggleLock}>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="7" width="10" height="7" rx="1.5" />
          {locked ? <path d="M5 7V5a3 3 0 0 1 6 0v2" /> : <path d="M5 7V5a3 3 0 0 1 6 0" />}
        </svg>
      </button>}
      {toggleScenePin && <button type="button" className="header-glyph header-mode scene-pin nodrag nopan nowheel"
        title={scenePinned ? "Pinned: scene launches leave this card playing. Click to unpin." : "Pin for scenes: scene launches leave this card's playback alone"}
        aria-label="Pin for scenes" aria-pressed={Boolean(scenePinned)} onClick={toggleScenePin}>Pin</button>}
      {randomize && <button type="button" className="header-glyph randomize-card nodrag nopan nowheel"
        title="Randomize this card (one undo step)" aria-label="Randomize" onClick={randomize}>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.4">
          <rect x="2" y="2" width="12" height="12" rx="2.5" />
          <circle cx="5.2" cy="5.2" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="10.8" cy="5.2" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="8" cy="8" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="5.2" cy="10.8" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="10.8" cy="10.8" r="1.15" fill="currentColor" stroke="none" />
        </svg>
      </button>}
      {clearSettings && <button type="button" className="header-glyph header-mode clear-card nodrag nopan nowheel"
        title="Clear this card's pattern — steps and piano roll empty, all settings stay (one undo step)"
        aria-label="Clear card" onClick={clearSettings}>Clear</button>}
      {actions}
    </div>
    {children}
  </div>;
}
