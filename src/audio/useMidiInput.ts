import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isAudioEngineRunning, resumeAudioEngine } from "./engine";
import { parseMidiControlChange, parseMidiNote, parseMidiPitchBend, type MidiNote } from "./midiMessages";
import { midiTriggerKey, type MidiTrigger } from "./loopMidi";

export function useMidiInput(onNote: (note: MidiNote) => void, releaseNotes: () => void, onTrigger: (trigger: MidiTrigger) => boolean,
  onPitchBend: (position: number) => void,
  onControlChange?: (control: { channel: number; number: number; value: number }) => boolean) {
  const [access, setAccess] = useState<MIDIAccess | null>(null);
  const [inputs, setInputs] = useState<MIDIInput[]>([]);
  const [selected, setSelected] = useState("");
  const [channel, setChannel] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const requestPending = useRef(false);
  const input = inputs.find((port) => port.id === selected) ?? inputs[0];
  const activeInputId = useRef<string | undefined>(undefined);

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
      if (event?.port?.type === "input" && event.port.id === activeInputId.current && event.port.state === "disconnected") releaseNotes();
      const connected = Array.from(access.inputs.values()).filter((port) => port.state === "connected");
      setInputs(connected);
      setSelected((id) => connected.some((port) => port.id === id) ? id : connected[0]?.id ?? "");
    };
    refresh();
    access.addEventListener("statechange", refresh);
    return () => access.removeEventListener("statechange", refresh);
  }, [access, releaseNotes]);

  useLayoutEffect(() => {
    if (!input) return;
    activeInputId.current = input.id;
    const pressedControls = new Set<string>();
    input.onmidimessage = ({ data }) => {
      if (!data || input.state !== "connected") return;
      const note = parseMidiNote(data);
      if (note) {
        if (note.type === "on" && onTrigger({ type: "note", channel: note.channel, number: note.note })) return;
        if (channel === 0 || channel === note.channel) onNote(note);
        return;
      }
      const bend = parseMidiPitchBend(data);
      if (bend && (channel === 0 || channel === bend.channel)) onPitchBend(bend.position);
      const control = parseMidiControlChange(data);
      if (!control) return;
      // MIDI Learn / CC bindings consume the control before the
      // momentary-trigger path sees it.
      if (onControlChange?.(control)) return;
      const trigger = { type: "cc" as const, channel: control.channel, number: control.number };
      const key = midiTriggerKey(trigger);
      if (control.value < 64) pressedControls.delete(key);
      else if (!pressedControls.has(key)) {
        pressedControls.add(key);
        onTrigger(trigger);
      }
    };
    return () => {
      activeInputId.current = undefined;
      input.onmidimessage = null;
      releaseNotes();
    };
  }, [channel, input, onNote, onTrigger, onPitchBend, onControlChange, releaseNotes]);

  return { enabled: access !== null, enable, pending, error, inputs, input, setSelected, channel, setChannel };
}
