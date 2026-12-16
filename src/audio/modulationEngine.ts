import * as Tone from "tone";
import { lfoSeed, modulationTargetKey, parameterRegistry, type ModulationClock, type ModulationRoute, type ModulatorSettings } from "./modulation";

const workletURL = new URL("./modulation.worklet.js?no-inline", import.meta.url);
const unavailable = new WeakSet<BaseAudioContext>();
const listeners = new Set<() => void>();

// Live feedback is per target and per audio context. It never edits persisted
// settings, and only subscribers for the affected control are notified.
type Feedback = { values: Map<string, number>; listeners: Map<string, Set<() => void>> };
const feedback = new WeakMap<BaseAudioContext, Feedback>();
function feedbackFor(context: BaseAudioContext) {
  let state = feedback.get(context);
  if (!state) { state = { values: new Map(), listeners: new Map() }; feedback.set(context, state); }
  return state;
}
function publishFeedback(context: BaseAudioContext, key: string, value: number | undefined) {
  const state = feedbackFor(context);
  if (state.values.get(key) === value) return;
  if (value === undefined) state.values.delete(key);
  else state.values.set(key, value);
  state.listeners.get(key)?.forEach(listener => listener());
}
export function readModulationFeedback(key: string) {
  return feedbackFor(Tone.getContext().rawContext as BaseAudioContext).values.get(key);
}
export function subscribeModulationFeedback(key: string, listener: () => void) {
  const state = feedbackFor(Tone.getContext().rawContext as BaseAudioContext);
  const listeners = state.listeners.get(key) ?? new Set<() => void>();
  state.listeners.set(key, listeners);
  listeners.add(listener);
  return () => { listeners.delete(listener); if (!listeners.size) state.listeners.delete(key); };
}

function reportUnavailable(context: BaseAudioContext) {
  if (unavailable.has(context)) return;
  unavailable.add(context);
  for (const listen of listeners) listen();
}

export function isModulationAvailable() {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  return Boolean(context.audioWorklet) && !unavailable.has(context);
}

export function subscribeModulationAvailability(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export type ParameterBinding = {
  base: number;
  outputs: { param: AudioParam; factor: number }[];
  gain?: boolean;
  ceiling?: number;
  enabled?: boolean;
};

export type ModulationBinding = {
  route: ModulationRoute;
  clock: ModulationClock;
  settings: ModulatorSettings;
  binding: ParameterBinding;
};

type Connection = {
  node: AudioWorkletNode;
  params: AudioParam[];
  configuration: string;
  retiring?: number;
};

export class ModulationEngine {
  private loading = false;
  private ready = false;
  private desired: ModulationBinding[] = [];
  private readonly connections = new Map<string, Connection>();

  constructor(private readonly context: BaseAudioContext) {}

  private dispose(key: string, connection: Connection) {
    window.clearTimeout(connection.retiring);
    connection.node.onprocessorerror = null;
    connection.node.port.onmessage = null;
    publishFeedback(this.context, key, undefined);
    connection.node.disconnect();
    connection.node.port.close();
    this.connections.delete(key);
  }

  private fail(error: unknown) {
    if (!unavailable.has(this.context)) console.warn("SoundThing modulation unavailable", error);
    reportUnavailable(this.context);
    for (const [key, connection] of this.connections) this.dispose(key, connection);
  }

  private async load() {
    if (this.loading || !this.context.audioWorklet || unavailable.has(this.context)) return;
    this.loading = true;
    try {
      await this.context.audioWorklet.addModule(workletURL.href);
      this.ready = true;
      this.update(this.desired);
    } catch (error) {
      this.fail(error);
    }
  }

  update(bindings: ModulationBinding[]) {
    this.desired = bindings;
    if (unavailable.has(this.context)) return;
    if (!this.ready) {
      if (bindings.length) void this.load();
      return;
    }

    const active = new Set<string>();
    try {
      for (const { route, clock, settings, binding } of bindings) {
        const key = modulationTargetKey(route);
        active.add(key);
        const { min, max, scale } = parameterRegistry[route.parameter];
        const { base, outputs, ceiling = max, gain = false, enabled = true } = binding;
        const basePosition = scale === "log" ? Math.log(base / min) / Math.log(max / min) : (base - min) / (max - min);
        const factors = [...new Set(outputs.map(({ factor }) => factor))];
        const config = { base, basePosition, min, max, ceiling, scale, gain, enabled, clock, settings, seed: lfoSeed(route.sourceId), strength: route.strength ?? 100, inverted: route.inverted ?? false, factors };
        const configuration = JSON.stringify(config);
        const existing = this.connections.get(key);
        if (existing && outputs.length === existing.params.length && outputs.every(({ param }, index) => param === existing.params[index])) {
          if (existing.configuration !== configuration || existing.retiring !== undefined) {
            window.clearTimeout(existing.retiring);
            existing.retiring = undefined;
            existing.node.port.postMessage(config);
            existing.configuration = configuration;
          }
          continue;
        }

        if (existing) this.dispose(key, existing);
        const node = Tone.getContext().createAudioWorkletNode("soundthing-modulation", {
          numberOfInputs: 0,
          numberOfOutputs: factors.length,
          outputChannelCount: factors.map(() => 1),
          processorOptions: config,
        });
        this.connections.set(key, { node, params: outputs.map(({ param }) => param), configuration });
        node.onprocessorerror = (event) => this.fail(event);
        node.port.onmessage = ({ data }) => {
          const connection = this.connections.get(key);
          if (connection?.node !== node || connection.retiring !== undefined) return;
          publishFeedback(this.context, key, typeof data === "number" && Number.isFinite(data) ? data : undefined);
        };
        outputs.forEach(({ param, factor }) => node.connect(param, factors.indexOf(factor)));
      }
      for (const [key, connection] of this.connections) {
        if (active.has(key) || connection.retiring !== undefined) continue;
        publishFeedback(this.context, key, undefined);
        connection.node.port.postMessage(null);
        connection.retiring = window.setTimeout(() => this.dispose(key, connection), 50);
      }
    } catch (error) {
      this.fail(error);
    }
  }
}
