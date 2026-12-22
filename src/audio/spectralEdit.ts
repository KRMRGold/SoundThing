/**
 * Spectral editing: non-destructive time/frequency edits on a sound
 * card, stored as a short list of ops and baked into the private
 * playback copy (like section automation), so loops, one-shots and
 * instrument notes all hear them and the source audio is untouched.
 *
 * Coordinates: times are absolute source seconds; y is 0..1 on a log
 * frequency axis (0 = 40 Hz at the bottom, 1 = top of the view).
 */

export type SpectralPoint = { t: number; y: number };

export type SpectralEdit =
  | { kind: "erase"; points: SpectralPoint[]; radiusTime: number; radiusOctaves: number }
  | { kind: "draw"; points: SpectralPoint[]; radiusTime: number; radiusOctaves: number }
  | { kind: "freeze"; start: number; end: number; y0: number; y1: number }
  | { kind: "split"; mode: "tonal" | "noisy"; amount: number; start: number; end: number }
  /** Harmonic stretch: shift spectral content by semitones, same duration. */
  | { kind: "stretch"; semitones: number; start: number; end: number }
  /** Spectral morph: blend each frame toward the spectrum interpolated
   * between the region's first and last frames. */
  | { kind: "morph"; amount: number; start: number; end: number };

export const maxSpectralEdits = 64;
export const maxSpectralPoints = 512;
export const spectralMinHz = 40;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export function spectralMaxHz(sampleRate: number) {
  return Math.min(16000, sampleRate / 2 * 0.95);
}

export function freqToSpectralY(freq: number, sampleRate: number) {
  const max = spectralMaxHz(sampleRate);
  return clamp(Math.log2(Math.max(spectralMinHz, freq) / spectralMinHz) / Math.log2(max / spectralMinHz), 0, 1);
}

export function spectralYToFreq(y: number, sampleRate: number) {
  const max = spectralMaxHz(sampleRate);
  return spectralMinHz * 2 ** (clamp(y, 0, 1) * Math.log2(max / spectralMinHz));
}

function normalizeEdit(value: unknown, duration?: number): SpectralEdit | undefined {
  if (!value || typeof value !== "object") return undefined;
  const edit = value as Record<string, unknown>;
  const inRange = (time: number) => time >= 0 && (duration === undefined || time <= duration);
  if (edit.kind === "erase" || edit.kind === "draw") {
    if (!Array.isArray(edit.points) || edit.points.length < 1 || edit.points.length > maxSpectralPoints) return undefined;
    if (!finite(edit.radiusTime) || edit.radiusTime < 0.005 || edit.radiusTime > 2) return undefined;
    if (!finite(edit.radiusOctaves) || edit.radiusOctaves < 0.05 || edit.radiusOctaves > 3) return undefined;
    const points: SpectralPoint[] = [];
    for (const point of edit.points) {
      if (!point || typeof point !== "object") return undefined;
      const { t, y } = point as Partial<SpectralPoint>;
      if (!finite(t) || !inRange(t) || !finite(y) || y < 0 || y > 1) return undefined;
      points.push({ t, y });
    }
    return { kind: edit.kind, points, radiusTime: edit.radiusTime, radiusOctaves: edit.radiusOctaves };
  }
  if (edit.kind === "freeze") {
    const { start, end, y0, y1 } = edit as Partial<Extract<SpectralEdit, { kind: "freeze" }>>;
    if (!finite(start) || !finite(end) || !inRange(start) || !inRange(end) || end <= start) return undefined;
    if (!finite(y0) || !finite(y1) || y0 < 0 || y1 > 1 || y1 <= y0) return undefined;
    return { kind: "freeze", start, end, y0, y1 };
  }
  if (edit.kind === "stretch") {
    const { semitones, start, end } = edit as Partial<Extract<SpectralEdit, { kind: "stretch" }>>;
    if (!finite(semitones) || semitones === 0 || semitones < -12 || semitones > 12) return undefined;
    if (!finite(start) || !finite(end) || !inRange(start) || !inRange(end) || end <= start) return undefined;
    return { kind: "stretch", semitones, start, end };
  }
  if (edit.kind === "morph") {
    const { amount, start, end } = edit as Partial<Extract<SpectralEdit, { kind: "morph" }>>;
    if (!finite(amount) || amount <= 0 || amount > 1) return undefined;
    if (!finite(start) || !finite(end) || !inRange(start) || !inRange(end) || end <= start) return undefined;
    return { kind: "morph", amount, start, end };
  }
  if (edit.kind === "split") {
    const { mode, amount, start, end } = edit as Partial<Extract<SpectralEdit, { kind: "split" }>>;
    if (mode !== "tonal" && mode !== "noisy") return undefined;
    if (!finite(amount) || amount <= 0 || amount > 1) return undefined;
    if (!finite(start) || !finite(end) || !inRange(start) || !inRange(end) || end <= start) return undefined;
    return { kind: "split", mode, amount, start, end };
  }
  return undefined;
}

export function normalizeSpectralEdits(
  value: readonly SpectralEdit[] | undefined,
  duration?: number,
): SpectralEdit[] | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > maxSpectralEdits) return undefined;
  const edits: SpectralEdit[] = [];
  for (const entry of value) {
    const edit = normalizeEdit(entry, duration);
    if (!edit) return undefined;
    edits.push(edit);
  }
  return edits;
}

export function validSpectralEdits(value: unknown): value is SpectralEdit[] {
  return normalizeSpectralEdits(value as SpectralEdit[] | undefined) !== undefined;
}

export function sameSpectralEdits(a: readonly SpectralEdit[] | undefined, b: readonly SpectralEdit[] | undefined) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Shift edits with their audio after a trim/keep edit; drops ops that
 * fell entirely outside the kept audio, clamps the rest. */
export function shiftSpectralEdits(
  edits: readonly SpectralEdit[] | undefined,
  offset: number,
  duration: number,
): SpectralEdit[] | undefined {
  if (!edits?.length) return undefined;
  const next: SpectralEdit[] = [];
  for (const edit of edits) {
    if (edit.kind === "erase" || edit.kind === "draw") {
      const points = edit.points
        .map((point) => ({ t: point.t + offset, y: point.y }))
        .filter((point) => point.t >= -edit.radiusTime && point.t <= duration + edit.radiusTime)
        .map((point) => ({ t: clamp(point.t, 0, duration), y: point.y }));
      if (points.length) next.push({ ...edit, points });
    } else {
      const start = clamp(edit.start + offset, 0, duration);
      const end = clamp(edit.end + offset, 0, duration);
      if (end > start) next.push({ ...edit, start, end });
    }
  }
  return normalizeSpectralEdits(next, duration);
}

/** Mirror edits in time for the destructive Reverse edit. */
export function reverseSpectralEdits(
  edits: readonly SpectralEdit[] | undefined,
  duration: number,
): SpectralEdit[] | undefined {
  if (!edits?.length) return undefined;
  return normalizeSpectralEdits(edits.map((edit) => edit.kind === "erase" || edit.kind === "draw"
    ? { ...edit, points: edit.points.map((point) => ({ t: duration - point.t, y: point.y })) }
    : { ...edit, start: duration - edit.end, end: duration - edit.start }), duration);
}

/** Shift only the parts at/after a time (Make gap inserts silence). */
export function shiftSpectralEditsAfter(
  edits: readonly SpectralEdit[] | undefined,
  time: number,
  delta: number,
  duration: number,
): SpectralEdit[] | undefined {
  if (!edits?.length) return undefined;
  const shifted = edits.map((edit) => {
    if (edit.kind === "erase" || edit.kind === "draw") {
      return { ...edit, points: edit.points.map((point) =>
        point.t >= time ? { ...point, t: point.t + delta } : point) };
    }
    return {
      ...edit,
      start: edit.start >= time ? edit.start + delta : edit.start,
      end: edit.end > time ? edit.end + delta : edit.end,
    };
  });
  return normalizeSpectralEdits(shifted, duration);
}

// ---- FFT / STFT ----

function fft(re: Float64Array, im: Float64Array, inverse: boolean) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (inverse ? 2 : -2) * Math.PI / size;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    for (let base = 0; base < n; base += size) {
      let cwr = 1;
      let cwi = 0;
      for (let k = 0; k < size / 2; k++) {
        const a = base + k;
        const b = a + size / 2;
        const tr = re[b] * cwr - im[b] * cwi;
        const ti = re[b] * cwi + im[b] * cwr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nextWr = cwr * wr - cwi * wi;
        cwi = cwr * wi + cwi * wr;
        cwr = nextWr;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
}

type Spectrum = {
  size: number;
  hop: number;
  frames: number;
  bins: number;
  re: Float64Array[];
  im: Float64Array[];
};

function stft(samples: Float32Array, size: number): Spectrum {
  const hop = size / 4;
  const frames = Math.max(1, Math.ceil(samples.length / hop) + 1);
  const bins = size / 2 + 1;
  const window = new Float64Array(size);
  for (let i = 0; i < size; i++) window[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size);
  const re: Float64Array[] = [];
  const im: Float64Array[] = [];
  for (let frame = 0; frame < frames; frame++) {
    const center = frame * hop;
    const frameRe = new Float64Array(size);
    const frameIm = new Float64Array(size);
    for (let i = 0; i < size; i++) {
      const index = center - size / 2 + i;
      frameRe[i] = (index >= 0 && index < samples.length ? samples[index] : 0) * window[i];
    }
    fft(frameRe, frameIm, false);
    re.push(frameRe);
    im.push(frameIm);
  }
  return { size, hop, frames, bins, re, im };
}

function istft(spectrum: Spectrum, length: number): Float32Array {
  const { size, hop, frames } = spectrum;
  const window = new Float64Array(size);
  for (let i = 0; i < size; i++) window[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size);
  const output = new Float64Array(length);
  const weights = new Float64Array(length);
  for (let frame = 0; frame < frames; frame++) {
    const re = spectrum.re[frame].slice();
    const im = spectrum.im[frame].slice();
    // Restore conjugate symmetry from the edited half.
    for (let k = 1; k < size / 2; k++) {
      re[size - k] = re[k];
      im[size - k] = -im[k];
    }
    fft(re, im, true);
    const center = frame * hop;
    for (let i = 0; i < size; i++) {
      const index = center - size / 2 + i;
      if (index < 0 || index >= length) continue;
      output[index] += re[i] * window[i];
      weights[index] += window[i] * window[i];
    }
  }
  const result = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    result[i] = weights[i] > 1e-6 ? output[i] / weights[i] : 0;
  }
  return result;
}

const magnitude = (spectrum: Spectrum, frame: number, bin: number) =>
  Math.hypot(spectrum.re[frame][bin], spectrum.im[frame][bin]);

function scaleBin(spectrum: Spectrum, frame: number, bin: number, gain: number) {
  spectrum.re[frame][bin] *= gain;
  spectrum.im[frame][bin] *= gain;
}

/**
 * Apply spectral edits to one channel of a region copy. `regionStart`
 * is the source time of samples[0]; edit times are absolute source
 * seconds, so edits outside the region simply don't land.
 */
export function applySpectralEdits(
  samples: Float32Array,
  sampleRate: number,
  regionStart: number,
  edits: readonly SpectralEdit[],
): Float32Array {
  if (!edits.length || samples.length < 64) return samples;
  const size = samples.length < 8192 ? 512 : 2048;
  const spectrum = stft(samples, size);
  const { hop, frames, bins } = spectrum;
  const frameTime = (frame: number) => regionStart + frame * hop / sampleRate;
  const binFreq = (bin: number) => bin * sampleRate / size;
  const binY = (bin: number) => freqToSpectralY(Math.max(spectralMinHz, binFreq(bin)), sampleRate);

  let peak = 0;
  for (let frame = 0; frame < frames; frame++) {
    for (let bin = 0; bin < bins; bin++) peak = Math.max(peak, magnitude(spectrum, frame, bin));
  }
  // Drawing into silence still sounds: a full-strength stroke is about
  // a 0.3-amplitude tone (bin magnitude ~ amplitude * size / 4).
  const drawLevel = Math.max(peak * 0.35, size * 0.045);

  for (const edit of edits) {
    if (edit.kind === "erase" || edit.kind === "draw") {
      for (const point of edit.points) {
        const centerFreq = spectralYToFreq(point.y, sampleRate);
        const lowBin = Math.max(0, Math.floor(centerFreq / 2 ** edit.radiusOctaves * size / sampleRate));
        const highBin = Math.min(bins - 1, Math.ceil(centerFreq * 2 ** edit.radiusOctaves * size / sampleRate));
        const firstFrame = Math.max(0, Math.floor((point.t - edit.radiusTime - regionStart) * sampleRate / hop));
        const lastFrame = Math.min(frames - 1, Math.ceil((point.t + edit.radiusTime - regionStart) * sampleRate / hop));
        for (let frame = firstFrame; frame <= lastFrame; frame++) {
          const timeFalloff = Math.cos(clamp((frameTime(frame) - point.t) / edit.radiusTime, -1, 1) * Math.PI / 2) ** 2;
          if (timeFalloff <= 0.001) continue;
          for (let bin = lowBin; bin <= highBin; bin++) {
            const octaves = Math.abs(Math.log2(Math.max(1, binFreq(bin)) / centerFreq));
            if (octaves >= edit.radiusOctaves) continue;
            const freqFalloff = Math.cos(octaves / edit.radiusOctaves * Math.PI / 2) ** 2;
            const strength = timeFalloff * freqFalloff;
            if (edit.kind === "erase") {
              scaleBin(spectrum, frame, bin, 1 - 0.98 * Math.sqrt(strength));
            } else {
              const current = magnitude(spectrum, frame, bin);
              const target = drawLevel * strength ** 2;
              if (target <= current) continue;
              if (current > 1e-9) {
                scaleBin(spectrum, frame, bin, target / current);
              } else {
                // Phase coherent with the bin frequency at the frame
                // center, so overlap-add builds a steady tone instead
                // of cancelling itself out.
                const phase = 2 * Math.PI * binFreq(bin) * frame * hop / sampleRate;
                spectrum.re[frame][bin] = target * Math.cos(phase);
                spectrum.im[frame][bin] = target * Math.sin(phase);
              }
            }
          }
        }
      }
    } else if (edit.kind === "freeze") {
      const sourceFrame = clamp(Math.round((edit.start - regionStart) * sampleRate / hop), 0, frames - 1);
      const firstFrame = clamp(Math.round((edit.start - regionStart) * sampleRate / hop), 0, frames - 1);
      const lastFrame = clamp(Math.round((edit.end - regionStart) * sampleRate / hop), 0, frames - 1);
      const lowFreq = spectralYToFreq(edit.y0, sampleRate);
      const highFreq = spectralYToFreq(edit.y1, sampleRate);
      const lowBin = Math.max(0, Math.floor(lowFreq * size / sampleRate));
      const highBin = Math.min(bins - 1, Math.ceil(highFreq * size / sampleRate));
      const sourceRe = spectrum.re[sourceFrame].slice();
      const sourceIm = spectrum.im[sourceFrame].slice();
      for (let frame = firstFrame; frame <= lastFrame; frame++) {
        const edge = Math.min(1, (frame - firstFrame + 1) / 3, (lastFrame - frame + 1) / 3);
        for (let bin = lowBin; bin <= highBin; bin++) {
          const freqEdge = clamp(Math.min(bin - lowBin, highBin - bin) / 4, 0, 1);
          const alpha = edge * (0.25 + 0.75 * freqEdge);
          // Advance phase at the bin's own rate so the held spectrum
          // sustains instead of pulsing once per hop.
          const advance = 2 * Math.PI * bin * hop / size * (frame - sourceFrame);
          const cos = Math.cos(advance);
          const sin = Math.sin(advance);
          const frozenRe = sourceRe[bin] * cos - sourceIm[bin] * sin;
          const frozenIm = sourceRe[bin] * sin + sourceIm[bin] * cos;
          spectrum.re[frame][bin] += (frozenRe - spectrum.re[frame][bin]) * alpha;
          spectrum.im[frame][bin] += (frozenIm - spectrum.im[frame][bin]) * alpha;
        }
      }
    } else if (edit.kind === "stretch") {
      applyStretch(spectrum, edit, regionStart, sampleRate);
    } else if (edit.kind === "morph") {
      applyMorph(spectrum, edit, regionStart, sampleRate);
    } else {
      applySplit(spectrum, edit, regionStart, sampleRate);
    }
  }
  void binY;
  return istft(spectrum, samples.length);
}

/**
 * Tonal/noisy (harmonic/percussive) split: sustained energy smears
 * along time, transient/broadband energy smears along frequency.
 * Wiener-style masks from time- vs frequency-smoothed magnitudes.
 */
function applySplit(
  spectrum: Spectrum,
  edit: Extract<SpectralEdit, { kind: "split" }>,
  regionStart: number,
  sampleRate: number,
) {
  const { hop, frames, bins } = spectrum;
  const mags = new Float64Array(frames * bins);
  for (let frame = 0; frame < frames; frame++) {
    for (let bin = 0; bin < bins; bin++) mags[frame * bins + bin] = magnitude(spectrum, frame, bin);
  }
  const timeWindow = 15;
  const freqWindow = 15;
  const tonal = new Float64Array(frames * bins);
  const noisy = new Float64Array(frames * bins);
  // Prefix sums along time (per bin) and frequency (per frame).
  for (let bin = 0; bin < bins; bin++) {
    let sum = 0;
    for (let frame = 0; frame < frames; frame++) {
      sum += mags[frame * bins + bin];
      if (frame - timeWindow >= 0) sum -= mags[(frame - timeWindow) * bins + bin];
      const count = Math.min(frame + 1, timeWindow);
      // Centered-ish: value lands half a window late; acceptable for a mask.
      tonal[Math.max(0, frame - Math.floor(timeWindow / 2)) * bins + bin] = sum / count;
    }
    for (let frame = Math.max(0, frames - Math.floor(timeWindow / 2)); frame < frames; frame++) {
      tonal[frame * bins + bin] = tonal[(frames - Math.floor(timeWindow / 2) - 1) * bins + bin] ?? mags[frame * bins + bin];
    }
  }
  for (let frame = 0; frame < frames; frame++) {
    let sum = 0;
    for (let bin = 0; bin < bins; bin++) {
      sum += mags[frame * bins + bin];
      if (bin - freqWindow >= 0) sum -= mags[frame * bins + bin - freqWindow];
      const count = Math.min(bin + 1, freqWindow);
      noisy[frame * bins + Math.max(0, bin - Math.floor(freqWindow / 2))] = sum / count;
    }
    for (let bin = Math.max(0, bins - Math.floor(freqWindow / 2)); bin < bins; bin++) {
      noisy[frame * bins + bin] = noisy[frame * bins + bins - Math.floor(freqWindow / 2) - 1] ?? mags[frame * bins + bin];
    }
  }
  const firstFrame = clamp(Math.round((edit.start - regionStart) * sampleRate / hop), 0, frames - 1);
  const lastFrame = clamp(Math.round((edit.end - regionStart) * sampleRate / hop), 0, frames - 1);
  for (let frame = firstFrame; frame <= lastFrame; frame++) {
    const edge = Math.min(1, (frame - firstFrame + 1) / 3, (lastFrame - frame + 1) / 3);
    const amount = edit.amount * edge;
    for (let bin = 0; bin < bins; bin++) {
      const t = tonal[frame * bins + bin];
      const n = noisy[frame * bins + bin];
      const tonalMask = t * t / (t * t + n * n + 1e-12);
      const mask = edit.mode === "tonal" ? tonalMask : 1 - tonalMask;
      // Sharpen toward the extremes so amount 1 really splits,
      // while ambiguous bins (mask ~0.5) pass at half either way.
      const gated = mask * mask / (mask * mask + (1 - mask) * (1 - mask) + 1e-12);
      scaleBin(spectrum, frame, bin, (1 - amount) + amount * gated);
    }
  }
}

/**
 * Spectrogram magnitudes for the editor view: cols x rows grid of
 * 0..1 levels (row 0 = bottom/low), log frequency, dB-scaled.
 */
export function spectrogramGrid(
  mono: Float32Array,
  sampleRate: number,
  cols = 240,
  rows = 96,
): Float32Array {
  const size = mono.length < 8192 ? 512 : 2048;
  const spectrum = stft(mono, size);
  const grid = new Float32Array(cols * rows);
  let peak = 0;
  const raw = new Float32Array(cols * rows);
  for (let col = 0; col < cols; col++) {
    const frame = Math.min(spectrum.frames - 1, Math.floor(col / cols * spectrum.frames));
    for (let row = 0; row < rows; row++) {
      const freq = spectralYToFreq((row + 0.5) / rows, sampleRate);
      const bin = clamp(Math.round(freq * size / sampleRate), 0, spectrum.bins - 1);
      const value = magnitude(spectrum, frame, bin);
      raw[col * rows + row] = value;
      if (value > peak) peak = value;
    }
  }
  const floor = peak * 10 ** (-70 / 20);
  for (let i = 0; i < raw.length; i++) {
    grid[i] = peak > 0
      ? clamp((20 * Math.log10(Math.max(raw[i], floor) / peak) + 70) / 70, 0, 1)
      : 0;
  }
  return grid;
}

  /** Harmonic stretch: scatter each frame's spectrum along frequency by
 * 2^(semitones/12) inside the region (duration unchanged), edge-faded.
 * Phase-vocoder propagation: destination phase advances by the source
 * bin's true-frequency advance times the stretch factor, so shifted
 * tones stay steady instead of beating against the bin grid. */
function applyStretch(
  spectrum: Spectrum,
  edit: Extract<SpectralEdit, { kind: "stretch" }>,
  regionStart: number,
  sampleRate: number,
) {
  const { hop, frames, bins, size } = spectrum;
  const factor = 2 ** (edit.semitones / 12);
  const firstFrame = clamp(Math.round((edit.start - regionStart) * sampleRate / hop), 0, frames - 1);
  const lastFrame = clamp(Math.round((edit.end - regionStart) * sampleRate / hop), 0, frames - 1);
  const prevSourcePhase = new Float64Array(bins);
  const destPhase = new Float64Array(bins);
  for (let frame = firstFrame; frame <= lastFrame; frame++) {
    const edge = Math.min(1, (frame - firstFrame + 1) / 3, (lastFrame - frame + 1) / 3);
    const sourceRe = spectrum.re[frame].slice();
    const sourceIm = spectrum.im[frame].slice();
    const stretchedRe = new Float64Array(bins);
    const stretchedIm = new Float64Array(bins);
    const stretchedMag = new Float64Array(bins);
    for (let bin = 0; bin < bins; bin++) {
      const dest = Math.round(bin * factor);
      if (dest >= bins) break;
      const mag = Math.hypot(sourceRe[bin], sourceIm[bin]);
      const sourcePhase = Math.atan2(sourceIm[bin], sourceRe[bin]);
      if (frame === firstFrame) {
        destPhase[dest] = sourcePhase * factor;
      } else {
        const expected = 2 * Math.PI * hop * bin / size;
        let deviation = sourcePhase - prevSourcePhase[dest] - expected;
        deviation -= 2 * Math.PI * Math.round(deviation / (2 * Math.PI));
        destPhase[dest] += factor * (expected + deviation);
      }
      prevSourcePhase[dest] = sourcePhase;
      if (mag > stretchedMag[dest]) {
        stretchedMag[dest] = mag;
        stretchedRe[dest] = mag * Math.cos(destPhase[dest]);
        stretchedIm[dest] = mag * Math.sin(destPhase[dest]);
      }
    }
    for (let bin = 0; bin < bins; bin++) {
      spectrum.re[frame][bin] += (stretchedRe[bin] - spectrum.re[frame][bin]) * edge;
      spectrum.im[frame][bin] += (stretchedIm[bin] - spectrum.im[frame][bin]) * edge;
    }
  }
}

/** Spectral morph: blend magnitudes toward the spectrum interpolated
 * between the region's first and last frames, keeping each bin's phase. */
function applyMorph(
  spectrum: Spectrum,
  edit: Extract<SpectralEdit, { kind: "morph" }>,
  regionStart: number,
  sampleRate: number,
) {
  const { hop, frames, bins } = spectrum;
  const firstFrame = clamp(Math.round((edit.start - regionStart) * sampleRate / hop), 0, frames - 1);
  const lastFrame = clamp(Math.round((edit.end - regionStart) * sampleRate / hop), 0, frames - 1);
  if (lastFrame <= firstFrame) return;
  const from = new Float64Array(bins);
  const to = new Float64Array(bins);
  for (let bin = 0; bin < bins; bin++) {
    from[bin] = magnitude(spectrum, firstFrame, bin);
    to[bin] = magnitude(spectrum, lastFrame, bin);
  }
  for (let frame = firstFrame; frame <= lastFrame; frame++) {
    const t = (frame - firstFrame) / (lastFrame - firstFrame);
    for (let bin = 0; bin < bins; bin++) {
      const target = from[bin] * (1 - t) + to[bin] * t;
      const current = magnitude(spectrum, frame, bin);
      const blended = current * (1 - edit.amount) + target * edit.amount;
      if (current > 1e-9) scaleBin(spectrum, frame, bin, blended / current);
      else if (blended > 0) {
        const phase = 2 * Math.PI * bin * hop / spectrum.size * frame;
        spectrum.re[frame][bin] = blended * Math.cos(phase);
        spectrum.im[frame][bin] = blended * Math.sin(phase);
      }
    }
  }
}
