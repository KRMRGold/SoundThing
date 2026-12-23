import type { TempoClock } from "./tempo";
import { masterSafetyInput } from "./masterLimiter";

type Click = { time: number; cancel: () => void };

// Monitor-only clicks bypass the routed mix and mix recording, but
// feed the master safety stage so the ceiling and emergency mute
// cover them. Acoustic microphone bleed remains possible.
export class ClickMonitor {
  private timer?: number;
  private nextBeat?: number;
  private scheduled: Click[] = [];
  private count?: { start: number; end: number; clicks: Click[] };

  private readonly output: GainNode;
  constructor(readonly context: AudioContext, private readonly clock: () => TempoClock, volume = 100) {
    this.output = context.createGain();
    this.output.gain.value = volume / 100;
    this.output.connect(masterSafetyInput());
  }
  setVolume(volume: number) {
    this.output.gain.setTargetAtTime(Math.max(0, Math.min(100, volume)) / 100, this.context.currentTime, 0.01);
  }

  private click(time: number, accent: boolean): Click {
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.frequency.value = accent ? 1400 : 900;
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(accent ? 0.085 : 0.055, time + 0.002);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
    oscillator.connect(envelope).connect(this.output);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
    oscillator.start(time);
    oscillator.stop(time + 0.04);
    return { time, cancel: () => {
      try { oscillator.stop(this.context.currentTime); } catch { /* already stopped */ }
      oscillator.disconnect();
      envelope.disconnect();
    } };
  }

  private tick = () => {
    if (this.context.state !== "running") return;
    const now = this.context.currentTime;
    const clock = this.clock();
    clock.anchor(now + 0.02);
    // Clicks land on the meter unit (eighths in 7/8), accenting
    // each bar start.
    const stepBeats = 4 / clock.meter.unit;
    const first = Math.max(0, Math.ceil(clock.beatAt(now + 0.01) / stepBeats - 1e-9) * stepBeats);
    let next = Math.max(first, this.nextBeat ?? first);
    this.scheduled = this.scheduled.filter(click => click.time + 0.05 >= now);
    while (clock.timeAt(next) < now + 0.12) {
      const beat = next;
      next += stepBeats;
      const time = clock.timeAt(beat);
      if (this.count && time >= this.count.start - 0.001 && time < this.count.end - 0.001) continue;
      this.scheduled.push(this.click(time, Math.abs(beat % clock.beatsPerBar) < 1e-9));
    }
    this.nextBeat = next;
  };
  start() {
    if (this.timer !== undefined) return;
    this.tick();
    this.timer = window.setInterval(this.tick, 25);
  }
  stop() {
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
    this.nextBeat = undefined;
    for (const click of this.scheduled) click.cancel();
    this.scheduled = [];
  }
  reschedule() {
    if (this.timer === undefined) return;
    this.stop();
    this.start();
  }
  countIn(times: readonly number[], end: number) {
    if (!times.length) return () => {};
    this.cancelCountIn();
    const start = times[0];
    this.scheduled = this.scheduled.filter(click => {
      if (click.time < start - 0.001 || click.time >= end - 0.001) return true;
      click.cancel(); return false;
    });
    const count = { start, end, clicks: times.map((time, i) => this.click(Math.max(time, this.context.currentTime), i % this.clock().meter.beats === 0)) };
    this.count = count;
    return () => { if (this.count === count) this.cancelCountIn(); };
  }
  private cancelCountIn() {
    if (!this.count) return;
    for (const click of this.count.clicks) click.cancel();
    this.count = undefined;
  }
  dispose() { this.stop(); this.cancelCountIn(); this.output.disconnect(); }
}
