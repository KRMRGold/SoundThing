import { encodeWave } from "../../src/audio/sampleEditing";
import { detectOnsets } from "../../src/audio/drumRack";

const sampleRate = 48_000;
const originalBpm = 120;
const loopSeconds = 2;
const syllablePitch = 220;
const start = 0.35;
const plan = [{ bpm: 120, beats: 7 }, { bpm: 90, beats: 9 }, { bpm: 150, beats: 8 }];
const straightHits = [0, 0.5, 1, 1.5];
const swungHits = [0, 0.5, 0.791, 1, 1.5, 1.791];
const round = (value: number) => Number(value.toFixed(3));

type StretchNode = AudioWorkletNode & {
  latency(): Promise<number>;
  configure(options: { blockMs: number; intervalMs: number }): Promise<void>;
  addBuffers(channels: Float32Array[]): Promise<number>;
  schedule(options: { output: number; active: boolean; input: number; rate: number; loopStart: number; loopEnd: number }): Promise<void>;
};
type StretchFactory = (context: AudioContext, options: AudioWorkletNodeOptions) => Promise<StretchNode>;

const captureProcessor = `
  class PitchLockCapture extends AudioWorkletProcessor {
    constructor({ processorOptions: { channels, frames } }) {
      super();
      this.recording = Array.from({ length: channels }, () => new Float32Array(frames));
    }
    process([inputs], [outputs]) {
      const available = Math.min(outputs[0].length, this.recording[0].length - currentFrame);
      for (const [index, samples] of inputs.entries()) {
        this.recording[index].set(samples.subarray(0, available), currentFrame);
      }
      if (currentFrame + available < this.recording[0].length) return true;
      this.port.postMessage(this.recording, this.recording.map((samples) => samples.buffer));
      return false;
    }
  }
  registerProcessor("pitch-lock-capture", PitchLockCapture);
`;

function createFixture(voice: number, drumHits: number[]) {
  const audio = new Float32Array(sampleRate * loopSeconds);
  let hit = 0;
  for (let frame = 0; frame < audio.length; frame++) {
    const second = frame / sampleRate;
    if (voice % 2 === 0) {
      if (second >= drumHits[hit + 1]) hit++;
      const t = second - drumHits[hit];
      const attack = Math.sin(2 * Math.PI * (900 + 50 * voice) * t) * 0.82 * Math.exp(-t * 140);
      const body = Math.floor(drumHits[hit] * 2) % 2 === 0 ? Math.sin(2 * Math.PI * (63 * t - 35 * t * t))
        : Math.sin(2 * Math.PI * (168 * t + 110 * t * t)) * Math.sin(2 * Math.PI * 2240 * t);
      audio[frame] = attack + 0.25 * body * Math.exp(-t * 26);
    } else {
      const frequency = syllablePitch + (voice - 1) * 10;
      const phase = 2 * Math.PI * frequency * second;
      const vowel = 0.5 - 0.5 * Math.cos(Math.PI * 4 * second);
      audio[frame] = (0.24 + vowel * 0.04) * Math.sin(phase) + 0.09 * Math.sin(phase * 2)
        + (0.02 + vowel * 0.1) * Math.sin(phase * 3) + (0.08 - vowel * 0.06) * Math.sin(phase * 5);
    }
  }
  return audio;
}

type TempoSegment = {
  time: number;
  end: number;
  input: number;
  rate: number;
  grid: number[];
  bpm: number;
};

function hitTimes(hits: number[], time: number, end: number, input: number, rate: number) {
  return hits.flatMap((hit, index) => {
    const offset = (hit - input + loopSeconds) % loopSeconds;
    const length = (hits[index + 1] ?? loopSeconds) - hit;
    const times = [];
    for (let at = time + offset / rate; at < end - 1e-8; at += loopSeconds / rate) {
      times.push({ at, hit, length });
    }
    return times;
  }).sort((first, second) => first.at - second.at);
}

function scheduleDrums(context: AudioContext, buffer: AudioBuffer, output: AudioNode, { time, end, input, rate }: TempoSegment, markers: number[]) {
  const hits = hitTimes(markers, time, end, input, rate);
  for (const [index, { at, hit, length }] of hits.entries()) {
    const next = hits[index + 1]?.at ?? end;
    const duration = Math.min(length, next - at);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const tail = context.createGain();
    tail.gain.setValueAtTime(1, at);
    tail.gain.setValueAtTime(1, at + Math.max(0, duration - 0.003));
    tail.gain.linearRampToValueAtTime(0, at + duration);
    source.connect(tail).connect(output);
    source.onended = () => { source.disconnect(); tail.disconnect(); };
    source.start(at, hit, duration);
  }
}

function peakTime(samples: Float32Array, expected: number) {
  const lower = Math.round((expected - 0.075) * sampleRate);
  const upper = Math.round((expected + 0.075) * sampleRate);
  let peakFrame = lower;
  for (let frame = lower + 1; frame < upper; frame++) {
    if (Math.abs(samples[frame]) > Math.abs(samples[peakFrame])) peakFrame = frame;
  }
  return Math.abs(samples[peakFrame]) < 0.08 ? null : (peakFrame / sampleRate - expected) * 1000;
}

function estimatePitch(samples: Float32Array, second: number, expectedPitch: number) {
  let best = 0;
  let magnitude = 0;
  const from = Math.round(second * sampleRate);
  const frames = Math.round(sampleRate * 0.18);
  for (let hz = Math.round(expectedPitch * 0.68); hz <= expectedPitch * 1.35; hz++) {
    let real = 0;
    let imaginary = 0;
    for (let index = 0; index < frames; index += 6) {
      const radians = 2 * Math.PI * hz * index / sampleRate;
      const sample = samples[from + index] * Math.sin(Math.PI * index / frames) ** 2;
      real += sample * Math.cos(radians);
      imaginary += sample * Math.sin(radians);
    }
    if (Math.hypot(real, imaginary) > magnitude) {
      magnitude = Math.hypot(real, imaginary);
      best = hz;
    }
  }
  return magnitude > 1 ? best : null;
}

function quietWindows(samples: Float32Array, finish: number) {
  const size = Math.round(sampleRate * 0.02);
  let count = 0;
  for (let offset = Math.ceil((start + 0.05) * sampleRate); offset + size <= finish * sampleRate; offset += size) {
    let sum = 0;
    for (let frame = offset; frame < offset + size; frame++) sum += samples[frame] ** 2;
    if (Math.sqrt(sum / size) < 0.018) count++;
  }
  return count;
}

function waitForAudioTime(context: AudioContext, time: number) {
  return new Promise<void>((resolve) => {
    const check = () => {
      if (context.currentTime >= time) resolve();
      else setTimeout(check, Math.max(2, (time - context.currentTime) * 1000 - 8));
    };
    check();
  });
}

export async function runLivePitchLock(options: {
  method: "repitch" | "stretch" | "sliced"; voices: number; lead: number; blockMs?: number; swing?: boolean; exportAudio: boolean;
}) {
  const { method, voices, lead, blockMs, swing, exportAudio } = options;
  const drumHits = swing ? swungHits : straightHits;
  let finish = start;
  let inputPosition = 0;
  const changes: TempoSegment[] = plan.map(({ bpm, beats }) => {
    const time = finish;
    const input = inputPosition;
    const rate = bpm / originalBpm;
    finish += beats * 60 / bpm;
    const grid = hitTimes(drumHits, time, finish, input, rate).map(({ at }) => at);
    inputPosition = (inputPosition + beats * 60 / originalBpm) % loopSeconds;
    return { time, end: finish, input, rate, grid, bpm };
  });
  const frames = Math.ceil((finish + 0.12) * sampleRate);
  const context = new AudioContext({ sampleRate, latencyHint: "interactive" });
  const workletUrl = URL.createObjectURL(new Blob([captureProcessor], { type: "text/javascript" }));
  try {
    await context.suspend();
    if (context.sampleRate !== sampleRate) throw new Error(`Expected ${sampleRate} Hz, got ${context.sampleRate} Hz.`);
    await context.audioWorklet.addModule(workletUrl);
    const capture = new AudioWorkletNode(context, "pitch-lock-capture", {
      channelCount: voices, channelCountMode: "explicit", outputChannelCount: [1],
      processorOptions: { channels: voices, frames },
    });
    const samplesPromise = new Promise<Float32Array[]>((resolve, reject) => {
      capture.port.onmessage = ({ data }) => resolve(data);
      capture.onprocessorerror = () => reject(new Error("Live audio capture failed."));
    });
    const merger = context.createChannelMerger(voices);
    merger.connect(capture).connect(context.destination);
    const stretchUrl = "/bench-signalsmith.mjs";
    const stretch: StretchFactory | undefined = method === "repitch" ? undefined : (await import(/* @vite-ignore */ stretchUrl)).default;
    const stretchers: StretchNode[] = [];
    const repitched: AudioBufferSourceNode[] = [];
    const slicedDrums: { buffer: AudioBuffer; output: GainNode; markers: number[] }[] = [];
    for (let voice = 0; voice < voices; voice++) {
      const fixture = createFixture(voice, drumHits);
      if (method === "sliced" && voice % 2 === 0) {
        const buffer = context.createBuffer(1, fixture.length, sampleRate);
        buffer.getChannelData(0).set(fixture);
        const output = context.createGain();
        output.connect(merger, 0, voice);
        slicedDrums.push({ buffer, output, markers: [0, ...detectOnsets([fixture], sampleRate, 0, loopSeconds, 50)] });
      } else if (stretch) {
        const node = await stretch(context, { numberOfInputs: 0, outputChannelCount: [1] });
        if (blockMs !== undefined) await node.configure({ blockMs, intervalMs: blockMs / 4 });
        await node.addBuffers([fixture]);
        node.connect(merger, 0, voice);
        stretchers.push(node);
      } else {
        const source = context.createBufferSource();
        source.buffer = context.createBuffer(1, fixture.length, sampleRate);
        source.buffer.getChannelData(0).set(fixture);
        source.loop = true;
        source.connect(merger, 0, voice);
        repitched.push(source);
      }
    }
    const schedule = async (segment: TempoSegment) => {
      const { time, input, rate } = segment;
      for (const { buffer, output, markers } of slicedDrums) scheduleDrums(context, buffer, output, segment, markers);
      for (const source of repitched) source.playbackRate.setValueAtTime(rate, time);
      await Promise.all(stretchers.map((node) => node.schedule({
        output: time, active: true, input, rate, loopStart: 0, loopEnd: loopSeconds,
      })));
    };
    const latency = await stretchers[0]?.latency();
    await schedule(changes[0]);
    for (const source of repitched) source.start(start);
    const before = performance.now();
    await context.resume();
    const notices: number[] = [];
    for (const change of changes.slice(1)) {
      await waitForAudioTime(context, change.time - lead);
      notices.push(round((change.time - context.currentTime) * 1000));
      await schedule(change);
    }
    const samples = await samplesPromise;
    const elapsedMs = performance.now() - before;
    const byTempo = changes.map(({ bpm, grid, time }) => {
      const peaks = samples.filter((_, track) => track % 2 === 0).map((track) => grid.map((beat) => peakTime(track, beat)));
      const measured = peaks.flatMap((track) => track.filter((value): value is number => value !== null));
      const spread = grid.map((_, index) => {
        const beat = peaks.map((track) => track[index]).filter((value): value is number => value !== null);
        return beat.length ? Math.max(...beat) - Math.min(...beat) : 0;
      });
      const pitches = samples.flatMap((track, index) => index % 2 === 0 ? [] : [estimatePitch(track, time + 0.55, syllablePitch + (index - 1) * 10)]);
      return {
        bpm, pitches, hitsMissed: peaks.length * grid.length - measured.length,
        expectedHits: peaks.length * grid.length,
        peakErrorMs: measured.length ? [round(Math.min(...measured)), round(Math.max(...measured))] : null,
        maxDrumSpreadMs: round(Math.max(...spread)),
      };
    });
    const silence = samples.flatMap((track, index) => index % 2 === 0 ? [] : [quietWindows(track, finish)]);
    let audio: string | undefined;
    if (exportAudio) {
      const mix = Float32Array.from(samples[0].subarray(0, Math.round(finish * sampleRate)), (sample, frame) => sample * 0.55 + samples[1][frame] * 0.85);
      const wav = encodeWave([mix], sampleRate);
      audio = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(wav);
      });
    }
    return { method, voices, blockMs, swing, noticesMs: notices, latency, detectedMarkers: slicedDrums.map(({ markers }) => markers),
      sampleRate: context.sampleRate, elapsedMs: round(elapsedMs),
      audioMs: round(frames * 1000 / sampleRate), quietVocalWindows: silence, byTempo, audio };
  } finally {
    URL.revokeObjectURL(workletUrl);
    await context.close();
  }
}
