import { useEffect, useRef } from "react";
import type { RecordingPreviewSource } from "../audio/recordingMonitor";

const columns = 96;
const updatesPerSecond = 30;

function timecode(seconds: number) {
  const tenths = Math.floor(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const remainder = Math.floor(tenths / 10) % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}.${tenths % 10}`;
}

export default function RecordingPreview({ source }: { source: RecordingPreviewSource }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const clock = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const surface = canvas.current;
    const timer = clock.current;
    if (!surface || !timer) return;
    const context = surface.getContext("2d");
    const { width, height } = surface;
    const middle = height / 2;
    const columnWidth = width / columns;
    const peaks = new Float32Array(columns);
    let frame = 0;
    let lastColumn = -1;

    const paint = () => {
      frame = requestAnimationFrame(paint);
      const elapsed = Math.max(0, Math.min(source.elapsed(), source.duration ?? Infinity));
      const column = Math.floor(elapsed * updatesPerSecond);
      if (column === lastColumn) return;
      const count = Math.min(columns, column + 1);
      const first = column + 1 - count;
      for (let index = Math.max(first, lastColumn + 1); index < column; index++) peaks[index % columns] = 0;
      peaks[column % columns] = source.readPeak();
      lastColumn = column;
      const time = timecode(elapsed);
      if (timer.textContent !== time) timer.textContent = time;

      if (!context) return;
      context.clearRect(0, 0, width, height);
      context.fillStyle = "#593936";
      context.fillRect(0, middle, width, 1);
      context.fillStyle = "#f2998e";
      for (let index = 0; index < count; index++) {
        const peak = peaks[(first + index) % columns];
        const half = Math.max(0.5, Math.sqrt(peak) * (middle - 3));
        context.fillRect(index * columnWidth, middle - half, columnWidth - 0.4, half * 2);
      }
      if (source.duration) context.fillRect(0, height - 2, width * elapsed / source.duration, 2);
    };

    paint();
    return () => cancelAnimationFrame(frame);
  }, [source]);

  return <div className="recording-preview" role="group" aria-label="Recording preview">
    <span className="recording-clock" role="timer" aria-label="Recording time" ref={clock}>0:00.0</span>
    <canvas ref={canvas} width={288} height={48} role="img" aria-label="Live recording waveform" />
  </div>;
}
