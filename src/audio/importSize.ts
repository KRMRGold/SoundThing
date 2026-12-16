type AudioSize = Pick<AudioBuffer, "length" | "numberOfChannels" | "duration">;

export const defaultImportLimits = { decodedBytes: 100_000_000, stereoSeconds: 600 };

export function largeAudioSize(audio: AudioSize, limits = defaultImportLimits): number | null {
  const bytes = audio.length * audio.numberOfChannels * Float32Array.BYTES_PER_ELEMENT;
  if (bytes >= limits.decodedBytes || (audio.numberOfChannels >= 2 && audio.duration >= limits.stereoSeconds)) {
    return bytes;
  }
  return null;
}
