export const audioExtensions = /\.(wav|mp3|ogg|oga|flac|m4a|aac|aiff?)$/i;
export const cardPresetExtension = ".soundthing-card";
export const isCardPreset = (name: string) => name.toLowerCase().endsWith(cardPresetExtension);

export type FileExport = { name: string; contents: () => Blob | Promise<Blob> };

export function exportName(sourceName: string, extension: string) {
  const base = sourceName.replace(audioExtensions, "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim()
    .slice(0, 100).replace(/[. ]+$/, "");
  return (base || "SoundThing") + extension;
}

const exportPicker = globalThis as typeof globalThis & {
  showSaveFilePicker?: (options: { id: string; suggestedName: string; startIn?: FileSystemDirectoryHandle;
    types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;
};

export function chooseExportFile(name: string, startIn?: FileSystemDirectoryHandle) {
  const preset = isCardPreset(name);
  return exportPicker.showSaveFilePicker?.({
    id: "soundthing-export", suggestedName: name, startIn,
    types: [preset ? { description: "SoundThing card", accept: { "application/zip": [cardPresetExtension] } }
      : { description: "WAV audio", accept: { "audio/wav": [".wav"] } }],
  });
}

export function canChooseExportFile() {
  return typeof exportPicker.showSaveFilePicker === "function";
}

export function isAudioFile({ name, type }: Pick<File, "name" | "type">) {
  return type.startsWith("audio/") || audioExtensions.test(name);
}

export async function writeFile(handle: FileSystemFileHandle, contents: Blob) {
  const options = { keepExistingData: false, mode: "exclusive" } as const;
  const stream = await handle.createWritable(options);
  try {
    await stream.write(contents);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
}

export function downloadFile(contents: Blob, filename: string) {
  const url = URL.createObjectURL(contents);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
