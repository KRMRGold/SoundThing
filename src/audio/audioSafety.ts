export type MasterSafetyStats = {
  /** Pre-safety (post master limiter compressor) levels, for runaway detection. */
  inputPeak: number;
  inputRms: number;
  inputTruePeak: number;
  /** Audible output levels after true-peak limiting and emergency mute. */
  peak: number;
  rms: number;
  truePeak: number;
  /** Momentary K-weighted loudness, LUFS-M (400 ms window). */
  lufs: number;
  /** True-peak limiter gain reduction in dB (<= 0). */
  reductionDb: number;
  nonFinite: number;
};

export const silentSafetyStats: MasterSafetyStats = {
  inputPeak: 0, inputRms: 0, inputTruePeak: 0,
  peak: 0, rms: 0, truePeak: 0, lufs: -Infinity,
  reductionDb: 0, nonFinite: 0,
};

export type SafetyTrip = "feedback" | "invalid";

/**
 * Runaway detector fed one stats report per ~50 ms. Intentional feedback
 * stays legal; only output pinned near full scale (the signature of a
 * loop that has run away and is being held down by the limiter) or
 * non-finite samples trip it. A loud transient or a hot-but-musical
 * passage below the RMS threshold never accumulates enough reports.
 */
export class RunawayDetector {
  private hotReports = 0;
  private quietReports = 0;

  /** Returns a trip reason once, when the runaway condition is met. */
  observe(stats: Pick<MasterSafetyStats, "inputRms" | "inputTruePeak" | "nonFinite">): SafetyTrip | undefined {
    if (stats.nonFinite > 0) return "invalid";
    const rmsDb = stats.inputRms > 0 ? 20 * Math.log10(stats.inputRms) : -Infinity;
    const truePeakDb = stats.inputTruePeak > 0 ? 20 * Math.log10(stats.inputTruePeak) : -Infinity;
    // Pinned: RMS within 3 dB of full scale with peaks at the ceiling.
    // A sine at 0 dBFS has RMS -3 dB; anything hotter is squared-off.
    const pinned = rmsDb > -3.2 && truePeakDb > -0.6;
    const extreme = rmsDb > -1.2;
    if (pinned || extreme) {
      this.hotReports += 1;
      this.quietReports = 0;
    } else {
      this.hotReports = 0;
      this.quietReports += 1;
    }
    if (this.hotReports >= 16) { // ~800 ms pinned
      this.hotReports = 0;
      return "feedback";
    }
    return undefined;
  }

  /** True once the input has been calm for ~500 ms (safe to unmute). */
  get calm() {
    return this.quietReports >= 10;
  }

  reset() {
    this.hotReports = 0;
    this.quietReports = 0;
  }
}

export function dbText(value: number, unit: string) {
  if (!Number.isFinite(value) || value <= -70) return `-∞ ${unit}`;
  return `${value > 0 ? "+" : ""}${value.toFixed(1)} ${unit}`;
}

export function levelDb(level: number) {
  return level > 0 ? 20 * Math.log10(level) : -Infinity;
}
