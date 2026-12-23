// Scheduled-event generation for fast (offline) export: Sequencer
// steps + piano roll, Chain cells, and rack grooves become one-shot
// OfflineEvents; LFO/Automation modulators become sampled curves for
// the parameters the offline graph exposes. Anything this cannot
// represent faithfully is reported as a blocker so the caller falls
// back to realtime capture instead of rendering something different.
import type { SoundThingNode } from "../cardTypes";
import { grooveStepDelayMs, rackPadLength, sequencerRowLength, stepSeconds, timingStepDelayMs } from "./sequencer";
import { chainRange, patternBpm, seededChanceRoll } from "./patternCard";
import { padTriggerMode, rackSlice, type PadTriggerMode } from "./drumRack";
import { cardTempoRate } from "./loopTiming";
import { lfoSeed, lfoWave, parameterRegistry, type ParameterId } from "./modulation";
import type { OfflineAutomation, OfflineEvent } from "./offlineExport";

export type OfflinePlan = {
  events: OfflineEvent[];
  automation: OfflineAutomation[];
  blockers: string[];
  /** Cards that sound via events (for reachability/stem checks). */
  eventCardIds: Set<string>;
};

type BufferFor = (sourceId: string) => AudioBuffer | undefined;

function soundEvent(node: SoundThingNode, bufferFor: BufferFor, bpm: number,
  time: number, extra: Partial<OfflineEvent> = {}): OfflineEvent | undefined {
  const { data } = node;
  if (!data.sourceId) return undefined;
  const buffer = bufferFor(data.sourceId);
  if (!buffer) return undefined;
  return {
    cardId: node.id, buffer,
    start: data.sampleStart, end: data.sampleEnd,
    time, rate: cardTempoRate(data, bpm) * 2 ** ((data.samplePitch ?? 0) / 12),
    levelDb: data.volumeDb, pan: data.pan ?? 0,
    reverse: data.reversePlayback, ...extra,
  };
}

/** Runs of consecutive on-steps over the export timeline (the pattern
 * repeats, so a run can cross the cycle boundary). Gate/Loop pads are
 * held for a whole run; Trigger pads fire per step instead. */
function stepRuns(on: readonly boolean[], seconds: number, step: number):
  { atStep: number; steps: number }[] {
  const total = Math.max(0, Math.ceil(seconds / step));
  const runs: { atStep: number; steps: number }[] = [];
  for (let at = 0; at < total; at++) {
    if (!on[at % on.length] || (at > 0 && on[(at - 1) % on.length])) continue;
    let steps = 1;
    while (at + steps < total && on[(at + steps) % on.length]) steps++;
    runs.push({ atStep: at, steps });
  }
  return runs;
}

function padMode(node: SoundThingNode, padIndex: number): PadTriggerMode {
  const rack = node.data.rack!;
  return padTriggerMode(rack, rack.samples?.[padIndex] ?? rackSlice(rack, padIndex, node.data.duration));
}

export function planOfflineEvents(nodes: readonly SoundThingNode[], seconds: number,
  bpm: number, bufferFor: BufferFor, anyPlaying: boolean): OfflinePlan {
  const events: OfflineEvent[] = [];
  const blockers: string[] = [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const step = stepSeconds(bpm);

  for (const node of nodes) {
    const { data } = node;
    // --- Sequencer card ---
    if (data.sequencer && (anyPlaying ? data.sequencePlaying : true)) {
      const seq = data.sequencer;
      for (const row of seq.rows) {
        if (row.muted) continue;
        if (row.effect) { blockers.push("Sequencer effect rows"); continue; }
        const target = byId.get(row.cardId);
        if (!target) continue;
        if (target.data.effect || target.data.pattern || target.data.sequencer || target.data.device) {
          blockers.push("Sequencer rows into Synth/Chain/Device"); continue;
        }
        const root = target.data.instrument?.rootNote ?? 60;
        const rowLength = sequencerRowLength(seq, row);
        for (let cycleStart = 0; cycleStart < seconds; cycleStart += rowLength * step) {
          if (row.roll?.length) {
            for (const note of row.roll) {
              const time = cycleStart + note.step * step;
              if (time >= seconds) continue;
              const velocity = note.velocity ?? 1;
              if (target.data.rack) {
                // Rack roll columns are pads, stored as MIDI 36 + pad.
                pushRackPad(target, Math.max(0, note.midi - 36), time, velocity,
                  note.length * step, bufferFor, events, blockers, node.id);
                continue;
              }
              const event = soundEvent(target, bufferFor, bpm, time, {
                sourceId: node.id, duration: note.length * step,
                rate: cardTempoRate(target.data, bpm)
                  * 2 ** (((target.data.samplePitch ?? 0) + note.midi - root) / 12),
                levelDb: target.data.volumeDb + 20 * Math.log10(Math.max(0.05, velocity)),
              });
              if (event) events.push(event);
            }
            continue;
          }
          if (target.data.rack && row.pad !== undefined && !row.durations?.some(Boolean)
            && padMode(target, row.pad) !== "trigger") {
            // Gate/Loop pad: one held event per run of on-steps,
            // looping the slice in Loop mode, like the live sequencer.
            // Runs already span cycles, so plan them once.
            if (cycleStart > 0) continue;
            for (const run of stepRuns(row.steps, seconds, step)) {
              const index = run.atStep % rowLength;
              const delay = (grooveStepDelayMs(seq.groove, index, bpm)
                + timingStepDelayMs(seq.timing, index, row.offsets?.[index] ?? 0, bpm)) / 1000;
              const time = run.atStep * step + delay;
              if (time >= seconds) continue;
              pushRackPad(target, row.pad, time, row.velocities?.[index] ?? 1,
                run.steps * step, bufferFor, events, blockers, node.id);
            }
            continue;
          }
          row.steps.forEach((on, index) => {
            if (!on) return;
            const delay = (grooveStepDelayMs(seq.groove, index, bpm)
              + timingStepDelayMs(seq.timing, index, row.offsets?.[index] ?? 0, bpm)) / 1000;
            const time = cycleStart + index * step + delay;
            if (time >= seconds) return;
            const velocity = row.velocities?.[index] ?? 1;
            const duration = row.durations?.[index]
              ? row.durations[index]! * 60 / bpm : undefined;
            if (target.data.rack) {
              pushRackPad(target, row.pad ?? 0, time, velocity, duration, bufferFor, events, blockers, node.id);
            } else {
              const semis = row.note !== undefined ? row.note - root : 0;
              const event = soundEvent(target, bufferFor, bpm, time, {
                sourceId: node.id, duration,
                rate: cardTempoRate(target.data, bpm)
                  * 2 ** (((target.data.samplePitch ?? 0) + semis) / 12),
                levelDb: target.data.volumeDb + 20 * Math.log10(Math.max(0.05, velocity)),
              });
              if (event) events.push(event);
            }
          });
        }
      }
    }
    // --- Rack groove ---
    if (data.rack?.sequence && (anyPlaying ? data.sequencePlaying : true)
      && !nodes.some((other) => other.data.sequencer?.rows.some((row) => row.cardId === node.id))) {
      const seq = data.rack.sequence;
      const groovePads = [...new Set(seq.steps.flat())];
      for (const pad of groovePads) {
        // Each pad loops at its own length (polymeter), like live.
        const padLength = rackPadLength(seq, pad);
        const on = seq.steps.slice(0, padLength).map((pads) => pads.includes(pad));
        if (padMode(node, pad) !== "trigger") {
          for (const run of stepRuns(on, seconds, step)) {
            const index = run.atStep % seq.length;
            const delay = (grooveStepDelayMs(seq.groove, index, bpm)
              + timingStepDelayMs(seq.timing, index, 0, bpm)) / 1000;
            const time = run.atStep * step + delay;
            if (time >= seconds) continue;
            pushRackPad(node, pad, time, 1, run.steps * step,
              bufferFor, events, blockers);
          }
          continue;
        }
        for (let atStep = 0; atStep * step < seconds; atStep++) {
          if (!on[atStep % padLength]) continue;
          const index = atStep % seq.length;
          const delay = (grooveStepDelayMs(seq.groove, index, bpm)
            + timingStepDelayMs(seq.timing, index, 0, bpm)) / 1000;
          pushRackPad(node, pad, atStep * step + delay, 1, undefined,
            bufferFor, events, blockers);
        }
      }
    }
    // --- Chain card ---
    if (data.pattern && (anyPlaying ? data.playing : true)) {
      const chain = data.pattern;
      const chainBpm = patternBpm(chain, bpm) * ((chain.speed ?? 100) / 100);
      const beat = 60 / chainBpm;
      chain.columns.forEach((column, lane) => {
        if (column.stopped) return;
        const range = chainRange(chain, column);
        const cells = column.cells.slice(range.start, range.end + 1);
        const ordered = chain.reverse ? [...cells].reverse() : cells;
        const laneBeats = ordered.reduce((sum, cell) => sum + cell.beats, 0);
        if (!laneBeats) return;
        for (let cycle = 0, cycleStart = 0; cycleStart < seconds;
          cycle++, cycleStart += laneBeats * beat) {
          if (chain.loop === false && cycle > 0) break;
          let at = cycleStart;
          ordered.forEach((cell, cellIndex) => {
            const cellSeconds = cell.beats * beat;
            const repeats = Math.max(1, cell.repeats ?? 1);
            const chance = (cell.chance ?? 100) * ((chain.chance ?? 100) / 100);
            const everyOk = !cell.every || cycle % cell.every === 0;
            const chanceOk = chance >= 100 || (chain.seed !== undefined
              ? seededChanceRoll(chain.seed, lane, range.start + cellIndex, cycle) < chance
              : Math.random() * 100 < chance);
            if (cell.cardId && !cell.muted && everyOk && chanceOk) {
              const target = byId.get(cell.cardId);
              if (!target || target.data.pattern || target.data.sequencer || target.data.device
                || target.data.effect) {
                blockers.push("Chain steps into Chain/Sequencer/Device/Synth");
              } else {
                const gate = (cell.gate ?? chain.gate ?? 100) / 100;
                for (let repeat = 0; repeat < repeats; repeat++) {
                  const swing = (range.start + cellIndex) % 2 === 1
                    ? ((chain.swing ?? 0) / 100) * beat : 0;
                  const time = at + repeat * cellSeconds / repeats + swing;
                  if (time >= seconds) continue;
                  const span = target.data.sampleEnd - target.data.sampleStart;
                  const regionStart = target.data.sampleStart
                    + span * ((cell.regionStart ?? 0) / 100);
                  const regionEnd = target.data.sampleStart
                    + span * ((cell.regionEnd ?? 100) / 100);
                  const event = soundEvent(target, bufferFor, bpm, time, {
                    sourceId: node.id, start: regionStart, end: Math.max(regionStart + 0.01, regionEnd),
                    duration: cellSeconds / repeats * gate,
                    loop: true,
                    rate: cardTempoRate(target.data, bpm)
                      * 2 ** (((target.data.samplePitch ?? 0) + (cell.lockPitch ?? 0)) / 12),
                    levelDb: target.data.volumeDb + (cell.lockLevel ?? 0),
                    pan: Math.max(-1, Math.min(1,
                      (target.data.pan ?? 0) + (cell.lockPan ?? 0) / 100)),
                  });
                  if (event) events.push(event);
                }
              }
            }
            at += cellSeconds;
          });
        }
      });
    }
  }

  return { events, automation: planAutomation(nodes, seconds, bpm, blockers),
    blockers, eventCardIds: new Set(events.map((event) => event.cardId)) };
}

function pushRackPad(node: SoundThingNode, padIndex: number, time: number,
  velocity: number, duration: number | undefined, bufferFor: BufferFor,
  events: OfflineEvent[], blockers: string[], sourceId?: string) {
  const { data } = node;
  if (!data.rack || time < 0) return;
  const sample = data.rack.samples?.[padIndex];
  const slice = sample ?? rackSlice(data.rack, padIndex, data.duration);
  if (!slice || slice.muted) return;
  const buffer = bufferFor(sample?.sourceId ?? data.sourceId);
  if (!buffer) { blockers.push("rack pads without decoded audio"); return; }
  events.push({
    cardId: node.id, sourceId: sourceId ?? node.id, buffer, start: slice.start, end: slice.end, time, duration,
    loop: duration !== undefined && padMode(node, padIndex) === "loop",
    rate: 2 ** ((slice.tune ?? 0) / 12),
    levelDb: data.volumeDb + slice.volumeDb
      + 20 * Math.log10(Math.max(0.05, velocity)),
    pan: data.pan ?? 0,
  });
}

// Parameters the offline graph exposes, with value conversion from
// registry units to AudioParam units given the card's base value.
const supportedParams = new Set<ParameterId>([
  "level", "pan", "width", "cutoff", "resonance", "mix", "feedback",
  "busLevel", "busPan", "busWidth", "outputGain",
]);

function baseValue(node: SoundThingNode, parameter: ParameterId): number {
  const { data } = node;
  const effect = data.effect as unknown as Record<string, number> | undefined;
  switch (parameter) {
    case "level": return data.volumeDb;
    case "pan": return data.pan ?? 0;
    case "width": return data.width ?? 100;
    case "cutoff": return effect?.cutoff ?? 1000;
    case "resonance": return effect?.resonance ?? 1;
    case "mix": return effect?.mix ?? 50;
    case "feedback": return effect?.feedback ?? 0;
    case "busLevel": return effect?.levelDb ?? 0;
    case "busPan": return effect?.pan ?? 0;
    case "busWidth": return effect?.width ?? 100;
    case "outputGain": return effect?.outputGainDb ?? 0;
    default: return 0;
  }
}

function toParamUnits(parameter: ParameterId, value: number): number {
  switch (parameter) {
    case "level": case "busLevel": case "outputGain": return 10 ** (value / 20);
    case "mix": case "feedback": case "width": case "busWidth": return value / 100;
    case "busPan": return value / 100;
    default: return value;
  }
}

function planAutomation(nodes: readonly SoundThingNode[], seconds: number,
  bpm: number, blockers: string[]): OfflineAutomation[] {
  const automation: OfflineAutomation[] = [];
  const interval = 0.05;
  const count = Math.max(2, Math.ceil(seconds / interval) + 1);
  for (const node of nodes) {
    const { data } = node;
    if (!data.modulator || data.modulator.bypass || !data.modulationTargets?.length) continue;
    if (data.modulator.type === "envelope") { blockers.push("envelope-follower modulation"); continue; }
    for (const target of data.modulationTargets) {
      if (!supportedParams.has(target.parameter)) {
        blockers.push(`modulation of ${parameterRegistry[target.parameter].label}`);
        continue;
      }
      const targetNode = nodes.find((entry) => entry.id === target.targetId);
      if (!targetNode) continue;
      const spec = parameterRegistry[target.parameter];
      const base = baseValue(targetNode, target.parameter);
      const basePosition = spec.scale === "log" && spec.min > 0
        ? Math.log(Math.max(spec.min, base) / spec.min) / Math.log(spec.max / spec.min)
        : (base - spec.min) / (spec.max - spec.min);
      const amount = (target.strength ?? 100) / 100;
      const values: number[] = [];
      let smoothed = 0;
      for (let i = 0; i < count; i++) {
        const time = i * interval;
        let position: number;
        if (data.modulator.type === "lfo") {
          const cycles = data.modulator.rateMode === "sync"
            ? time * bpm / 60 / data.modulator.beats : time * data.modulator.hz;
          let wave = lfoWave(data.modulator.shape, cycles, lfoSeed(node.id));
          const smooth = (data.modulator.smooth ?? 0) / 100;
          if (smooth > 0) {
            smoothed += (wave - smoothed) * Math.min(1, interval / (0.02 + smooth * 0.45));
            wave = smoothed;
          }
          position = basePosition + wave * data.modulator.depth / 200 * amount
            * (target.inverted ? -1 : 1);
        } else {
          const cycle = data.modulator.bars * 4 * 60 / bpm;
          const at = (time % cycle) / cycle * data.modulator.steps.length;
          const slot = Math.floor(at) % data.modulator.steps.length;
          const next = data.modulator.steps[(slot + 1) % data.modulator.steps.length];
          const current = data.modulator.steps[slot];
          const value = (data.modulator.curve === "step" ? current
            : current + (next - current) * (at - Math.floor(at))) / 100;
          const goal = target.inverted ? 1 - value : value;
          position = basePosition + (goal - basePosition) * amount;
        }
        const clamped = Math.max(0, Math.min(1, position));
        const moved = spec.scale === "log"
          ? spec.min * (spec.max / spec.min) ** clamped
          : spec.min + (spec.max - spec.min) * clamped;
        values.push(toParamUnits(target.parameter, moved));
      }
      automation.push({ cardId: target.targetId, parameter: target.parameter, values, interval });
    }
  }
  return automation;
}
