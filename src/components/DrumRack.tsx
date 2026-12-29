import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { makePad, maxDrumBanks, maxDrumPads, midiNoteForPad, minimumSlice, moveRackPad, padForMidiNote, padKeys, padsPerPage,
  padAudible, padTriggerMode, padUsesGate, rackPadCount, rackTempoRate, visibleDrumPads, rackPadSequence, rackSlices, sliceRack, withRackSlices, insertRackSlice, type DrumRackSettings, type DrumSlice, type PadBookmarks, type PadTriggerMode, type SliceMode } from "../audio/drumRack";
import { getDecodedAudio, readDrumPlayhead, readPlayingPads, subscribeToNoteActivity } from "../audio/engine";
import { defaultPadEnvelope, maxTransposeSemitones } from "../audio/instrumentSettings";
import { midiNoteName, useNoteInputFeedback } from "../audio/noteInputFeedback";
import { carriesAudio, dragCardAudio, dragPadSequence, readDraggedPad } from "./audioDrop";
import CardKnob from "./CardKnob";
import EnvelopeControls from "./EnvelopeControls";
import FadeControls from "./FadeControls";
import SamplerWaveform from "./SamplerWaveform";
import SilenceControls from "./SilenceControls";
import type { DrawEdit, SilenceEdit } from "../audio/sampleEditing";
import { BpmInput, PlaybackTempoControl } from "./TempoControls";
import {
  emptyRackSequence, fillRackPadEuclidean, rackPadLength, rackPadRoll,
  rackPadRollDivision, rackPadsAtStep, resizeRackPadSequence, setRackStep,
  stepLengths, toggleRackStep, updateRackEuclid, updateRackPadRoll,
} from "../audio/sequencer";
import PianoRoll from "./PianoRoll";
import EuclidControls from "./EuclidControls";
import DjSyncStrip from "./DjSyncStrip";
import TimingControls from "./TimingControls";
import ClockRateSelect from "./ClockRateSelect";
import { PadRecordControl } from "./LoopCaptureControl";

const noPeaks: number[] = [];
const padMoveType = "application/x-soundthing-pad-move";
const triggerLabels = { trigger: "Trigger", gate: "Gate", loop: "Loop while held" };

export default function DrumRack({ id, rack, masterBpm, audio, waveform, duration, start, end, page, onPage, onChange, onPlay, onDropSample, onAudioEdit, onSequenceCard, level, panWidth, muteSolo, sequencePlaying, sequenceStep, onSequencePlay, onSequenceStop, onDjNudge, onDjBend, onRandomizeKnobs, onRandomizePads }: {
  id: string;
  rack: DrumRackSettings;
  masterBpm: number;
  audio?: AudioBuffer;
  waveform: number[];
  duration: number;
  start: number;
  end: number;
  page: number;
  onPage: (page: number) => void;
  onChange: (value: DrumRackSettings, bookmarksOnly?: boolean) => void;
  onPlay: (index: number, pitch?: number, velocity?: number) => Promise<(() => void) | undefined>;
  onDropSample: (index: number, transfer: DataTransfer) => void;
  onAudioEdit: (index: number, edit: SilenceEdit | DrawEdit | "reverse" | "normalize" | "trim-silence") => void;
  onSequenceCard: () => void;
  level: ReactNode;
  panWidth: ReactNode;
  muteSolo: ReactNode;
  sequencePlaying?: boolean;
  sequenceStep?: number;
  onSequencePlay?: () => void;
  onSequenceStop?: () => void;
  onDjNudge?: (direction: -1 | 1) => void;
  onDjBend?: (factor: number) => void;
  onRandomizeKnobs?: () => void;
  onRandomizePads?: () => void;
}) {
  const [selected, setSelected] = useState(0);
  const [padFocus, setPadFocus] = useState(0);
  const [showSlices, setShowSlices] = useState(false);
  const [rollOpen, setRollOpen] = useState(false);
  const [dropTarget, setDropTarget] = useState<number>();
  const draggingPad = useRef<number | undefined>(undefined);
  const stepPaint = useRef<boolean | undefined>(undefined);
  // See SequencerCard: drag-paint from a synchronously updated ref so
  // fast pointer-enter events cannot overwrite earlier painted steps.
  const latestRack = useRef(rack);
  latestRack.current = rack;
  const paintRackStep = (step: number, pad: number, on: boolean) => {
    const next = { ...latestRack.current, sequence: setRackStep(latestRack.current.sequence, step, pad, on) };
    latestRack.current = next;
    onChange(next);
  };
  const pointerNotes = useRef(new Map<number, { pad: number; release?: () => void }>());
  useEffect(() => {
    const notes = pointerNotes.current;
    const end = (event: PointerEvent) => { const press = notes.get(event.pointerId); notes.delete(event.pointerId); press?.release?.(); };
    const clear = () => { for (const press of notes.values()) press.release?.(); notes.clear(); };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("blur", clear);
    return () => { window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end); window.removeEventListener("blur", clear); clear(); };
  }, []);
  const [playingAll, setPlayingAll] = useState(false);
  const sequenceRun = useRef(0);
  const sequenceTimer = useRef<number | undefined>(undefined);
  const sequenceRelease = useRef<(() => void) | undefined>(undefined);
  const stopSequence = useCallback(() => {
    sequenceRun.current += 1;
    window.clearTimeout(sequenceTimer.current);
    sequenceRelease.current?.();
    sequenceRelease.current = undefined;
    setPlayingAll(false);
  }, []);
  useEffect(() => stopSequence, [stopSequence]);
  const { held, last } = useNoteInputFeedback(id);
  const subscribe = useCallback((listener: () => void) => subscribeToNoteActivity(id, listener), [id]);
  const readPads = useCallback(() => readPlayingPads(id), [id]);
  const activity = useSyncExternalStore(subscribe, readPads);
  const playing = new Set(activity ? activity.split(",").map(Number) : []);
  const count = rackPadCount(rack);
  const index = Math.min(selected, count - 1);
  const slices = rackSlices(rack, end);
  const sliceRanges = Object.entries(slices).map(([slot, slice]) => ({
    index: Number(slot), sampleStart: slice.start, sampleEnd: slice.end,
  }));
  const sample = rack.samples?.[index];
  const slice = slices[index];
  const pad = sample ?? slice;
  const selectedSlice = (showSlices || !sample) ? slice : undefined;
  const sliceEnd = selectedSlice?.end ?? end;
  const playingSlices = sliceRanges.filter(({ index }) => playing.has(index) && !rack.samples?.[index]);
  const previewIndex = index;
  const preview = rack.samples?.[previewIndex];
  const previewAudio = preview && getDecodedAudio(preview.sourceId);
  const previewVisible = Boolean(previewAudio && !showSlices);
  const readPreviewPlayhead = useCallback(() => readDrumPlayhead(id, [previewIndex]), [id, previewIndex]);
  const readSlicePlayhead = useCallback(() => readDrumPlayhead(id, activity
    ? activity.split(",").map(Number).filter((slot) => !rack.samples?.[slot]) : []), [id, activity, rack.samples]);
  const occupied = Math.max(0, ...[...Object.keys(slices), ...Object.keys(rack.samples ?? {})].map((slot) => Number(slot) + 1));
  const bankCount = count / padsPerPage;
  // The grid shows two banks (32 pads) at once; `page` still names the
  // 16-pad bank the computer keys play, so selecting a pad picks its bank.
  const pageCount = count / visibleDrumPads;
  const lastPage = pageCount - 1;
  const currentBank = Math.min(bankCount - 1, Math.max(0, page));
  const currentPage = Math.floor(currentBank / 2);
  const offset = currentPage * visibleDrumPads;
  const rackMode = rack.triggerMode ?? "trigger";

  function changePage(nextPage: number) {
    const first = nextPage * visibleDrumPads;
    if (index < first || index >= first + visibleDrumPads) selectPad(first);
    else onPage(nextPage * 2 + (currentBank % 2));
  }

  function select(slot: number) {
    setSelected(slot);
    onPage(Math.floor(slot / padsPerPage));
  }

  function selectPad(slot: number) {
    if (slot !== index) {
      setPadFocus((value) => value + 1);
      setShowSlices(false);
    }
    select(slot);
  }

  // Pressing a MIDI/computer key selects that pad (and its bank), so the
  // controls below always edit the pad you just played.
  const lastPlayed = useRef<typeof last>(undefined);
  useEffect(() => {
    if (!last || last === lastPlayed.current) return;
    lastPlayed.current = last;
    const slot = padForMidiNote(last.note);
    if (slot >= 0 && slot < count) selectPad(slot);
    // selectPad reads current selection only to reset the waveform view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last, count]);

  function resizeBanks(banks: number) {
    onChange({ ...rack, padCount: banks * padsPerPage });
    if (index >= banks * padsPerPage) selectPad((banks / 2 - 1) * visibleDrumPads);
    else onPage(Math.min(currentBank, banks - 1));
  }

  function clamp(slot: number, time: number) {
    return Math.max(0, Math.min(slices[slot].end - minimumSlice, time));
  }

  function move(slot: number, time: number) {
    const entry = slices[slot];
    if (entry && entry.start !== time) onChange(withRackSlices(rack, { ...slices, [slot]: { ...entry, start: time } }));
  }

  function insert(time: number) {
    if (occupied >= maxDrumPads || time < 0 || time > duration - minimumSlice) return;
    const contains = ({ sampleStart, sampleEnd }: typeof sliceRanges[number]) => sampleStart <= time && time < sampleEnd;
    const original = sliceRanges.find((entry) => entry.index === index && contains(entry)) ?? sliceRanges.find(contains);
    const following = sliceRanges.filter(({ sampleStart }) => sampleStart > time)
      .sort((a, b) => a.sampleStart - b.sampleStart)[0];
    const sliceEnd = original?.sampleEnd ?? following?.sampleStart ?? duration;
    if (sliceEnd - time < minimumSlice || (original && time - original.sampleStart < minimumSlice)) return;
    // The new slice takes the next pad after the one it was cut from
    // (after pad 2 -> pad 3); every later pad shifts one slot up.
    const at = original ? original.index + 1 : following ? following.index : occupied;
    const base = original ? slices[original.index] : undefined;
    const nextSlices = { ...slices };
    if (original && base) nextSlices[original.index] = { ...base, end: time };
    const baseRack = withRackSlices(rack, nextSlices);
    const inserted = insertRackSlice(baseRack, at,
      { ...(base ?? makePad(time)), start: time, end: sliceEnd }, end);
    if (inserted === baseRack) return;
    onChange(inserted);
    setShowSlices(true);
    select(at);
  }

  function releasePad(pointer: number) {
    const press = pointerNotes.current.get(pointer);
    pointerNotes.current.delete(pointer);
    press?.release?.();
  }

  function updateSliceFades(slot: number, fades: Partial<DrumSlice>) {
    const entry = slices[slot];
    if (!entry || rack.samples?.[slot]) return;
    if (rack.slices) {
      onChange(withRackSlices(rack, { ...slices, [slot]: { ...entry, ...fades } }));
      return;
    }
    const pads = rack.pads.map((padEntry, padIndex) => padIndex === slot ? { ...padEntry, ...fades } : padEntry);
    onChange({ ...rack, pads });
  }

  function updatePad(changes: Partial<DrumSlice>, bookmarksOnly = false) {
    if (sample) {
      onChange({ ...rack, samples: { ...rack.samples, [index]: { ...sample, ...changes } } }, bookmarksOnly);
      return;
    }
    if (!slice) return;
    if (rack.slices || changes.start !== undefined || changes.end !== undefined) {
      onChange(withRackSlices(rack, { ...slices, [index]: { ...slice, ...changes } }), bookmarksOnly);
      return;
    }
    const pads = rack.pads.map((entry, padIndex) => padIndex === index ? { ...entry, ...changes } : entry);
    onChange({ ...rack, pads }, bookmarksOnly);
  }

  function movePad(from: number, to: number) {
    const next = moveRackPad(rack, from, to, end);
    if (next === rack) return;
    onChange(next);
    selectPad(to);
  }

  function padBookmark(key: keyof PadBookmarks) {
    return { positions: pad?.bookmarks?.[key], onChange: (positions: number[]) => {
      const bookmarks = { ...pad?.bookmarks };
      if (positions.length) bookmarks[key] = positions;
      else delete bookmarks[key];
      updatePad({ bookmarks: Object.keys(bookmarks).length ? bookmarks : undefined }, true);
    } };
  }

  function trimPad(edge: "start" | "end", time: number) {
    if (!pad || !Number.isFinite(time)) return pad?.[edge];
    const maximum = sample ? getDecodedAudio(sample.sourceId)?.duration ?? sample.end : duration;
    const next = edge === "start"
      ? Math.max(0, Math.min(pad.end - minimumSlice, time))
      : Math.min(maximum, Math.max(pad.start + minimumSlice, time));
    if (Math.abs(next - pad[edge]) > 0.000001) updatePad({ [edge]: next });
    return next;
  }

  const sequence = rackPadSequence(rack, end, "");
  function playAllPads() {
    if (playingAll) { stopSequence(); return; }
    if (!sequence.length) return;
    const run = ++sequenceRun.current;
    setPlayingAll(true);
    let step = 0;
    const playStep = () => {
      if (sequenceRun.current !== run) return;
      const entry = sequence[step];
      if (!entry) { stopSequence(); return; }
      selectPad(entry.index);
      void onPlay(entry.index).then((release) => {
        if (sequenceRun.current !== run) { release?.(); return; }
        sequenceRelease.current = release;
      });
      step += 1;
      sequenceTimer.current = window.setTimeout(() => {
        sequenceRelease.current?.();
        sequenceRelease.current = undefined;
        playStep();
      }, Math.max(30, entry.seconds * 1000));
    };
    playStep();
  }

  return (
    <>
      {previewVisible && preview && previewAudio ?
        <SamplerWaveform focusRegion={`${padFocus}:${previewIndex}:${preview.sourceId}`} audio={previewAudio} duration={previewAudio.duration} waveform={noPeaks}
          regionLabel="Pad sample region" scrubCardId={id}
          sampleStart={preview.start} sampleEnd={Math.min(preview.end, previewAudio.duration)} fades={preview} gateLength={preview.gateLength}
          onFadesChange={updatePad}
          onDragRegion={(transfer) => dragCardAudio(transfer, id, previewIndex)} readOnly={previewIndex !== index} minimumRegion={minimumSlice}
          active={playing.has(previewIndex)} viewSwitch={{ label: "Slices", onClick: () => setShowSlices(true) }}
          playing={playing.has(previewIndex)} paused={false} readPlayhead={readPreviewPlayhead}
          onDrawAudio={previewIndex === index ? (points) => onAudioEdit(index, { drawPoints: points }) : undefined}
          onRegionChange={({ sampleStart: start, sampleEnd: end }) => {
            if (previewIndex === index && (preview.start !== start || preview.end !== end)) updatePad({ start, end });
          }} /> :
      <SamplerWaveform scrubCardId={id} focusRegion={`slices:${padFocus}`} audio={audio} waveform={waveform} duration={duration} sampleStart={selectedSlice?.start ?? start} sampleEnd={sliceEnd}
        fades={selectedSlice} onFadesChange={selectedSlice && !sample ? updatePad : undefined}
        onDragRegion={slice && !sample ? (transfer) => dragCardAudio(transfer, id, index) : undefined}
        playing={playingSlices.length > 0} paused={false} readPlayhead={readSlicePlayhead} minimumRegion={minimumSlice}
        onDrawAudio={selectedSlice && !sample ? (points) => onAudioEdit(index, { drawPoints: points }) : undefined}
        onRegionChange={({ sampleEnd }) => {
          if (selectedSlice && sampleEnd !== selectedSlice.end) {
            onChange(withRackSlices(rack, { ...slices, [index]: { ...selectedSlice, end: sampleEnd } }));
          }
        }}
        activeSlices={playingSlices}
        viewSwitch={previewAudio && showSlices ? { label: `Pad ${previewIndex + 1}`, onClick: () => setShowSlices(false) } : undefined}
        slices={{ ranges: sliceRanges, active: selectedSlice ? index : -1,
          onInsert: occupied < maxDrumPads ? insert : undefined, onSelect: select, onMove: move, clamp,
          fades: Object.fromEntries(sliceRanges.map(({ index: slot }) => [slot, slices[slot]])),
          gateLengths: Object.fromEntries(sliceRanges.map(({ index: slot }) => [slot, slices[slot]?.gateLength])),
          onFadesChange: updateSliceFades }} />}
      <div className="pad-navigation nodrag nopan nowheel">
        <button type="button" className="card-action" aria-pressed={playingAll} disabled={!sequence.length && !playingAll}
          title="Play every audible pad in order, back to back like one line"
          onClick={playAllPads}>{playingAll ? "Stop" : "Play all pads"}</button>
        <button type="button" className="card-action" draggable={sequence.length > 0} disabled={!sequence.length}
          title="Make a new waveform card from every audible pad in order — or drag this onto the canvas"
          onDragStart={(event) => { event.stopPropagation(); dragPadSequence(event.dataTransfer, id); }}
          onClick={onSequenceCard}>Pads to waveform</button>
        {onRandomizeKnobs && <button type="button" className="card-action rack-randomize" aria-label="Randomize knobs"
          title="Randomize every pad's level, pitch, gate, fades and envelope (one undo step)"
          onClick={onRandomizeKnobs}><svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="2" y="2" width="12" height="12" rx="2.5" /><circle cx="5.2" cy="5.2" r="1.15" fill="currentColor" stroke="none" /><circle cx="10.8" cy="5.2" r="1.15" fill="currentColor" stroke="none" /><circle cx="8" cy="8" r="1.15" fill="currentColor" stroke="none" /><circle cx="5.2" cy="10.8" r="1.15" fill="currentColor" stroke="none" /><circle cx="10.8" cy="10.8" r="1.15" fill="currentColor" stroke="none" /></svg><span>Knobs</span></button>}
        {onRandomizePads && <button type="button" className="card-action rack-randomize" aria-label="Randomize pads"
          title="Shuffle which sound sits on which pad; the groove follows each sound (one undo step)"
          onClick={onRandomizePads}><svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="2" y="2" width="12" height="12" rx="2.5" /><circle cx="5.2" cy="5.2" r="1.15" fill="currentColor" stroke="none" /><circle cx="10.8" cy="5.2" r="1.15" fill="currentColor" stroke="none" /><circle cx="8" cy="8" r="1.15" fill="currentColor" stroke="none" /><circle cx="5.2" cy="10.8" r="1.15" fill="currentColor" stroke="none" /><circle cx="10.8" cy="10.8" r="1.15" fill="currentColor" stroke="none" /></svg><span>Pads</span></button>}
        <label>Banks <select aria-label="Banks" value={bankCount} onChange={(event) => resizeBanks(Number(event.target.value))}>
          {Array.from({ length: maxDrumBanks / 2 }, (_, index) => (index + 1) * 2).map((banks) => <option key={banks} value={banks}
            disabled={banks * padsPerPage < occupied}>{banks}</option>)}
        </select></label>
        <label>Default <select aria-label="Rack trigger mode" value={rackMode}
          onChange={(event) => onChange({ ...rack, triggerMode: event.currentTarget.value as PadTriggerMode })}>
          {Object.entries(triggerLabels).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
        </select></label>
        <output aria-label="Last pad note" className="note-readout">{last
          ? `Pad ${padForMidiNote(last.note) + 1} · ${last.key ?? midiNoteName(last.note)} · MIDI ${last.note}`
          : `Pad ${index + 1} · ${padKeys[index % padsPerPage] ? `${padKeys[index % padsPerPage]} · ` : ""}MIDI ${midiNoteForPad(index)}`}</output>
      </div>
      {lastPage > 0 && <div className="pad-overview nodrag nopan nowheel" role="group" aria-label="Pad banks" onKeyDown={(event) => {
        const steps = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
        if (!(event.key in steps)) return;
        const step = steps[event.key as keyof typeof steps];
        const bank = Math.max(0, Math.min(lastPage, currentPage + step));
        event.preventDefault();
        event.stopPropagation();
        changePage(bank);
        event.currentTarget.querySelectorAll("button")[bank]?.focus();
      }}>
        {Array.from({ length: lastPage + 1 }, (_, bank) => {
          const first = bank * visibleDrumPads;
          const end = first + visibleDrumPads;
          return <button type="button" key={bank} aria-label={`Pads ${first + 1}–${end}`} aria-pressed={bank === currentPage}
            onClick={() => changePage(bank)}
            onDragEnter={(event) => { if (carriesAudio(event.dataTransfer)) changePage(bank); }}
            onDragOver={(event) => { if (carriesAudio(event.dataTransfer)) { event.preventDefault(); event.stopPropagation(); } }}
            onDrop={(event) => { if (carriesAudio(event.dataTransfer)) { event.preventDefault(); event.stopPropagation(); } }}>
            <span className="pad-bank-map" aria-hidden="true">
              {Array.from({ length: visibleDrumPads }, (_, cell) => {
                const slot = first + cell;
                return <span key={cell} style={{ gridRow: 8 - Math.floor(cell / 4), gridColumn: cell % 4 + 1 }}
                  data-filled={Boolean(rack.samples?.[slot] || slices[slot])} data-playing={playing.has(slot) || undefined} />;
              })}
            </span>
            <span>{first + 1}–{end}</span>
          </button>;
        })}
      </div>}
      <div className="rack-body">
      <div className="drum-pads nodrag nopan nowheel" role="group" aria-label="Drum pads">
        {Array.from({ length: visibleDrumPads }, (_, localIndex) => {
          const key = padKeys[localIndex % padsPerPage];
          const padIndex = offset + localIndex;
          const loaded = rack.samples?.[padIndex];
          const slot = loaded ?? slices[padIndex];
          const filled = Boolean(slot);
          const gate = filled && padUsesGate(rack, slot);
          const note = midiNoteForPad(padIndex);
          return <button type="button" key={localIndex} draggable={filled} style={{ gridRow: 8 - Math.floor(localIndex / 4), gridColumn: localIndex % 4 + 1 }}
            aria-label={`Pad ${padIndex + 1}, MIDI ${note}${key ? `, key ${key}` : ""}`}
            aria-description={`MIDI keyboard note ${midiNoteName(note)}`}
            aria-pressed={index === padIndex} data-empty={!filled} data-playing={playing.has(padIndex) || undefined}
            data-pad-muted={slot?.muted || undefined} data-pad-solo={slot?.solo || undefined}
            data-pad-silent={filled && !padAudible(rack, padIndex, end) || undefined}
            data-held={held.includes(note) || undefined} data-drop-target={dropTarget === padIndex || undefined}
            title={filled ? `${loaded?.name ?? `Slice ${padIndex + 1}`} · Click to play, drag to copy or move` : "Drop audio here"}
            onDragStart={(event) => {
              if (!filled) { event.preventDefault(); return; }
              event.stopPropagation();
              for (const [pointer, press] of pointerNotes.current) if (press.pad === padIndex) releasePad(pointer);
              draggingPad.current = padIndex;
              dragCardAudio(event.dataTransfer, id, padIndex);
              event.dataTransfer.setData(padMoveType, id);
              event.dataTransfer.effectAllowed = "copyMove";
            }}
            onDragEnd={() => { draggingPad.current = undefined; setDropTarget(undefined); }}
            onDragEnter={(event) => { if (carriesAudio(event.dataTransfer)) setDropTarget(padIndex); }}
            onDragLeave={(event) => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                setDropTarget((current) => current === padIndex ? undefined : current);
              }
            }}
            onDragOver={(event) => {
              if (!carriesAudio(event.dataTransfer)) return;
              event.preventDefault(); event.stopPropagation();
              event.dataTransfer.dropEffect = draggingPad.current === undefined ? "copy" : "move";
            }}
            onDrop={(event) => {
              if (!carriesAudio(event.dataTransfer)) return;
              event.preventDefault(); event.stopPropagation(); setDropTarget(undefined);
              if (event.dataTransfer.getData(padMoveType) === id) {
                const from = readDraggedPad(event.dataTransfer);
                if (from !== undefined) movePad(from, padIndex);
                return;
              }
              selectPad(padIndex);
              onDropSample(padIndex, event.dataTransfer);
            }}
            aria-keyshortcuts={filled ? "Alt+ArrowLeft Alt+ArrowRight" : undefined}
            onKeyDown={(event) => {
              if (!filled || !event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
              event.preventDefault(); event.stopPropagation();
              movePad(padIndex, padIndex + (event.key === "ArrowLeft" ? -1 : 1));
            }}
            onPointerDown={(event) => {
              if (event.button !== 0 || !gate) return;
              // Mouse capture prevents native HTML drag from starting on a gated pad.
              if (event.pointerType !== "mouse") event.currentTarget.setPointerCapture(event.pointerId);
              selectPad(padIndex);
              const pointer = event.pointerId;
              const press: { pad: number; release?: () => void } = { pad: padIndex };
              pointerNotes.current.set(pointer, press);
              void onPlay(padIndex).then((release) => {
                if (pointerNotes.current.get(pointer) === press) press.release = release;
                else release?.();
              });
            }} onPointerUp={(event) => releasePad(event.pointerId)}
            onPointerCancel={(event) => releasePad(event.pointerId)}
            onLostPointerCapture={(event) => releasePad(event.pointerId)}
            onClick={(event) => {
              selectPad(padIndex);
              if (filled && (!gate || event.detail === 0)) void onPlay(padIndex).then((release) => {
                if (release) window.setTimeout(release, 150);
              });
            }}>
            <span>{padIndex + 1}{filled && <small>{loaded?.name ?? "Slice"}</small>}</span><span className="pad-keys"><strong className="pad-note">{midiNoteName(note)}</strong><kbd aria-hidden={!key || undefined}>{key ?? "\u00a0"}</kbd></span>
          </button>;
        })}
      </div>
      <div className="rack-side">
      <div className="card-performance rack-performance">
      {/* Slice controls sit above the pad level area; Sensitivity
          rides beside the Reslice button it feeds. */}
      <section className="drum-settings rack-slice-controls nodrag nopan nowheel" aria-label="Slices and pads">
        <div className="drum-options">
          <label>Slice by <select aria-label="Slice by" value={rack.mode} onChange={(event) => onChange({ ...rack, mode: event.target.value as SliceMode })}>
            <option value="transient">Transients</option><option value="beat">Beats</option>
            <option value="region">Equal regions</option><option value="manual">Manual</option>
          </select></label>
          {rack.mode === "beat" && <>
            <label>BPM <BpmInput label="Slice BPM" value={rack.bpm} onChange={(bpm) => { if (bpm !== undefined) onChange({ ...rack, bpm,
              playbackBpm: rack.playbackBpm === undefined ? undefined : rack.playbackBpm * bpm / rack.bpm }); }} /></label>
            <label>Beats per slice <select value={rack.beatDivision} onChange={(event) => onChange({ ...rack, beatDivision: Number(event.target.value) })}>
              {[0.25, 0.5, 1, 2, 4].map((beats) => <option key={beats} value={beats}>{beats}</option>)}
            </select></label>
          </>}
          {rack.mode === "region" && <label>Regions <select value={rack.regions} onChange={(event) => onChange({ ...rack, regions: Number(event.target.value) })}>
            {Array.from({ length: maxDrumPads }, (_, i) => <option key={i}>{i + 1}</option>)}
          </select></label>}
          {rack.mode === "manual" ? <button type="button" className="card-action" title="Double-click the waveform or split the selected slice"
            disabled={occupied >= maxDrumPads || !slice || slice.end - slice.start < 2 * minimumSlice}
            onClick={() => { if (slice) insert((slice.start + slice.end) / 2); }}>Split pad</button>
            : <button type="button" className="card-action" disabled={rack.mode === "transient" && !audio}
              title="Reslice the pads using the current Slice by settings"
              onClick={() => { onChange(sliceRack(rack, start, end, audio)); select(0); }}>Reslice</button>}
          {rack.mode === "transient" && <span className="sensitivity-knob">
            <CardKnob label="Sensitivity" title="Transient detection sensitivity for slicing"
              min={0} max={100} step={1} value={rack.sensitivity} resetValue={60}
              display={(value) => `${Math.round(value)}`}
              onChange={(sensitivity) => onChange({ ...rack, sensitivity })} />
          </span>}
        </div>
      </section>
      <div className="rack-levels">
      <div className="rack-level-group">
        <CardKnob label="Pad level" title="Volume of the selected pad" min={-60} max={6} step={1} resetValue={0} value={pad?.volumeDb ?? 0}
          disabled={!pad} bookmark={pad ? padBookmark("level") : undefined}
          display={(value) => `${value} dB`} onChange={(volumeDb) => updatePad({ volumeDb })} />
        <div className="pad-mute-solo" role="group" aria-label="Selected pad mute and solo">
          <button type="button" className="card-action" aria-label="Pad mute" aria-pressed={Boolean(pad?.muted)} disabled={!pad}
            title="Mute this pad" onClick={() => updatePad({ muted: pad?.muted ? undefined : true })}>M</button>
          <button type="button" className="card-action" aria-label="Pad solo" aria-pressed={Boolean(pad?.solo)} disabled={!pad}
            title="Solo this pad across the rack" onClick={() => updatePad({ solo: pad?.solo ? undefined : true })}>S</button>
        </div>
      </div>
      <CardKnob label="Pad pitch" resetValue={0} min={-maxTransposeSemitones} max={maxTransposeSemitones} step={1} value={pad?.tune ?? 0}
        disabled={!pad} bookmark={pad ? padBookmark("pitch") : undefined}
        display={(value) => `${value > 0 ? "+" : ""}${value} st`} onChange={(tune) => updatePad({ tune })} />
      <CardKnob label="Gate" ariaLabel="Pad gate" resetValue={100} min={5} max={100} step={1} value={pad?.gateLength ?? 100}
        disabled={!pad} bookmark={pad ? padBookmark("gate") : undefined}
        display={(value) => `${Math.round(value)}%`} valueText={`${pad?.gateLength ?? 100}% gate length`}
        onChange={(gateLength) => updatePad({ gateLength })} />
      <div className="card-mix rack-mix">{panWidth}</div>
      <div className="rack-tempo nodrag nopan nowheel" role="group" aria-label="Overall pad tempo">
        <PlaybackTempoControl originalBpm={rack.bpm} rate={rackTempoRate(rack)}
          onRateChange={(rate) => onChange({ ...rack,
            playbackBpm: Math.abs(rate - 1) < 0.0005 ? undefined : Number((rack.bpm * rate).toFixed(2)) })}
          onOriginalBpmChange={(bpm) => onChange({ ...rack, bpm,
            playbackBpm: rack.playbackBpm === undefined ? undefined : rack.playbackBpm * bpm / rack.bpm })} />
        <span className="rack-tempo-actions">
          <button className="card-action" type="button" title="Keep pad pitch when changing the overall BPM"
            aria-pressed={Boolean(rack.stretch)}
            onClick={() => onChange({ ...rack, stretch: rack.stretch ? undefined : true })}>Stretch</button>
          <button className="card-action" type="button" title="Play every pad at the master BPM"
            onClick={() => onChange({ ...rack,
              playbackBpm: Math.abs(masterBpm - rack.bpm) < 0.001 ? undefined : masterBpm })}>Match master</button>
        </span>
      </div>
      <div className="rack-level-group rack-level-end">
        {level}
        <div className="rack-mute-solo" role="group" aria-label="Rack mute and solo">{muteSolo}</div>
      </div>
      </div>
      <div className="card-details rack-details">
      {pad && <section className="pad-controls nodrag nopan nowheel" aria-label={`Pad ${index + 1} controls`}>
        {/* Pad start/end before Fade In/Out, like the sample card. */}
        <div className="sample-trim pad-fades" role="group" aria-label="Pad start, end and fades">
          <span className="pad-start-end" role="group" aria-label="Pad start and end">
            {(["start", "end"] as const).map((edge) => <CardKnob key={edge}
              label={edge === "start" ? "Pad start" : "Pad end"}
              min={0} max={Math.max(0.01, sample ? getDecodedAudio(sample.sourceId)?.duration ?? pad.end : duration)}
              step={0.001} fineStep={0.0001} exactValue resetValue={edge === "start" ? 0 : pad.end}
              value={pad[edge]} bookmark={padBookmark(edge)} display={(value) => `${value.toFixed(3)}s`}
              valueText={`Pad ${edge} ${pad[edge].toFixed(3)} seconds`}
              onChange={(value) => trimPad(edge, value)} />)}
          </span>
          <FadeControls fades={pad} length={pad.end - pad.start} onChange={updatePad} bookmark={padBookmark} />
        </div>
        {/* Trigger mode above the pad number / mute group row. */}
        <label className="pad-gate">Trigger mode <select aria-label="Pad trigger mode" value={pad.gate === undefined ? "inherit" : padTriggerMode(rack, pad)}
          onChange={(event) => {
            const mode = event.currentTarget.value;
            updatePad({ gate: mode === "inherit" ? undefined : mode === "loop" ? "loop" : mode === "gate" });
          }}>
          <option value="inherit">Rack default · {triggerLabels[rackMode]}</option>
          <option value="trigger">Trigger · Play through</option><option value="gate">Gate · Release on key up</option>
          <option value="loop">Loop while held</option>
        </select></label>
        <div className="drum-options">
          <label>Pad <select aria-label="Edit pad" value={index} onChange={(event) => selectPad(Number(event.target.value))}>
            {Array.from({ length: count }, (_, padIndex) => <option value={padIndex} key={padIndex}>{padIndex + 1}</option>)}
          </select></label>
          <label>Mute group <select aria-label="Mute group" aria-description="Pads in the same group stop each other."
            value={pad?.choke ?? 0} disabled={!pad} onChange={(event) => updatePad({ choke: Number(event.target.value) })}>
            <option value={0}>None</option>{[1, 2, 3, 4].map((group) => <option value={group} key={group}>Group {group}</option>)}
          </select></label>
          <button type="button" className="card-action" disabled={!pad} onClick={() => {
            if (sample) {
              const samples = { ...rack.samples };
              delete samples[index];
              onChange({ ...rack, samples: Object.keys(samples).length ? samples : undefined });
            } else {
              const remaining = { ...slices };
              delete remaining[index];
              onChange(withRackSlices(rack, remaining));
            }
          }}>{sample ? "Clear sound" : "Remove slice"}</button>
        </div>
        <p className="pad-group-help">Pads in the same group stop each other.</p>
        <EnvelopeControls settings={pad.envelope ?? defaultPadEnvelope} prefix="Pad"
          onChange={(changes) => updatePad({ envelope: { ...(pad.envelope ?? defaultPadEnvelope), ...changes } })} />
      </section>}
      {/* Record below the ADSR, Reverse pad below that. */}
      <PadRecordControl id={id} padIndex={index} filled={Boolean(pad)} />
      {pad && <div className="pad-edit-actions nodrag nopan nowheel">
        <button type="button" className="card-action reverse-pad" onClick={() => onAudioEdit(index, "reverse")}>Reverse pad</button>
        <button type="button" className="card-action" title="Normalize this pad's audio to −1 dBFS"
          onClick={() => onAudioEdit(index, "normalize")}>Normalize pad</button>
        <button type="button" className="card-action" title="Trim silence from both ends of this pad"
          onClick={() => onAudioEdit(index, "trim-silence")}>Trim silence</button>
        <SilenceControls key={index} pad start={pad.start} end={pad.end}
          onApply={(edit) => onAudioEdit(index, edit)} />
      </div>}
      </div>
      </div>
      </div>
      </div>
      <div className="rack-sequence nodrag nopan nowheel">
        <div className="rack-sequence-head">
          <button type="button" className={sequencePlaying ? "transport-button active" : "transport-button"}
            aria-label={sequencePlaying ? "Stop rack sequence" : "Play rack sequence"}
            title="Loop this rack's own groove at the master BPM — pads stay playable live over it"
            onClick={() => sequencePlaying ? onSequenceStop?.() : onSequencePlay?.()}>
            {sequencePlaying ? "Stop" : "Play"}
          </button>
          <span className="rack-sequence-label">Sequence · Pad {index + 1}</span>
          <label>Steps <select aria-label="Rack sequence steps" title="This pad's own step count — other pads keep theirs; extending adds empty steps"
            value={rackPadLength(rack.sequence, index)}
            onChange={(event) => onChange({ ...rack, sequence: resizeRackPadSequence(rack.sequence, index, Number(event.currentTarget.value)) })}>
            {stepLengths.map((length) => <option key={length} value={length}>{length}</option>)}
          </select></label>
          <button type="button" className="card-action rack-roll-toggle"
            aria-label={`Piano roll for pad ${index + 1}`} aria-pressed={rollOpen}
            title={`Pad ${index + 1}'s own piano roll: time falls down, pitch left to right (C4 = pad as-is, other keys pitch it), same pattern as this pad's steps — editing either edits both, other pads untouched`}
            onClick={() => setRollOpen(!rollOpen)}>
            Roll{rackPadRoll(rack.sequence, index).length
              ? ` ${rackPadRoll(rack.sequence, index).length}` : ""}</button>
        </div>
        <EuclidControls label={`Pad ${index + 1}`} length={rackPadLength(rack.sequence, index)}
          settings={rack.sequence?.euclid?.[index]}
          onUpdate={(update) => onChange({ ...rack, sequence: updateRackEuclid(rack.sequence, index, update) })}
          onFill={() => onChange({ ...rack, sequence: fillRackPadEuclidean(
            rack.sequence?.euclid?.[index] ? rack.sequence
              : updateRackEuclid(rack.sequence, index, {}), index) })} />
        <DjSyncStrip sync={rack.sequence?.djSync} onNudge={onDjNudge} onBend={onDjBend}
          onChange={(djSync) => onChange({ ...rack, sequence: { ...(rack.sequence ?? emptyRackSequence()), djSync } })} />
        <TimingControls timing={rack.sequence?.timing}
          onChange={(timing) => onChange({ ...rack, sequence: { ...(rack.sequence ?? emptyRackSequence()), timing } })} />
        <ClockRateSelect value={rack.sequence?.clockRate} label="Rack groove clock rate"
          onChange={(clockRate) => onChange({ ...rack, sequence: { ...(rack.sequence ?? emptyRackSequence()), clockRate } })} />
        <div className="step-grid nowheel" role="group" aria-label={`Sequence steps for pad ${index + 1}`}>
          {Array.from({ length: rackPadLength(rack.sequence, index) }, (_, step) => {
            const sequence = rack.sequence ?? emptyRackSequence();
            const pads = sequence.steps[step] ?? [];
            const sounding = rackPadsAtStep(sequence, step);
            // Gate/Loop pads hold across consecutive on-steps: tie the
            // continuation steps to the step that fired the pad.
            const padLength = rackPadLength(rack.sequence, index);
            const held = !pads.includes(index) && sequence.roll?.some((note) =>
              (note.pad ?? Math.max(0, note.midi - 36)) === index
              && step > note.step && step < note.step + note.length);
            const tied = pads.includes(index) && padTriggerMode(rack, pad) !== "trigger"
              && (sequence.steps[(step + padLength - 1) % padLength] ?? []).includes(index);
            const current = sequencePlaying && sequenceStep !== undefined
              && sequenceStep % padLength === step;
            return (
            <button key={step} type="button"
              className={`step-button${step % 4 === 0 ? " step-beat" : ""}${sounding.some((entry) => entry !== index) && !pads.includes(index) ? " step-other" : ""}${tied ? " step-tie" : ""}${held ? " step-held" : ""}${current ? " step-current" : ""}`}
              aria-label={`Pad ${index + 1} step ${step + 1}`} aria-pressed={pads.includes(index)}
              title={sounding.length || held ? `Step ${step + 1}${sounding.length ? ` · pads ${sounding.map((pad) => pad + 1).join(", ")}` : ""}${tied || held ? " · held from an earlier step/note" : ""}` : `Step ${step + 1}`}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                const on = !pads.includes(index);
                stepPaint.current = on;
                paintRackStep(step, index, on);
              }}
              onPointerEnter={(event) => {
                if (stepPaint.current === undefined || !(event.buttons & 1)) return;
                paintRackStep(step, index, stepPaint.current);
              }}
              onPointerUp={() => { stepPaint.current = undefined; }}
              onClick={(event) => { if (event.detail === 0) onChange({ ...rack, sequence: toggleRackStep(rack.sequence, step, index) }); }} />
            );
          })}
        </div>
        {rollOpen && (
          <PianoRoll key={index} label={`Pad ${index + 1}`}
            notes={rackPadRoll(rack.sequence, index)}
            length={rackPadLength(rack.sequence, index)}
            division={rackPadRollDivision(rack.sequence, index)}
            rackRoll fixedPad={index}
            playing={sequencePlaying} currentStep={sequenceStep}
            onChange={(notes, division) => onChange({ ...rack,
              sequence: updateRackPadRoll(rack.sequence, index, notes ?? [], division) })}
            onAudition={(midi, velocity) => { void onPlay(index, midi, velocity)
              .then((release) => { if (release) window.setTimeout(release, 450); }); }}
            onClear={() => onChange({ ...rack,
              sequence: updateRackPadRoll(rack.sequence, index, [],
                rackPadRollDivision(rack.sequence, index)) })} />
        )}
      </div>
    </>
  );
}
