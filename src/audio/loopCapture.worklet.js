class LoopCapture extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.start = processorOptions.start;
    this.end = processorOptions.end;
    this.frames = 0;
    this.started = false;
    this.stopped = false;
    this.channels = [new Float32Array(4096), new Float32Array(4096)];
    this.port.onmessage = () => { this.end = Math.min(this.end, currentFrame); };
  }

  flush() {
    if (!this.frames) return;
    const channels = this.channels.map((channel) => channel.slice(0, this.frames));
    this.port.postMessage({ type: "samples", channels }, channels.map((channel) => channel.buffer));
    this.frames = 0;
  }

  process(inputs, outputs) {
    if (this.stopped) return false;
    const block = inputs[0] ?? [];
    const blockEnd = currentFrame + outputs[0][0].length;
    const from = Math.max(currentFrame, this.start);
    const to = Math.min(blockEnd, this.end);
    if (from < to) {
      if (!this.started) {
        this.started = true;
        this.port.postMessage({ type: "started" });
      }
      for (let frame = from - currentFrame; frame < to - currentFrame; frame += 1) {
        this.channels[0][this.frames] = block[0]?.[frame] ?? 0;
        this.channels[1][this.frames] = block[1]?.[frame] ?? block[0]?.[frame] ?? 0;
        this.frames += 1;
        if (this.frames === this.channels[0].length) this.flush();
      }
    }
    if (blockEnd >= this.end) {
      this.flush();
      this.port.postMessage({ type: "finished" });
      this.stopped = true;
      return false;
    }
    // Keep the output silent. Recording is a tap, with no input monitoring.
    return true;
  }
}

registerProcessor("soundthing-loop-capture", LoopCapture);
