import { createContext, useContext, useState, type ReactNode } from "react";
import { cardColors, type CardColor, type KnobBookmarks } from "../audio/cardPresentation";

export const CardIdentity = createContext<{ color?: CardColor; bookmarks?: KnobBookmarks; setBookmarks?: (bookmarks: KnobBookmarks) => void; compact?: boolean; toggleCompact?: () => void; locked?: boolean; toggleLock?: () => void; rename: (name: string) => void; recolor: (color?: CardColor) => void }>({
  rename: () => {}, recolor: () => {},
});

export default function CardHeading({ name, children }: { name: string; children?: ReactNode }) {
  const { color, rename, recolor, compact, toggleCompact, locked, toggleLock } = useContext(CardIdentity);
  const [draft, setDraft] = useState<string>();
  function commit() {
    if (draft?.trim() && draft.trim() !== name) rename(draft.trim());
    setDraft(undefined);
  }
  return <div className="sound-thing-heading" data-card-color={color}>
    <div className="card-heading-row">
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
      <select className="card-color-picker nodrag nopan nowheel" aria-label="Card color" title="Card color" value={color ?? ""}
        onChange={event => recolor(cardColors.find(value => value === event.currentTarget.value))}>
        <option value="">Default</option>
        {cardColors.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
      </select>
      {toggleCompact && <button type="button" className="card-view-toggle nodrag nopan nowheel"
        title={compact ? "Expand card" : "Collapse card"} aria-label={compact ? "Expand card" : "Collapse card"}
        aria-expanded={!compact} onClick={toggleCompact}>{compact ? "+" : "−"}</button>}
      {toggleLock && <button type="button" className="card-view-toggle nodrag nopan nowheel"
        title={locked ? "Unlock card dragging" : "Lock card dragging"} aria-label="Lock card dragging"
        aria-pressed={Boolean(locked)} onClick={toggleLock}>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="7" width="10" height="7" rx="1.5" />
          {locked ? <path d="M5 7V5a3 3 0 0 1 6 0v2" /> : <path d="M5 7V5a3 3 0 0 1 6 0" />}
        </svg>
      </button>}
    </div>
    {children}
  </div>;
}
