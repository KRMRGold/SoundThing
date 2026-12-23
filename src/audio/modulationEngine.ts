import * as Tone from "tone";
import { effectiveModulators, lfoSeed, modulationRouteKey, modulationTargetKey, modulationValueAt, parameterRegistry, phaseModulationValue,
  type ModulationClock, type ModulationRoute, type ModulationSourceSettings } from "./modulation";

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
  // Range override for JS-computed targets (e.g. Start/End in seconds
  // against the card's own duration) and a sink for their live value.
  min?: number;
  max?: number;
  apply?: (value: number) => void;
};

export type ModulationBinding = {
  route: ModulationRoute;
  clock: ModulationClock;
  settings: ModulationSourceSettings;
  binding: ParameterBinding;
  // Playhead sources read their live loop phase (0..1) through this;
  // envelope followers read their smoothed loudness (0..1) the same way.
  phase?: () => number;
};

type Connection = {
  node: AudioWorkletNode;
  params: AudioParam[];
  configuration: string;
  targetKey: string;
  retiring?: number;
};

type Contribution = { base: number; offset: number; gain: boolean; min: number; max: number };

export class ModulationEngine {
  private loading = false;
  private ready = false;
  private desired: ModulationBinding[] = [];
  private sources = new Map<string, ModulationSourceSettings>();
  private readonly connections = new Map<string, Connection>();
  // Playhead routes drive a ConstantSource offset (updated at tick rate)
  // into the same AudioParams the worklet offsets feed, so intrinsic
  // values and other routes' offsets keep summing normally.
  private readonly phaseConnections = new Map<string, {
    source: ConstantSourceNode; gains: GainNode[]; params: AudioParam[]; targetKey: string;
  }>();
  private readonly contributions = new Map<string, Map<string, Contribution>>();
  private timer: number | undefined;
  private lastEffective = "";

  constructor(private readonly context: BaseAudioContext) {}

  private publishAggregate(targetKey: string) {
    const parts = this.contributions.get(targetKey);
    if (!parts?.size) { publishFeedback(this.context, targetKey, undefined); return; }
    const [first] = parts.values();
    const offset = [...parts.values()].reduce((sum, part) => sum + part.offset, 0);
    const value = first.gain
      ? first.base + 20 * Math.log10(Math.max(1e-9, 1 + offset))
      : first.base + offset;
    publishFeedback(this.context, targetKey,
      Number.isFinite(value) ? Math.max(first.min, Math.min(first.max, value)) : undefined);
  }

  private setContribution(routeKey: string, targetKey: string, contribution: Contribution | undefined) {
    let parts = this.contributions.get(targetKey);
    if (!parts) { parts = new Map(); this.contributions.set(targetKey, parts); }
    if (contribution) parts.set(routeKey, contribution);
    else parts.delete(routeKey);
    this.publishAggregate(targetKey);
  }

  private dispose(key: string, connection: Connection) {
    window.clearTimeout(connection.retiring);
    connection.node.onprocessorerror = null;
    connection.node.port.onmessage = null;
    this.setContribution(key, connection.targetKey, undefined);
    connection.node.disconnect();
    connection.node.port.close();
    this.connections.delete(key);
  }

  private disposePhase(key: string, connection: { source: ConstantSourceNode; gains: GainNode[]; targetKey: string }) {
    this.setContribution(key, connection.targetKey, undefined);
    try { connection.source.stop(); } catch { /* already stopped */ }
    connection.source.disconnect();
    for (const gain of connection.gains) gain.disconnect();
    this.phaseConnections.delete(key);
  }

  private fail(error: unknown) {
    if (!unavailable.has(this.context)) console.warn("SoundThing modulation unavailable", error);
    reportUnavailable(this.context);
    for (const [key, connection] of this.connections) this.dispose(key, connection);
    for (const [key, connection] of this.phaseConnections) this.disposePhase(key, connection);
    this.stopTimer();
  }

  private async load() {
    if (this.loading || !this.context.audioWorklet || unavailable.has(this.context)) return;
    this.loading = true;
    try {
      await this.context.audioWorklet.addModule(workletURL.href);
      this.ready = true;
      this.reconcile();
    } catch (error) {
      this.fail(error);
    }
  }

  update(bindings: ModulationBinding[], sources: ReadonlyMap<string, ModulationSourceSettings> = new Map()) {
    this.desired = bindings;
    this.sources = new Map(sources);
    for (const { route, settings } of bindings) {
      if (!this.sources.has(route.sourceId)) this.sources.set(route.sourceId, settings);
    }
    if (unavailable.has(this.context)) return;
    if (!this.ready) {
      if (bindings.length) void this.load();
      return;
    }
    this.reconcile();
  }

  private stopTimer() {
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
  }

  // JS-computed targets (ADSR, Start/End, LFO rate/depth, formant
  // vowel/shift) and self-modulation need a UI-rate tick; pure AudioParam
  // routes keep running entirely in the worklet.
  private needsTick() {
    return this.desired.some(({ route, binding, settings }) => binding.apply || !binding.outputs.length
      || settings.type === "playhead" || settings.type === "envelope"
      || route.parameter === "lfoRate" || route.parameter === "lfoDepth" || route.parameter === "lfoSmooth");
  }

  private tick() {
    const clock = this.desired[0]?.clock;
    if (!clock) return;
    const time = this.context.currentTime;
    const links = this.desired.map(({ route }) => route);
    const envelopeValues = new Map<string, number>();
    for (const { route, settings, phase } of this.desired) {
      if (settings.type === "envelope" && phase) envelopeValues.set(route.sourceId, phase());
    }
    const effective = effectiveModulators(this.sources, links, clock, time, envelopeValues);
    // Effective settings only move when a modulator modulates another
    // (or itself); plain JS targets need no per-tick signature/reconcile.
    if (links.some(({ parameter }) => parameter === "lfoRate" || parameter === "lfoDepth" || parameter === "lfoSmooth")) {
      const signature = JSON.stringify([...effective].map(([id, settings]) => [id, settings]));
      if (signature !== this.lastEffective) {
        this.lastEffective = signature;
        this.reconcile(effective);
      }
    }
    // Aggregate JS targets per parameter so several modulators sum.
    const jsTargets = new Map<string, { base: number; offset: number; min: number; max: number; apply?: (value: number) => void }>();
    for (const { route, binding, phase } of this.desired) {
      const settings = effective.get(route.sourceId);
      if (!settings) continue;
      const isPhase = settings.type === "playhead" || settings.type === "envelope";
      if (binding.outputs.length && !binding.apply && !isPhase) continue;
      const spec = parameterRegistry[route.parameter];
      const min = binding.min ?? spec.min;
      const max = binding.max ?? spec.max;
      const value = binding.enabled === false || settings.bypass ? binding.base
        : isPhase ? phaseModulationValue(route, phase?.() ?? 0, binding.base, { min, max })
        : modulationValueAt(route, settings, binding.base, clock, time, { min, max });
      if (isPhase && binding.outputs.length) {
        const connection = this.phaseConnections.get(modulationRouteKey(route));
        if (connection) {
          const ceiling = binding.ceiling ?? max;
          const offset = binding.gain
            ? 10 ** ((value - binding.base) / 20) - 1
            : Math.min(value, ceiling) - Math.min(binding.base, ceiling);
          connection.source.offset.setTargetAtTime(offset, time, 0.01);
        }
      }
      const key = modulationTargetKey(route);
      const entry = jsTargets.get(key) ?? { base: binding.base, offset: 0, min, max, apply: binding.apply };
      entry.offset += value - binding.base;
      entry.apply ??= binding.apply;
      jsTargets.set(key, entry);
      this.setContribution(modulationRouteKey(route), key,
        { base: binding.base, offset: value - binding.base, gain: false, min, max });
    }
    for (const entry of jsTargets.values()) {
      entry.apply?.(Math.max(entry.min, Math.min(entry.max, entry.base + entry.offset)));
    }
  }

  private reconcile(effective?: Map<string, ModulationSourceSettings>) {
    if (unavailable.has(this.context) || !this.ready) return;
    const clock = this.desired[0]?.clock;
    const links = this.desired.map(({ route }) => route);
    const envelopeValues = new Map<string, number>();
    for (const { route, settings, phase } of this.desired) {
      if (settings.type === "envelope" && phase) envelopeValues.set(route.sourceId, phase());
    }
    const settingsBySource = effective ?? (clock
      ? effectiveModulators(this.sources, links, clock, this.context.currentTime, envelopeValues)
      : this.sources);
    const active = new Set<string>();
    try {
      for (const { route, clock: routeClock, binding } of this.desired) {
        if (!binding.outputs.length) continue;
        const sourceType = settingsBySource.get(route.sourceId)?.type;
        if (sourceType === "playhead" || sourceType === "envelope") {
          const key = modulationRouteKey(route);
          active.add(key);
          const existingPhase = this.phaseConnections.get(key);
          if (existingPhase && binding.outputs.length === existingPhase.params.length
            && binding.outputs.every(({ param }, index) => param === existingPhase.params[index])) continue;
          if (existingPhase) this.disposePhase(key, existingPhase);
          const source = this.context.createConstantSource();
          source.offset.value = 0;
          const gains = binding.outputs.map(({ param, factor }) => {
            const gain = this.context.createGain();
            gain.gain.value = factor;
            source.connect(gain).connect(param);
            return gain;
          });
          source.start();
          this.phaseConnections.set(key, { source, gains,
            params: binding.outputs.map(({ param }) => param), targetKey: modulationTargetKey(route) });
          continue;
        }
        const key = modulationRouteKey(route);
        const targetKey = modulationTargetKey(route);
        active.add(key);
        const settings = settingsBySource.get(route.sourceId);
        if (!settings) continue;
        const { min, max, scale } = parameterRegistry[route.parameter];
        const { base, outputs, ceiling = max, gain = false, enabled = true } = binding;
        const basePosition = scale === "log" ? Math.log(base / min) / Math.log(max / min) : (base - min) / (max - min);
        const factors = [...new Set(outputs.map(({ factor }) => factor))];
        const config = { base, basePosition, min, max, ceiling, scale, gain, enabled, clock: routeClock, settings, seed: lfoSeed(route.sourceId), strength: route.strength ?? 100, inverted: route.inverted ?? false, factors };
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
        this.connections.set(key, { node, params: outputs.map(({ param }) => param), configuration, targetKey });
        node.onprocessorerror = (event) => this.fail(event);
        node.port.onmessage = ({ data }) => {
          const connection = this.connections.get(key);
          if (connection?.node !== node || connection.retiring !== undefined) return;
          if (typeof data !== "number" || !Number.isFinite(data)) {
            this.setContribution(key, targetKey, undefined);
            return;
          }
          const offset = gain ? 10 ** ((data - base) / 20) - 1 : data - Math.min(base, ceiling);
          this.setContribution(key, targetKey, { base, offset, gain, min, max });
        };
        outputs.forEach(({ param, factor }) => node.connect(param, factors.indexOf(factor)));
      }
      for (const [key, connection] of this.phaseConnections) {
        if (!active.has(key)) this.disposePhase(key, connection);
      }
      for (const [key, connection] of this.connections) {
        if (active.has(key) || connection.retiring !== undefined) continue;
        this.setContribution(key, connection.targetKey, undefined);
        connection.node.port.postMessage(null);
        connection.retiring = window.setTimeout(() => this.dispose(key, connection), 50);
      }
      // Drop JS contributions for routes that no longer exist.
      const liveRoutes = new Set(this.desired.map(({ route }) => modulationRouteKey(route)));
      for (const [targetKey, parts] of this.contributions) {
        for (const routeKey of [...parts.keys()]) {
          if (!liveRoutes.has(routeKey) && !this.connections.has(routeKey) && !this.phaseConnections.has(routeKey)) {
            parts.delete(routeKey);
            this.publishAggregate(targetKey);
          }
        }
      }
    } catch (error) {
      this.fail(error);
      return;
    }
    if (this.needsTick() && this.desired.length) {
      if (this.timer === undefined) {
        this.tick();
        this.timer = window.setInterval(() => this.tick(), 33);
      }
    } else this.stopTimer();
  }
}
