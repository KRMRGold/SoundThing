import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { cardColors, cardColorHex } from "../audio/cardPresentation";
import { nextScene, sceneRange, type SceneRange, type Scene } from "../audio/scenes";

export function ScenePanel({ scenes, queued, disabled, capture, launch, learn, learning, update, remove,
  setLoop, reorder, replace, active, progress }: {
  learning: Scene | null; learn: (scene: Scene | null) => void;
  update: (scene: Scene, patch: Partial<Scene>) => void;
  scenes: Scene[]; queued: Scene | null; disabled: boolean;
  capture: (name: string) => boolean; launch: (scene: Scene) => void; remove: (scene: Scene) => void;
  setLoop?: (range?: SceneRange) => void;
  reorder?: (next: Scene[]) => void; replace?: (scene: Scene) => void;
  active?: Scene; progress?: () => number;
}) {
  const [draft, preview] = useState<SceneRange>();
  const moving = useRef<keyof SceneRange | null>(null);
  const range = draft ?? sceneRange(scenes);
  function adjust(edge: keyof SceneRange, index: number) {
    return edge === "start"
      ? { start: Math.max(0, Math.min(index, range!.end)), end: range!.end }
      : { start: range!.start, end: Math.min(scenes.length - 1, Math.max(index, range!.start)) };
  }
  function marker(edge: keyof SceneRange) {
    return <button className={"scene-edge " + edge} aria-label={"Loop " + edge} disabled={disabled}
      title={"Drag loop " + edge + " or use arrow keys"}
      onPointerDown={e => {
        e.preventDefault();
        moving.current = edge;
        e.currentTarget.closest(".live-pads")!.setPointerCapture(e.pointerId);
      }}
      onKeyDown={e => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        setLoop?.(adjust(edge, range![edge] + (e.key === "ArrowLeft" ? -1 : 1)));
      }}>{edge === "start" ? "▶" : "◀"}</button>;
  }
  function advance(index: number) {
    const next = nextScene(scenes, index, range);
    return next ? " · " + next.bars + (next.bars === 1 ? " bar " : " bars ") + (next.index < index ? "↩" : "→") : "";
  }
  const [open, setOpen] = useState(false);
  const [editing, edit] = useState("");
  const [name, setName] = useState("");
  const [rename, setRename] = useState("");
  const selected = scenes.find(scene => scene.name === editing);
  const root = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const drag = useRef<Scene | null>(null);
  useEffect(() => {
    if (!open || !queued || !progress) return;
    const paint = () => { if (fill.current) fill.current.style.transform = "scaleX(" + progress() + ")"; };
    paint();
    const interval = window.setInterval(paint, 40);
    return () => window.clearInterval(interval);
  }, [open, queued, progress]);
  useEffect(() => {
    // Replaces .app-shell:has(.live-strip) selectors (canvas-wide recalc).
    document.querySelector(".app-shell")?.classList.toggle("has-live-strip", open);
    return () => document.querySelector(".app-shell")?.classList.remove("has-live-strip");
  }, [open]);
  useEffect(() => {
    if (learning && (!open || selected !== learning || disabled)) learn(null);
  }, [learning, selected, open, disabled, learn]);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) edit("");
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (editing) edit("");
        else setOpen(false);
      }
    };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open, editing]);

  function settings(scene: Scene) {
    edit(selected === scene ? "" : scene.name);
    setRename(scene.name);
  }
  function move(scene: Scene, to: number) {
    if (!reorder || disabled || to < 0 || to >= scenes.length || !scenes.includes(scene)) return;
    const next = scenes.filter(item => item !== scene);
    next.splice(to, 0, scene);
    reorder(next.map(item => item.color ? item : { ...item, color: cardColors[scenes.indexOf(item) % cardColors.length] }));
    edit("");
  }

  const strip = open && <div ref={root} className="live-strip" role="group" aria-label="Live scenes">
    <form onSubmit={event => { event.preventDefault(); if (!disabled && capture(name)) setName(""); }}>
      <input placeholder="Scene name" aria-label="Scene name" value={name} maxLength={40}
        onChange={event => setName(event.target.value)} />
      <button type="submit" className="toolbar-button" disabled={disabled}>+ Capture playing</button>
    </form>
    {setLoop && <button className="toolbar-button" aria-label="Loop scenes" aria-pressed={!!range}
      disabled={disabled || !scenes.length} title="Loop scenes · drag the ends to choose a range"
      onClick={() => setLoop(range ? undefined : { start: 0, end: scenes.length - 1 })}>↻ Loop</button>}
    <div className="live-pads" data-loop={!!range || undefined}
      onPointerMove={e => {
        if (!moving.current || !range) return;
        const box = e.currentTarget.getBoundingClientRect();
        if (e.clientX > box.right - 12) e.currentTarget.scrollLeft += 14;
        if (e.clientX < box.left + 12) e.currentTarget.scrollLeft -= 14;
        const pads = Array.from(e.currentTarget.children);
        const index = pads.findIndex(pad => e.clientX < pad.getBoundingClientRect().right);
        preview(adjust(moving.current, index < 0 ? pads.length - 1 : index));
      }}
      onPointerUp={() => {
        if (moving.current && draft) setLoop?.(draft);
        moving.current = null; preview(undefined);
      }}
      onLostPointerCapture={() => { moving.current = null; preview(undefined); }}>
      {scenes.map((scene, index) => <div key={scene.name} className="live-pad"
        style={{ "--pad-color": cardColorHex[scene.color ?? cardColors[index % cardColors.length]] } as CSSProperties}
        data-live={active === scene || undefined} data-queued={queued === scene || undefined}
        onContextMenu={e => { e.preventDefault(); settings(scene); }}
        onDragOver={e => { if (drag.current) e.preventDefault(); }}
        onDrop={e => { e.preventDefault(); if (drag.current) move(drag.current, index); drag.current = null; }}>
        {range && index >= range.start && index <= range.end && <div className="scene-rail">
          {index === range.start && marker("start")}
          {index === range.end && marker("end")}
        </div>}
        <button type="button" className="pad-launch" aria-pressed={active === scene}
          draggable={!!reorder && !disabled} onDragStart={e => {
            drag.current = scene; e.dataTransfer.setData("text/plain", scene.name); e.dataTransfer.effectAllowed = "move";
          }} onDragEnd={() => { drag.current = null; }}
          onKeyDown={e => {
            if (e.altKey && ["ArrowLeft","ArrowRight"].includes(e.key)) {
              e.preventDefault(); move(scene, index + (e.key === "ArrowRight" ? 1 : -1));
            }
          }}
          disabled={disabled && queued !== scene} onClick={() => { edit(""); launch(scene); }}
          title={queued === scene ? "Cancel launch" : scene.name + " · " + (scene.quantize === "now" ? "Now" : "Next " + (scene.quantize ?? "bar"))}>
          <span>{scene.name} · {scene.cards.length}</span>
          <small>{queued === scene ? "Queued" : active === scene ? "▶ Playing" : scene.trigger ? scene.trigger.type + " " + scene.trigger.number : String(index + 1).padStart(2, "0")}
            {advance(index)}</small>
          {queued === scene && <span ref={fill} className="pad-progress" />}
        </button>
        <button type="button" className="pad-edit" aria-label={"Settings for " + scene.name}
          aria-expanded={selected === scene} onClick={() => settings(scene)}>…</button>
      </div>)}
    </div>
    {selected && <fieldset className="pad-options" aria-label="Scene settings" disabled={disabled}>
      <form onSubmit={e => {
        e.preventDefault();
        if (rename.trim() && !scenes.some(s => s !== selected && s.name === rename.trim())) {
          update(selected, { name: rename.trim() }); edit(rename.trim());
        }
      }}>
        <input aria-label="Rename scene" value={rename} maxLength={40} onChange={e => setRename(e.target.value)} />
        <button className="toolbar-button" disabled={!rename.trim() || scenes.some(s => s.name === rename.trim())}>Rename</button>
      </form>
      <select aria-label="Scene launch timing" value={selected.quantize ?? ""}
        onChange={e => update(selected, { quantize: e.target.value as Scene["quantize"] || undefined })}>
        <option value="">Next bar</option><option value="beat">Next beat</option><option value="now">Now</option>
      </select>
      <select aria-label="Scene color" value={selected.color ?? ""}
        onChange={e => update(selected, { color: e.target.value as Scene["color"] || undefined })}>
        <option value="">Auto color</option>{cardColors.map(color => <option key={color}>{color}</option>)}
      </select>
      <label>Advance
        <select aria-label="Advance to next scene" title="Launch the next pad after this many bars. The last pad holds." value={selected.bars ?? 0}
          onChange={e => update(selected, { bars: Number(e.target.value) || undefined })}>
          <option value="0">Manual</option>{Array.from({length: 64}, (_, i) =>
            <option key={i} value={i+1}>{i+1} {i ? "bars" : "bar"}</option>)}
        </select>
      </label>
      <button className="toolbar-button" type="button" onClick={() => learn(learning === selected ? null : selected)}>
        {learning === selected ? "Listening… Cancel" : selected.trigger ? selected.trigger.type + " " + selected.trigger.number + " · Ch " + selected.trigger.channel : "Learn MIDI"}
      </button>
      {selected.trigger && <button type="button" className="toolbar-button" onClick={() => update(selected, { trigger: undefined })}>Clear MIDI</button>}
      {replace && <button type="button" className="toolbar-button" onClick={() => replace(selected)}>Update from playing</button>}
      <button type="button" className="toolbar-button" aria-label={"Delete " + selected.name}
        onClick={() => { remove(selected); edit(""); }}>Delete</button>
    </fieldset>}
  </div>;
  const host = open && document.getElementById("scene-strip-host");
  return <div className="scene-control">
    <button type="button" className="toolbar-button" aria-expanded={open} aria-label="Scenes"
      title="Show or hide scene pads" onClick={() => { edit(""); setOpen(!open); }}>{queued ? "Scenes •" : "Scenes"}</button>
    {host ? createPortal(strip, host) : strip}
  </div>;
}
