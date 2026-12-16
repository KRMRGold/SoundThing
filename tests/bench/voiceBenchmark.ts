import * as Tone from "tone";
import { prepareLoopBuffer } from "../../src/audio/loopBuffer";
import { NoteVoiceBank } from "../../src/audio/noteVoices";

type Variant = "silence" | "native" | "toneTrimmed" | "toneFull";

const sampleRate = 48_000;
const full = new AudioBuffer({ length: 12 * sampleRate, sampleRate, numberOfChannels: 2 });
for (let channel = 0; channel < full.numberOfChannels; channel += 1) {
  const samples = full.getChannelData(channel);
  for (let i = 0; i < samples.length; i += 1) {
    const frequency = [440, 880, 1320, 1760][Math.floor(i / (3 * sampleRate))];
    samples[i] = 0.25 * Math.sin(2 * Math.PI * frequency * i / sampleRate);
  }
}
const trimmed = new AudioBuffer({ length: 3 * sampleRate, sampleRate, numberOfChannels: 2 });
for (let channel = 0; channel < full.numberOfChannels; channel += 1) {
  trimmed.copyToChannel(full.getChannelData(channel).subarray(3 * sampleRate, 6 * sampleRate), channel);
}

const bytes = (audio: AudioBuffer) => audio.length * audio.numberOfChannels * Float32Array.BYTES_PER_ELEMENT;
const median = (values: number[]) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function render(variant: Variant, polyphony: number, releaseAt: number, duration: number) {
  const context = new Tone.OfflineContext(2, duration, sampleRate);
  const destination = context.destination;
  const attack = 0.005;
  const release = 0.04;
  const startedAt = 0.02;
  const velocity = polyphony === 1 ? 0.5 : 0.025;
  const raw = context.rawContext as BaseAudioContext;
  const allocateAt = performance.now();
  const bank = variant === "native" ? new NoteVoiceBank(raw, full, {
    sampleStart: 3, sampleEnd: 6, polyphony, attack, release,
  }) : null;
  if (bank) Tone.connect(bank.output, destination);
  const sampler = variant === "toneTrimmed" || variant === "toneFull" ? new Tone.Sampler({
    context, urls: { C4: variant === "toneTrimmed" ? trimmed : full }, attack, release, curve: "linear",
  }).toDestination() : null;
  const noteNumbers = Array.from({ length: polyphony }, (_, index) => 60 - Math.floor(polyphony / 2) + index);
  const scheduleAt = performance.now();
  if (bank) {
    for (const note of noteNumbers) bank.noteOn(note, velocity, startedAt);
    bank.releaseAll(releaseAt);
  }
  if (sampler) {
    const notes = noteNumbers.map((note) => Tone.Frequency(note, "midi").toNote());
    sampler.triggerAttack(notes, startedAt, velocity);
    sampler.releaseAll(releaseAt);
  }
  const renderAt = performance.now();
  const buffer = await context.render(false);
  const wallMs = performance.now() - renderAt;
  const samples = buffer.getChannelData(0);
  bank?.dispose();
  sampler?.dispose();
  destination.dispose();
  context.dispose();
  buffer.dispose();
  return { samples, wallMs, setupMs: scheduleAt - allocateAt, scheduleMs: renderAt - scheduleAt };
}

export async function measureBatch(variant: Variant, repeats: number) {
  const measurements = [];
  for (let i = 0; i < repeats; i += 1) {
    const { wallMs, setupMs, scheduleMs } = await render(variant, 16, 1.54, 1.6);
    measurements.push({ wallMs, setupMs, scheduleMs });
  }
  return {
    wallMs: median(measurements.map((entry) => entry.wallMs)),
    setupMs: measurements.reduce((sum, entry) => sum + entry.setupMs, 0) / repeats,
    scheduleMs: measurements.reduce((sum, entry) => sum + entry.scheduleMs, 0) / repeats,
  };
}

function amplitude(samples: Float32Array, frequency: number, from: number, to: number) {
  const first = Math.round(from * sampleRate);
  const end = Math.round(to * sampleRate);
  let real = 0;
  let imaginary = 0;
  for (let i = first; i < end; i += 1) {
    const phase = 2 * Math.PI * frequency * i / sampleRate;
    real += samples[i] * Math.cos(phase);
    imaginary += samples[i] * Math.sin(phase);
  }
  return 2 * Math.hypot(real, imaginary) / (end - first);
}

export async function measureBehavior(variant: Variant) {
  const { samples } = await render(variant, 1, 3.4, 3.6);
  const first = samples.findIndex((sample) => Math.abs(sample) > 0.00004);
  return {
    detectedOnsetMs: first < 0 ? null : first / sampleRate * 1000,
    amplitude440: amplitude(samples, 440, 0.2, 0.4),
    amplitude880: amplitude(samples, 880, 0.2, 0.4),
    lateAmplitude880: amplitude(samples, 880, 3.12, 3.32),
  };
}

export function measureMemory() {
  const quarterCycle = 1 / (4 * 880);
  const sharpLoop = prepareLoopBuffer(full, 3 + quarterCycle, 6 - quarterCycle);
  const alignedLoop = prepareLoopBuffer(full, 3, 6);
  return {
    sharedSourceBytes: bytes(full),
    trimmedBytesPerBank: bytes(trimmed),
    sharpLoopBytesPerBank: sharpLoop ? bytes(sharpLoop.audio) : 0,
    alignedLoopBytesPerBank: alignedLoop ? bytes(alignedLoop.audio) : 0,
  };
}

export async function measureLookAhead() {
  await Tone.start();
  const context = Tone.getContext();
  const initial = context.lookAhead;
  try {
    return [initial, 0.01, 0].map((lookAhead) => {
      context.lookAhead = lookAhead;
      return { lookAhead, scheduledDelayMs: median(Array.from({ length: 100 }, () => (context.now() - context.immediate()) * 1000)) };
    });
  } finally {
    context.lookAhead = initial;
  }
}
