// Selected audio input device (I1 inputs panel). The choice is a local
// browser preference, not project data: device ids are only meaningful on
// this machine/browser, so they never enter .soundthing files.
export const audioInputStorageKey = "soundthing-audio-input-device";

export function loadAudioInputDevice(): string {
  try {
    return localStorage.getItem(audioInputStorageKey) ?? "";
  } catch {
    return "";
  }
}

export function saveAudioInputDevice(deviceId: string) {
  try {
    if (deviceId) localStorage.setItem(audioInputStorageKey, deviceId);
    else localStorage.removeItem(audioInputStorageKey);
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

/**
 * Open the selected input for recording. If the chosen device has gone
 * away (unplugged since it was picked), fall back to the system default
 * instead of failing the take; the saved choice is kept for when it
 * comes back. Permission denial still throws.
 */
export async function openSelectedAudioInput(raw = true): Promise<MediaStream> {
  const deviceId = loadAudioInputDevice();
  try {
    return await openAudioInputDevice(deviceId, raw);
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (deviceId && (name === "NotFoundError" || name === "OverconstrainedError")) {
      return openAudioInputDevice("", raw);
    }
    throw error;
  }
}
