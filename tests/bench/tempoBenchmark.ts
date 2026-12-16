import * as Tone from "tone";

const sampleRate = 24_000;
const rate = 0.75;
const start = 0.36;

type Fixture = "tone" | "beats";
function makeAudio(fixture: Fixture) {
  const audio = new AudioBuffer({ sampleRate, length: sampleRate * 2, numberOfChannels: 1 });
  const channel = audio.getChannelData(0);
  for (let frame = 0; frame < channel.length; frame += 1) {
    const time = frame / sampleRate;
    const phase = time % 0.5;
    channel[frame] = fixture === "tone" ? 0.4 * Math.sin(2 * Math.PI * 440 * time)
      : phase < 0.018 ? 0.8 * Math.sin(2 * Math.PI * 750 * phase) * (1 - phase / 0.018) : 0;
  }
  return audio;
}

async function render(method: string, fixture: Fixture, stretchModule?: string) {
  const audio = makeAudio(fixture);
  const duration = fixture === "tone" ? 3 : 22;
  const raw = new OfflineAudioContext(1, sampleRate * duration, sampleRate);
  const before = performance.now();
  let latency: number | undefined;
  let output: AudioBuffer;
  if (method === "repitch") {
    const source = raw.createBufferSource();
    source.buffer = audio;
    source.loop = true;
    source.playbackRate.value = rate;
    source.connect(raw.destination);
    source.start(start);
    output = await raw.startRendering();
  } else if (method === "grain") {
    const context = new Tone.OfflineContext(raw);
    const player = new Tone.GrainPlayer({ context, url: audio, loop: true, loopEnd: 2, playbackRate: rate }).toDestination();
    player.start(start);
    const rendered = await context.render(false);
    output = rendered.get()!;
    rendered.dispose();
    player.dispose();
    context.destination.dispose();
    context.dispose();
  } else if (stretchModule) {
    const { default: SignalsmithStretch } = await import(/* @vite-ignore */ stretchModule);
    const node = await SignalsmithStretch(raw, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
    node.connect(raw.destination);
    await node.addBuffers([audio.getChannelData(0).slice()]);
    latency = await node.latency();
    await node.schedule({ output: start, active: true, input: 0, rate, loopStart: 0, loopEnd: 2 });
    output = await raw.startRendering();
    node.disconnect();
  } else {
    throw new Error("Supply a local Signalsmith module path for the WASM probe.");
  }
  return { samples: output.getChannelData(0), wallMs: performance.now() - before, latency };
}

function dominantFrequency(data: Float32Array) {
  let best = 0;
  let strength = 0;
  for (let frequency = 300; frequency <= 470; frequency += 1) {
    let real = 0;
    let imaginary = 0;
    for (let frame = sampleRate; frame < sampleRate * 1.4; frame += 1) {
      const phase = 2 * Math.PI * frequency * frame / sampleRate;
      real += data[frame] * Math.cos(phase);
      imaginary += data[frame] * Math.sin(phase);
    }
    const magnitude = Math.hypot(real, imaginary);
    if (magnitude > strength) {
      best = frequency;
      strength = magnitude;
    }
  }
  return best;
}

export async function compare(method: string, stretchModule?: string) {
  const tone = await render(method, "tone", stretchModule);
  const beats = await render(method, "beats", stretchModule);
  const peaks: Array<number | null> = [];
  for (let beat = 0; beat < 32; beat += 1) {
    const expected = start + beat * (0.5 / rate);
    let peak = 0;
    let position = 0;
    for (let index = Math.max(0, Math.round((expected - 0.2) * sampleRate)); index < (expected + 0.2) * sampleRate; index += 1) {
      if (Math.abs(beats.samples[index]) > peak) {
        peak = Math.abs(beats.samples[index]);
        position = index;
      }
    }
    peaks.push(peak < 0.06 ? null : (position / sampleRate - expected) * 1000);
  }
  return { method, pitchHz: dominantFrequency(tone.samples), clickPeaksMs: peaks, beatRenderWallMs: beats.wallMs, latencySeconds: beats.latency };
}
