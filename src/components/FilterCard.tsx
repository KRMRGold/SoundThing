import { useMemo, useSyncExternalStore } from "react";
import { defaultFilter, filterTypes, filterUsesGain, filterUsesResonance, maxFilterGain, maxCutoff, maxResonance, minCutoff, type FilterSettings } from "../audio/routing";
import { defaultComb, defaultDraw, defaultFormant, drawBandCount, drawBandFrequencies, drawBandGains, flatDrawCurve, maxCombFeedback, vowelNames, formantFrequencies, formantWeights, type CombSettings, type DrawSettings, type FormantSettings } from "../audio/creativeFilterSettings";
import ModeSegmented from "./ModeSegmented";
import { isCombAvailable, subscribeCombAvailability } from "../audio/creativeFilters";
import CardKnob from "./CardKnob";
import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";

const labels = { lowpass: "Low-pass", highpass: "High-pass", bandpass: "Band-pass", notch: "Notch", allpass: "All-pass", lowshelf: "Low shelf", highshelf: "High shelf", peaking: "Peaking EQ", comb: "Resonant comb", formant: "Formant", draw: "Draw (freeform)" };
const hints = { lowpass: "Passes low frequencies", highpass: "Passes high frequencies", bandpass: "Passes a frequency band", notch: "Removes a frequency band", allpass: "Changes phase without changing magnitude", lowshelf: "Boosts or cuts low frequencies", highshelf: "Boosts or cuts high frequencies", peaking: "Boosts or cuts a frequency band", comb: "Tuned echoes create pitched ringing", formant: "Blends vowel-like resonances", draw: "Draw two response curves and morph between them" };

// A disconnected OfflineAudioContext provides the actual native biquad
// response without creating an audible node or starting the audio engine.
let responseContext: OfflineAudioContext | undefined;
function FilterResponse({ settings }: { settings: FilterSettings }) {
  const path = useMemo(() => {
    try {
      responseContext ??= new OfflineAudioContext(1, 128, 48000);
      const frequencies = Float32Array.from({ length: 129 }, (_, i) => 20 * 1000 ** (i / 128));
      const magnitude = new Float32Array(frequencies.length);
      if (settings.type === "comb") {
        const s = settings.comb ?? defaultComb;
        const g = s.feedback / 100 * s.polarity, pole = s.damping * 0.0095, wet = s.mix / 100;
        const delay = 48000 / s.frequency, n = Math.floor(delay), fraction = delay - n;
        for (let i = 0; i < frequencies.length; i++) {
          const w = 2 * Math.PI * frequencies[i] / 48000;
          const dr = Math.cos(w*n)*(1-fraction) + Math.cos(w*(n+1))*fraction;
          const di = -Math.sin(w*n)*(1-fraction) - Math.sin(w*(n+1))*fraction;
          const ar = 1-pole*Math.cos(w), ai = pole*Math.sin(w), denom = ar*ar+ai*ai;
          const r = g*(1-pole)*(dr*ar+di*ai)/denom, j = g*(1-pole)*(di*ar-dr*ai)/denom;
          const norm = s.mode === "feedback" ? 1-Math.abs(g) : 1/(1+Math.abs(g));
          const d = (1-r)**2+j*j;
          const real = s.mode === "feedback" ? norm*(1-r)/d : norm*(1+r);
          const imag = s.mode === "feedback" ? norm*j/d : norm*j;
          magnitude[i] = Math.hypot(1-wet+wet*real, wet*imag);
        }
      } else if (settings.type === "draw") {
        const draw = settings.draw ?? defaultDraw;
        const gains = drawBandGains(draw);
        for (let i = 0; i < frequencies.length; i++) {
          const t = Math.log(frequencies[i] / drawBandFrequencies[0])
            / Math.log(drawBandFrequencies[drawBandCount - 1] / drawBandFrequencies[0]) * (drawBandCount - 1);
          const lo = Math.max(0, Math.min(drawBandCount - 1, Math.floor(t)));
          const hi = Math.min(drawBandCount - 1, lo + 1);
          const db = gains[lo] + (gains[hi] - gains[lo]) * Math.min(1, Math.max(0, t - lo));
          magnitude[i] = 10 ** ((db * draw.mix / 100) / 20);
        }
      } else if (settings.type === "formant") {
        const s = settings.formant ?? defaultFormant, wet = s.mix / 100;
        const real = new Float32Array(frequencies.length).fill(1-wet), imag = new Float32Array(frequencies.length);
        formantFrequencies(s).forEach((frequency, band) => {
          const filter = responseContext!.createBiquadFilter();
          filter.type = "bandpass"; filter.frequency.value = frequency; filter.Q.value = s.focus;
          const m = new Float32Array(frequencies.length), phase = new Float32Array(frequencies.length);
          filter.getFrequencyResponse(frequencies,m,phase);
          for (let i=0;i<m.length;i++) { real[i] += wet*formantWeights[band]*m[i]*Math.cos(phase[i]); imag[i] += wet*formantWeights[band]*m[i]*Math.sin(phase[i]); }
        });
        for (let i=0;i<magnitude.length;i++) magnitude[i] = Math.hypot(real[i],imag[i]);
      } else {
        const filter = responseContext.createBiquadFilter();
        filter.type = settings.type; filter.frequency.value = settings.cutoff; filter.Q.value = settings.resonance; filter.gain.value = settings.gainDb ?? 0;
        filter.getFrequencyResponse(frequencies, magnitude, new Float32Array(frequencies.length));
      }
      return Array.from(magnitude, (gain, i) => {
        const db = settings.bypass ? 0 : Math.max(-48, Math.min(24, 20 * Math.log10(Math.max(gain, 1e-8))));
        return (i ? "L" : "M") + " " + (i * 2) + " " + (24 - db);
      }).join(" ");
    } catch { return ""; }
  }, [settings.type, settings.cutoff, settings.resonance, settings.gainDb, settings.bypass, settings.comb, settings.formant, settings.draw]);
  if (!path) return null;
  return <svg role="img" aria-label="Filter frequency response" className="filter-response" viewBox="0 0 256 84">
    <title>Base response · 20 Hz to 20 kHz · -48 to +24 dB · excludes modulation</title>
    {[0, 24, 48, 72].map(y => <line key={y} x1="0" y1={y} x2="256" y2={y} stroke="currentColor" opacity={y === 24 ? 0.4 : 0.13} />)}
    <path d={path} stroke="currentColor" strokeWidth="1.5" fill="none" />
    <text x="2" y="82" fontSize="8" fill="currentColor">20 Hz</text>
    <text x="254" y="82" fontSize="8" fill="currentColor" textAnchor="end">20 kHz</text>
  </svg>;
}

function CombControls({ settings, onChange }: { settings: CombSettings; onChange: (s: CombSettings) => void }) {
  const available = useSyncExternalStore(subscribeCombAvailability, isCombAvailable);
  return <>
    {!available && <small role="status">Comb unavailable; passing dry audio.</small>}
    <EffectKnobs>
      <CardKnob label="Frequency" modulationParameter="combFrequency" min={0} max={Math.log10(200)} step={0.001} resetValue={Math.log10(defaultComb.frequency/20)}
        value={Math.log10(settings.frequency/20)} display={Math.round(settings.frequency)+" Hz"} onChange={value=>onChange({...settings,frequency:Math.max(20,Math.min(4000,Math.round(20*10**value)))})}/>
      <CardKnob label="Feedback" modulationParameter="combFeedback" min={0} max={maxCombFeedback} step={1} resetValue={defaultComb.feedback}
        value={settings.feedback} display={settings.feedback+"%"} onChange={feedback=>onChange({...settings,feedback})}/>
      <CardKnob label="Damping" modulationParameter="combDamping" min={0} max={100} step={1} resetValue={defaultComb.damping}
        value={settings.damping} display={settings.damping+"%"} onChange={damping=>onChange({...settings,damping})}/>
      <CardKnob label="Mix" modulationParameter="mix" min={0} max={100} step={1} resetValue={defaultComb.mix}
        value={settings.mix} display={settings.mix+"%"} onChange={mix=>onChange({...settings,mix})}/>
      <EffectGainKnob />
    </EffectKnobs>
  </>;
}
function FormantControls({ settings, onChange }: { settings: FormantSettings; onChange: (s: FormantSettings) => void }) {
  const label = (v: number) => Number.isInteger(v) ? vowelNames[v] : vowelNames[Math.floor(v)]+" → "+vowelNames[Math.ceil(v)];
  return <>
    <EffectKnobs>
      <CardKnob label="Vowel morph" modulationParameter="vowel" min={0} max={4} step={0.01} resetValue={0} value={settings.vowel} display={label} onChange={vowel=>onChange({...settings,vowel})}/>
      <CardKnob label="Shift" modulationParameter="formantShift" min={-12} max={12} step={0.1} resetValue={0} value={settings.shift} display={v=>v.toFixed(1)+" st"} onChange={shift=>onChange({...settings,shift})}/>
      <CardKnob label="Focus" modulationParameter="formantFocus" min={2} max={20} step={0.1} resetValue={8} value={settings.focus} display={v=>v.toFixed(1)} onChange={focus=>onChange({...settings,focus})}/>
      <CardKnob label="Mix" modulationParameter="mix" min={0} max={100} step={1} resetValue={100} value={settings.mix} display={settings.mix+"%"} onChange={mix=>onChange({...settings,mix})}/>
      <EffectGainKnob />
    </EffectKnobs>
  </>;
}

function DrawControls({ settings, onChange }: { settings: DrawSettings; onChange: (s: DrawSettings) => void }) {
  const edit = settings.edit ?? "a";
  const curve = edit === "a" ? settings.a : settings.b;
  const other = edit === "a" ? settings.b : settings.a;
  const y = (db: number) => 42 - db * 1.6;
  const points = (values: number[]) => values.map((db, i) => `${8 + i * 21.8},${y(db)}`).join(" ");
  const drawAt = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * 256;
    const yy = (event.clientY - rect.top) / rect.height * 84;
    const band = Math.max(0, Math.min(drawBandCount - 1, Math.round((x - 8) / 21.8)));
    const db = Math.max(-24, Math.min(18, Math.round((42 - yy) / 1.6 * 2) / 2));
    const next = [...curve]; next[band] = db;
    onChange({ ...settings, [edit]: next });
  };
  return <>
    <ModeSegmented label="Edit curve" value={edit}
      options={[{ value: "a", label: "Curve A" }, { value: "b", label: "Curve B" }]}
      onChange={(next) => onChange({ ...settings, edit: next === "b" ? "b" : undefined })} />
    <svg role="img" aria-label={`Draw filter curve ${edit.toUpperCase()}`} className="filter-response draw-filter-editor nodrag nopan nowheel"
      viewBox="0 0 256 84" style={{ touchAction: "none", cursor: "crosshair" }}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drawAt(event); }}
      onPointerMove={(event) => { if (event.buttons) drawAt(event); }}>
      <title>Drag to draw the {edit.toUpperCase()} response curve, 40 Hz to 16 kHz, -24 to +18 dB</title>
      {[0, 42, 84].map((yy) => <line key={yy} x1="0" y1={yy} x2="256" y2={yy} stroke="currentColor" opacity={yy === 42 ? 0.4 : 0.13} />)}
      <polyline points={points(other)} stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" fill="none" opacity="0.45" />
      <polyline points={points(drawBandGains(settings))} stroke="currentColor" strokeWidth="1" fill="none" opacity="0.35" />
      <polyline points={points(curve)} stroke="currentColor" strokeWidth="2" fill="none" />
      {curve.map((db, i) => <circle key={i} cx={8 + i * 21.8} cy={y(db)} r="2.4" fill="currentColor" />)}
      <text x="2" y="82" fontSize="8" fill="currentColor">40 Hz</text>
      <text x="254" y="82" fontSize="8" fill="currentColor" textAnchor="end">16 kHz</text>
    </svg>
    <div className="pattern-region-presets">
      <button type="button" className="card-action" title="Flatten the edited curve"
        onClick={() => onChange({ ...settings, [edit]: flatDrawCurve() })}>Flat</button>
      <button type="button" className="card-action" title="Copy the other curve into the edited one"
        onClick={() => onChange({ ...settings, [edit]: [...other] })}>Copy other</button>
      <button type="button" className="card-action" title="Swap curves A and B"
        onClick={() => onChange({ ...settings, a: settings.b, b: settings.a })}>Swap A/B</button>
    </div>
    <EffectKnobs>
      <CardKnob label="Morph" modulationParameter="drawMorph" min={0} max={100} step={1} resetValue={0}
        value={settings.morph} display={(v) => v === 0 ? "A" : v === 100 ? "B" : `${Math.round(v)}%`}
        title="Morph between curve A and curve B (modulatable)"
        onChange={(morph) => onChange({ ...settings, morph })} />
      <CardKnob label="Mix" modulationParameter="mix" min={0} max={100} step={1} resetValue={100}
        value={settings.mix} display={settings.mix + "%"} onChange={(mix) => onChange({ ...settings, mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </>;
}

export default function FilterCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: FilterSettings;
  onChange: (changes: Partial<FilterSettings>) => void;
  onMode?: (mode: "filter" | "eq") => void;
}) {
  const frequency = `${settings.cutoff.toLocaleString()} Hz`;
  return <EffectCard {...ports} kind="filter" bypass={settings.bypass} gainDb={settings.outputGainDb} onGainChange={outputGainDb => onChange({ outputGainDb })} onBypass={() => onChange({ bypass: !settings.bypass })}>
    {onMode && <div className="resonator-top nodrag nopan nowheel"><ModeSegmented label="Filter mode" value="filter" onChange={onMode} options={[{ value: "filter", label: "Filter" }, { value: "eq", label: "EQ" }]} /></div>}
    <div className="effect-option filter-type-row nodrag nopan nowheel"><label>Type
      <select aria-label="Filter type" title={hints[settings.type]} value={settings.type} onChange={(event) =>
        onChange({ type: event.target.value as FilterSettings["type"] })}>
        {filterTypes.map((type) => <option key={type} value={type}>{labels[type]}</option>)}
      </select>
    </label>
    {settings.type === "comb" && <><label>Mode <select aria-label="Comb mode" value={(settings.comb ?? defaultComb).mode} onChange={e=>onChange({comb:{...(settings.comb ?? defaultComb),mode:e.target.value as CombSettings["mode"]}})}>
        <option value="feedback">Resonant</option><option value="feedforward">Feed-forward</option>
      </select></label>
      <label>Polarity <select aria-label="Comb polarity" value={(settings.comb ?? defaultComb).polarity} onChange={e=>onChange({comb:{...(settings.comb ?? defaultComb),polarity:e.target.value==="1"?1:-1}})}>
        <option value={1}>Positive</option><option value={-1}>Negative</option>
      </select></label></>}
    {settings.type === "formant" && <label>Vowel <select aria-label="Formant vowel" value={Number.isInteger((settings.formant ?? defaultFormant).vowel)?(settings.formant ?? defaultFormant).vowel:""} onChange={e=>onChange({formant:{...(settings.formant ?? defaultFormant),vowel:Number(e.target.value)}})}>
      {!Number.isInteger((settings.formant ?? defaultFormant).vowel)&&<option value="" disabled>Blend</option>}
      {vowelNames.map((name,i)=><option key={name} value={i}>{name}</option>)}
    </select></label>}
    </div>
    {settings.type === "draw" ? <DrawControls settings={settings.draw ?? defaultDraw} onChange={draw=>onChange({draw})}/> : settings.type === "comb" ? <CombControls settings={settings.comb ?? defaultComb} onChange={comb=>onChange({comb})}/> : settings.type === "formant" ? <FormantControls settings={settings.formant ?? defaultFormant} onChange={formant=>onChange({formant})}/> : <EffectKnobs>
      <CardKnob label="Cutoff" modulationParameter="cutoff" resetValue={Math.log10(defaultFilter.cutoff / minCutoff)} min={0} max={3} step={0.001} value={Math.log10(settings.cutoff / minCutoff)}
        display={frequency} onChange={(value) => onChange({ cutoff: Math.min(maxCutoff, Math.round(minCutoff * 10 ** value)) })} />
      {filterUsesResonance(settings.type) && <CardKnob label="Resonance" modulationParameter="resonance" resetValue={defaultFilter.resonance} min={0.1} max={maxResonance} step={0.1}
        value={settings.resonance} display={settings.resonance.toFixed(1)} onChange={(resonance) => onChange({ resonance })} />}
      {filterUsesGain(settings.type) && <CardKnob label={settings.type === "peaking" ? "Peak gain" : "Shelf gain"} modulationParameter="filterGain" min={-maxFilterGain} max={maxFilterGain} step={0.5} resetValue={0}
        value={settings.gainDb ?? 0} display={value => `${value > 0 ? "+" : ""}${value} dB`} onChange={gainDb => onChange({ gainDb })} />}
      <EffectGainKnob />
    </EffectKnobs>}
    {settings.type !== "draw" && <FilterResponse settings={settings} />}
  </EffectCard>;
}
