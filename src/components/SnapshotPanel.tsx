import { useMemo, useState } from "react";
import type { ProjectSnapshot } from "../storage/workspace";

/**
 * Project snapshots: named save-points on a branching timeline.
 * Click a point to preview it (mini-map + what's in it), then Restore
 * (auto-snapshots the current canvas first, so nothing is lost) or
 * Branch (restore + start a named branch from there). Taking a new
 * snapshot after restoring an old one forks the timeline.
 */
export default function SnapshotPanel({ open, disabled, snapshots, activeId, currentNames,
  onClose, onTake, onRestore, onBranch, onDelete }: {
  open: boolean;
  disabled: boolean;
  snapshots: ProjectSnapshot[];
  activeId?: string;
  currentNames: string[];
  onClose: () => void;
  onTake: (name: string) => void;
  onRestore: (entry: ProjectSnapshot) => void;
  onBranch: (entry: ProjectSnapshot) => void;
  onDelete: (entry: ProjectSnapshot) => void;
}) {
  const [name, setName] = useState("");
  const [selectedId, setSelectedId] = useState<string>();
  const selected = snapshots.find((entry) => entry.id === selectedId)
    ?? snapshots.find((entry) => entry.id === activeId) ?? snapshots.at(-1);
  // Depth in the branch tree (parent chain), for timeline indentation.
  const depths = useMemo(() => {
    const byId = new Map(snapshots.map((entry) => [entry.id, entry]));
    const depthOf = (entry: ProjectSnapshot, seen = new Set<string>()): number => {
      if (!entry.parentId || seen.has(entry.id)) return 0;
      const parent = byId.get(entry.parentId);
      return parent ? depthOf(parent, seen.add(entry.id)) + 1 : 0;
    };
    return new Map(snapshots.map((entry) => [entry.id, Math.min(6, depthOf(entry))]));
  }, [snapshots]);
  const preview = selected?.snapshot;
  const previewNames = preview?.soundThings.map((thing) => thing.sourceName) ?? [];
  const added = previewNames.filter((entry) => !currentNames.includes(entry));
  const removed = currentNames.filter((entry) => !previewNames.includes(entry));
  const positions = preview?.soundThings.map((thing) => thing.position) ?? [];
  const bounds = positions.length ? {
    minX: Math.min(...positions.map((p) => p.x)), maxX: Math.max(...positions.map((p) => p.x)),
    minY: Math.min(...positions.map((p) => p.y)), maxY: Math.max(...positions.map((p) => p.y)),
  } : undefined;

  return <aside id="snapshots-panel" className="files-panel snapshots-panel" aria-label="Snapshots" hidden={!open}
    onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
    }}>
    <header>
      <strong>Snapshots</strong>
      <button type="button" className="icon-button delete-card" title="Close snapshots"
        aria-label="Close snapshots" onClick={onClose}>×</button>
    </header>
    <p className="files-empty">Named save-points in this browser. Restoring auto-snapshots
      the current canvas first; snapshot again after a restore to branch.</p>
    <div className="snapshot-take">
      <input type="text" value={name} placeholder={`Snapshot ${snapshots.length + 1}`}
        aria-label="Snapshot name" maxLength={80}
        onChange={(event) => setName(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !disabled) { onTake(name.trim()); setName(""); }
        }} />
      <button type="button" className="toolbar-button primary" disabled={disabled}
        onClick={() => { onTake(name.trim()); setName(""); }}>Take snapshot</button>
    </div>
    {snapshots.length ? <ol className="snapshot-list" aria-label="Snapshot timeline">
      {[...snapshots].reverse().map((entry) => <li key={entry.id}
        style={{ marginLeft: (depths.get(entry.id) ?? 0) * 14 }}>
        <button type="button" className="snapshot-entry"
          aria-current={entry.id === activeId || undefined}
          aria-pressed={selected?.id === entry.id}
          title={`${entry.name} · ${new Date(entry.createdAt).toLocaleString()}`}
          onClick={() => setSelectedId(entry.id)}>
          <span className="snapshot-dot" aria-hidden="true">{entry.id === activeId ? "●" : "○"}</span>
          <span className="snapshot-name">{entry.name}</span>
          <small>{entry.snapshot.soundThings.length} cards · {
            new Date(entry.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small>
        </button>
      </li>)}
    </ol> : <p className="files-empty">No snapshots yet — take one before a big change.</p>}
    {selected && preview && <section className="snapshot-preview" aria-label={`Preview ${selected.name}`}>
      <strong>{selected.name}</strong>
      {bounds && <svg className="snapshot-minimap" viewBox="0 0 100 56" role="img"
        aria-label={`${preview.soundThings.length} cards on the canvas`}>
        {preview.soundThings.map((thing) => <rect key={thing.id} width="7" height="5" rx="1"
          x={4 + 88 * (thing.position.x - bounds.minX) / Math.max(1, bounds.maxX - bounds.minX)}
          y={4 + 44 * (thing.position.y - bounds.minY) / Math.max(1, bounds.maxY - bounds.minY)} />)}
      </svg>}
      <p className="files-empty">
        {preview.soundThings.length} cards{preview.masterBpm ? ` · ${preview.masterBpm} BPM` : ""}
        {added.length ? ` · adds ${added.slice(0, 3).join(", ")}${added.length > 3 ? "…" : ""}` : ""}
        {removed.length ? ` · drops ${removed.slice(0, 3).join(", ")}${removed.length > 3 ? "…" : ""}` : ""}
        {!added.length && !removed.length ? " · same cards as now" : ""}
      </p>
      <div className="files-actions">
        <button type="button" className="toolbar-button primary" disabled={disabled}
          onClick={() => onRestore(selected)}>Restore</button>
        <button type="button" className="toolbar-button" disabled={disabled}
          title="Restore this point and start a named branch from it"
          onClick={() => onBranch(selected)}>Branch from here</button>
        <button type="button" className="toolbar-button" disabled={disabled}
          aria-label={`Delete snapshot ${selected.name}`}
          onClick={() => { onDelete(selected); setSelectedId(undefined); }}>Delete</button>
      </div>
    </section>}
  </aside>;
}
