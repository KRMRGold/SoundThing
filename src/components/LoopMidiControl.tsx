import { createContext, useContext, useState } from "react";
import { loopMidiActions, loopMidiLabels, recordMidiActions, type LoopMidiAction, type LoopMidiBindings } from "../audio/loopMidi";

export const loopMidiContext = createContext({
  connected: false,
  blocked: false,
  learning: null as { id: string; action: LoopMidiAction } | null,
  openSettings: () => {},
  learn: (_id: string, _action: LoopMidiAction) => {},
  clear: (_id: string, _action: LoopMidiAction) => {},
  cancel: (_id: string) => {},
});

export default function LoopMidiControl({ id, bindings, blank = false }: { id: string; bindings?: LoopMidiBindings; blank?: boolean }) {
  const { connected, blocked, learning, openSettings, learn, clear, cancel } = useContext(loopMidiContext);
  const [open, setOpen] = useState(false);
  return <details className="loop-midi nodrag nopan nowheel" onToggle={(event) => {
    setOpen(event.currentTarget.open);
    if (!event.currentTarget.open) cancel(id);
  }}>
    <summary>MIDI Learn</summary>
    {open && <div className="loop-midi-controls">
      {!connected && <button type="button" className="card-action" onClick={openSettings}>MIDI settings</button>}
      {(blank ? recordMidiActions : loopMidiActions).map((action) => {
        const binding = bindings?.[action];
        const label = loopMidiLabels[action];
        const waiting = learning?.id === id && learning.action === action;
        return <div className="loop-midi-row" key={action}>
          <span>{label}</span>
          <button type="button" className="card-action" disabled={!connected || blocked}
            aria-label={waiting ? `Cancel learning ${label}` : `Learn ${label}`}
            onClick={() => waiting ? cancel(id) : learn(id, action)}>
            {waiting ? "Cancel" : binding ? `Ch ${binding.channel} · ${binding.type === "note" ? "Note" : "CC"} ${binding.number}` : "Learn"}
          </button>
          {binding && <button type="button" className="card-action" disabled={blocked} aria-label={`Clear ${label} binding`}
            onClick={() => clear(id, action)}>Clear</button>}
        </div>;
      })}
      {learning?.id === id && <span role="status">Press a MIDI key, pad, or momentary button.</span>}
    </div>}
  </details>;
}
