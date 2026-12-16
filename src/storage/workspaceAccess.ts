const workspaceLock = "soundthing-workspace";
const cleanupAttemptLock = "soundthing-cleanup-attempt";

function holdSharedLock(locks: LockManager) {
  let announce = (_acquired: boolean) => {};
  let release = () => {};
  const ready = new Promise<boolean>((resolve) => { announce = resolve; });
  const held = new Promise<void>((resolve) => { release = resolve; });
  const done = locks.request(workspaceLock, { mode: "shared" }, async () => {
    announce(true);
    await held;
  }).catch(() => { announce(false); });

  return {
    ready,
    close() {
      release();
      return done;
    },
  };
}

export function openWorkspaceAccess() {
  const locks = navigator.locks;
  let shared = locks ? holdSharedLock(locks) : null;
  let closed = false;

  return {
    ready: shared?.ready ?? Promise.resolve(false),
    async exclusively<T>(work: () => Promise<T>): Promise<T | null | undefined> {
      const current = shared;
      if (closed || !locks || !current || !await current.ready) return undefined;
      // Only one tab may release its shared lock to attempt cleanup at a time.
      return locks.request(cleanupAttemptLock, { ifAvailable: true }, async (attempt) => {
        if (!attempt || closed) return null;
        await current.close();
        try {
          return await locks.request(workspaceLock, { ifAvailable: true, mode: "exclusive" },
            (lock) => lock && !closed ? work() : null);
        } finally {
          if (!closed) {
            shared = holdSharedLock(locks);
            await shared.ready;
          }
        }
      });
    },
    close() {
      closed = true;
      void shared?.close();
    },
  };
}
