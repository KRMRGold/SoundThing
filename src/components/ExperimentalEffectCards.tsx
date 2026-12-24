import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import { defaultBus, type BusSettings } from "../audio/bus";
import CardKnob from "./CardKnob";
import { DelayModeSelect } from "./BespokeEffectCards";
import ModeSegmented from "./ModeSegmented";
import {
  defaultFreqShift, defaultGranularDelay, defaultRepeater, defaultSpectral, defaultWavefolder,
  repeaterDivisions, spectralBandCounts,
  type FreqShiftSettings, type GranularDelaySettings, type RepeaterSettings,
  type SpectralSettings, type WavefolderSettings,
} from "../audio/experimentalEffects";

export function SpectralCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: SpectralSettings;
  onChange: (changes: Partial<SpectralSettings>) => void;
  onMode?: (mode: "echo" | "spectral" | "granular") => void;
}) {
  return <EffectCard {...ports} kind="spectral" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time nodrag nopan nowheel">
      <DelayModeSelect mode="spectral" onMode={onMode} />
      <label className="effect-option">Bands
        <select aria-label="Spectral delay bands" value={settings.bands} onChange={(event) => {
          const bands = spectralBandCounts.find((count) => count === Number(event.currentTarget.value));
          if (bands) onChange({ bands });
        }}>
          {spectralBandCounts.map((count) => <option value={count} key={count}>{count}</option>)}
        </select>
      </label>
      <output aria-label="Delay state">
        {settings.bypass ? "bypassed"
          : `${settings.bands} bands · ${settings.spread >= 0 ? "highs later" : "lows later"}`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Time" modulationParameter="spectralTime" resetValue={defaultSpectral.time}
        min={10} max={1500} step={5} value={settings.time} display={`${Math.round(settings.time)}ms`}
        title="Base band delay — each frequency band waits a different time"
        onChange={(time) => onChange({ time: Math.round(time) })} />
      <CardKnob label="Spread" modulationParameter="spectralSpread" resetValue={defaultSpectral.spread}
        min={-100} max={100} step={1} value={settings.spread}
        display={`${settings.spread > 0 ? "+" : ""}${Math.round(settings.spread)}%`}
        title="Tilt: positive delays highs later, negative delays lows later"
        onChange={(spread) => onChange({ spread: Math.round(spread) })} />
      <CardKnob label="Feedback" modulationParameter="feedback" resetValue={defaultSpectral.feedback}
        min={0} max={85} step={1} value={settings.feedback} display={`${Math.round(settings.feedback)}%`}
        title="Bands feed back into their own delay lines"
        onChange={(feedback) => onChange({ feedback: Math.round(feedback) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultSpectral.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the smeared bands with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

export function WavefolderCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: WavefolderSettings;
  onChange: (changes: Partial<WavefolderSettings>) => void;
  /** Switch Drive to Clip mode. */
  onMode?: (mode: "clip" | "saturate" | "fold" | "crush" | "noise") => void;
}) {
  return <EffectCard {...ports} kind="wavefolder" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="resonator-top nodrag nopan nowheel">
      {onMode && <ModeSegmented label="Drive mode" value="fold" onChange={onMode}
        options={[{ value: "saturate", label: "Saturate" }, { value: "clip", label: "Clip" }, { value: "fold", label: "Fold" }, { value: "crush", label: "Crush" }, { value: "noise", label: "Noise" }]} />}
      <output aria-label="Drive state">
        {settings.bypass ? "bypassed" : `${Math.round(settings.drive)}% fold`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Drive" modulationParameter="foldDrive" resetValue={defaultWavefolder.drive}
        min={0} max={100} step={1} value={settings.drive} display={`${Math.round(settings.drive)}%`}
        title="How hard the wave folds back on itself instead of clipping"
        onChange={(drive) => onChange({ drive: Math.round(drive) })} />
      <CardKnob label="Symmetry" modulationParameter="foldSymmetry" resetValue={0}
        min={-100} max={100} step={1} value={settings.symmetry}
        display={`${settings.symmetry > 0 ? "+" : ""}${Math.round(settings.symmetry)}%`}
        title="Bias before folding — even harmonics and asymmetry"
        onChange={(symmetry) => onChange({ symmetry: Math.round(symmetry) })} />
      <CardKnob label="Tone" modulationParameter="tone" resetValue={defaultWavefolder.tone}
        min={300} max={20000} step={100} value={settings.tone}
        display={`${Math.round(settings.tone / 100) / 10}kHz`}
        title="Post-fold lowpass tames the harshest harmonics"
        onChange={(tone) => onChange({ tone: Math.round(tone) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultWavefolder.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the folded signal with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

export function RepeaterCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: RepeaterSettings;
  onChange: (changes: Partial<RepeaterSettings>) => void;
  /** Switch Slicer to Shuffle mode. */
  onMode?: () => void;
}) {
  const division = repeaterDivisions.find(({ beats }) => beats === settings.beats);
  return <EffectCard {...ports} kind="repeater" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time nodrag nopan nowheel">
      {onMode && <ModeSegmented label="Slicer mode" value="stutter" onChange={() => onMode()}
        options={[{ value: "shuffle", label: "Shuffle" }, { value: "stutter", label: "Stutter" }]} />}
      <label className="effect-option">Slice
        <select aria-label="Slicer slice" value={settings.beats} onChange={(event) => {
          const found = repeaterDivisions.find(({ beats }) => beats === Number(event.currentTarget.value));
          if (found) onChange({ beats: found.beats });
        }}>
          {repeaterDivisions.map(({ beats, label }) => <option value={beats} key={label}>{label}</option>)}
        </select>
      </label>
      <output aria-label="Slicer state">
        {settings.bypass ? "bypassed" : `${division?.label ?? settings.beats} stutter · ${Math.round(settings.chance)}% chance`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Chance" modulationParameter="repeatChance" resetValue={defaultRepeater.chance}
        min={0} max={100} step={1} value={settings.chance} display={`${Math.round(settings.chance)}%`}
        title="Chance per slice to grab it and stutter"
        onChange={(chance) => onChange({ chance: Math.round(chance) })} />
      <CardKnob label="Repeats" modulationParameter="repeatCount" resetValue={defaultRepeater.repeats}
        min={1} max={16} step={1} value={settings.repeats} display={`${Math.round(settings.repeats)}×`}
        title="How many times a grabbed slice repeats"
        onChange={(repeats) => onChange({ repeats: Math.round(repeats) })} />
      <CardKnob label="Reverse" modulationParameter="repeatReverse" resetValue={defaultRepeater.reverse}
        min={0} max={100} step={1} value={settings.reverse} display={`${Math.round(settings.reverse)}%`}
        title="Chance a stutter plays backwards"
        onChange={(reverse) => onChange({ reverse: Math.round(reverse) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultRepeater.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the stutter with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

export function FreqShiftCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: FreqShiftSettings;
  onChange: (changes: Partial<FreqShiftSettings>) => void;
  onMode?: (mode: "pitch" | "frequency") => void;
}) {
  return <EffectCard {...ports} kind="freqShift" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    {onMode && <div className="resonator-top nodrag nopan nowheel"><ModeSegmented label="Shift mode" value="frequency" onChange={onMode} options={[{ value: "pitch", label: "Pitch" }, { value: "frequency", label: "Frequency" }]} /></div>}
    <div className="delay-time nodrag nopan nowheel">
      <button type="button" className="toolbar-button click-toggle" aria-pressed={Boolean(settings.hold)}
        title="Hold the current note: freeze the input and keep shifting it, sustaining after the source stops. Shift still moves the held note."
        onClick={() => onChange({ hold: settings.hold ? undefined : true })}>Hold</button>
      <output aria-label="Frequency shifter state">
        {settings.bypass ? "bypassed"
          : settings.hold ? `holding · ${settings.shiftHz > 0 ? "+" : ""}${Math.round(settings.shiftHz)} Hz`
          : settings.shiftHz === 0 ? "no shift"
          : `${settings.shiftHz > 0 ? "+" : ""}${Math.round(settings.shiftHz)} Hz · every partial moves the same amount`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Shift" modulationParameter="shiftHz" resetValue={defaultFreqShift.shiftHz}
        min={-2000} max={2000} step={1} value={settings.shiftHz}
        display={`${settings.shiftHz > 0 ? "+" : ""}${Math.round(settings.shiftHz)}Hz`}
        title="Shift every partial by this many Hz (not a pitch ratio) — harmonics go inharmonic, bells and metal"
        onChange={(shiftHz) => onChange({ shiftHz: Math.round(shiftHz) })} />
      <CardKnob label="Feedback" modulationParameter="feedback" resetValue={defaultFreqShift.feedback}
        min={0} max={85} step={1} value={settings.feedback} display={`${Math.round(settings.feedback)}%`}
        title="Feed the shifted signal back in — shifts cascade further each pass"
        onChange={(feedback) => onChange({ feedback: Math.round(feedback) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultFreqShift.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the shifted signal with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

export function GranularDelayCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: GranularDelaySettings;
  onChange: (changes: Partial<GranularDelaySettings>) => void;
  onMode?: (mode: "echo" | "spectral" | "granular") => void;
}) {
  return <EffectCard {...ports} kind="granularDelay" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time nodrag nopan nowheel">
      <DelayModeSelect mode="granular" onMode={onMode} />
      <output aria-label="Delay state">
        {settings.bypass ? "bypassed"
          : `${Math.round(settings.time)}ms · grains ${settings.pitch > 0 ? "+" : ""}${Math.round(settings.pitch)} st`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Time" modulationParameter="grainDelayTime" resetValue={defaultGranularDelay.time}
        min={20} max={4000} step={5} value={settings.time} display={`${Math.round(settings.time)}ms`}
        title="How far behind the input grains read — the echo time"
        onChange={(time) => onChange({ time: Math.round(time) })} />
      <CardKnob label="Size" modulationParameter="grainDelaySize" resetValue={defaultGranularDelay.size}
        min={10} max={1000} step={5} value={settings.size} display={`${Math.round(settings.size)}ms`}
        title="Grain length — short is stuttery, long is smeared"
        onChange={(size) => onChange({ size: Math.round(size) })} />
      <CardKnob label="Density" modulationParameter="grainDelayDensity" resetValue={defaultGranularDelay.density}
        min={1} max={100} step={1} value={settings.density} display={`${Math.round(settings.density)}%`}
        title="How many grains spawn per second"
        onChange={(density) => onChange({ density: Math.round(density) })} />
      <CardKnob label="Pitch" modulationParameter="grainDelayPitch" resetValue={0}
        min={-24} max={24} step={1} value={settings.pitch}
        display={`${settings.pitch > 0 ? "+" : ""}${Math.round(settings.pitch)}st`}
        title="Grain pitch — echoes climb or fall each repeat with feedback"
        onChange={(pitch) => onChange({ pitch: Math.round(pitch) })} />
      <CardKnob label="Spray" modulationParameter="grainDelaySpray" resetValue={defaultGranularDelay.spray}
        min={0} max={100} step={1} value={settings.spray} display={`${Math.round(settings.spray)}%`}
        title="Scatter grain positions and pitch around the delay time"
        onChange={(spray) => onChange({ spray: Math.round(spray) })} />
      <CardKnob label="Feedback" modulationParameter="feedback" resetValue={defaultGranularDelay.feedback}
        min={0} max={90} step={1} value={settings.feedback} display={`${Math.round(settings.feedback)}%`}
        title="Grains feed back into the delay — echoes keep re-granulating"
        onChange={(feedback) => onChange({ feedback: Math.round(feedback) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultGranularDelay.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the granular echoes with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

import { crossBandCounts, defaultCrossSynth, defaultPhysical, physicalModels,
  type CrossSynthSettings, type PhysicalSettings } from "../audio/crossPhysical";
import { noteNamesForPitch } from "../audio/vocoder";

// Playable effect keys (Cross-synthesis carrier / Physical body),
// same C3..C5 strip as Synth/Resonator.
const playableKeys = Array.from({ length: 25 }, (_, index) => 48 + index);
const sharpKey = (note: number) => [1, 3, 6, 8, 10].includes(note % 12);
export type PlayableEffectProps = {
  armed?: boolean;
  heldNotes?: readonly number[];
  onArm?: () => void;
  onHeldNote?: (note: number, on: boolean) => void;
};
function PlayableKeys({ label, armed, heldNotes = [], onArm, onHeldNote }: PlayableEffectProps & { label: string }) {
  return <>
    {onArm && <button type="button" className="card-action arm-button" aria-pressed={Boolean(armed)}
      title={`Arm MIDI / keys for this ${label}`} onClick={onArm}>Arm</button>}
    <div className="instrument-keys resonator-keys nodrag nopan nowheel" role="group" aria-label={`${label} keyboard`}>
      {playableKeys.map((note) => <button key={note} type="button"
        aria-label={`${label} ${noteNamesForPitch(note)}`} aria-pressed={heldNotes.includes(note)}
        data-sharp={sharpKey(note) || undefined} data-held={heldNotes.includes(note) || undefined}
        onPointerDown={(event) => { event.preventDefault(); onHeldNote?.(note, true); }}
        onPointerUp={() => onHeldNote?.(note, false)} onPointerLeave={() => onHeldNote?.(note, false)}>
        <span>{note % 12 === 0 ? noteNamesForPitch(note) : ""}</span>
      </button>)}
    </div>
  </>;
}

export function CrossSynthCard({ settings, onChange, shapeId, shapes, onShape, armed, heldNotes, onArm, onHeldNote, ...ports }: EffectCardPorts & PlayableEffectProps & {
  settings: CrossSynthSettings;
  onChange: (changes: Partial<CrossSynthSettings>) => void;
  shapeId?: string;
  shapes?: readonly { id: string; name: string; kind?: string }[];
  onShape?: (sourceId: string | undefined) => void;
}) {
  return <EffectCard {...ports} kind="crossSynth" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time nodrag nopan nowheel">
      <ModeSegmented label="Cross-synthesis bands" value={String(settings.bands)}
        onChange={(value) => {
          const bands = crossBandCounts.find((count) => count === Number(value));
          if (bands) onChange({ bands });
        }}
        options={crossBandCounts.map((count) => ({ value: String(count), label: `${count}` }))} />
      {onShape && <label className="effect-option">Shape
        <select aria-label="Cross-synthesis shape source" value={shapeId ?? ""}
          onChange={(event) => onShape(event.currentTarget.value || undefined)}>
          <option value="">None</option>
          {(shapes ?? []).map(({ id, name, kind }) => <option value={id} key={id}>{kind ? `${kind} · ${name}` : name}</option>)}
        </select>
      </label>}
      <output aria-label="Cross-synthesis state">
        {settings.bypass ? "bypassed" : shapeId
          ? `${settings.bands} bands · wearing the shape sound`
          : "wire a shape sound into the side port, then play the keys"}
      </output>
    </div>
    <PlayableKeys label="Cross-synthesis" armed={armed} heldNotes={heldNotes} onArm={onArm} onHeldNote={onHeldNote} />
    <EffectKnobs>
      <CardKnob label="Amount" modulationParameter="crossAmount" resetValue={defaultCrossSynth.amount}
        min={0} max={100} step={1} value={settings.amount} display={`${Math.round(settings.amount)}%`}
        title="How fully the shape sound's spectrum gates each band of the input"
        onChange={(amount) => onChange({ amount: Math.round(amount) })} />
      <CardKnob label="Release" modulationParameter="crossRelease" resetValue={defaultCrossSynth.release}
        min={5} max={600} step={5} value={settings.release} display={`${Math.round(settings.release)}ms`}
        title="Shape envelope release — slow smears the shape, fast tracks hits"
        onChange={(release) => onChange({ release: Math.round(release) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultCrossSynth.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the cross-synthesized signal with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

const physicalLabels = { string: "String", plate: "Plate", tube: "Tube" } as const;
export function PhysicalCard({ settings, onChange, armed, heldNotes, onArm, onHeldNote, ...ports }: EffectCardPorts & PlayableEffectProps & {
  settings: PhysicalSettings;
  onChange: (changes: Partial<PhysicalSettings>) => void;
}) {
  return <EffectCard {...ports} kind="physical" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time nodrag nopan nowheel">
      <ModeSegmented label="Physical model" value={settings.model}
        onChange={(model) => onChange({ model: model as PhysicalSettings["model"] })}
        options={physicalModels.map((model) => ({ value: model, label: physicalLabels[model] }))} />
      <output aria-label="Physical modeling state">
        {settings.bypass ? "bypassed"
          : `${physicalLabels[settings.model]} · ${noteNamesForPitch(settings.pitch)} · rings ${settings.decay}s · play the keys`}
      </output>
    </div>
    <PlayableKeys label="Physical modeling" armed={armed} heldNotes={heldNotes} onArm={onArm} onHeldNote={onHeldNote} />
    <EffectKnobs>
      <CardKnob label="Pitch" modulationParameter="physicalPitch" resetValue={defaultPhysical.pitch}
        min={24} max={84} step={1} value={settings.pitch} display={noteNamesForPitch(settings.pitch)}
        title="Body pitch — the note the string, plate, or tube rings at"
        onChange={(pitch) => onChange({ pitch: Math.round(pitch) })} />
      <CardKnob label="Decay" modulationParameter="physicalDecay" resetValue={defaultPhysical.decay}
        min={0.1} max={12} step={0.1} value={settings.decay} display={`${settings.decay}s`}
        title="How long the body rings after it is excited"
        onChange={(decay) => onChange({ decay: Math.round(decay * 10) / 10 })} />
      <CardKnob label="Brightness" modulationParameter="physicalBright" resetValue={defaultPhysical.brightness}
        min={0} max={100} step={1} value={settings.brightness} display={`${Math.round(settings.brightness)}%`}
        title="Loop damping — bright rings long and glassy, dark thuds"
        onChange={(brightness) => onChange({ brightness: Math.round(brightness) })} />
      <CardKnob label="Excite" modulationParameter="physicalExcite" resetValue={defaultPhysical.excite}
        min={0} max={200} step={1} value={settings.excite} display={`${Math.round(settings.excite)}%`}
        title="How hard the input strikes, plucks, or blows the body"
        onChange={(excite) => onChange({ excite: Math.round(excite) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultPhysical.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the ringing body with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

export function BusCard({ settings, onChange, ...ports }: EffectCardPorts & {
  settings: BusSettings;
  onChange: (changes: Partial<BusSettings>) => void;
}) {
  return <EffectCard {...ports} kind="bus" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time nodrag nopan nowheel">
      <output aria-label="Bus state">
        {settings.bypass ? "bypassed" : "group level · wire many in, send onward"}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Level" modulationParameter="busLevel" resetValue={defaultBus.levelDb}
        min={-60} max={12} step={1} value={settings.levelDb} display={`${settings.levelDb} dB`}
        title="Group level for everything wired into this bus"
        onChange={(levelDb) => onChange({ levelDb: Math.round(levelDb) })} />
      <CardKnob label="Pan" modulationParameter="busPan" resetValue={defaultBus.pan}
        min={-100} max={100} step={1} value={settings.pan}
        display={settings.pan === 0 ? "C" : settings.pan < 0 ? `L${-settings.pan}` : `R${settings.pan}`}
        title="Group pan"
        onChange={(pan) => onChange({ pan: Math.round(pan) })} />
      <CardKnob label="Width" modulationParameter="busWidth" resetValue={defaultBus.width}
        min={0} max={200} step={5} value={settings.width} display={`${settings.width}%`}
        title="Group stereo width"
        onChange={(width) => onChange({ width: Math.round(width) })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
