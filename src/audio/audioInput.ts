// Enabled audio input devices (I1 inputs panel). The choice is a local
// browser preference, not project data: device ids are only meaningful on
// this machine/browser, so they never enter .soundthing files. Several
// inputs can be enabled at once; recording mixes them together.
export const audioInputStorageKey = "soundthing-audio-input-device";
export const audioInputsStorageKey = "soundthing-audio-input-devices";

/** Enabled input device ids. Migrates the old single-device choice. */
export function loadAudioInputDevices(): string[] {
  try {
    const stored = localStorage.getItem(audioInputsStorageKey);
    if (stored !== null) {
      const parsed: unknown = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        return [...new Set(parsed.filter((id): id is string => typeof id === "string" && id !== ""))];
      }
      return [];
    }
    const legacy = localStorage.getItem(audioInputStorageKey);
    return legacy ? [legacy] : [];
  } catch {
    return [];
  }
}

export function saveAudioInputDevices(deviceIds: string[]) {
  try {
    const unique = [...new Set(deviceIds.filter(Boolean))];
    localStorage.setItem(audioInputsStorageKey, JSON.stringify(unique));
    // The set supersedes the old single choice; drop it so unchecking
    // everything does not resurrect the migrated device.
    localStorage.removeItem(audioInputStorageKey);
  } catch { /* private mode */ }
}

/** Constraints for one input. "" or "default" means the system default. */
export function audioInputConstraints(deviceId: string, raw: boolean): MediaStreamConstraints {
  const processing = raw
    ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    : {};
  return {
    audio: deviceId && deviceId !== "default"
      ? { ...processing, deviceId: { exact: deviceId } }
      : raw ? processing : true,
    video: false,
  };
}

export function openAudioInputDevice(deviceId: string, raw = true): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error("Audio input is unavailable in this browser."));
  }
  return navigator.mediaDevices.getUserMedia(audioInputConstraints(deviceId, raw));
}

export type OpenAudioInputs = {
  /** Mixed stream of every enabled input that could be opened. */
  stream: MediaStream;
  /** Stop the mixed stream and every underlying input stream. */
  stop: () => void;
};

function isMissing(error: unknown): boolean {
  const name = error instanceof DOMException ? error.name : "";
  return name === "NotFoundError" || name === "OverconstrainedError";
}

/**
 * Open every enabled input for recording, mixed together (summed at
 * 1/√n gain so several hot inputs do not clip just by being summed).
 * Inputs that have gone away (unplugged since they were enabled) are
 * skipped; if none are enabled or none can be opened because they are
 * missing, fall back to the system default instead of failing the take.
 * The saved set is kept for when devices return. Permission denial
 * still throws when nothing could be opened.
 *
 * Pass the recording AudioContext when there is one so the mix happens
 * in that graph; otherwise a private context is created and closed by
 * stop().
 */
export async function openSelectedAudioInputs(
  raw = true,
  context?: AudioContext,
): Promise<OpenAudioInputs> {
  const deviceIds = loadAudioInputDevices();
  const attempts = await Promise.allSettled(
    deviceIds.map((deviceId) => openAudioInputDevice(deviceId, raw)),
  );
  const streams = attempts
    .filter((attempt): attempt is PromiseFulfilledResult<MediaStream> => attempt.status === "fulfilled")
    .map((attempt) => attempt.value);
  const failures = attempts
    .filter((attempt): attempt is PromiseRejectedResult => attempt.status === "rejected")
    .map((attempt) => attempt.reason as unknown);

  if (!streams.length) {
    if (deviceIds.length && failures.some((error) => !isMissing(error))) {
      throw failures.find((error) => !isMissing(error));
    }
    const stream = await openAudioInputDevice("", raw);
    return { stream, stop: () => stream.getTracks().forEach((track) => track.stop()) };
  }
  if (streams.length === 1) {
    const stream = streams[0];
    return { stream, stop: () => stream.getTracks().forEach((track) => track.stop()) };
  }

  const mixContext = context ?? new AudioContext();
  const ownContext = !context;
  if (ownContext) void mixContext.resume().catch(() => {});
  const destination = mixContext.createMediaStreamDestination();
  const gain = mixContext.createGain();
  gain.gain.value = 1 / Math.sqrt(streams.length);
  gain.connect(destination);
  const sources = streams.map((stream) => {
    const source = mixContext.createMediaStreamSource(stream);
    source.connect(gain);
    return source;
  });
  let stopped = false;
  return {
    stream: destination.stream,
    stop: () => {
      if (stopped) return;
      stopped = true;
      sources.forEach((source) => source.disconnect());
      gain.disconnect();
      destination.stream.getTracks().forEach((track) => track.stop());
      streams.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
      if (ownContext) void mixContext.close().catch(() => {});
    },
  };
}
