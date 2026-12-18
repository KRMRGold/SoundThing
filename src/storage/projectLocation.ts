type PickerOptions = {
  id: string;
  types: { description: string; accept: Record<string, string[]> }[];
};

const picker = window as Window & {
  showOpenFilePicker?: (options: PickerOptions) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: PickerOptions & { suggestedName: string }) => Promise<FileSystemFileHandle>;
};

export const canOpenProjectFile = typeof picker.showSaveFilePicker === "function" && typeof picker.showOpenFilePicker === "function";

export function projectBaseName(filename: string) {
  return filename.trim().replace(/\.(soundthing|zip)$/i, "").trim();
}

export function suggestedProjectName(currentName: string | undefined, saveAs: boolean) {
  if (currentName) return projectBaseName(currentName) + (saveAs ? "-copy" : "");
  const today = new Date();
  const day = String(today.getDate()).padStart(2, "0");
  const month = today.toLocaleDateString("en-US", { month: "short" }).toLowerCase();
  return `soundthing ${day} ${month} ${today.getFullYear()}`;
}

function projectOptions(extensions: string[]): PickerOptions {
  return { id: "soundthing-project", types: [{ description: "SoundThing project", accept: { "application/zip": extensions } }] };
}

export async function chooseProjectToOpen() {
  const [handle] = await picker.showOpenFilePicker!(projectOptions([".soundthing", ".zip"]));
  return handle;
}

export async function chooseProjectToSave(suggestedName: string) {
  try {
    return await picker.showSaveFilePicker?.({ ...projectOptions([".soundthing"]), suggestedName });
  } catch (error) {
    // Some embedded browsers expose the picker but block opening it.
    if (error instanceof DOMException && error.name === "SecurityError") return undefined;
    throw error;
  }
}

export async function requestProjectReadAccess(handle: FileSystemFileHandle) {
  const file = handle as FileSystemFileHandle & {
    queryPermission?: (options: { mode: "read" }) => Promise<PermissionState>;
    requestPermission?: (options: { mode: "read" }) => Promise<PermissionState>;
  };
  if (file.queryPermission && await file.queryPermission({ mode: "read" }) === "granted") return true;
  if (!file.requestPermission) return true;
  return await file.requestPermission({ mode: "read" }) === "granted";
}

export async function requestProjectWriteAccess(handle: FileSystemFileHandle) {
  const file = handle as FileSystemFileHandle & {
    requestPermission?: (options: { mode: "readwrite" }) => Promise<PermissionState>;
  };
  if (file.requestPermission && await file.requestPermission({ mode: "readwrite" }) !== "granted") {
    throw new Error(`Allow write access to ${handle.name}, or choose Save As in Settings.`);
  }
}
