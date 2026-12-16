class MasterPeak extends AudioWorkletProcessor {
  peak = 0;
  frames = 0;

  process(inputs, outputs) {
    const input = inputs[0];
    for (const channel of input) {
      for (let index = 0; index < channel.length; index += 1) {
        this.peak = Math.max(this.peak, Math.abs(channel[index]));
      }
    }
    // The output buffer is left silent. The audible mix has its own connection.
    this.frames += outputs[0][0].length;
    if (this.frames >= sampleRate / 20) {
      this.port.postMessage(this.peak);
      this.peak = 0;
      this.frames = 0;
    }
    return true;
  }
}

registerProcessor("soundthing-master-peak", MasterPeak);
