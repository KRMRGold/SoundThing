// Only audible blocks cross the worklet port. Frame positions preserve rests.
export type MixBlock = { frame: number; left: Float32Array; right: Float32Array };
export class MixHistory {
  private blocks: MixBlock[] = [];
  private cutoff = 0;
  private clock?: BaseAudioContext;

  attach(context?: BaseAudioContext) {
    this.clock = context;
    this.clear();
  }

  clear() {
    this.blocks = [];
    this.cutoff = this.now();
  }

  private now() {
    return this.clock ? Math.ceil(this.clock.currentTime * this.clock.sampleRate) : 0;
  }

  private prune(frame: number) {
    const first = frame - 60 * this.clock!.sampleRate;
    while (this.blocks.length && this.blocks[0].frame + this.blocks[0].left.length <= first) this.blocks.shift();
  }

  push(block: MixBlock) {
    if (!this.clock || block.frame + block.left.length <= this.cutoff) return;
    this.prune(block.frame + block.left.length);
    this.blocks.push(block);
  }

  get available() { return !!this.clock; }

  snapshot() {
    if (!this.clock) return;
    const rate = this.clock.sampleRate;
    const now = this.now();
    this.prune(now);
    const last = this.blocks.at(-1);
    if (!last) return;
    const end = last.frame + last.left.length;
    const start = Math.max(this.cutoff, this.blocks[0].frame, Math.max(now, end) - 60 * rate);
    if (end <= start) return;
    const channels = [new Float32Array(end - start), new Float32Array(end - start)];
    for (const { frame, left, right } of this.blocks) {
      const skip = Math.max(0, start - frame);
      const offset = Math.max(0, frame - start);
      channels[0].set(left.subarray(skip), offset);
      channels[1].set(right.subarray(skip), offset);
    }
    // Context-time bounds so paired capture can slice a beat window.
    return { channels, rate, startTime: start / rate, endTime: end / rate };
  }
}

export const mixHistory = new MixHistory();
