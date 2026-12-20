import { useEffect, useRef, useState } from "react";
import { mixHistory } from "../audio/mixHistory";
import { encodeWave } from "../audio/sampleEditing";
import SamplerWaveform from "./SamplerWaveform";

export function captureMix() {
  const snap = mixHistory.snapshot();
  if (!snap) return;
  const audio = new AudioBuffer({ length: snap.channels[0].length, numberOfChannels: 2, sampleRate: snap.rate });
  snap.channels.forEach((channel, index) => audio.getChannelData(index).set(channel));
  return { audio, id: crypto.randomUUID() };
}

type Props = {
  snapshot?: ReturnType<typeof captureMix>;
  close: () => void;
  refresh: () => void;
  disabled: boolean;
  onRecorded: (file: File) => Promise<boolean>;
  onDragFile: (transfer: DataTransfer, read: () => Promise<File>) => void;
  onDragEnd: () => void;
};

export default function MixHistoryPanel(props: Props) {
  return <section className="mix-history" aria-label="Recent audio" onDragEnd={props.onDragEnd}>
    <HistoryEditor key={props.snapshot?.id} {...props} />
  </section>;
}

function HistoryEditor({ snapshot, close, refresh, disabled, onRecorded, onDragFile }: Props) {
  const audio = snapshot?.audio;
  const duration = audio?.duration ?? 0;
  const [region, select] = useState({ sampleStart: 0, sampleEnd: duration });
  const player = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  function stop() {
    if (player.current) {
      player.current.pause();
      URL.revokeObjectURL(player.current.src);
      player.current = null;
    }
  }
  useEffect(() => stop, []);
  function file(seconds?: number) {
    const { sampleRate, length } = audio!;
    const start = seconds ? Math.max(0, length - seconds * sampleRate) : Math.round(region.sampleStart * sampleRate);
    const end = seconds ? length : Math.round(region.sampleEnd * sampleRate);
    const wav = encodeWave([0, 1].map(i => audio!.getChannelData(i).subarray(start, end)), sampleRate);
    return new File([wav], "Recent mix " + new Date().toISOString().slice(11, 19).replaceAll(":", "-") + ".wav",
      { type: "audio/wav" });
  }
  function preview() {
    if (playing) { stop(); setPlaying(false); return; }
    const output = new Audio(URL.createObjectURL(file()));
    player.current = output;
    setPlaying(true);
    const done = () => { if (player.current === output) { stop(); setPlaying(false); } };
    output.onended = done;
    void output.play().catch(done);
  }
  async function save(seconds?: number) {
    stop(); setPlaying(false);
    if (await onRecorded(file(seconds))) close();
  }
  return <>
    <header>
      <strong>Recent audio · SoundThing mix</strong>
      {audio ? <>
        <span>{(region.sampleEnd - region.sampleStart).toFixed(2)} s</span>
        <button className="toolbar-button" onClick={preview}>{playing ? "Stop preview" : "Preview"}</button>
        {duration > 30 && <button className="toolbar-button" disabled={disabled} onClick={() => void save(30)}>Capture last 30 s</button>}
        <button className="toolbar-button primary" disabled={disabled} onClick={() => void save()}>New Sound</button>
      </> : <span>{mixHistory.available ? "Play something, then refresh to see the last minute." :
        "Recent audio needs AudioWorklet support."}</span>}
      <button className="toolbar-button" onClick={refresh} title="Update with the latest minute">Refresh</button>
      <button className="toolbar-button" aria-label="Close recent audio" onClick={close}>×</button>
    </header>
    {audio && <SamplerWaveform audio={audio} waveform={[]} duration={duration} {...region}
      playing={playing} paused={false} readPlayhead={() => region.sampleStart + (player.current?.currentTime ?? 0)}
      onRegionChange={next => { stop(); setPlaying(false); select(next); }}
      onDragRegion={transfer => onDragFile(transfer, async () => file())} />}
  </>;
}
