import { useCallback } from "react";
import { useStoreApi, useUpdateNodeInternals } from "@xyflow/react";

// React Flow schedules a frame for each call. Group all port updates from
// one React commit, keeping the workspace and appearance preview isolated.
const pending = new WeakMap<ReturnType<typeof useStoreApi>["getState"], Set<string>>();

export function useCardMeasurement() {
  const { getState } = useStoreApi();
  const update = useUpdateNodeInternals();
  return useCallback((id: string) => {
    const queued = pending.get(getState);
    if (queued) {
      queued.add(id);
      return;
    }
    const ids = new Set([id]);
    pending.set(getState, ids);
    queueMicrotask(() => {
      pending.delete(getState);
      update([...ids]);
    });
  }, [getState, update]);
}
