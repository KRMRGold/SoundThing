const blockSize = 256;

type Peaks = { min: Float32Array; max: Float32Array };
const cache = new WeakMap<Float32Array, Peaks>();

export function waveformRange(samples: Float32Array, start: number, end: number, range: { min: number; max: number }) {
  let min = Infinity;
  let max = -Infinity;
  // Long views reuse exact block extrema. Short views read only the visible samples.
  if (end - start >= blockSize * 2) {
    let peaks = cache.get(samples);
    if (!peaks) {
      const count = Math.ceil(samples.length / blockSize);
      peaks = { min: new Float32Array(count), max: new Float32Array(count) };
      for (let block = 0; block < count; block += 1) {
        const from = block * blockSize;
        waveformRange(samples, from, Math.min(from + blockSize, samples.length), range);
        peaks.min[block] = range.min;
        peaks.max[block] = range.max;
      }
      cache.set(samples, peaks);
    }
    const firstWhole = Math.ceil(start / blockSize);
    const afterWhole = Math.floor(end / blockSize);
    for (let block = firstWhole; block < afterWhole; block += 1) {
      min = Math.min(min, peaks.min[block]);
      max = Math.max(max, peaks.max[block]);
    }
    for (let index = afterWhole * blockSize; index < end; index += 1) {
      min = Math.min(min, samples[index]);
      max = Math.max(max, samples[index]);
    }
    end = firstWhole * blockSize;
  }
  for (let index = start; index < end; index += 1) {
    min = Math.min(min, samples[index]);
    max = Math.max(max, samples[index]);
  }
  range.min = Number.isFinite(min) ? min : 0;
  range.max = Number.isFinite(max) ? max : 0;
}

// A single signed envelope spans all channels without downmixing the source or
// cancelling opposite-phase stereo peaks.
export function combinedWaveformRange(channels: Float32Array[], start: number, end: number, range: { min: number; max: number }) {
  let min = Infinity;
  let max = -Infinity;
  for (const samples of channels) {
    waveformRange(samples, start, Math.min(end, samples.length), range);
    min = Math.min(min, range.min);
    max = Math.max(max, range.max);
  }
  range.min = Number.isFinite(min) ? min : 0;
  range.max = Number.isFinite(max) ? max : 0;
}

export function drawWaveform(canvas: HTMLCanvasElement, audio: AudioBuffer | undefined, fallback: number[], start: number, length: number, duration: number) {
  const width = Math.max(1, Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1)));
  const height = Math.max(1, Math.round(canvas.clientHeight * Math.min(2, window.devicePixelRatio || 1)));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, width, height);

  const channels = audio ? Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index)) : [];
  const lane = height;
  const first = audio ? start * audio.sampleRate : (start / duration) * fallback.length;
  const span = audio ? length * audio.sampleRate : (length / duration) * fallback.length;
  const range = { min: 0, max: 0 };

  {
    const center = lane / 2;
    const y = (value: number) => center - Math.max(-1, Math.min(1, value)) * lane * 0.46;
    context.strokeStyle = "#514238";
    context.beginPath();
    context.moveTo(0, center);
    context.lineTo(width, center);
    context.stroke();
    const samples = channels.length === 1 ? channels[0] : undefined;
    const styles = getComputedStyle(canvas);
    const color = styles.getPropertyValue("--pg-waveformColor").trim() || styles.getPropertyValue("--design-waveformColor").trim() || "#dfa982";
    context.strokeStyle = color;
    context.fillStyle = color;
    if (samples && span / width <= 2) {
      context.beginPath();
      for (let index = Math.floor(first); index < Math.min(samples.length, Math.ceil(first + span) + 1); index += 1) {
        const x = (index - first) / span * width;
        const point = y(samples[index]);
        if (index === Math.floor(first)) context.moveTo(x, point);
        else context.lineTo(x, point);
        if (span / width < 0.25) context.fillRect(x - 1, point - 1, 2, 2);
      }
      context.stroke();
    } else {
      context.beginPath();
      for (let x = 0; x < width; x += 1) {
        const from = Math.floor(first + x * span / width);
        const to = Math.ceil(first + (x + 1) * span / width);
        if (channels.length) combinedWaveformRange(channels, from, to, range);
        else {
          const peak = fallback[from] ?? 0;
          range.min = -peak;
          range.max = peak;
        }
        const top = y(range.max);
        context.moveTo(x + 0.5, top);
        context.lineTo(x + 0.5, Math.max(top + 1, y(range.min)));
      }
      context.stroke();
    }
  }
}

// The appearance sandbox changes inherited CSS variables without resizing the canvas.
// The workspace theme is inherited from the document root.
export function observeWaveformAppearance(canvas: HTMLCanvasElement, paint: () => void) {
  const root = canvas.closest(".appearance-playground") ?? document.documentElement;
  const observer = new MutationObserver(paint);
  observer.observe(root, { attributes: true, attributeFilter: ["style"] });
  return () => observer.disconnect();
}
