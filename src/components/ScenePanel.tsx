import { useEffect, useRef, useState } from "react";
import type { Scene } from "../audio/scenes";

export function ScenePanel({ scenes, queued, disabled, capture, launch, remove }: {
  scenes: Scene[]; queued: Scene | null; disabled: boolean;
  capture: (name: string) => boolean; launch: (scene: Scene) => void; remove: (scene: Scene) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const root = useRef<HTMLDivElement>(null);
  // Clicking anywhere else (canvas included, which takes no focus, so
  // blur alone misses it) closes the menu.
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [open ]);
  return <div ref={root} className="scene-control" onKeyDown={event => {
    if (event.key === "Escape") setOpen(false);
  }} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button type="button" className="toolbar-button" aria-expanded={open} aria-label="Scenes"
      title={queued ? queued.name + " queued for next bar" : "Capture and switch combinations of playing cards"}
      onClick={() => setOpen(!open)}>{queued ? "Scenes •" : "Scenes"}</button>
    {open && <div className="scene-list" role="group" aria-label="Live scenes">
      <form onSubmit={event => { event.preventDefault(); if (!disabled && capture(name)) setName(""); }}>
        <input placeholder="Scene name (optional)" aria-label="Scene name" value={name} maxLength={40}
          onChange={event => setName(event.target.value)} />
        <button type="submit" className="toolbar-button" disabled={disabled}>+ Capture playing</button>
      </form>
      {scenes.map((scene, index) => <div key={index} className="scene-entry">
        <button type="button" className="toolbar-button" aria-pressed={queued === scene}
          disabled={disabled && queued !== scene} onClick={() => launch(scene)}
          title={queued === scene ? "Cancel launch" : "Switch on the next bar"}>
          {scene.name} · {queued === scene ? "Queued" : scene.cards.length}
        </button>
        <button type="button" className="toolbar-button" disabled={disabled}
          aria-label={"Delete " + scene.name} onClick={() => remove(scene)}>×</button>
      </div>)}
    </div>}
  </div>;
}
