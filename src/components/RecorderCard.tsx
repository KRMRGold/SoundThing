import { useEffect, useRef, useState } from "react";
import EffectCard, { EffectGainKnob, type EffectCardPorts } from "./EffectCard";
import CardKnob from "./CardKnob";
import { getRecorderEngine } from "../audio/cardMixer";
import { resumeAudioEngine } from "../audio/engine";
import {
  defaultRecorder, tapeLengthSeconds,
  type RecorderSettings, type RecorderTransportState,
} from "../audio/recorder";

const trackColors = ["#e8a04c", "#5fc4d6", "#b48ce8", "#7fd67f"];

function TrackWaveform({ peaks, position, loopStart, loopEnd, color, selected }: {
  peaks?: number[];
  position: number;
  loopStart: number;
  loopEnd: number;
  color: string;
  selected: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const { width, height } = element;
    context.clearRect(0, 0, width, height);
    context.fillStyle = "rgba(255,255,255,0.08)";
    context.fillRect(loopStart / tapeLengthSeconds * width, 0,
      (loopEnd - loopStart) / tapeLengthSeconds * width, height);
    if (peaks?.length) {
      context.fillStyle = color;
      const bar = width / peaks.length;
      peaks.forEach((peak, index) => {
        const size = Math.max(1, peak * (height - 2));
        context.fillRect(index * bar, (height - size) / 2, Math.max(1, bar - 0.5), size);
      });
    }
    context.fillStyle = selected ? "#ffffff" : "rgba(255,255,255,0.55)";
    context.fillRect(position / tapeLengthSeconds * width - 0.5, 0, 1.5, height);
  }, [peaks, position, loopStart, loopEnd, color, selected]);
  return <canvas ref={canvas} className="recorder-wave" width={260} height={26} aria-hidden="true" />;
}

export default function RecorderCard({ settings, onChange, onCommitTrack, onLift, ...ports }: EffectCardPorts & {
  settings: RecorderSettings;
  onChange: (changes: Partial<RecorderSettings>) => void;
  onCommitTrack?: (track: number, channels: Float32Array[], peaks: number[], sampleRate: number) => void;
  onLift?: (track: number, start: number, end: number,
    channels?: { channels: Float32Array[]; sampleRate: number }) => void;
}) {
  const [transport, setTransport] = useState<RecorderTransportState>({ playing: false, recording: -1, position: 0 });
  const [livePeaks, setLivePeaks] = useState<(number[] | undefined)[]>([]);
  const engine = () => getRecorderEngine(ports.id);
  const commitRef = useRef(onCommitTrack);
  commitRef.current = onCommitTrack;

  useEffect(() => {
    const tick = () => {
      const current = getRecorderEngine(ports.id);
      if (!current) return;
      setTransport(current.state());
      if (current.state().recording >= 0) {
        setLivePeaks(settings.tracks.map((_, index) => current.trackPeaks(index)));
      }
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ports.id]);

  useEffect(() => {
    getRecorderEngine(ports.id)?.setCommitHandler((track, channels, peaks, sampleRate) => {
      setLivePeaks((current) => current.map((value, index) => index === track ? peaks : value));
      commitRef.current?.(track, channels, peaks, sampleRate);
    });
  }, [ports.id]);

  const selected = settings.tracks[settings.selected];
  const patchTrack = (index: number, changes: Partial<RecorderSettings["tracks"][number]>) =>
    onChange({ tracks: settings.tracks.map((track, at) => at === index ? { ...track, ...changes } : track) });
  const stateLabel = transport.recording >= 0 ? `Recording track ${transport.recording + 1}`
    : transport.playing ? "Playing" : "Stopped";

  return <EffectCard {...ports} kind="recorder" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="recorder-transport nodrag nopan nowheel" role="group" aria-label="Recorder transport">
      <button type="button" className="card-action" aria-pressed={transport.playing}
        title="Play the tape" onClick={() => { void resumeAudioEngine(); engine()?.play(); }}>
        Play
      </button>
      <button type="button" className="card-action" title="Stop the tape (keeps position)"
        onClick={() => engine()?.stop()}>
        Stop
      </button>
      <button type="button" className="card-action recorder-record" aria-pressed={transport.recording >= 0}
        title={`Record input onto track ${settings.selected + 1} (feedback overdub)`}
        onClick={() => { void resumeAudioEngine(); engine()?.record(settings.selected); }}>
        ● Rec
      </button>
      <button type="button" className="card-action" aria-pressed={settings.speed < 0}
        title="Reverse tape direction"
        onClick={() => onChange({ speed: settings.speed === 0 ? -100 : -settings.speed })}>
        Reverse
      </button>
      <button type="button" className="card-action" aria-pressed={settings.loop}
        title="Loop the tape region" onClick={() => onChange({ loop: !settings.loop })}>
        Loop
      </button>
      <button type="button" className="card-action" aria-pressed={settings.monitor}
        title="Hear the input while recording" onClick={() => onChange({ monitor: !settings.monitor })}>
        Monitor
      </button>
      <output aria-label="Recorder state">{stateLabel}</output>
    </div>
    <div className="recorder-scrub nodrag nopan nowheel">
      <input type="range" aria-label="Tape position" min={0} max={tapeLengthSeconds} step={0.01}
        value={transport.position}
        onChange={(event) => {
          const at = Number(event.currentTarget.value);
          setTransport((current) => ({ ...current, position: at }));
          engine()?.scrub(at);
        }} />
      <output aria-label="Tape time">{transport.position.toFixed(1)}s</output>
    </div>
    <div className="recorder-tracks nodrag nopan nowheel">
      {settings.tracks.map((track, index) => {
        const hasAudio = Boolean(track.sourceId || livePeaks[index]?.some((peak) => peak > 0));
        return <div key={index} className={`recorder-track${index === settings.selected ? " selected" : ""}`}>
          <button type="button" className="card-action recorder-track-select"
            aria-label={`Track ${index + 1}`} aria-pressed={index === settings.selected}
            style={{ borderColor: trackColors[index] }}
            title={`Select track ${index + 1} for recording`}
            onClick={() => onChange({ selected: index })}>
            {index + 1}
          </button>
          <button type="button" className="card-action" aria-label={`Mute track ${index + 1}`}
            aria-pressed={track.muted} title={`Mute track ${index + 1}`}
            onClick={() => patchTrack(index, { muted: !track.muted })}>
            M
          </button>
          <TrackWaveform peaks={livePeaks[index] ?? track.peaks} position={transport.position}
            loopStart={settings.loopStart} loopEnd={settings.loopEnd}
            color={trackColors[index]} selected={index === settings.selected} />
          <button type="button" className="card-action" aria-label={`Lift track ${index + 1}`}
            title={`Lift the loop region of track ${index + 1} into a sound card`}
            disabled={!hasAudio}
            onClick={() => {
              const current = engine();
              const channels = current && (current.trackDirty(index) || !track.sourceId)
                ? current.liftData(index, settings.loopStart, settings.loopEnd) : undefined;
              onLift?.(index, settings.loopStart, settings.loopEnd, channels);
            }}>
            Lift
          </button>
          <button type="button" className="card-action" aria-label={`Clear track ${index + 1}`}
            title={`Erase track ${index + 1}`} disabled={!hasAudio}
            onClick={() => {
              engine()?.clearTrack(index);
              setLivePeaks((current) => current.map((value, at) => at === index ? undefined : value));
              patchTrack(index, { sourceId: undefined, peaks: undefined });
            }}>
            ×
          </button>
        </div>;
      })}
    </div>
    <div className="recorder-loop nodrag nopan nowheel">
      <label>Loop start
        <input type="number" aria-label="Loop start" min={0} max={tapeLengthSeconds - 0.5} step={0.5}
          value={settings.loopStart}
          onChange={(event) => {
            const loopStart = Math.max(0, Math.min(Number(event.currentTarget.value) || 0, settings.loopEnd - 0.5));
            onChange({ loopStart });
          }} />
      </label>
      <label>Loop end
        <input type="number" aria-label="Loop end" min={0.5} max={tapeLengthSeconds} step={0.5}
          value={settings.loopEnd}
          onChange={(event) => {
            const loopEnd = Math.min(tapeLengthSeconds,
              Math.max(Number(event.currentTarget.value) || tapeLengthSeconds, settings.loopStart + 0.5));
            onChange({ loopEnd });
          }} />
      </label>
      <label className="recorder-pan">Pan
        <input type="range" aria-label="Track pan" min={-100} max={100} step={1} value={selected.pan}
          onChange={(event) => patchTrack(settings.selected, { pan: Number(event.currentTarget.value) })} />
      </label>
    </div>
    <div className="effect-knobs">
      <CardKnob label="Speed" modulationParameter="recorderSpeed" resetValue={defaultRecorder.speed}
        min={-200} max={200} step={1} value={settings.speed} display={`${settings.speed}%`}
        title="Tape speed for playback and recording; negative is reverse. Pitch follows."
        onChange={(speed) => onChange({ speed })} />
      <CardKnob label="Feedback" modulationParameter="recorderFeedback" resetValue={defaultRecorder.feedback}
        min={0} max={95} step={1} value={settings.feedback} display={`${settings.feedback}%`}
        title="How much of the old track survives each overdub pass; 0 erases"
        onChange={(feedback) => onChange({ feedback })} />
      <CardKnob label="Input" modulationParameter="recorderInput" resetValue={defaultRecorder.input}
        min={0} max={150} step={1} value={settings.input} display={`${settings.input}%`}
        title="Record input level"
        onChange={(input) => onChange({ input })} />
      <CardKnob label="Level" resetValue={100}
        min={0} max={150} step={1} value={selected.level} display={`${selected.level}%`}
        title={`Track ${settings.selected + 1} playback level`}
        onChange={(level) => patchTrack(settings.selected, { level })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultRecorder.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Tape playback level in the output"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </div>
  </EffectCard>;
}
