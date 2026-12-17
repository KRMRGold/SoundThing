import { encodeWave } from "./audio/sampleEditing";
import { defaultDelay, defaultFilter } from "./audio/routing";
import { defaultLfo } from "./audio/modulation";
import type { StoredSoundThing, WorkspaceSnapshot } from "./storage/workspace";

// First-run demo: a small playable setup (Pattern + effects + modulation)
// synthesized from scratch, so it needs no binary assets. Synthesis is
// deterministic (seeded noise), so repeat untouched loads dedupe by
// content hash instead of storing new orphan sources.

export type DemoAudio = { sourceId: string; sourceName: string; duration: number; waveform: number[] };
export type ManageDemoAudio = (blob: Blob, name: string) => Promise<DemoAudio | null>;

const rate = 48_000;
const seconds = 2; // 4 beats at the demo's 120 BPM

function pluck(samples: Float32Array, start: number, frequency: number, length: number,
  shape: "saw" | "sine", gain: number, decay: number) {
  const from = Math.floor(start * rate);
  const frames = Math.min(Math.floor(length * rate), samples.length - from);
  for (let i = 0; i < frames; i += 1) {
    const t = i / rate;
    const phase = (frequency * t) % 1;
    const wave = shape === "saw" ? 2 * phase - 1 : Math.sin(2 * Math.PI * frequency * t);
    // Gentle lowpass-ish smoothing for the saw via a one-pole on the fly
    // would need state; the exponential decay alone reads as a pluck.
    samples[from + i] += wave * gain * Math.exp(-t * decay);
  }
}

function bassLoop(): Blob {
  const samples = new Float32Array(seconds * rate);
  const notes = [55, 55, 82.41, 55, 65.41, 55, 98, 82.41]; // A1 pattern
  notes.forEach((frequency, index) => pluck(samples, index * 0.25, frequency, 0.25, "saw", 0.5, 9));
  return encodeWave([samples], rate);
}

function hatLoop(): Blob {
  const samples = new Float32Array(seconds * rate);
  let seed = 123456789;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 1073741824 - 1; };
  let previous = 0;
  for (let step = 0; step < 16; step += 1) {
    const from = Math.floor(step * 0.125 * rate);
    const accent = step % 4 === 2;
    const frames = Math.floor((accent ? 0.09 : 0.04) * rate);
    for (let i = 0; i < frames && from + i < samples.length; i += 1) {
      const noise = random();
      const high = noise - previous; // crude highpass
      previous = noise;
      samples[from + i] += high * (accent ? 0.34 : 0.18) * Math.exp(-i / rate * 90);
    }
  }
  return encodeWave([samples], rate);
}

function arpLoop(): Blob {
  const samples = new Float32Array(seconds * rate);
  const notes = [220, 261.63, 329.63, 440, 329.63, 261.63, 220, 196]; // A minor
  notes.forEach((frequency, index) => pluck(samples, index * 0.25, frequency, 0.5, "sine", 0.42, 5));
  return encodeWave([samples], rate);
}

function soundCard(id: string, audio: DemoAudio, name: string, color: StoredSoundThing["color"],
  position: { x: number; y: number }, volumeDb: number): StoredSoundThing {
  return {
    id, sourceId: audio.sourceId, sourceName: name, duration: audio.duration, waveform: audio.waveform,
    position, color, playbackRate: 1, volumeDb, loop: true,
    sampleStart: 0, sampleEnd: audio.duration, loopStart: 0, loopEnd: audio.duration,
  };
}

export async function buildDemoWorkspace(manage: ManageDemoAudio): Promise<WorkspaceSnapshot | null> {
  const [bass, hats, arp] = await Promise.all([
    manage(bassLoop(), "Demo bass.wav"),
    manage(hatLoop(), "Demo hats.wav"),
    manage(arpLoop(), "Demo arp.wav"),
  ]);
  if (!bass || !hats || !arp) return null;
  const column = (lengthBeats: number, cells: { cardId: string | null; beats: number }[]) =>
    ({ cells, lengthBeats });
  return {
    hasUnsavedChanges: false,
    masterBpm: 120,
    soundThings: [
      soundCard("demo-bass", bass, "Demo bass.wav", "blue", { x: 0, y: 0 }, -9),
      soundCard("demo-hats", hats, "Demo hats.wav", "gray", { x: 570, y: 0 }, -12),
      soundCard("demo-arp", arp, "Demo arp.wav", "pink", { x: 1140, y: 0 }, -9),
      {
        id: "demo-pattern", sourceId: "", sourceName: "Pattern 1", duration: 0, waveform: [],
        position: { x: 0, y: 540 }, color: "amber", playbackRate: 1, volumeDb: -6, loop: false,
        sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0, mode: "pattern",
        pattern: { columns: [
          column(8, [{ cardId: "demo-bass", beats: 4 }, { cardId: "demo-bass", beats: 4 }]),
          column(8, [{ cardId: "demo-hats", beats: 4 }, { cardId: "demo-hats", beats: 4 }]),
          // 6-beat column against the 8-beat columns: polymeter.
          column(6, [{ cardId: "demo-arp", beats: 4 }, { cardId: null, beats: 2 }]),
        ] },
      },
    ],
    routing: {
      filters: [{ id: "demo-filter", name: "Filter 1", position: { x: 570, y: 540 }, color: "blue",
        settings: { ...defaultFilter, cutoff: 900 } }],
      delays: [{ id: "demo-delay", name: "Delay 1", position: { x: 1140, y: 540 }, color: "pink",
        settings: { ...defaultDelay, beats: 0.75, feedback: 40, mix: 35 } }],
      routes: [
        { soundId: "demo-bass", filterId: "demo-filter" },
        { soundId: "demo-arp", filterId: "demo-delay" },
      ],
      masterSends: ["demo-arp"],
      modulators: [{ id: "demo-lfo", name: "LFO 1", position: { x: 570, y: 1080 }, color: "purple",
        settings: { ...defaultLfo, depth: 45 } }],
      modulations: [{ sourceId: "demo-lfo", targetId: "demo-filter", parameter: "cutoff", strength: 60 }],
    },
  };
}
