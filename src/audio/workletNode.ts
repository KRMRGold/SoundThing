import * as Tone from "tone";

// Live effect creators receive Tone's Context wrapper (typed as
// BaseAudioContext); fast render passes a real OfflineAudioContext.
// Tone's wrapper needs its own worklet-node factory (it wraps the
// standardized-audio-context), while the offline context takes the
// native constructor — using either in the other's world throws.
export function createWorkletNode(context: BaseAudioContext, name: string,
  options?: AudioWorkletNodeOptions): AudioWorkletNode {
  if (typeof OfflineAudioContext !== "undefined" && context instanceof OfflineAudioContext) {
    return new AudioWorkletNode(context, name, options);
  }
  return Tone.getContext().createAudioWorkletNode(name, options) as unknown as AudioWorkletNode;
}
