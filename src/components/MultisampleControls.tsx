import { useRef } from "react";
import { maxMultisampleZones, noteName, type MultisampleZone } from "../audio/multisample";

export default function MultisampleControls({ zones, rootNote, onChange, onAdd, onUseCurrent, onAudition }: {
  zones: MultisampleZone[] | undefined;
  rootNote: number;
  onChange: (zones: MultisampleZone[] | undefined) => void;
  onAdd: (files: File[]) => void;
  onUseCurrent: () => void;
  onAudition: (zone: MultisampleZone) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const list = zones ?? [];
  const patch = (id: string, changes: Partial<MultisampleZone>) =>
    onChange(list.map((zone) => zone.id === id ? { ...zone, ...changes } : zone));
  const number = (zone: MultisampleZone, label: string, field: "rootNote" | "lowNote" | "highNote" | "lowVelocity" | "highVelocity" | "volumeDb",
    min: number, max: number, step = 1) => (
    <label className="multisample-field">{label}
      <input type="number" aria-label={`${label} for ${zone.name}`} min={min} max={max} step={step}
        value={zone[field]}
        onChange={(event) => {
          const value = Number(event.target.value);
          if (!Number.isFinite(value)) return;
          patch(zone.id, { [field]: Math.max(min, Math.min(max, value)) });
        }} />
    </label>
  );
  return <section className="multisample nodrag nopan nowheel" aria-label="Multisample">
    <div className="multisample-head">
      <strong title="Different samples for different keys and velocities. Keys outside every zone play this card's own sample.">Multisample</strong>
      <span>{list.length ? `${list.length} zone${list.length === 1 ? "" : "s"} · base sample outside zones` : "One sample per key range"}</span>
      <button type="button" className="card-action" disabled={list.length >= maxMultisampleZones}
        title="Add audio files as zones. A note in the file name (Piano_C3.wav) becomes the zone root; ranges split at the midpoints."
        onClick={() => input.current?.click()}>Add sample</button>
      <button type="button" className="card-action" disabled={list.length >= maxMultisampleZones}
        title={`Use this card's current selection as a zone at ${noteName(rootNote)}`}
        onClick={onUseCurrent}>Use current</button>
      <input ref={input} type="file" accept="audio/*" multiple hidden aria-label="Add multisample files"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) onAdd(files);
        }} />
    </div>
    {list.length > 0 && <div className="multisample-zones">
      {list.map((zone) => <div className="multisample-zone" key={zone.id} role="group" aria-label={`Zone ${zone.name}`}>
        <button type="button" className="card-action multisample-audition" aria-label={`Audition ${zone.name}`}
          title={`Play ${zone.name} at its root ${noteName(zone.rootNote)}`} onClick={() => onAudition(zone)}>▶</button>
        <span className="multisample-name" title={zone.sourceName}>{zone.name}</span>
        <span className="multisample-range" title="Keys this zone covers">
          {noteName(zone.lowNote)}–{noteName(zone.highNote)} · root {noteName(zone.rootNote)}
        </span>
        {number(zone, "Root", "rootNote", 0, 127)}
        {number(zone, "Low", "lowNote", 0, zone.rootNote)}
        {number(zone, "High", "highNote", zone.rootNote, 127)}
        {number(zone, "Vel low", "lowVelocity", 1, zone.highVelocity)}
        {number(zone, "Vel high", "highVelocity", zone.lowVelocity, 127)}
        {number(zone, "Level dB", "volumeDb", -30, 12, 0.5)}
        <button type="button" className="card-action" aria-label={`Remove zone ${zone.name}`}
          onClick={() => onChange(list.length > 1 ? list.filter((entry) => entry.id !== zone.id) : undefined)}>×</button>
      </div>)}
    </div>}
  </section>;
}
