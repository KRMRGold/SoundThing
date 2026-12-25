// Un-made New Sound card state: tool, generator settings, the drawn
// waveform, and a staged audio file (stored as a managed audio source).
// Persisted on blank cards so a reload or project round-trip keeps work
// that has not been turned into a sample card yet.
export const creationTools = ["draw", "record", "live", "tone", "noise", "file"] as const;
export type CreationTool = typeof creationTools[number];
export const toneShapes = ["Sine", "Triangle", "Square", "Sawtooth"] as const;
export const noiseShapes = ["White noise", "Pink noise", "Brown noise"] as const;
export const drawingPoints = 512;

export type StagedCreationFile = {
  sourceId: string;
  name: string;
  duration: number;
  waveform: number[];
  /** Import tempo (known/detected BPM) carried until Make sample card. */
  detectedTempo?: { bpm: number; beatOrigin: number; confidence: number;
    source?: "filename" | "metadata" | "detected" };
};

export type CreationState = {
  tool: CreationTool;
  toneShape: typeof toneShapes[number];
  noiseShape: typeof noiseShapes[number];
  seconds: number;
  frequency: number;
  drawing: number[];
  staged?: StagedCreationFile;
};

export const defaultCreationState: CreationState = {
  tool: "draw",
  toneShape: "Sine",
  noiseShape: "White noise",
  seconds: 1,
  frequency: 261.63,
  drawing: [],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isCreationState(value: unknown): value is CreationState {
  if (!isRecord(value)) return false;
  const staged = value.staged;
  return creationTools.includes(value.tool as CreationTool)
    && toneShapes.includes(value.toneShape as typeof toneShapes[number])
    && noiseShapes.includes(value.noiseShape as typeof noiseShapes[number])
    && typeof value.seconds === "number" && value.seconds >= 0.02 && value.seconds <= 30
    && typeof value.frequency === "number" && value.frequency >= 20 && value.frequency <= 12_000
    && Array.isArray(value.drawing) && (value.drawing.length === 0 || value.drawing.length === drawingPoints)
    && value.drawing.every((point) => typeof point === "number" && Number.isFinite(point) && point >= -1 && point <= 1)
    && (staged === undefined || (isRecord(staged)
      && typeof staged.sourceId === "string" && staged.sourceId.length > 0
      && typeof staged.name === "string"
      && typeof staged.duration === "number" && Number.isFinite(staged.duration) && staged.duration > 0
      && Array.isArray(staged.waveform)
      && staged.waveform.every((point) => typeof point === "number" && Number.isFinite(point))
      && (staged.detectedTempo === undefined || (isRecord(staged.detectedTempo)
        && typeof staged.detectedTempo.bpm === "number"
        && staged.detectedTempo.bpm >= 20 && staged.detectedTempo.bpm <= 400
        && typeof staged.detectedTempo.beatOrigin === "number"
        && Number.isFinite(staged.detectedTempo.beatOrigin) && staged.detectedTempo.beatOrigin >= 0
        && typeof staged.detectedTempo.confidence === "number"
        && staged.detectedTempo.confidence >= 0 && staged.detectedTempo.confidence <= 1
        && (staged.detectedTempo.source === undefined
          || ["filename", "metadata", "detected"].includes(staged.detectedTempo.source as string))))));
}

// Returns undefined for the untouched default so blank cards stay lean in
// storage and older project formats remain usable until something is made.
export function normalizeCreationState(value: unknown): CreationState | undefined {
  if (!isCreationState(value)) return undefined;
  const drawing = value.drawing.some((point) => point !== 0)
    ? value.drawing.map((point) => Math.round(point * 10000) / 10000)
    : [];
  const state: CreationState = { ...value, drawing };
  const untouched = state.tool === defaultCreationState.tool
    && state.toneShape === defaultCreationState.toneShape
    && state.noiseShape === defaultCreationState.noiseShape
    && state.seconds === defaultCreationState.seconds
    && state.frequency === defaultCreationState.frequency
    && drawing.length === 0 && !state.staged;
  return untouched ? undefined : state;
}
