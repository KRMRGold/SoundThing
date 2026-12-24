import RangeSlider from "./RangeSlider";
import SnapshotSection from "./SnapshotPanel";
import type { ProjectSnapshot } from "../storage/workspace";
import { useEffect, useRef, useState } from "react";
import { cardAudioType, deviceDragType } from "./audioDrop";
import { canChooseExportFile, chooseExportFile, downloadFile, isCardPreset, writeFile, type FileExport } from "../storage/fileAccess";
import { allowFolderWrites, canChooseSampleFolder, canWriteFolder, chooseSampleFolder, readChosenFolder, readDroppedFolder,
  writeFolderExport, type FolderEntry, type SampleFolder } from "../storage/sampleFolders";
import type { RecentProject } from "../storage/recentProjects";
import { analyzeSound, soundCharacter, soundSimilarity, type SoundFeatures } from "../audio/similarSounds";
import { exportFormats, type ExportFormat } from "../audio/exportAudio";

export type CanvasSound = { id: string; name: string; kind?: string; color?: string; selected?: boolean };

type DirectoryView = { trail: SampleFolder[]; entries: FolderEntry[] };
type PendingExport = { file: FileExport; folder?: SampleFolder; chooseDestination?: boolean; useDownload?: boolean };
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const entryName = (entry: FolderEntry) => entry.kind === "file" ? entry.name : entry.folder.name;


export default function FilesPanel({ open, disabled, onClose, onImport, onDragFile, onDragEnd, selected,
  exportSelection, exportCard, exportMidi, canvasSounds, onSelectCanvasSound, recentProjects, onOpenRecent, onClearRecent, onImportFiles,
  devices, canSaveDevice, onSaveDevice, onInsertDevice, onDeleteDevice, onAnalyzeCanvasSounds,
  snapshots, activeSnapshotId, currentNames, onTakeSnapshot, onRestoreSnapshot, onBranchSnapshot, onDeleteSnapshot,
  audioExport }: {
  open: boolean;
  disabled: boolean;
  onClose: () => void;
  onImport: (read: () => Promise<File>) => void;
  onDragFile: (transfer: DataTransfer, read: () => Promise<File>) => void;
  onDragEnd: () => void;
  selected?: { id: string; canExportSelection: boolean };
  exportSelection: (cardId: string, transfer?: DataTransfer) => FileExport | undefined;
  exportCard: (id: string) => FileExport | undefined;
  exportMidi: () => FileExport | undefined;
  canvasSounds: CanvasSound[];
  onSelectCanvasSound: (id: string) => void;
  recentProjects: RecentProject[];
  onOpenRecent: (entry: RecentProject) => void;
  onClearRecent: () => void;
  onImportFiles: (files: File[]) => void;
  devices: { id: string; name: string }[];
  canSaveDevice: boolean;
  onSaveDevice: () => void;
  onInsertDevice: (id: string) => void;
  onDeleteDevice: (id: string) => void;
  onAnalyzeCanvasSounds: () => Promise<Record<string, SoundFeatures>>;
  snapshots: ProjectSnapshot[];
  activeSnapshotId?: string;
  currentNames: string[];
  onTakeSnapshot: (name: string) => void;
  onRestoreSnapshot: (entry: ProjectSnapshot) => void;
  onBranchSnapshot: (entry: ProjectSnapshot) => void;
  onDeleteSnapshot: (entry: ProjectSnapshot) => void;
  /** Mix/stems export: lives here where Save selection was; the
   * button text stays "Export" and clicking asks the format. */
  audioExport: {
    open: boolean; onToggle: () => void;
    format: ExportFormat; onFormat: (format: ExportFormat) => void;
    bars: number; onBars: (bars: number) => void;
    stems: boolean; onStems: (stems: boolean) => void;
    fast: boolean; onFast: (fast: boolean) => void;
    onExport: () => void;
  };
}) {
  const [view, setView] = useState<DirectoryView>({ trail: [], entries: [] });
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [folderDrag, setFolderDrag] = useState(false);
  const [pickerBlocked, setPickerBlocked] = useState(false);
  const [queued, setQueued] = useState<PendingExport>();
  const folderInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const working = useRef(false);
  const audition = useRef<{ audio?: HTMLAudioElement; url?: string } | null>(null);
  const [auditionName, setAuditionName] = useState<string>();
  const [previewVolume, setPreviewVolume] = useState(35);
  const [canvasView, setCanvasView] = useState<"list" | "map">("list");
  const [canvasFeatures, setCanvasFeatures] = useState<Record<string, SoundFeatures>>({});
  const [folderFeatures, setFolderFeatures] = useState<Record<string, SoundFeatures>>({});
  const [analyzing, setAnalyzing] = useState(false);
  async function analyzeForMap() {
    if (analyzing) return;
    setAnalyzing(true);
    try {
      const [canvas] = await Promise.all([
        onAnalyzeCanvasSounds().catch(() => ({} as Record<string, SoundFeatures>)),
        (async () => {
          const files = view.entries.filter((entry): entry is Extract<FolderEntry, { kind: "file" }> =>
            entry.kind === "file" && !isCardPreset(entry.name)).slice(0, 48);
          if (!files.length) return;
          const context = new OfflineAudioContext(1, 1, 44100);
          const found: Record<string, SoundFeatures> = {};
          for (const entry of files) {
            try {
              const file = await entry.read();
              const audio = await context.decodeAudioData(await file.arrayBuffer());
              const mono = new Float32Array(audio.length);
              for (let channel = 0; channel < audio.numberOfChannels; channel++) {
                const data = audio.getChannelData(channel);
                for (let i = 0; i < mono.length; i++) mono[i] += data[i] / audio.numberOfChannels;
              }
              found[entry.name] = analyzeSound(mono, audio.sampleRate);
            } catch { /* undecodable file: left off the map */ }
          }
          setFolderFeatures(found);
        })(),
      ]);
      setCanvasFeatures(canvas);
    } finally {
      setAnalyzing(false);
    }
  }
  const previewVolumeRef = useRef(35);
  function changePreviewVolume(percent: number) {
    previewVolumeRef.current = percent;
    setPreviewVolume(percent);
    if (audition.current?.audio) audition.current.audio.volume = percent / 100;
  }
  function releaseAudition() {
    const active = audition.current;
    audition.current = null;
    if (active?.audio) { active.audio.pause(); active.audio.removeAttribute("src"); active.audio.load(); }
    if (active?.url) URL.revokeObjectURL(active.url);
  }
  function stopAudition() { releaseAudition(); setAuditionName(undefined); }
  useEffect(() => {
    if (!open) stopAudition();
    return releaseAudition;
  }, [open]);
  async function preview(entry: Extract<FolderEntry, { kind: "file" }>) {
    if (auditionName === entry.name && audition.current) { stopAudition(); return; }
    stopAudition();
    const active: { audio?: HTMLAudioElement; url?: string } = {};
    audition.current = active;
    setAuditionName(entry.name);
    setMessage("");
    try {
      const file = await entry.read();
      if (audition.current !== active) return;
      active.url = URL.createObjectURL(file);
      const audio = new Audio(active.url);
      active.audio = audio;
      audio.volume = previewVolumeRef.current / 100;
      audio.onended = () => { if (audition.current === active) stopAudition(); };
      audio.onerror = () => { if (audition.current === active) { stopAudition(); setMessage("Couldn't preview that audio file."); } };
      await audio.play();
    } catch {
      if (audition.current === active) { stopAudition(); setMessage("Couldn't preview that audio file."); }
    }
  }
  const folder = view.trail.at(-1);
  const keyword = filter.trim().toLocaleLowerCase();
  const visible = view.entries.filter((entry) => entryName(entry).toLocaleLowerCase().includes(keyword));

  async function run(action: () => Promise<void>, errorMessage: string) {
    if (working.current) return;
    working.current = true;
    setPending(true);
    setMessage("");
    try {
      await action();
    } catch {
      setMessage(errorMessage);
    } finally {
      working.current = false;
      setPending(false);
    }
  }

  async function show(trail: SampleFolder[], resetFilter = true) {
    stopAudition();
    const entries = await trail.at(-1)!.read();
    entries.sort((a, b) => a.kind === b.kind
      ? collator.compare(entryName(a), entryName(b))
      : a.kind === "directory" ? -1 : 1);
    setView({ trail, entries });
    setFolderFeatures({});
    if (resetFilter) setFilter("");
  }

  function choose() {
    if (working.current) return;
    if (pickerBlocked || !canChooseSampleFolder()) {
      folderInput.current?.click();
      return;
    }
    void run(async () => {
      try {
        const chosen = await chooseSampleFolder(folder?.handle);
        if (chosen) await show([chosen]);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (error instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(error.name)) {
          setPickerBlocked(true);
          setMessage("Choose the folder again, or drop a folder here.");
          return;
        }
        throw error;
      }
    }, "Couldn't open that folder.");
  }

  async function writeToFolder(request: PendingExport, handle: FileSystemDirectoryHandle) {
    const filename = await writeFolderExport(handle, request.file.name, await request.file.contents());
    setQueued(undefined);
    setMessage(`Saved ${filename}`);
    if (request.folder === folder) await show(view.trail, false).catch(() => {});
  }

  function queueFile(file: FileExport | undefined, saveIfAllowed = false) {
    if (disabled || queued || working.current) return;
    if (!file) {
      setMessage("Select audio to save.");
      return;
    }
    const request = { file, folder };
    setQueued(request);
    setMessage("");
    const handle = folder?.handle;
    if (saveIfAllowed && handle) void run(async () => {
      if (await canWriteFolder(handle)) await writeToFolder(request, handle);
    }, "Couldn't save that file. Try again or choose another location.");
  }

  function saveQueued() {
    if (!queued) return;
    const { file, folder: destination, chooseDestination, useDownload } = queued;
    void run(async () => {
      if (destination?.handle && !chooseDestination) {
        try {
          await allowFolderWrites(destination.handle);
          await writeToFolder(queued, destination.handle);
        } catch (error) {
          if (error instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(error.name)) {
            setQueued({ ...queued, chooseDestination: true });
            setMessage("Folder write access was unavailable. Choose a save location.");
            return;
          }
          throw error;
        }
        return;
      }
      let handle: FileSystemFileHandle | undefined;
      if (!useDownload) {
        try {
          handle = await chooseExportFile(file.name, destination?.handle);
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return;
          if (error instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(error.name)) {
            setQueued({ ...queued, useDownload: true });
            setMessage("File picker was blocked. Download the file instead.");
            return;
          }
          throw error;
        }
      }
      const contents = await file.contents();
      if (handle) await writeFile(handle, contents);
      else downloadFile(contents, file.name);
      setMessage(handle ? `Saved ${handle.name}` : `Sent ${file.name} to browser downloads.`);
      setQueued(undefined);
    }, "Couldn't save that file.");
  }

  return <aside id="files-panel" className="files-panel" aria-label="Files" hidden={!open}
    aria-busy={pending || undefined} data-folder-drag={folderDrag || undefined}
    onKeyDown={(event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }}
    onDragOver={(event) => {
      event.preventDefault();
      const acceptsFolder = !working.current && (event.dataTransfer.types.includes("Files")
        || (!disabled && !queued && event.dataTransfer.types.includes(cardAudioType)));
      event.dataTransfer.dropEffect = acceptsFolder ? "copy" : "none";
      setFolderDrag(acceptsFolder);
    }}
    onDragLeave={(event) => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setFolderDrag(false);
    }}
    onDrop={(event) => {
      event.preventDefault();
      setFolderDrag(false);
      if (event.dataTransfer.types.includes(cardAudioType)) {
        if (!disabled && !queued && !working.current) {
          queueFile(exportSelection(event.dataTransfer.getData(cardAudioType), event.dataTransfer), true);
        }
        return;
      }
      const dropped = readDroppedFolder(event.dataTransfer.items);
      if (dropped) void run(async () => show([await dropped]), "Couldn't open that folder.");
    }}>
    <header>
      <strong>Files</strong>
      <button type="button" className="icon-button delete-card" title="Close files" aria-label="Close files" onClick={onClose}>×</button>
    </header>
    <input ref={folderInput} type="file" className="hidden-input" {...{ webkitdirectory: "" }} multiple
      onChange={(event) => {
        const files = event.currentTarget.files;
        const selected = files && readChosenFolder(files);
        event.currentTarget.value = "";
        if (selected) void run(() => show([selected]), "Couldn't open that folder.");
        else setMessage("No files found in that folder.");
      }} />
    <input ref={filesInput} type="file" className="hidden-input" multiple
      accept="audio/*,image/png,image/jpeg,image/webp,image/gif,.wav,.mp3,.ogg,.flac,.m4a,.aif,.aiff,.png,.jpg,.jpeg,.webp,.gif,.soundthing-card,.mid,.midi"
      aria-label="Add sound files"
      onChange={(event) => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (files.length) onImportFiles(files);
      }} />
    <section className="files-section" aria-label="Recent projects">
      <div className="files-section-head"><strong>Recent projects</strong>
        {recentProjects.length > 0 && <button type="button" className="files-clear" disabled={disabled}
          onClick={onClearRecent}>Clear</button>}
      </div>
      {recentProjects.length ? <ul className="files-list files-recent-list" aria-label="Recent project list">
        {recentProjects.map((entry) => <li key={entry.name}>
          <button type="button" className="files-entry" disabled={disabled}
            title={entry.handle ? `Open ${entry.name}` : `Choose ${entry.name} to open it`}
            onClick={() => onOpenRecent(entry)}>
            <span className="files-entry-icon" aria-hidden="true">▣</span><span>{entry.name}</span>
          </button>
        </li>)}
      </ul> : <p className="files-empty">No recent projects yet.</p>}
    </section>
    <section className="files-section" aria-label="In canvas">
      <div className="files-section-head"><strong>In canvas</strong>
        <span className="files-view-toggle" role="group" aria-label="Canvas sounds view">
          <button type="button" aria-pressed={canvasView === "list"}
            onClick={() => setCanvasView("list")}>List</button>
          <button type="button" aria-pressed={canvasView === "map"}
            title="Plot sounds by character — near dots sound similar"
            onClick={() => { setCanvasView("map"); void analyzeForMap(); }}>Map</button>
        </span>
      </div>
      {canvasView === "map" ? (() => {
        const selectedSound = canvasSounds.find((sound) => sound.selected);
        const selectedFeatures = selectedSound && canvasFeatures[selectedSound.id];
        const folderSounds = Object.entries(folderFeatures).map(([name, features]) => ({
          key: `folder:${name}`, name, features, folder: true,
          color: undefined as string | undefined, selected: false,
          entry: view.entries.find((entry) => entry.kind === "file" && entry.name === name),
        }));
        const canvasPlotted = canvasSounds.flatMap((sound) => canvasFeatures[sound.id]
          ? [{ key: sound.id, name: sound.name, features: canvasFeatures[sound.id],
              folder: false, entry: undefined, color: sound.color, selected: sound.selected }] : []);
        const plotted = [...canvasPlotted, ...folderSounds];
        const cousins = selectedFeatures ? plotted
          .filter((sound) => sound.key !== selectedSound!.id)
          .map((sound) => ({ ...sound, match: soundSimilarity(selectedFeatures, sound.features) }))
          .sort((a, b) => b.match - a.match).slice(0, 5) : [];
        return <div className="sound-map">
          {analyzing && <p className="files-empty">Analyzing sounds…</p>}
          {!analyzing && !plotted.length && <p className="files-empty">
            Nothing to plot yet — add sounds to the canvas or open a folder, then Map again.</p>}
          {plotted.length > 0 && <>
            <svg className="sound-map-plot" viewBox="0 0 100 72" role="group"
              aria-label="Similar sound map: dark to bright across, short to long up">
              <text x="14" y="70">dark</text><text x="84" y="70">bright</text>
              <text x="2" y="8">long</text><text x="2" y="64">short</text>
              {plotted.map((sound) => <circle key={sound.key} r={sound.selected ? 3.4 : 2.6}
                cx={6 + sound.features.brightness * 88}
                cy={66 - sound.features.length * 58}
                className={`sound-map-dot${sound.folder ? " sound-map-folder" : ""}${sound.selected ? " sound-map-selected" : ""}`}
                style={!sound.folder && sound.color ? { fill: sound.color } : undefined}
                onClick={() => {
                  if (sound.folder && sound.entry?.kind === "file") void preview(sound.entry);
                  else onSelectCanvasSound(sound.key);
                }}>
                <title>{sound.name} · {soundCharacter(sound.features)} · {
                  Math.round(sound.features.centroidHz)} Hz · {
                  sound.features.duration.toFixed(2)}s{sound.folder ? " · click to preview" : ""}</title>
              </circle>)}
            </svg>
            {selectedSound && selectedFeatures
              ? <><p className="files-empty">Nearest to {selectedSound.name} ({
                  soundCharacter(selectedFeatures)}):</p>
                <ul className="files-list" aria-label="Similar sounds">
                  {cousins.map((cousin) => <li className="files-device-row" key={cousin.key}>
                    <button type="button" className="files-entry"
                      title={cousin.folder ? `Preview ${cousin.name}` : `Select ${cousin.name}`}
                      onClick={() => {
                        if (cousin.folder && cousin.entry?.kind === "file") void preview(cousin.entry);
                        else onSelectCanvasSound(cousin.key);
                      }}>
                      <span className="files-entry-icon" aria-hidden="true">
                        {cousin.folder ? "♪" : "●"}</span>
                      <span>{cousin.name} · {Math.round(cousin.match * 100)}%</span>
                    </button>
                    {cousin.folder && cousin.entry?.kind === "file" &&
                      <button type="button" className="files-audition" disabled={disabled}
                        aria-label={`Add ${cousin.name} to canvas`} title="Add to canvas"
                        onClick={() => cousin.entry?.kind === "file" && onImport(cousin.entry.read)}>+</button>}
                  </li>)}
                </ul></>
              : <p className="files-empty">Select a canvas sound to see its nearest cousins.
                  Hollow dots are folder sounds — click to preview.</p>}
          </>}
        </div>;
      })() : canvasSounds.length ? <ul className="files-list files-canvas-list" aria-label="Sounds in canvas">
        {canvasSounds.map((sound) => <li key={sound.id}>
          <button type="button" className="files-entry" aria-current={sound.selected || undefined}
            title={`Select ${sound.kind ? `${sound.kind} · ${sound.name}` : sound.name}`} onClick={() => onSelectCanvasSound(sound.id)}>
            <span className="files-entry-icon files-sound-dot" aria-hidden="true"
              style={sound.color ? { color: sound.color } : undefined}>●</span><span>{sound.kind ? `${sound.kind} · ${sound.name}` : sound.name}</span>
          </button>
        </li>)}
      </ul> : <p className="files-empty">No sounds in canvas.</p>}
    </section>
    <section className="files-section" aria-label="Devices">
      <div className="files-section-head"><strong>Devices</strong>
        <button type="button" className="files-clear" disabled={disabled || !canSaveDevice}
          title={canSaveDevice ? "Save the selected device to this library" : "Select a device card first"}
          onClick={onSaveDevice}>Save device</button>
      </div>
      {devices.length ? <ul className="files-list files-devices-list" aria-label="Saved devices">
        {devices.map((device) => <li className="files-device-row" key={device.id}>
          <button type="button" className="files-entry" disabled={disabled} draggable
            title={`Insert a copy of ${device.name} (or drag it onto the canvas)`}
            onDragStart={(event) => { event.dataTransfer.setData(deviceDragType, device.id); event.dataTransfer.effectAllowed = "copy"; }}
            onClick={() => onInsertDevice(device.id)}>
            <span className="files-entry-icon" aria-hidden="true">▣</span><span>{device.name}</span>
          </button>
          <button type="button" className="files-audition" disabled={disabled}
            aria-label={`Delete saved device ${device.name}`} title="Delete saved device"
            onClick={() => onDeleteDevice(device.id)}>×</button>
        </li>)}
      </ul> : <p className="files-empty">No saved devices yet. Select a device and Save device.</p>}
    </section>
    <SnapshotSection disabled={disabled} snapshots={snapshots} activeId={activeSnapshotId}
      currentNames={currentNames} onTake={onTakeSnapshot} onRestore={onRestoreSnapshot}
      onBranch={onBranchSnapshot} onDelete={onDeleteSnapshot} />
    <div className="files-separator" role="separator" aria-label="Folder sounds" />
    <div className="files-actions">
      <button type="button" className="toolbar-button" disabled={pending} onClick={choose}>Choose folder…</button>
      <button type="button" className="toolbar-button" disabled={pending || disabled}
        onClick={() => filesInput.current?.click()}>Add files…</button>
      {folder && <button type="button" className="toolbar-button" aria-label="Parent folder"
        title={view.trail.length > 1 ? "Parent folder" : "Choose the parent folder"}
        disabled={pending}
        onClick={() => {
          if (view.trail.length === 1) choose();
          else void run(() => show(view.trail.slice(0, -1)), "Couldn't read the parent folder.");
        }}>↑</button>}
      {folder && !folder.snapshot && <button type="button" className="toolbar-button" aria-label="Refresh folder"
        title="Refresh folder" disabled={pending}
        onClick={() => void run(() => show(view.trail, false), "Couldn't refresh this folder.")}>↻</button>}
    </div>
    {!queued && <div className="files-actions">
      <button type="button" className="toolbar-button" aria-expanded={audioExport.open} disabled={disabled}
        title="Export the mix (and optionally stems) — choose WAV, MP3 or FLAC"
        onClick={audioExport.onToggle}>Export</button>
      <button type="button" className="toolbar-button" disabled={disabled}
        title="Export Sequencer, embedded Sequence and rack patterns as a MIDI file (one track per row, drums on channel 10)"
        onClick={() => queueFile(exportMidi())}>Export MIDI</button>
    </div>}
    {audioExport.open && !queued && <div className="files-export" role="group" aria-label="Export audio">
      <label>Format
        <select aria-label="Export format" value={audioExport.format}
          onChange={(event) => audioExport.onFormat(event.currentTarget.value as ExportFormat)}>
          {exportFormats.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label>Bars
        <select aria-label="Export bars" value={audioExport.bars}
          onChange={(event) => audioExport.onBars(Number(event.currentTarget.value))}>
          {[1, 2, 4, 8, 16].map((bars) => <option key={bars} value={bars}>{bars}</option>)}
        </select>
      </label>
      <label className="export-stems" title="Fast render: offline, faster than realtime (loops, Sequencer, Chain, racks, Devices and modulation through supported effects; anything else falls back to realtime)">
        <input type="checkbox" checked={audioExport.fast}
          onChange={(event) => audioExport.onFast(event.currentTarget.checked)} /> Fast render
      </label>
      <label className="export-stems">
        <input type="checkbox" checked={audioExport.stems}
          onChange={(event) => audioExport.onStems(event.currentTarget.checked)} /> Stems
      </label>
      <button type="button" className="toolbar-button primary" disabled={disabled}
        aria-label={audioExport.stems ? "Export mix + stems" : "Export mix"}
        onClick={audioExport.onExport}>Export</button>
    </div>}
    {selected && !queued && <div className="files-actions">
      {selected.canExportSelection && <button type="button" className="toolbar-button" disabled={pending || disabled}
        onClick={() => queueFile(exportSelection(selected.id))}>Save selection…</button>}
      <button type="button" className="toolbar-button" disabled={pending || disabled}
        onClick={() => queueFile(exportCard(selected.id))}>Save card…</button>
    </div>}
    {queued && <div className="files-save" aria-label="Export file">
      <div className="files-path">{queued.file.name}</div>
      {queued.folder?.handle && !queued.chooseDestination && <div className="files-path">{queued.folder.name}</div>}
      <div className="files-actions">
        <button type="button" className="toolbar-button primary" disabled={pending} onClick={saveQueued}>
          {queued.folder?.handle && !queued.chooseDestination ? "Save in folder" :
            canChooseExportFile() && !queued.useDownload ? "Save as…" : "Download"}
        </button>
        <button type="button" className="toolbar-button" disabled={pending} onClick={() => { setQueued(undefined); setMessage(""); }}>Cancel</button>
      </div>
    </div>}
    {!folder && <p className="files-folder-drop">Drop a folder here</p>}
    {folder && <>
      <div className="files-path" aria-label="Current folder" title={view.trail.map(({ name }) => name).join("/")}>
        {view.trail.map(({ name }) => name).join(" / ")}
      </div>
      <input className="files-search" type="search" placeholder="Filter this folder" aria-label="Filter files"
        value={filter} onChange={(event) => setFilter(event.currentTarget.value)} />
      <label className="files-preview-volume">Preview volume
        <RangeSlider min={0} max={100} step={1} value={previewVolume} aria-label="Preview volume"
          onChange={event => changePreviewVolume(event.currentTarget.valueAsNumber)} />
        <span aria-hidden="true">{previewVolume}%</span>
      </label>
      <ul className="files-list files-folder-list" aria-label="Folder contents">
        {visible.map((entry) => entry.kind === "directory"
          ? <li key={`folder:${entry.folder.name}`}><button type="button" className="files-entry" disabled={pending}
            title={entry.folder.name} onClick={() => void run(() => show([...view.trail, entry.folder]), "Couldn't open that folder.")}>
            <span className="files-entry-icon" aria-hidden="true">›</span><span>{entry.folder.name}</span>
          </button></li>
          : <li className="files-audio-row" key={`file:${entry.name}`}><button type="button" className="files-entry" disabled={disabled || pending}
            draggable title={`${entry.name} · Click or drag to add`}
            onClick={() => onImport(entry.read)}
            onDragStart={(event) => onDragFile(event.dataTransfer, entry.read)} onDragEnd={onDragEnd}>
            <span className="files-entry-icon" aria-hidden="true">{isCardPreset(entry.name) ? "▣" : "♪"}</span><span>{entry.name}</span>
          </button>{!isCardPreset(entry.name) && !/\.midi?$/i.test(entry.name) && <button type="button" className="files-audition" disabled={disabled || pending}
            aria-label={`${auditionName === entry.name ? "Stop preview" : "Preview"} ${entry.name}`}
            title={auditionName === entry.name ? "Stop preview" : "Preview audio"}
            onClick={() => void preview(entry)}>{auditionName === entry.name ? "■" : "▶"}</button>}</li>)}
      </ul>
      {!visible.length && <p className="files-empty">{keyword ? "No matches." : "No audio files or folders here."}</p>}
    </>}
    {message && <p className="files-status" role="status">{message}</p>}
  </aside>;
}
