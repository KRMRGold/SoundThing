// Recent projects: names + timestamps, plus the File System Access
// handle when the browser gave us one (handles are structured-cloneable,
// so IndexedDB keeps them across reloads and a click can reopen the
// file directly). Download/input-picker projects have no handle; the UI
// prompts for the file again. Never stored in project files.
export type RecentProject = {
  name: string;
  at: number;
  handle?: FileSystemFileHandle;
};

export const maxRecentProjects = 10;

const DATABASE_NAME = "soundthing-recent-projects";
const STORE = "recent";

/** Newest first, deduped by name (case-insensitive), capped. */
export function mergeRecentProjects(
  current: RecentProject[],
  entry: RecentProject,
  max = maxRecentProjects,
): RecentProject[] {
  const key = entry.name.trim().toLocaleLowerCase();
  if (!key) return current.slice(0, max);
  return [entry, ...current.filter((item) => item.name.trim().toLocaleLowerCase() !== key)]
    .slice(0, max);
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

type StoredRecent = RecentProject & { key: string };

async function transact<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T> | undefined,
): Promise<T | undefined> {
  const database = await openDatabase();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      let result: T | undefined;
      if (request) request.onsuccess = () => { result = request.result; };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error ?? new Error("Recent projects storage was aborted."));
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function loadRecentProjects(): Promise<RecentProject[]> {
  try {
    const rows = await transact<StoredRecent[]>("readonly", (store) => store.getAll() as IDBRequest<StoredRecent[]>);
    return (rows ?? [])
      .filter((row) => row && typeof row.name === "string" && typeof row.at === "number")
      .map(({ name, at, handle }) => ({ name, at, handle: handle?.kind === "file" ? handle : undefined }))
      .sort((a, b) => b.at - a.at)
      .slice(0, maxRecentProjects);
  } catch {
    return [];
  }
}

export async function recordRecentProject(entry: RecentProject): Promise<RecentProject[]> {
  const next = mergeRecentProjects(await loadRecentProjects(), entry);
  try {
    await transact("readwrite", (store) => {
      store.clear();
      for (const item of next) {
        store.put({ ...item, key: item.name.trim().toLocaleLowerCase() } satisfies StoredRecent);
      }
      return undefined;
    });
  } catch {
    // Recents are a convenience; a storage failure must not fail a save/open.
  }
  return next;
}

export async function clearRecentProjects(): Promise<void> {
  try {
    await transact("readwrite", (store) => { store.clear(); return undefined; });
  } catch {
    // Same as above: clearing is best-effort.
  }
}
