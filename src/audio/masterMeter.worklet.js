class MasterPeak extends AudioWorkletProcessor {
  peak = 0;
  reported = 0;
  frames = 0;

  // Transfer small stereo blocks, never a full history on the audio thread.
  left = new Float32Array(2048);
  right = new Float32Array(2048);
  used = 0;
  audible = false;

  process(inputs, outputs) {
    const input = inputs[0];
    const size = outputs[0][0].length;
    const a = input[0], b = input[1] ?? a;
    for (let i = 0; i < size; i++) {
      const left = a ? a[i] : 0;
      const right = b ? b[i] : 0;
      this.peak = Math.max(this.peak, Math.abs(left), Math.abs(right));
      this.left[this.used] = left;
      this.right[this.used++] = right;
      if (left || right) this.audible = true;
      if (this.used === this.left.length) {
        if (this.audible) {
          this.port.postMessage({ frame: currentFrame + i + 1 - this.used, left: this.left, right: this.right },
            [this.left.buffer, this.right.buffer]);
          this.left = new Float32Array(2048);
          this.right = new Float32Array(2048);
        }
        this.audible = false;
        this.used = 0;
      }
    }
    // The output buffer is left silent. The audible mix has its own connection.
    this.frames += outputs[0][0].length;
    if (this.frames >= sampleRate / 20) {
      // Stay silent while the mix is silent: one zero report after the
      // last audible peak, then no main-thread messages at all.
      if (this.peak > 0 || this.reported > 0) this.port.postMessage(this.peak);
      this.reported = this.peak;
      this.peak = 0;
      this.frames = 0;
    }
    return true;
  }
}

registerProcessor("soundthing-master-peak", MasterPeak);
