import { useLayoutEffect, useRef, useState, type DragEvent } from "react";
import { createReverbBuffer, defaultReverb, impulseLength, isReverbPreset, maxImpulseSeconds, maxReverbPreDelay, minReverbDecay, reverbPresets, type ReverbSettings } from "../audio/reverb";
import { getDecodedAudio } from "../audio/engine";
import { drawWaveform, observeWaveformAppearance } from "../audio/waveform";
import { carriesAudio } from "./audioDrop";
import CardKnob from "./CardKnob";
import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";

function acceptImpulseDrop(event: DragEvent<HTMLElement>) {
  if (!carriesAudio(event.dataTransfer)) return false;
  event.preventDefault();
  event.stopPropagation();
  event.dataTransfer.dropEffect = "copy";
  return true;
}

const presets = Object.entries(reverbPresets);

export default function ReverbCard({ settings, onChange, onLoad, onImpulseDrop, ...ports }: EffectCardPorts & {
  settings: ReverbSettings;
  onChange: (changes: Partial<ReverbSettings>) => void;
  onLoad: (file: File) => void;
  onImpulseDrop: (transfer: DataTransfer) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const { impulse, decay, preDelayMs, mix, bypass } = settings;
  const dry = settings.dry ?? 100 - mix;
  const custom = typeof impulse !== "string" ? impulse : null;
  const preview = useRef<HTMLCanvasElement>(null);
  const [over, setOver] = useState(false);
  useLayoutEffect(() => {
    const canvas = preview.current;
    if (!canvas) return;
    const source = custom ? getDecodedAudio(custom.sourceId) : undefined;
    const context = new OfflineAudioContext(1, 1, 22_050);
    const audio = createReverbBuffer(context, settings, source);
    const paint = () => {
      if (audio) drawWaveform(canvas, audio, [], 0, audio.duration, audio.duration);
      else canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    };
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    const stopAppearance = observeWaveformAppearance(canvas, paint);
    return () => { stopAppearance(); observer.disconnect(); };
  }, [impulse, decay]);
  return <EffectCard {...ports} kind="reverb" bypass={bypass} gainDb={settings.outputGainDb} onGainChange={outputGainDb => onChange({ outputGainDb })} onBypass={() => onChange({ bypass: !bypass })}
    onDragOver={acceptImpulseDrop} onDrop={(event) => { if (acceptImpulseDrop(event)) onImpulseDrop(event.dataTransfer); }}>
    <div className="reverb-impulse nodrag nopan nowheel">
      <label className="effect-option">Impulse
        <select aria-label="Impulse response" value={typeof impulse === "string" ? impulse : ""} title={custom?.name}
          onChange={(event) => {
            if (isReverbPreset(event.currentTarget.value)) onChange({ impulse: event.currentTarget.value });
          }}>
          {custom && <option value="">{custom.name}</option>}
          {(["Spaces", "Textures"] as const).map((group) => <optgroup label={group} key={group}>
            {presets.filter(([, preset]) => preset.group === group).map(([name]) => <option key={name}>{name}</option>)}
          </optgroup>)}
        </select>
      </label>
      <button className="card-action" type="button" title="Load an audio file, or drop a file or waveform region on this card"
        onClick={() => fileInput.current?.click()}>Load file</button>
      <input ref={fileInput} className="hidden-input" type="file" accept="audio/*,.wav,.aif,.aiff,.flac,.ogg,.m4a,.webm"
        aria-label="Load impulse file" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) onLoad(file);
        }} />
    </div>
    <div className="impulse-drop nodrag nopan nowheel" role="group" aria-label="Impulse response drop target" data-active={over || undefined}
      onDragEnter={(event) => { if (acceptImpulseDrop(event)) setOver(true); }}
      onDragOver={(event) => { if (acceptImpulseDrop(event)) setOver(true); }}
      onDragLeave={(event) => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false); }}
      onDrop={(event) => { setOver(false); if (acceptImpulseDrop(event)) onImpulseDrop(event.dataTransfer); }}>
      <canvas ref={preview} aria-label="Impulse response waveform" />
      <span>Drop audio here</span>
    </div>
    <EffectKnobs>
      <CardKnob label="Decay" resetValue={defaultReverb.decay} min={minReverbDecay} max={100} step={1} value={decay} commitOnRelease
        display={(value) => `${impulseLength(impulse, value).toFixed(2)} s`}
        valueText={`${impulseLength(impulse, decay).toFixed(2)} seconds, up to ${maxImpulseSeconds} seconds per impulse`}
        onChange={(value) => onChange({ decay: value })} />
      <CardKnob label="Pre-delay" modulationParameter="preDelay" resetValue={defaultReverb.preDelayMs} min={0} max={maxReverbPreDelay} step={1} value={preDelayMs} display={`${preDelayMs} ms`}
        onChange={(value) => onChange({ preDelayMs: value })} />
      <CardKnob label="Dry" modulationParameter="dry" resetValue={100 - defaultReverb.mix} min={0} max={100} step={1} value={dry} display={`${dry}%`}
        onChange={(value) => onChange({ dry: value })} />
      <CardKnob label="Wet" modulationParameter="mix" resetValue={defaultReverb.mix} min={0} max={100} step={1} value={mix} display={`${mix}%`}
        onChange={(value) => onChange({ mix: value, dry })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
