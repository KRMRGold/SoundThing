export const cardAudioType = "application/x-soundthing-card";
export const folderAudioType = "application/x-soundthing-folder-file";
export const deviceDragType = "application/x-soundthing-device";
const padAudioType = "application/x-soundthing-pad";

export function dragCardAudio(data: DataTransfer, id: string, pad?: number) {
  data.setData(cardAudioType, id);
  if (pad !== undefined) data.setData(padAudioType, String(pad));
  data.effectAllowed = "copy";
}

export function readDraggedPad(data: DataTransfer) {
  const value = data.getData(padAudioType);
  if (!value) return undefined;
  const pad = Number(value);
  return Number.isInteger(pad) && pad >= 0 ? pad : undefined;
}

export function carriesAudio(data: DataTransfer) {
  return data.types.includes(cardAudioType) || data.types.includes("Files");
}

const padSequenceType = "application/x-soundthing-pad-sequence";

/** Drag every audible pad, in order, as one waveform (drop on the canvas). */
export function dragPadSequence(data: DataTransfer, id: string) {
  data.setData(cardAudioType, id);
  data.setData(padSequenceType, id);
  data.effectAllowed = "copy";
}

export function carriesPadSequence(data: DataTransfer) {
  return data.types.includes(padSequenceType);
}
