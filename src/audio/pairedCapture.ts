/**
 * Paired audio + MIDI capture (Alex): while playing an instrument the
 * audio (Recent audio / mix history) and the notes (Recent actions)
 * are both already being remembered for the last minute — a paired
 * capture takes the SAME bar window from both, so the sound card and
 * the pattern line up. The window matches the Recent-actions capture
 * window: the last `bars` bars with the current bar last. Audio that
 * has not happened yet (the rest of the current bar) or is older than
 * the history buffer pads with silence, so the sound card is always
 * exactly `bars` long and loops in time with the pattern.
 */
export function pairedWindow(nowBeat: number, bars: number, beatsPerBar = 4) {
  const endBeat = (Math.floor(nowBeat / beatsPerBar) + 1) * beatsPerBar;
  return { startBeat: endBeat - bars * beatsPerBar, endBeat };
}

/** Slice [startTime, endTime) (audio-context seconds) out of a mix
 * history snapshot that starts at `snapshotStartTime`, padding with
 * silence wherever the snapshot does not cover the window. */
export function slicePairedAudio(
  channels: readonly Float32Array[],
  sampleRate: number,
  snapshotStartTime: number,
  startTime: number,
  endTime: number,
): Float32Array[] {
  const frames = Math.max(0, Math.round((endTime - startTime) * sampleRate));
  return channels.map((channel) => {
    const out = new Float32Array(frames);
    const offset = Math.round((snapshotStartTime - startTime) * sampleRate);
    const from = Math.max(0, -offset);
    const to = Math.min(channel.length, frames - offset);
    if (to > from) out.set(channel.subarray(from, to), from + offset);
    return out;
  });
}

/** True when a slice is all silence (nothing was sounding). */
export function pairedAudioSilent(channels: readonly Float32Array[]) {
  return channels.every((channel) => channel.every((sample) => sample === 0));
}
