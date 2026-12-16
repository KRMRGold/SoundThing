import { createContext } from "react";
import type { useLoopCapture } from "./useLoopCapture";

type OverdubInput = { id: string; label: string };

export const loopCaptureContext = createContext<Omit<ReturnType<typeof useLoopCapture>, "active"> & {
  inputs: OverdubInput[];
}>({
  status: null,
  notice: null,
  inputs: [],
  start: async () => {},
  cancel: () => {},
  stop: () => {},
  retry: () => {},
});
