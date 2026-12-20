import { useCallback, useEffect, useRef, useState } from "react";
import { startLoopCapture, type LoopCaptureSettings, type LoopTake } from "../audio/loopCapture";
import type { RecordingPreviewSource } from "../audio/recordingMonitor";

type Phase = "preparing" | "waiting" | "recording" | "finishing" | "retry";
export type CaptureStatus = { cardId: string; phase: Phase; fixed: boolean; resample?: boolean; overdub: boolean; padIndex?: number; countIn?: number; preview?: RecordingPreviewSource };

type Capture = Omit<CaptureStatus, "phase"> & {
  controller: AbortController;
  sourceCardId?: string;
  recording?: boolean;
  stop?: () => void;
  take?: LoopTake;
};

function captureStatus({ cardId, fixed, resample, overdub, padIndex, countIn, preview }: Capture, phase: Phase): CaptureStatus {
  return { cardId, fixed, resample, overdub, padIndex, countIn, phase, ...(phase === "recording" && { preview }) };
}

export function useLoopCapture(
  saveTake: (id: string, take: LoopTake) => Promise<boolean | string>,
  onError: (message: string) => void,
) {
  const active = useRef<Capture | null>(null);
  const [status, setStatus] = useState<CaptureStatus | null>(null);
  const [notice, setNotice] = useState<{ cardId: string; text: string } | null>(null);

  const cancel = useCallback(() => {
    const capture = active.current;
    active.current = null;
    capture?.controller.abort();
    setStatus(null);
  }, []);

  useEffect(() => {
    window.addEventListener("pagehide", cancel);
    return () => {
      window.removeEventListener("pagehide", cancel);
      active.current?.controller.abort();
      active.current = null;
    };
  }, [cancel]);

  const put = useCallback(async (capture: Capture) => {
    if (active.current !== capture || !capture.take) return;
    setStatus(captureStatus(capture, "finishing"));
    const saved = await saveTake(capture.cardId, capture.take);
    if (active.current !== capture) return;
    if (saved) {
      active.current = null;
      setStatus(null);
      if (typeof saved === "string") setNotice({ cardId: capture.cardId, text: saved });
    } else setStatus(captureStatus(capture, "retry"));
  }, [saveTake]);

  const start = useCallback(async (cardId: string, settings: LoopCaptureSettings) => {
    if (active.current) return;
    const overdub = "overdubId" in settings;
    const padIndex = "padIndex" in settings ? settings.padIndex : undefined;
    const capture: Capture = {
      cardId, overdub, padIndex, resample: settings.source === "resample", fixed: overdub || ("bars" in settings && settings.bars > 0),
      countIn: "countIn" in settings ? settings.countIn : undefined, controller: new AbortController(),
      sourceCardId: settings.source === "card" ? settings.sourceCardId : undefined,
    };
    active.current = capture;
    setNotice(null);
    setStatus(captureStatus(capture, "preparing"));
    try {
      const recorder = await startLoopCapture(settings, capture.controller.signal, (preview) => {
        if (active.current === capture) {
          capture.recording = true;
          capture.preview = preview;
          setStatus(captureStatus(capture, "recording"));
        }
      });
      capture.stop = recorder.stop;
      if ((capture.fixed || capture.countIn) && active.current === capture) {
        setStatus((current) => current?.phase === "preparing" ? { ...current, phase: "waiting" } : current);
      }
      capture.take = await recorder.take;
      capture.recording = false;
      capture.preview = undefined;
      await put(capture);
    } catch (error) {
      if (active.current !== capture) return;
      active.current = null;
      setStatus(null);
      onError(error instanceof Error ? error.message : "Could not record the loop.");
    }
  }, [onError, put]);

  const stop = useCallback(() => {
    const capture = active.current;
    if (!capture?.stop || !capture.recording || capture.fixed) return;
    capture.recording = false;
    setStatus(captureStatus(capture, "finishing"));
    capture.stop();
  }, []);

  const retry = useCallback(() => {
    if (active.current) void put(active.current);
  }, [put]);

  return { status, notice, active, start, cancel, stop, retry };
}
