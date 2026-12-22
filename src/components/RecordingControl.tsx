import { useEffect, useRef, useState } from "react";
import { createRecordingStream, resumeAudioEngine } from "../audio/engine";
import type { RecordingPreviewSource } from "../audio/recordingMonitor";
import RecordingPreview from "./RecordingPreview";
import { openSelectedAudioInputs, type OpenAudioInputs } from "../audio/audioInput";

type Input = "master" | "mic" | "share";

export default function RecordingControl({ disabled, onRecorded, onError, onHistory, onEvents }: {
  onHistory?: () => void;
  onEvents?: () => void;
  disabled: boolean;
  onRecorded: (take: File) => Promise<boolean>;
  onError: (message: string) => void;
}) {
  const [input, setInput] = useState<Input>("master");
  const [includeMaster, setIncludeMaster] = useState(true);
  const [phase, setPhase] = useState<"idle" | "starting" | "recording" | "finishing">("idle");
  const [retry, setRetry] = useState<File | null>(null);
  const [preview, setPreview] = useState<RecordingPreviewSource | null>(null);
  const active = useRef<MediaRecorder | null>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (active.current?.state === "recording") active.current.stop();
      cleanup.current?.();
    };
  }, []);

  async function store(take: File) {
    setPhase("finishing");
    const saved = await onRecorded(take);
    if (mounted.current) {
      setRetry(saved ? null : take);
      setPhase("idle");
    }
  }

  async function start() {
    if (phase !== "idle" || retry) return;
    let external: MediaStream | undefined;
    let micInput: OpenAudioInputs | undefined;
    try {
      if (typeof MediaRecorder !== "function") throw new Error("Audio recording is unavailable in this browser.");
      setPhase("starting");
      const resumed = resumeAudioEngine();
      void resumed.catch(() => {});
      if (input === "mic") {
        micInput = await openSelectedAudioInputs(false);
        external = micInput.stream;
      }
      if (input === "share") {
        if (!navigator.mediaDevices?.getDisplayMedia) throw new Error("Shared audio is unavailable in this browser.");
        external = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
      }
      const tracks = external?.getAudioTracks();
      if (external && !tracks?.length) throw new Error("The shared source did not include audio. Choose a source with audio sharing enabled.");
      await resumed;
      if (!mounted.current) { micInput?.stop(); external?.getTracks().forEach((track) => track.stop()); return; }
      const feed = createRecordingStream(input === "master" || includeMaster, tracks ? new MediaStream(tracks) : undefined);
      let disposed = false;
      function release() {
        if (disposed) return;
        disposed = true;
        feed.dispose();
        micInput?.stop();
        external?.getTracks().forEach((track) => track.stop());
      }
      cleanup.current = release;
      const recorder = new MediaRecorder(feed.stream);
      const chunks: Blob[] = [];
      let failed = false;
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        failed = true;
        release();
        if (mounted.current) {
          setPreview(null);
          setPhase("finishing");
          onError("Recording stopped because of a browser error.");
        }
      };
      recorder.onstop = () => {
        release();
        active.current = null;
        cleanup.current = null;
        if (!mounted.current) return;
        setPreview(null);
        if (failed || !chunks.length) { setPhase("idle"); return; }
        const type = recorder.mimeType || chunks[0].type;
        const extension = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        void store(new File(chunks, `Recording.${extension}`, { type }));
      };
      external?.getTracks().forEach((track) => track.addEventListener("ended", () => {
        if (recorder.state === "recording") recorder.stop();
      }, { once: true }));
      recorder.start(250);
      active.current = recorder;
      setPreview(feed.startPreview());
      setPhase("recording");
    } catch (error) {
      cleanup.current?.();
      cleanup.current = null;
      micInput?.stop();
      external?.getTracks().forEach((track) => track.stop());
      if (!mounted.current) return;
      setPhase("idle");
      onError(error instanceof Error ? error.message : "Could not start recording.");
    }
  }

  if (phase === "recording") return <div className="toolbar-recording">
    <button type="button" className="toolbar-button recording-active" onClick={() => {
      if (active.current?.state === "recording") { setPhase("finishing"); active.current.stop(); }
    }}>■ Stop recording</button>
    {preview && <RecordingPreview source={preview} />}
  </div>;
  if (phase !== "idle") return <button type="button" disabled className="toolbar-button">{phase === "starting" ? "Starting recording…" : "Adding recording…"}</button>;
  if (retry) return <button type="button" disabled={disabled} className="toolbar-button" onClick={() => void store(retry)}>Add recorded take</button>;
  return <details className="record-menu">
    <summary className="toolbar-button record-button"><span className="record-dot" aria-hidden="true" />Record</summary>
    <div className="record-options">
      <label>Source <select aria-label="Recording source" value={input} onChange={(event) => setInput(event.target.value as Input)}>
        <option value="master">SoundThing</option><option value="mic">Microphone / audio input</option><option value="share">Shared audio</option>
      </select></label>
      {input !== "master" && <label><input type="checkbox" checked={includeMaster} onChange={(event) => setIncludeMaster(event.target.checked)} /> Include SoundThing</label>}
      <button type="button" className="toolbar-button primary" disabled={disabled} onClick={() => void start()}>Start recording</button>
      {onHistory && <button className="toolbar-button" type="button" onClick={event => {
        event.currentTarget.closest("details")!.open = false;
        onHistory();
      }}>Recent audio</button>}
      {onEvents && <button className="toolbar-button" type="button" onClick={event => {
        event.currentTarget.closest("details")!.open = false;
        onEvents();
      }}>Recent actions</button>}
    </div>
  </details>;
}
