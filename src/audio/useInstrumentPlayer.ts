import { useCallback, useEffect, useRef, type RefObject } from "react";
import { createInstrumentVoiceBank, ensureAudioSource, getDecodedAudio, isAudioEngineRunning, resumeAudioEngine, stopDrumRack, triggerDrumPad, type DrumTarget } from "./engine";
import { midiNoteForPad, padForMidiNote, padKeys, padsPerPage, padUsesGate, rackPadCount, rackSlice, sameRackVoiceSettings } from "./drumRack";
import { instrumentRanges, type InstrumentSettings } from "./instrumentSettings";
import type { MidiNote } from "./midiMessages";
import { instrumentKeys, pitchBendRange, updateNoteInput } from "./noteInputFeedback";
import type { SampleFades } from "./playback";
import { sameSectionAutomation, type SectionAutomation } from "./sectionAutomation";
import { sameSpectralEdits, type SpectralEdit } from "./spectralEdit";
import { samePlayheads, type ExtraPlayhead } from "./playheads";
import { modulationTargetKey } from "./modulation";
import { readModulationFeedback } from "./modulationEngine";
import type { NoteEchoSpec } from "./noteEcho";
import { playTransformedNote, type NoteFxSpec } from "./noteFx";
import { matchingMultisampleZones, type MultisampleZone } from "./multisample";

type RawBank = ReturnType<typeof createInstrumentVoiceBank>;
export type Bank = {
  noteOn: (note: number, velocity: number, selectionVelocity?: number) => { release: (at?: number) => void; startedAt: number };
  releaseAll: () => void;
  dispose: () => void;
  readonly isDisposed: boolean;
  readonly activeVoiceCount: number;
  setPitchBend: (semitones: number) => void;
  setTuning: (semitones: number) => void;
  setTempoRate: (rate: number) => void;
  updateVoice: RawBank["updateVoice"];
};
type Press = { note: number; gated: boolean; released: boolean; releases: (() => void)[] };

function heldNotes(held: Map<string, Press[]>) {
  return [...held.values()].flatMap((entries) => entries.map((entry) => entry.note));
}

export type EchoTarget = { echo?: NoteEchoSpec; fx?: NoteFxSpec[] };
export type InstrumentTarget = SampleFades & EchoTarget & {
  id: string;
  sourceId: string;
  sampleStart: number;
  sampleEnd: number;
  volumeDb: number;
  instrument: InstrumentSettings;
  // Effective card BPM ratio (manual rate, or master/original under SYNC).
  tempoRate?: number;
  sectionAutomation?: SectionAutomation;
  reversePlayback?: boolean;
  spectralEdits?: SpectralEdit[];
  // Extra heads sound with every note (piano/keys/MIDI/note wires).
  playheads?: ExtraPlayhead[];
  // Multisample zones on the sample card; base sample is the fallback.
  multisample?: MultisampleZone[];
};

// Undefined slots (WASD, reserved for panning) map to "" — never a code.
const keys = instrumentKeys.map((key) => key ? `Key${key}` : "");
const drumKeys = padKeys.map((key) => !key ? "" : /[0-9]/.test(key) ? `Digit${key}` : `Key${key}`);
const instrumentVoiceFields = [...Object.keys(instrumentRanges), "hold", "gateLength"] as (keyof InstrumentSettings)[];

export function canRetuneInstrument(previous: InstrumentTarget | DrumTarget | null, next: InstrumentTarget | DrumTarget | null): next is InstrumentTarget {
  return Boolean(previous && next && "instrument" in previous && "instrument" in next
    && previous.id === next.id && previous.sourceId === next.sourceId && previous.volumeDb === next.volumeDb
    && previous.sampleStart === next.sampleStart && previous.sampleEnd === next.sampleEnd
    && previous.fadeIn === next.fadeIn && previous.fadeOut === next.fadeOut
    && previous.fadeInCurve === next.fadeInCurve && previous.fadeOutCurve === next.fadeOutCurve
    && sameSectionAutomation(previous.sectionAutomation, next.sectionAutomation)
    && previous.reversePlayback === next.reversePlayback
    && sameSpectralEdits(previous.spectralEdits, next.spectralEdits)
    && samePlayheads(previous.playheads, next.playheads)
    && JSON.stringify(previous.multisample ?? null) === JSON.stringify(next.multisample ?? null)
    && instrumentVoiceFields.every((key) => previous.instrument[key] === next.instrument[key]));
}

// Read live-modulated ADSR / Start / End (published by the modulation
// engine at UI rate) and apply them to the bank for the next note.
export function applyModulatedVoice(bank: Bank, target: InstrumentTarget) {
  const live = (parameter: "attack" | "decay" | "sustain" | "envRelease" | "sampleStart" | "sampleEnd" | "gateLength") =>
    readModulationFeedback(modulationTargetKey({ targetId: target.id, parameter }));
  const attack = live("attack"), decay = live("decay"), sustain = live("sustain");
  const release = live("envRelease"), start = live("sampleStart"), end = live("sampleEnd");
  const gateLength = live("gateLength");
  const playheads = target.playheads?.map((head, index) => {
    const h = index + 2;
    const get = (name: string) => readModulationFeedback(modulationTargetKey({ targetId: target.id, parameter: `head${h}${name}` as never }));
    const startPct = get("Start"), endPct = get("End"), phase = get("Phase"), speed = get("Speed"),
      pan = get("Pan"), pitch = get("Pitch"), speedEnd = get("SpeedEnd");
    if ([startPct, endPct, phase, speed, pan, pitch, speedEnd].every((value) => value === undefined)) return head;
    return { ...head,
      start: startPct === undefined ? head.start : Math.max(0, Math.min(0.99, startPct / 100)),
      end: endPct === undefined ? head.end : Math.max(0.01, Math.min(1, endPct / 100)),
      phase: phase === undefined ? head.phase : Math.max(0, Math.min(0.99, phase / 100)) || undefined,
      speed: speed === undefined ? head.speed : Math.max(0.25, Math.min(2, speed / 100)),
      pan: pan === undefined ? head.pan : Math.max(-100, Math.min(100, pan)),
      pitch: pitch === undefined ? head.pitch : Math.round(Math.max(-24, Math.min(24, pitch))) || undefined,
      speedEnd: speedEnd === undefined ? head.speedEnd : Math.max(0.25, Math.min(2, speedEnd / 100)) };
  });
  const headsChanged = playheads?.some((head, index) => head !== target.playheads?.[index]);
  if ([attack, decay, sustain, release, start, end, gateLength].every((value) => value === undefined) && !headsChanged) return;
  bank.updateVoice({
    attack: attack === undefined ? target.instrument.attack : attack / 1000,
    decay: decay === undefined ? target.instrument.decay : decay / 1000,
    sustain: sustain === undefined ? target.instrument.sustain : sustain / 100,
    release: release === undefined ? target.instrument.release : release / 1000,
    sampleStart: start ?? target.sampleStart,
    sampleEnd: end ?? target.sampleEnd,
    gateLength: gateLength ?? target.instrument.gateLength ?? 100,
    ...(headsChanged ? { playheads } : {}),
  });
}

export function openInstrumentBank(target: InstrumentTarget): Bank {
  const { id, sourceId, instrument, fadeIn, fadeOut, fadeInCurve, fadeOutCurve, sampleStart, sampleEnd, volumeDb, tempoRate, sectionAutomation, reversePlayback, spectralEdits, playheads } = target;
  const base = createInstrumentVoiceBank(id, sourceId, {
    ...instrument, loop: instrument.hold === "loop", fadeIn, fadeOut, fadeInCurve, fadeOutCurve, sampleStart, sampleEnd, volumeDb, tempoRate, sectionAutomation, reversePlayback, spectralEdits, playheads,
  });
  const zones = (target.multisample ?? []).flatMap((zone) => {
    if (!getDecodedAudio(zone.sourceId)) return [];
    try {
      return [{ zone, bank: createInstrumentVoiceBank(id, zone.sourceId, {
        ...instrument, rootNote: zone.rootNote, loop: instrument.hold === "loop",
        sampleStart: zone.start, sampleEnd: zone.end,
        volumeDb: volumeDb + zone.volumeDb, tempoRate,
      }) }];
    } catch { return []; }
  });
  if (!zones.length) return base;
  let disposed = false;
  const all = [base, ...zones.map((entry) => entry.bank)];
  return {
    noteOn(note, velocity, selectionVelocity = velocity) {
      const matching = matchingMultisampleZones(zones.map((entry) => entry.zone), note, selectionVelocity);
      const chosen = zones.filter((entry) => matching.includes(entry.zone));
      if (!chosen.length) return base.noteOn(note, velocity);
      const voices = chosen.map((entry) => entry.bank.noteOn(note, velocity));
      return {
        startedAt: voices[0].startedAt,
        release: (at?: number) => { for (const voice of voices) voice.release(at); },
      };
    },
    releaseAll: () => { for (const bank of all) bank.releaseAll(); },
    dispose: () => { if (disposed) return; disposed = true; for (const bank of all) bank.dispose(); },
    get isDisposed() { return disposed || base.isDisposed; },
    get activeVoiceCount() { return all.reduce((count, bank) => count + bank.activeVoiceCount, 0); },
    setPitchBend: (semitones) => { for (const bank of all) bank.setPitchBend(semitones); },
    setTuning: (semitones) => { for (const bank of all) bank.setTuning(semitones); },
    setTempoRate: (rate) => { for (const bank of all) bank.setTempoRate(rate); },
    updateVoice: (changes) => {
      base.updateVoice(changes);
      // Zone regions are their own; envelope/gate follow the card.
      const { sampleStart: _start, sampleEnd: _end, ...envelope } = changes;
      for (const { bank } of zones) bank.updateVoice(envelope);
    },
  };
}

type PlayTarget = (InstrumentTarget | DrumTarget) & EchoTarget;
export type { PlayTarget };

function sameTargetShape(previous: PlayTarget, next: PlayTarget) {
  if (JSON.stringify(previous.echo ?? null) !== JSON.stringify(next.echo ?? null)) return false;
  if (JSON.stringify(previous.fx ?? null) !== JSON.stringify(next.fx ?? null)) return false;
  if (previous.id !== next.id || previous.sourceId !== next.sourceId || previous.volumeDb !== next.volumeDb
    || previous.sampleEnd !== next.sampleEnd) return false;
  if ("rack" in previous || "rack" in next) {
    return "rack" in previous && "rack" in next && sameRackVoiceSettings(previous.rack, next.rack);
  }
  return canRetuneInstrument(previous, next);
}

export function useInstrumentPlayer(busy: RefObject<boolean>, onError: (message: string) => void,
  onPlayed?: (cardId: string, played: { note?: number; pad?: number; velocity?: number }) => void,
  onReleased?: (cardId: string, played: { note?: number; pad?: number }) => void) {
  // Primary receiver first, then every instrument/rack reachable through
  // note wires. Each keeps its own voice bank and audio routing.
  const targets = useRef<PlayTarget[]>([]);
  const padPage = useRef(0);
  const banks = useRef(new Map<string, Bank>());
  const held = useRef(new Map<string, Press[]>());
  const generation = useRef(0);
  const bend = useRef(0);

  const onMidiPitchBend = useCallback((position: number) => {
    if (!targets.current.some((entry) => "instrument" in entry)) return;
    bend.current = position * pitchBendRange;
    for (const bank of banks.current.values()) bank.setPitchBend(bend.current);
  }, []);

  const releaseAll = useCallback(() => {
    generation.current += 1;
    held.current.clear();
    bend.current = 0;
    for (const bank of banks.current.values()) { bank.setPitchBend(0); bank.releaseAll(); }
    for (const entry of targets.current) {
      updateNoteInput(entry.id);
      if ("rack" in entry) stopDrumRack(entry.id);
    }
  }, []);

  const setTargets = useCallback((next: PlayTarget[]) => {
    const previous = targets.current;
    if (previous.length === next.length
      && previous.every((entry, index) => sameTargetShape(entry, next[index]))) {
      targets.current = next;
      for (const entry of next) {
        if ("instrument" in entry) {
          banks.current.get(entry.id)?.setTuning(entry.instrument.tune ?? 0);
          banks.current.get(entry.id)?.setTempoRate(entry.tempoRate ?? 1);
        }
      }
      return;
    }
    releaseAll();
    for (const bank of banks.current.values()) bank.dispose();
    banks.current.clear();
    targets.current = next;
  }, [releaseAll]);
  const setTarget = useCallback((next: PlayTarget | null) => setTargets(next ? [next] : []), [setTargets]);

  const noteOff = useCallback((key: string) => {
    const presses = held.current.get(key);
    const press = presses?.shift();
    if (!press) return;
    if (presses?.length === 0) held.current.delete(key);
    press.released = true;
    for (const entry of targets.current) {
      const padIndex = padForMidiNote(press.note);
      onReleased?.(entry.id, "rack" in entry ? { pad: padIndex } : { note: press.note });
    }
    for (const release of press.releases) release();
    for (const entry of targets.current) updateNoteInput(entry.id, { held: heldNotes(held.current) });
  }, [onReleased]);

  const noteOn = useCallback((key: string, note: number, velocity: number, keyboard: boolean) => {
    const current = targets.current;
    const primary = current[0];
    if (!primary || busy.current || (keyboard && document.visibilityState === "hidden")) return;
    const padIndex = padForMidiNote(note);
    const playable = current.filter((entry) => !("rack" in entry)
      || (padIndex >= 0 && padIndex < rackPadCount(entry.rack)));
    if (!playable.length) return;
    // Retrospective event capture: what the player played, per card.
    for (const entry of playable) onPlayed?.(entry.id, "rack" in entry ? { pad: padIndex, velocity } : { note, velocity });
    const running = isAudioEngineRunning();
    if (!running && !keyboard && !navigator.userActivation?.hasBeenActive) return;
    const previousGeneration = generation.current;
    const gated = playable.some((entry) => "rack" in entry
      ? padUsesGate(entry.rack, entry.rack.samples?.[padIndex] ?? rackSlice(entry.rack, padIndex, entry.sampleEnd))
      : entry.instrument.hold !== "play-through");
    const press: Press = { note, gated, released: false, releases: [] };
    const presses = gated ? held.current.get(key) ?? [] : [];
    presses.push(press);
    held.current.set(key, presses);
    for (const entry of playable) {
      updateNoteInput(entry.id, {
        held: heldNotes(held.current),
        last: { note, ...(keyboard && { key: key.replace(/^(Key|Digit)/, "") }) },
      });
    }
    function start() {
      if ((press.gated && press.released) || busy.current || previousGeneration !== generation.current) return;
      for (const active of targets.current) {
        // NoteEcho targets repeat: dry (immediate) plus decaying,
        // optionally transposing repeats. Note-off cancels pending
        // repeats and releases sounding ones via press.releases.
        const echo = active.echo;
        const first = echo && !echo.dry ? 1 : 0;
        const last = echo ? echo.repeats : 0;
        for (let repeat = first; repeat <= last; repeat++) {
          const atNote = note + (echo ? echo.transpose * repeat : 0);
          const atVelocity = velocity * (echo ? echo.decay ** repeat : 1);
          const fire = () => {
            if ((press.gated && press.released) || previousGeneration !== generation.current) return;
            // Note FX transform (arp/chord/scale) between the echo
            // repeat and the voice; cleanup releases transformed
            // notes and stops a held arp on note-off.
            const cleanup = playTransformedNote(active.fx, atNote, atVelocity, (fxNote, fxVelocity) => {
              try {
                if ("rack" in active) {
                  const index = padForMidiNote(fxNote);
                  if (index < 0 || index >= rackPadCount(active.rack)) return undefined;
                  return triggerDrumPad(active, index, fxVelocity);
                }
                let bank = banks.current.get(active.id);
                if (!bank) {
                  bank = openInstrumentBank(active);
                  bank.setPitchBend(bend.current);
                  banks.current.set(active.id, bank);
                }
                bank.setTempoRate(active.tempoRate ?? 1);
                applyModulatedVoice(bank, active);
                const voice = bank.noteOn(fxNote,
                  1 - active.instrument.velocitySensitivity * (1 - fxVelocity), fxVelocity);
                return voice.release;
              } catch (error) {
                onError(error instanceof Error ? error.message : "The instrument could not play.");
                return undefined;
              }
            }, press.gated);
            if (press.gated) press.releases.push(cleanup);
          };
          if (!echo || repeat === 0) fire();
          else {
            const timer = window.setTimeout(fire, echo.delayMs * repeat);
            if (press.gated) press.releases.push(() => window.clearTimeout(timer));
          }
        }
      }
    }
    // First note on a lazily-restored instrument/rack decodes its source
    // before the bank is created, instead of throwing "not loaded".
    const sourceIds = playable.flatMap((entry) => [entry.sourceId,
      ...("instrument" in entry ? (entry.multisample ?? []).map((zone) => zone.sourceId) : [])]);
    const lazy = sourceIds.some((sourceId) => !getDecodedAudio(sourceId));
    if (!running || lazy) {
      void Promise.all([resumeAudioEngine(),
        ...sourceIds.map((sourceId) => ensureAudioSource(sourceId).catch(() => undefined))]).then(start, () => {
        if (previousGeneration === generation.current) onError("The browser could not start audio.");
      });
    } else {
      start();
    }
  }, [busy, onError, onPlayed]);

  const onMidiNote = useCallback(({ type, channel, note, velocity }: MidiNote) => {
    const key = `midi:${channel}:${note}`;
    if (type === "on") noteOn(key, note, velocity, false);
    else noteOff(key);
  }, [noteOff, noteOn]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey
        || (event.target instanceof Element && event.target.closest("input:not([type=range]), select, textarea, [contenteditable]"))
        || !targets.current.length || busy.current) return;
      const isDrum = "rack" in targets.current[0];
      const index = (isDrum ? drumKeys : keys).indexOf(event.code);
      if (index < 0) return;
      event.preventDefault();
      if (!event.repeat) noteOn(event.code, isDrum ? midiNoteForPad(padPage.current * padsPerPage + index) : 60 + index, 0.8, true);
    }
    function onKeyUp(event: KeyboardEvent) { noteOff(event.code); }
    function releaseKeyboard() {
      for (const key of held.current.keys()) {
        if (key.startsWith("midi:")) continue;
        while (held.current.has(key)) noteOff(key);
      }
    }
    function onVisibilityChange() { if (document.visibilityState === "hidden") releaseKeyboard(); }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releaseKeyboard);
    window.addEventListener("pagehide", releaseAll);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseKeyboard);
      window.removeEventListener("pagehide", releaseAll);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      setTarget(null);
    };
  }, [busy, noteOff, noteOn, releaseAll, setTarget]);

  return { onMidiNote, onMidiPitchBend, releaseAll, setTarget, setTargets, padPage };
}
