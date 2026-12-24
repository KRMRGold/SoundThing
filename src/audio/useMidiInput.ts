import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isAudioEngineRunning, resumeAudioEngine } from "./engine";
import { parseMidiControlChange, parseMidiNote, parseMidiPitchBend, type MidiNote } from "./midiMessages";
import { midiTriggerKey, type MidiTrigger } from "./loopMidi";

export function useMidiInput(onNote: (note: MidiNote) => void, releaseNotes: () => void, onTrigger: (trigger: MidiTrigger) => boolean,
  onPitchBend: (position: number) => void,
  onControlChange?: (control: { channel: number; number: number; value: number }) => boolean) {
  const [access, setAccess] = useState<MIDIAccess | null>(null);
  const [inputs, setInputs] = useState<MIDIInput[]>([]);
  const [outputs, setOutputs] = useState<MIDIOutput[]>([]);
  // Multi-controller: every connected input listens at once (keyboard +
  // pad controller + knobs). Unchecking one in Settings disables just
  // that device; the choice persists by device id.
  const [disabledInputs, setDisabledInputs] = useState<ReadonlySet<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem("soundthing-midi-inputs-off") ?? "[]") as string[]); }
    catch { return new Set(); }
  });
  const [selectedOutput, setSelectedOutputState] = useState(() => {
    try { return localStorage.getItem("soundthing-midi-output") ?? ""; } catch { return ""; }
  });
  // External synth output is opt-in (default off): Sequencer/Chain/
  // Note Player/note-wire notes also go to the chosen device+channel.
  // Live MIDI input is never echoed, so a controller can't loop itself.
  const [outputEnabled, setOutputEnabledState] = useState(() => {
    try { return localStorage.getItem("soundthing-midi-output-on") === "1"; } catch { return false; }
  });
  const [outputChannel, setOutputChannelState] = useState(() => {
    try { const value = Number(localStorage.getItem("soundthing-midi-output-channel"));
      return value >= 1 && value <= 16 ? value : 1; } catch { return 1; }
  });
  const [channel, setChannel] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const requestPending = useRef(false);
  const activeInputs = inputs.filter((port) => !disabledInputs.has(port.id));
  const input = activeInputs[0];
  const setInputEnabled = useCallback((id: string, enabled: boolean) => {
    setDisabledInputs((current) => {
      const next = new Set(current);
      if (enabled) next.delete(id); else next.add(id);
      try { localStorage.setItem("soundthing-midi-inputs-off", JSON.stringify([...next])); } catch { /* private mode */ }
      return next;
    });
  }, []);
  const output = outputs.find((port) => port.id === selectedOutput) ?? outputs[0];
  const outputRef = useRef<{ port?: MIDIOutput; enabled: boolean; channel: number }>(
    { enabled: false, channel: 1 });
  outputRef.current = { port: output, enabled: outputEnabled, channel: outputChannel };
  const heldExternal = useRef(new Map<number, number>());
  const allNotesOff = useCallback(() => {
    const { port, channel: outChannel } = outputRef.current;
    heldExternal.current.clear();
    if (!port || port.state !== "connected") return;
    try {
      port.send([0xb0 | (outChannel - 1), 123, 0]); // all notes off
      port.send([0xb0 | (outChannel - 1), 120, 0]); // all sound off
    } catch { /* device gone */ }
  }, []);
  /** Send one note to the external synth; returns its note-off.
   * Overlapping same-pitch notes refcount so an early release does
   * not cut a later one. Undefined when output is off/unavailable. */
  const sendExternalNote = useCallback((note: number, velocity = 0.9): (() => void) | undefined => {
    const { port, enabled, channel: outChannel } = outputRef.current;
    if (!enabled || !port || port.state !== "connected") return undefined;
    const midi = Math.max(0, Math.min(127, Math.round(note)));
    const count = heldExternal.current.get(midi) ?? 0;
    heldExternal.current.set(midi, count + 1);
    if (count === 0) {
      try { port.send([0x90 | (outChannel - 1), midi,
        Math.max(1, Math.min(127, Math.round(velocity * 127)))]); }
      catch { heldExternal.current.delete(midi); return undefined; }
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = (heldExternal.current.get(midi) ?? 1) - 1;
      if (next > 0) { heldExternal.current.set(midi, next); return; }
      heldExternal.current.delete(midi);
      const current = outputRef.current;
      if (current.port?.state === "connected") {
        try { current.port.send([0x80 | (current.channel - 1), midi, 0]); } catch { /* gone */ }
      }
    };
  }, []);
  const setSelectedOutput = useCallback((id: string) => {
    allNotesOff();
    setSelectedOutputState(id);
    try { localStorage.setItem("soundthing-midi-output", id); } catch { /* private mode */ }
  }, [allNotesOff]);
  const setOutputEnabled = useCallback((enabled: boolean) => {
    if (!enabled) allNotesOff();
    setOutputEnabledState(enabled);
    try { localStorage.setItem("soundthing-midi-output-on", enabled ? "1" : "0"); } catch { /* private mode */ }
  }, [allNotesOff]);
  const setOutputChannel = useCallback((value: number) => {
    allNotesOff();
    setOutputChannelState(value);
    try { localStorage.setItem("soundthing-midi-output-channel", String(value)); } catch { /* private mode */ }
  }, [allNotesOff]);
  // Same note held on two controllers: second note-on is swallowed and
  // the note only releases when the last controller lets go.
  const heldNotes = useRef(new Map<string, Set<string>>());

  const enable = useCallback(async (userInitiated = true) => {
    if (access || requestPending.current) return;
    if (typeof navigator.requestMIDIAccess !== "function") {
      setError("MIDI input is unavailable in this browser.");
      return;
    }
    requestPending.current = true;
    setPending(true);
    setError("");
    try {
      const request = navigator.requestMIDIAccess({ sysex: false });
      const [session] = await Promise.all([request, userInitiated ? resumeAudioEngine() : undefined]);
      setAccess(session);
    } catch (reason) {
      if (userInitiated) {
        setError(reason instanceof DOMException && reason.name === "NotAllowedError"
          ? "MIDI access was denied." : "Could not enable MIDI input.");
      }
    } finally {
      requestPending.current = false;
      setPending(false);
    }
  }, [access]);

  useEffect(() => {
    if (access || typeof navigator.requestMIDIAccess !== "function" || !navigator.permissions) return;
    let cancelled = false;
    const descriptor = { name: "midi", sysex: false } as const;
    void navigator.permissions.query(descriptor).then((permission) => {
      if (!cancelled && permission.state === "granted") void enable(false);
    }, () => { /* Keep the manual action when this browser cannot check MIDI permission. */ });
    return () => { cancelled = true; };
  }, [access, enable]);

  useEffect(() => {
    if (!access || isAudioEngineRunning()) return;
    const unlock = () => {
      if (!isAudioEngineRunning()) void resumeAudioEngine().catch(() => {});
    };
    window.addEventListener("click", unlock, true);
    window.addEventListener("keydown", unlock, true);
    if (navigator.userActivation?.hasBeenActive) unlock();
    return () => {
      window.removeEventListener("click", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    };
  }, [access]);

  useEffect(() => {
    if (!access) return;
    const refresh = (event?: MIDIConnectionEvent) => {
      if (event?.port?.type === "input" && event.port.state === "disconnected") {
        let held = false;
        for (const holders of heldNotes.current.values()) if (holders.delete(event.port.id)) held = true;
        if (held) releaseNotes();
      }
      const connected = Array.from(access.inputs.values()).filter((port) => port.state === "connected");
      setInputs(connected);
      const connectedOutputs = Array.from(access.outputs?.values() ?? []).filter((port) => port.state === "connected");
      setOutputs(connectedOutputs);
    };
    refresh();
    access.addEventListener("statechange", refresh);
    return () => access.removeEventListener("statechange", refresh);
  }, [access, releaseNotes]);

  useLayoutEffect(() => {
    for (const port of activeInputs) {
      const pressedControls = new Set<string>();
      port.onmidimessage = ({ data }) => {
        if (!data || port.state !== "connected") return;
        const note = parseMidiNote(data);
        if (note) {
          if (note.type === "on" && onTrigger({ type: "note", channel: note.channel, number: note.note })) return;
          if (channel !== 0 && channel !== note.channel) return;
          const key = `${note.channel}:${note.note}`;
          const holders = heldNotes.current.get(key);
          if (note.type === "on") {
            if (holders && !holders.has(port.id)) { holders.add(port.id); return; }
            heldNotes.current.set(key, holders ?? new Set([port.id]));
          } else if (holders) {
            holders.delete(port.id);
            if (holders.size) return;
            heldNotes.current.delete(key);
          }
          onNote(note);
          return;
        }
        const bend = parseMidiPitchBend(data);
        if (bend && (channel === 0 || channel === bend.channel)) onPitchBend(bend.position);
        const control = parseMidiControlChange(data);
        if (!control) return;
        // MIDI Learn / CC bindings consume the control before the
        // momentary-trigger path sees it. Any controller can drive them.
        if (onControlChange?.(control)) return;
        const trigger = { type: "cc" as const, channel: control.channel, number: control.number };
        const key = midiTriggerKey(trigger);
        if (control.value < 64) pressedControls.delete(key);
        else if (!pressedControls.has(key)) {
          pressedControls.add(key);
          onTrigger(trigger);
        }
      };
    }
    return () => {
      for (const port of activeInputs) port.onmidimessage = null;
      heldNotes.current.clear();
      releaseNotes();
    };
    // activeInputs identity changes only when the device list or the
    // disabled set changes; callbacks are stable in App.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, inputs, disabledInputs, onNote, onTrigger, onPitchBend, onControlChange, releaseNotes]);

  return { enabled: access !== null, enable, pending, error, inputs, input, disabledInputs, setInputEnabled, channel, setChannel,
    outputs, output, setSelectedOutput, outputEnabled, setOutputEnabled,
    outputChannel, setOutputChannel, sendExternalNote, allNotesOff };
}
