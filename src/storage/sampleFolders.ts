import { audioExtensions, isCardPreset, writeFile } from "./fileAccess";

const isListedFile = (name: string) => audioExtensions.test(name) || isCardPreset(name) || /\.midi?$/i.test(name);

export type FolderEntry =
  | { kind: "file"; name: string; read: () => Promise<File> }
  | { kind: "directory"; folder: SampleFolder };

export type SampleFolder = {
  name: string;
  read: () => Promise<FolderEntry[]>;
  snapshot?: true;
  handle?: FileSystemDirectoryHandle;
};

const folderPicker = window as Window & {
  showDirectoryPicker?: (options: { id: string; mode: "read"; startIn?: FileSystemDirectoryHandle }) => Promise<FileSystemDirectoryHandle>;
};

export function canChooseSampleFolder() {
  return typeof folderPicker.showDirectoryPicker === "function";
}

function values(handle: FileSystemDirectoryHandle) {
  const directory = handle as FileSystemDirectoryHandle & { values(): AsyncIterableIterator<FileSystemHandle> };
  return directory.values();
}

function openFolder(handle: FileSystemDirectoryHandle): SampleFolder {
  return {
    name: handle.name,
    handle,
    async read() {
      const entries: FolderEntry[] = [];
      for await (const entry of values(handle)) {
        if (entry.kind === "directory") {
          entries.push({ kind: "directory", folder: openFolder(entry as FileSystemDirectoryHandle) });
        } else if (isListedFile(entry.name)) {
          entries.push({ kind: "file", name: entry.name, read: () => (entry as FileSystemFileHandle).getFile() });
        }
      }
      return entries;
    },
  };
}

export async function chooseSampleFolder(startIn?: FileSystemDirectoryHandle) {
  const handle = await folderPicker.showDirectoryPicker?.({ id: "soundthing-samples", mode: "read", startIn });
  return handle && openFolder(handle);
}

function openDroppedFolder(directory: FileSystemDirectoryEntry): SampleFolder {
  return {
    name: directory.name,
    async read() {
      const reader = directory.createReader();
      const entries: FolderEntry[] = [];
      // Chromium may return only the first 100 entries per call.
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
        if (!batch.length) return entries;
        for (const entry of batch) {
          if (entry.isDirectory) {
            entries.push({ kind: "directory", folder: openDroppedFolder(entry as FileSystemDirectoryEntry) });
          } else if (entry.isFile && isListedFile(entry.name)) {
            const file = entry as FileSystemFileEntry;
            entries.push({ kind: "file", name: file.name, read: () => new Promise<File>((resolve, reject) => file.file(resolve, reject)) });
          }
        }
      }
    },
  };
}

export function readDroppedFolder(items: DataTransferItemList) {
  for (const item of items) {
    if (item.kind !== "file") continue;
    const entry = item.webkitGetAsEntry?.();
    if (entry?.isDirectory) {
      const directory = entry as FileSystemDirectoryEntry;
      const nativeItem = item as DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> };
      return nativeItem.getAsFileSystemHandle?.()
        .then((handle) => handle?.kind === "directory" ? openFolder(handle as FileSystemDirectoryHandle) : openDroppedFolder(directory))
        .catch(() => openDroppedFolder(directory)) ?? Promise.resolve(openDroppedFolder(directory));
    }
  }
}

type ChosenFolder = { name: string; folders: Map<string, ChosenFolder>; files: File[] };

function browseChosenFolder(directory: ChosenFolder): SampleFolder {
  return {
    name: directory.name,
    snapshot: true,
    async read() {
      const entries: FolderEntry[] = [];
      for (const child of directory.folders.values()) {
        entries.push({ kind: "directory", folder: browseChosenFolder(child) });
      }
      for (const file of directory.files) {
        entries.push({ kind: "file", name: file.name, read: async () => file });
      }
      return entries;
    },
  };
}

export function readChosenFolder(files: FileList): SampleFolder | undefined {
  const rootName = files[0]?.webkitRelativePath.split("/")[0];
  if (!rootName) return;
  const root: ChosenFolder = { name: rootName, folders: new Map(), files: [] };
  for (const file of files) {
    const path = file.webkitRelativePath.split("/");
    if (path.length < 2 || path[0] !== rootName) continue;
    let directory = root;
    for (const name of path.slice(1, -1)) {
      let child = directory.folders.get(name);
      if (!child) {
        child = { name, folders: new Map(), files: [] };
        directory.folders.set(name, child);
      }
      directory = child;
    }
    if (isListedFile(file.name)) directory.files.push(file);
  }
  return browseChosenFolder(root);
}

type FolderPermissions = FileSystemDirectoryHandle & {
  queryPermission?: (options: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (options: { mode: "readwrite" }) => Promise<PermissionState>;
};

export async function canWriteFolder(handle: FileSystemDirectoryHandle) {
  return await (handle as FolderPermissions).queryPermission?.({ mode: "readwrite" }) === "granted";
}

export async function allowFolderWrites(handle: FileSystemDirectoryHandle) {
  const directory = handle as FolderPermissions;
  if (directory.requestPermission && await directory.requestPermission({ mode: "readwrite" }) !== "granted") {
    throw new DOMException("Folder write access was denied.", "NotAllowedError");
  }
}

export async function writeFolderExport(folder: FileSystemDirectoryHandle, name: string, contents: Blob) {
  const save = async () => {
    const existing = new Set<string>();
    for await (const entry of values(folder)) existing.add(entry.name.toLowerCase());
    const extension = name.lastIndexOf(".");
    let filename = name;
    for (let index = 2; existing.has(filename.toLowerCase()); index++) {
      filename = `${name.slice(0, extension)}-${index}${name.slice(extension)}`;
    }
    const file = await folder.getFileHandle(filename, { create: true });
    await writeFile(file, contents);
    return filename;
  };
  return navigator.locks ? navigator.locks.request("soundthing-folder-export", save) : save();
}
