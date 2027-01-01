// Scheduled-event generation for fast (offline) export: Sequencer
// steps + piano roll, Chain cells, and rack grooves become one-shot
// OfflineEvents; LFO/Automation modulators become sampled curves for
// the parameters the offline graph exposes. Anything this cannot
// represent faithfully is reported as a blocker so the caller falls
// back to realtime capture instead of rendering something different.
import type { SoundThingNode } from "../cardTypes";
import { rackPadHasRoll, rackPadLength, rackRollNotePad, rackRollNotePitch, sequencerRowAudible, sequencerRowLength, sequencerRowStepSounds, stepSeconds, timingStepDelayMs } from "./sequencer";
import { chainRange, chainStepBeats, chainStepPassBeats, patternBpm, patternEverySounds, seededChanceRoll } from "./patternCard";
import { padTriggerMode, rackSlice, rackTempoRate, type PadTriggerMode } from "./drumRack";
import { cardTempoRate } from "./loopTiming";
import { lfoSeed, lfoWave, parameterRegistry, type ParameterId } from "./modulation";
import { matchingMultisampleZones } from "./multisample";
import { arpSequence, defaultPlayerNote } from "./noteFx";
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

/** One played note as offline events: matching multisample zones
 * layer (each pitched from its own root), otherwise the base sample
 * pitched from the card root — the same rule as live keys/MIDI. */
function noteEvents(node: SoundThingNode, bufferFor: BufferFor, bpm: number,
  time: number, note: number, velocity: number,
  extra: Partial<OfflineEvent> = {}): OfflineEvent[] {
  const { data } = node;
  const root = data.instrument?.rootNote ?? 60;
  const zones = matchingMultisampleZones(data.multisample, note, velocity);
  if (zones.length) {
    return zones.flatMap((zone) => {
      const buffer = bufferFor(zone.sourceId);
      if (!buffer) return [];
      return [{
        cardId: node.id, buffer, start: zone.start, end: zone.end, time,
        rate: cardTempoRate(data, bpm)
          * 2 ** (((data.samplePitch ?? 0) + note - zone.rootNote) / 12),
        levelDb: data.volumeDb + zone.volumeDb
          + 20 * Math.log10(Math.max(0.05, velocity)),
        pan: data.pan ?? 0, reverse: data.reversePlayback, ...extra,
      }];
    });
  }
  const event = soundEvent(node, bufferFor, bpm, time, {
    ...extra,
    rate: cardTempoRate(data, bpm)
      * 2 ** (((data.samplePitch ?? 0) + note - root) / 12),
    levelDb: data.volumeDb + 20 * Math.log10(Math.max(0.05, velocity)),
  });
  return event ? [event] : [];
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

/** Live Sequencer delay: a captured offset replaces the groove
 * offset, Tightness scales the kept part, swing delays odd absolute
 * 16ths. (Export used to add groove + timing at full strength.) */
function sequencerDelay(seq: { groove?: { offsets: number[]; amount: number };
  timing?: { tightness: number; swing: number } },
  absoluteStep: number, rowOffset: number | null | undefined, bpm: number): number {
  const grooveOffset = seq.groove
    ? (seq.groove.offsets[absoluteStep % seq.groove.offsets.length] ?? 0) * seq.groove.amount : 0;
  return timingStepDelayMs(seq.timing, absoluteStep, rowOffset ?? grooveOffset, bpm) / 1000;
}

function padMode(node: SoundThingNode, padIndex: number): PadTriggerMode {
  const rack = node.data.rack!;
  return padTriggerMode(rack, rack.samples?.[padIndex] ?? rackSlice(rack, padIndex, node.data.duration));
}

export function planOfflineEvents(nodes: readonly SoundThingNode[], seconds: number,
  bpm: number, bufferFor: BufferFor, anyPlaying: boolean,
  notePlayerIds: ReadonlySet<string> = new Set()): OfflinePlan {
  const events: OfflineEvent[] = [];
  const blockers: string[] = [];
  const byId = new Map(nodes.map((node) => [node.id, node]));

  for (const node of nodes) {
    const { data } = node;
    // --- Sequencer card ---
    if ((data.sequencer || data.ownSequence) && (anyPlaying ? data.sequencePlaying : true)) {
      const seq = (data.sequencer ?? data.ownSequence)!;
      const seqBpm = bpm * (seq.clockRate ?? 1);
      const step = stepSeconds(seqBpm);
      for (const row of seq.rows) {
        if (!sequencerRowAudible(seq, row)) continue;
        if (row.chance !== undefined && row.seed === undefined) {
          // Unseeded Chance rolls live; only a seed renders repeatably.
          blockers.push("Sequencer unseeded Chance rows"); continue;
        }
        if (row.effect) { blockers.push("Sequencer effect rows"); continue; }
        const target = byId.get(row.cardId);
        if (!target) continue;
        const synthTarget = target.data.effect?.type === "synth" ? target.data.effect : undefined;
        if ((target.data.effect && !synthTarget) || target.data.pattern || target.data.sequencer || target.data.device) {
          blockers.push("Sequencer rows into Resonator/Device/Chain"); continue;
        }
        if (target.data.rack && row.pad === undefined && !row.roll?.length) {
          // A groove row restarts the rack's own groove live; that
          // isn't a pad hit, so fall back instead of exporting pad 1.
          blockers.push("Sequencer rack-groove rows"); continue;
        }
        if ((target.data.noteOutputIds ?? []).some((id) =>
          !target.data.bypassedWires?.includes(`note:${id}`))) {
          blockers.push("Sequencer rows with note-wire layers"); continue;
        }
        const root = synthTarget?.rootNote ?? target.data.instrument?.rootNote ?? 60;
        const rowLength = sequencerRowLength(seq, row);
        for (let cycleStart = 0; cycleStart < seconds; cycleStart += rowLength * step) {
          if (row.roll?.length) {
            for (const note of row.roll) {
              const absolute = Math.round(cycleStart / step) + note.step;
              if (!sequencerRowStepSounds(row, absolute, rowLength)) continue;
              const time = cycleStart + note.step * step
                + sequencerDelay(seq, absolute, row.offsets?.[note.step], seqBpm);
              if (time >= seconds) continue;
              const velocity = note.velocity ?? 1;
              if (synthTarget) {
                events.push({ cardId: target.id, sourceId: node.id, start: 0, end: 0, time,
                  duration: note.length * step, rate: 1, levelDb: 0, pan: 0,
                  synthNote: note.midi, velocity });
                continue;
              }
              if (target.data.rack) {
                // Pad rows: pitch columns for that pad (C4 = as-is).
                // Whole-rack rows: pad columns, stored MIDI 36 + pad.
                const pad = note.pad ?? row.pad ?? Math.max(0, note.midi - 36);
                const pitch = note.pad !== undefined || row.pad !== undefined
                  ? (note.pad === undefined && note.midi === 36 + pad ? 60 : note.midi) : 60;
                pushRackPad(target, pad, time, velocity,
                  note.length * step, bufferFor, events, blockers, node.id, pitch);
                continue;
              }
              events.push(...noteEvents(target, bufferFor, bpm, time, note.midi, velocity, {
                sourceId: node.id, duration: note.length * step,
              }));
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
              if (!sequencerRowStepSounds(row, run.atStep, rowLength)) continue;
              const index = run.atStep % rowLength;
              const delay = sequencerDelay(seq, run.atStep, row.offsets?.[index], seqBpm);
              const time = run.atStep * step + delay;
              if (time >= seconds) continue;
              const gate = row.gates?.[index];
              pushRackPad(target, row.pad, time, row.velocities?.[index] ?? 1,
                gate ? Math.min(run.steps * step, step * gate / 100) : run.steps * step,
                bufferFor, events, blockers, node.id);
            }
            continue;
          }
          row.steps.forEach((on, index) => {
            if (!on) return;
            const absolute = Math.round(cycleStart / step) + index;
            if (!sequencerRowStepSounds(row, absolute, rowLength)) return;
            const delay = sequencerDelay(seq, absolute, row.offsets?.[index], seqBpm);
            const time = cycleStart + index * step + delay;
            if (time >= seconds) return;
            const velocity = row.velocities?.[index] ?? 1;
            // Live releases a sound row at the next tick; a captured
            // duration keeps its own length. Rack pads ring by mode.
            const gate = row.gates?.[index];
            const baseDuration = row.durations?.[index]
              ? row.durations[index]! * 60 / seqBpm
              : target.data.rack ? undefined : step;
            const duration = gate
              ? Math.min(baseDuration ?? Number.POSITIVE_INFINITY, step * gate / 100)
              : baseDuration;
            if (synthTarget) {
              events.push({ cardId: target.id, sourceId: node.id, start: 0, end: 0, time,
                duration: duration ?? step, rate: 1, levelDb: 0, pan: 0,
                synthNote: row.note ?? root, velocity });
            } else if (target.data.rack) {
              pushRackPad(target, row.pad!, time, velocity, duration, bufferFor, events, blockers, node.id);
            } else {
              events.push(...noteEvents(target, bufferFor, bpm, time,
                row.note ?? root, velocity, { sourceId: node.id, duration }));
            }
          });
        }
      }
    }
    // --- Rack groove ---
    if (data.rack?.sequence && (anyPlaying ? data.sequencePlaying : true)
      && !nodes.some((other) => other.data.sequencer
        && (anyPlaying ? other.data.sequencePlaying : true)
        && other.data.sequencer.rows.some((row) =>
          row.cardId === node.id && sequencerRowAudible(other.data.sequencer!, row) && row.pad === undefined && !row.roll?.length))) {
      const seq = data.rack.sequence;
      const seqBpm = bpm * (seq.clockRate ?? 1);
      const step = stepSeconds(seqBpm);
      if (seq.roll?.length) {
        // Each roll pad's notes loop at that pad's own cycle
        // length; pads without a roll render their steps below.
        for (const note of seq.roll) {
          const pad = rackRollNotePad(note);
          const padLength = rackPadLength(seq, pad);
          for (let atStep = note.step; atStep * step < seconds; atStep += padLength) {
            const time = atStep * step + sequencerDelay(seq, atStep, undefined, seqBpm);
            if (time >= seconds) continue;
            pushRackPad(node, pad, time, note.velocity ?? 1,
              note.length * step, bufferFor, events, blockers, undefined,
              rackRollNotePitch(note));
          }
        }
      }
      const groovePads = [...new Set(seq.steps.flat())]
        .filter((pad) => !rackPadHasRoll(seq, pad));
      for (const pad of groovePads) {
        // Each pad loops at its own length (polymeter), like live.
        const padLength = rackPadLength(seq, pad);
        const on = seq.steps.slice(0, padLength).map((pads) => pads.includes(pad));
        if (padMode(node, pad) !== "trigger") {
          for (const run of stepRuns(on, seconds, step)) {
            const delay = sequencerDelay(seq, run.atStep, undefined, seqBpm);
            const time = run.atStep * step + delay;
            if (time >= seconds) continue;
            pushRackPad(node, pad, time, 1, run.steps * step,
              bufferFor, events, blockers);
          }
          continue;
        }
        for (let atStep = 0; atStep * step < seconds; atStep++) {
          if (!on[atStep % padLength]) continue;
          const delay = sequencerDelay(seq, atStep, undefined, seqBpm);
          pushRackPad(node, pad, atStep * step + delay, 1, undefined,
            bufferFor, events, blockers);
        }
      }
    }
    // --- Chain card ---
    if (data.pattern && (anyPlaying ? data.playing : true)) {
      const chain = data.pattern;
      if (chain.cue) blockers.push("Chain wait-for-cue");
      const chainBpm = patternBpm(chain, bpm) * ((chain.speed ?? 100) / 100);
      const beat = 60 / chainBpm;
      chain.columns.forEach((column, lane) => {
        if (column.stopped) return;
        const range = chainRange(chain, column);
        // Keep original cell indices: seeded Chance rolls per cell,
        // and Reverse must not renumber them.
        let ordered = column.cells
          .map((cell, cellIndex) => ({ cell, cellIndex }))
          .filter(({ cellIndex }) => chain.mode === "launch"
            ? cellIndex === (chain.launchRow ?? 0)
            : cellIndex >= range.start && cellIndex <= range.end);
        if (Boolean(chain.reverse) !== Boolean(column.reverse)) ordered = [...ordered].reverse();
        // Playhead: export starts where Play starts, then wraps.
        if (chain.playheadStep !== undefined) {
          const at = ordered.findIndex(({ cellIndex }) => cellIndex === chain.playheadStep);
          if (at > 0) ordered = [...ordered.slice(at), ...ordered.slice(0, at)];
        }
        // Lane period mirrors live expandPatternColumn: Total for a
        // full lane (cells past it clip, short lanes leave a silent
        // tail), the selected steps' sum for a Clip/Start-End range.
        const sliced = range.start > 0 || range.end < column.cells.length - 1;
        const autoTotal = column.lengthBeats
          === column.cells.reduce((sum, cell) => sum + cell.beats, 0);
        const laneBeats = (chain.mode === "launch" || sliced || autoTotal
          ? ordered.reduce((sum, { cell }) => sum + chainStepBeats(cell), 0)
          : column.lengthBeats) * (column.divider ?? 1);
        if (!laneBeats) return;
        for (let cycle = 0, cycleStart = 0; cycleStart < seconds;
          cycle++, cycleStart += laneBeats * beat) {
          // Divider stretches every segment; elapsed beats below are
          // in divided time so Total/clip still bound the lane.
          if (chain.loop === false && cycle > 0) break;
          let at = cycleStart;
          let elapsedBeats = 0;
          ordered.forEach(({ cell, cellIndex }, segmentIndex) => {
            if (elapsedBeats >= laneBeats) return;
            const cellBeats = Math.min(chainStepBeats(cell) * (column.divider ?? 1), laneBeats - elapsedBeats);
            const cellSeconds = cellBeats * beat;
            const offsetSeconds = (cell.offsetBeats ?? 0) * (column.divider ?? 1) * beat;
            const passSeconds = chainStepPassBeats(cell) * (column.divider ?? 1) * beat;
            const repeats = Math.max(1, cell.repeats ?? 1);
            const chance = (cell.chance ?? 100) * ((column.chance ?? 100) / 100)
              * ((chain.chance ?? 100) / 100);
            const everyOk = patternEverySounds(cell.every, cell.everyOffset, cycle + 1);
            // Live cycles count from 1.
            const chanceOk = chance >= 100 || (chain.seed !== undefined
              ? seededChanceRoll(chain.seed, lane, cellIndex, cycle + 1) < chance
              : Math.random() * 100 < chance);
            if (cell.cardId && !cell.muted && everyOk && chanceOk) {
              const target = byId.get(cell.cardId);
              const chainSynth = target?.data.effect?.type === "synth" ? target.data.effect : undefined;
              if (!target || target.data.pattern || target.data.sequencer || target.data.device
                || (target.data.ownSequence?.rows.length && cell.playMode !== "sample"
                  && cell.regionStart === undefined && cell.note === undefined && cell.pad === undefined)
                || (target.data.effect && !chainSynth) || (target.data.rack && cell.pad === undefined)) {
                blockers.push("Chain steps into Chain/Sequencer/Device/rack");
              } else if (chainSynth) {
                const gate = (cell.gate ?? column.gate ?? chain.gate ?? 100) / 100;
                for (let repeat = 0; repeat < repeats; repeat++) {
                  const time = at + offsetSeconds + repeat * passSeconds;
                  if (time >= seconds) continue;
                  events.push({ cardId: target.id, sourceId: node.id, start: 0, end: 0, time,
                    duration: passSeconds * gate, rate: 1, levelDb: 0, pan: 0,
                    synthNote: (cell.note ?? chainSynth.rootNote) + (cell.lockPitch ?? 0),
                    velocity: (cell.velocity ?? 100) / 100 });
                }
              } else {
                const gate = (cell.gate ?? column.gate ?? chain.gate ?? 100) / 100;
                for (let repeat = 0; repeat < repeats; repeat++) {
                  const time = at + offsetSeconds + repeat * passSeconds;
                  if (time >= seconds) continue;
                  if (target.data.rack && cell.pad !== undefined) {
                    pushRackPad(target, cell.pad, time, (cell.velocity ?? 100) / 100,
                      passSeconds * gate, bufferFor, events, blockers, node.id);
                    continue;
                  }
                  const span = target.data.sampleEnd - target.data.sampleStart;
                  const regionStart = target.data.sampleStart
                    + span * ((cell.regionStart ?? 0) / 100);
                  const regionEnd = target.data.sampleStart
                    + span * ((cell.regionEnd ?? 100) / 100);
                  const duration = passSeconds * gate;
                  // Adjacent same-card steps flow seamlessly live:
                  // extend the previous event instead of restarting.
                  const previous = events[events.length - 1];
                  if (repeats === 1 && gate >= 1 && cell.note === undefined
                    && cell.velocity === undefined && previous
                    && previous.cardId === target.id && previous.sourceId === node.id
                    && previous.start === regionStart
                    && Math.abs(previous.time + (previous.duration ?? 0) - time) < 0.001) {
                    previous.duration = (previous.duration ?? 0) + duration;
                    continue;
                  }
                  const event = soundEvent(target, bufferFor, bpm, time, {
                    sourceId: node.id, start: regionStart, end: Math.max(regionStart + 0.01, regionEnd),
                    duration,
                    // One-shots don't loop inside a step live.
                    loop: Boolean(target.data.loop),
                    rate: cardTempoRate(target.data, bpm)
                      * 2 ** (((target.data.samplePitch ?? 0) + (cell.lockPitch ?? 0)
                        + (cell.note !== undefined
                          ? cell.note - (target.data.instrument?.rootNote ?? 60) : 0)) / 12),
                    levelDb: target.data.volumeDb + (cell.lockLevel ?? 0)
                      + 20 * Math.log10(Math.max(0.05, (cell.velocity ?? 100) / 100)),
                    pan: Math.max(-1, Math.min(1,
                      (target.data.pan ?? 0) + (cell.lockPan ?? 0) / 100)),
                  });
                  if (event) events.push(event);
                }
              }
            }
            elapsedBeats += chainStepBeats(cell) * (column.divider ?? 1);
            // Live swing stretches/shortens each segment by swing% of
            // that segment, alternating by segment index.
            const swing = (chain.swing ?? 0) / 100;
            at += cellSeconds * (1 + (segmentIndex % 2 === 0 ? swing : -swing));
          });
        }
      });
    }
  }

  // --- Note Player cards currently playing (Arp/Strum) ---
  for (const node of nodes) {
    const settings = node.data.effect?.type === "noteFx" ? node.data.effect : undefined;
    if (!settings || settings.bypass || !notePlayerIds.has(node.id)) continue;
    if (settings.mode === "respond") {
      blockers.push("call-and-response (plays what you play live)");
      continue;
    }
    const rootNote = settings.note ?? defaultPlayerNote;
    const targets = (node.data.noteOutputIds ?? [])
      .filter((id) => !node.data.bypassedWires?.includes(`note:${id}`))
      .map((id) => byId.get(id)).filter((entry) => entry !== undefined);
    const fireNote = (target: SoundThingNode, note: number, time: number, duration: number) => {
      if (target.data.effect?.type === "synth") {
        events.push({ cardId: target.id, sourceId: node.id, start: 0, end: 0, time,
          duration, rate: 1, levelDb: 0, pan: 0, synthNote: note, velocity: 0.9 });
      } else if (target.data.rack) {
        pushRackPad(target, Math.max(0, note - 36), time, 0.9, duration,
          bufferFor, events, blockers, node.id);
      } else if (target.data.sourceId && target.data.instrument) {
        events.push(...noteEvents(target, bufferFor, bpm, time, note, 0.9,
          { sourceId: node.id, duration }));
      }
    };
    if (settings.mode === "strum") {
      const tones = arpSequence(rootNote, settings.chord, settings.octaves, "up");
      tones.forEach((tone, index) => {
        for (const target of targets) {
          fireNote(target, tone, index * (settings.strumMs ?? 45) / 1000, seconds);
        }
      });
    } else {
      const sequence = arpSequence(rootNote, settings.chord, settings.octaves,
        settings.pattern === "random" ? "up" : settings.pattern);
      if (settings.pattern === "random") blockers.push("random arp pattern");
      const interval = settings.beats * 60 / Math.max(20, bpm);
      for (let at = 0, index = 0; at < seconds; at += interval, index++) {
        for (const target of targets) {
          fireNote(target, sequence[index % sequence.length], at,
            interval * settings.gate / 100);
        }
      }
    }
  }

  return { events, automation: planAutomation(nodes, seconds, bpm, blockers),
    blockers, eventCardIds: new Set(events.map((event) => event.cardId)) };
}

function pushRackPad(node: SoundThingNode, padIndex: number, time: number,
  velocity: number, duration: number | undefined, bufferFor: BufferFor,
  events: OfflineEvent[], blockers: string[], sourceId?: string, pitch = 60) {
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
    rate: 2 ** (((slice.tune ?? 0) + pitch - 60) / 12) * rackTempoRate(data.rack),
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
