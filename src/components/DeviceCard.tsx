import { Handle, Position, useReactFlow } from "@xyflow/react";
import { useContext, useRef } from "react";
import { panelSlots, type DeviceSettings, type MacroParameter } from "../audio/device";
import CardKnob from "./CardKnob";
import CardHeading, { CardIdentity } from "./CardHeading";

function MacroPad({ name, value, set }: { name: string; value: number; set: (value: number) => void }) {
  const previous = useRef<number | null>(null);
  const press = () => {
    if (previous.current !== null) return;
    previous.current = value;
    set(100);
  };
  const release = () => {
    if (previous.current === null) return;
    const restore = previous.current;
    previous.current = null;
    set(restore);
  };
  return <button type="button" className="device-pad nodrag nopan nowheel" aria-label={name}
    title="Hold for maximum, release to return" onBlur={release}
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      press();
    }}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
    onKeyDown={event => {
      if (event.key === " " || event.key === "Enter") { event.preventDefault(); press(); }
    }}
    onKeyUp={event => { if (event.key === " " || event.key === "Enter") release(); }}>Hold</button>;
}

export type DevicePorts = {
  audioIn: boolean; audioOut: boolean; noteIn: boolean; noteOut: boolean;
  modulationIn: boolean; modulationOut: boolean;
};

export default function DeviceCard({ id, name, device, ports, armed, playing, onArm, onPlay, onStop, onOpen, onUngroup, onMacro, onMacroName }: {
  id: string;
  name: string;
  device: DeviceSettings;
  ports: DevicePorts;
  armed: boolean;
  playing: boolean;
  onArm: () => void;
  onPlay: () => void;
  onStop: () => void;
  onOpen: () => void;
  onUngroup: () => void;
  onMacro: (index: number, value: number) => void;
  onMacroName: (index: number, name: string) => void;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  return <article className={`sound-thing device-card${compact ? " card-compact" : ""}`} aria-label={name}
    onDoubleClick={(event) => {
      if ((event.target as HTMLElement).closest("button,input,select,textarea,.knob-control")) return;
      onOpen();
    }}>
    {ports.audioIn && <Handle type="target" position={Position.Left} id="audio-in" className="audio-port"
      aria-label={`Audio input for ${name}`} title={`Audio input for ${name}`} />}
    {ports.audioOut && <Handle type="source" position={Position.Right} id="audio-out" className="audio-port"
      aria-label={`Audio output for ${name}`} title={`Audio output for ${name}`} />}
    {ports.noteIn && <Handle type="target" position={Position.Left} id="note-in" className="note-port"
      aria-label={`Note input for ${name}`} title={`Note input for ${name}`} />}
    {ports.noteOut && <Handle type="source" position={Position.Right} id="note-out" className="note-port"
      aria-label={`Note output for ${name}`} title={`Note output for ${name}`} />}
    {ports.modulationIn && <Handle type="target" position={Position.Left} id="modulation-in" className="modulation-port"
      aria-label={`Modulation input for ${name}`} title="Modulation input (first macro)" />}
    {ports.modulationOut && <Handle type="source" position={Position.Right} id="modulation-out" className="modulation-port"
      aria-label={`Modulation output for ${name}`} title={`Modulation output for ${name}`} />}
    <div className="sound-thing-top">
      <CardHeading name={name}
        mode={<span className="device-header-actions">
          {ports.noteIn && <button type="button" className="header-glyph nodrag nopan nowheel" aria-pressed={armed}
            aria-label={`Arm ${name}`} onClick={onArm}>Arm</button>}
          <button type="button" className="header-glyph nodrag nopan nowheel" aria-label={`Edit inside ${name}`}
            title="Edit inside: cards, macros and targets (double-click the card too)" onClick={onOpen}>Edit</button>
        </span>}
        actions={<button type="button" className="header-glyph delete-card nodrag nopan nowheel" title="Delete card"
          aria-label="Delete card" onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>} />
    </div>
    <div className="device-transport nodrag nopan nowheel">
      <button type="button" aria-label={`Play ${name}`} aria-pressed={playing} onClick={onPlay}>▶ Play</button>
      <button type="button" aria-label={`Stop ${name}`} onClick={onStop}>■ Stop</button>
      <span className="device-count">{device.childIds.length} card{device.childIds.length === 1 ? "" : "s"} inside</span>
      <button type="button" className="device-ungroup" aria-label={`Ungroup ${name}`}
        title="Take the cards back out onto this canvas" onClick={onUngroup}>Ungroup</button>
    </div>
    <div className="device-macros">
      {panelSlots(device).map(({ index, kind }) => {
        const macro = device.macros[index];
        return <div className="device-macro" key={index}>
        {kind === "Display" ? <output aria-label={macro.name}>{Math.round(macro.value)}%</output>
          : kind === "Pad" ? <MacroPad name={macro.name} value={macro.value} set={value => onMacro(index, value)} />
          : kind === "Switch" ? <button type="button" role="switch" className="nodrag nopan nowheel"
              aria-label={macro.name} aria-checked={macro.value >= 50}
              onClick={() => onMacro(index, macro.value >= 50 ? 0 : 100)}>{macro.value >= 50 ? "On" : "Off"}</button>
          : <CardKnob label={macro.name} modulationParameter={`macro${index + 1}` as MacroParameter} min={0} max={100} step={1}
          resetValue={50} value={macro.value} display={`${Math.round(macro.value)}%`}
          onChange={(value) => onMacro(index, value)} />}
        <button type="button" className="device-macro-targets nodrag nopan nowheel"
          aria-label={`Edit ${macro.name} targets`}
          title={macro.targets.length ? "Edit this macro's targets inside" : "No targets yet — click to assign knobs inside"}
          onClick={onOpen}>{macro.targets.length ? `${macro.targets.length} target${macro.targets.length === 1 ? "" : "s"}` : "＋ target"}</button>
        <input className="device-macro-name nodrag nopan nowheel" aria-label={`Macro ${index + 1} name`}
          defaultValue={macro.name} key={macro.name} maxLength={32}
          title={macro.targets.length
            ? `${macro.targets.length} target${macro.targets.length === 1 ? "" : "s"} · rename the macro`
            : "No targets yet — open the device and assign knobs to this macro"}
          onBlur={(event) => {
            const next = event.currentTarget.value.trim();
            if (next && next !== macro.name) onMacroName(index, next);
            else event.currentTarget.value = macro.name;
          }}
          onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      </div>;
      })}
    </div>
  </article>;
}
