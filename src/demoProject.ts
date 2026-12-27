import { encodeWave } from "./audio/sampleEditing";
import { defaultDelay, defaultFilter } from "./audio/routing";
import { defaultLfo } from "./audio/modulation";
import { defaultModulationFx } from "./audio/utilityFx";
import { defaultMorph } from "./audio/morph";
import { defaultTape } from "./audio/tape";
import { defaultShuffler } from "./audio/shuffler";
import { defaultGranulator } from "./audio/granulator";
import { defaultInstrument } from "./audio/instrumentSettings";
import type { StoredSoundThing, WorkspaceSnapshot } from "./storage/workspace";
import type { PatternCell } from "./audio/patternCard";

// First-run demo: a small playable setup for the current app — merged
// sound cards (loops + keys on the same card), a Dream Pluck device
// (pluck + Delay + Granulator behind macro knobs; double-click to open,
// right-click it to Print to Sound, Make synth on the pluck inside),
// nested Chains (swing/seeded Chance/step region) with parallel
// lanes and repeats, Scenes that auto-advance Intro → Groove → Full,
// a 12-step Sequencer piano-roll melody on the pluck (polymeter
// against the 16-step rows), restarting the drum rack groove and
// sending only offbeats into the Delay (tails ring), Tape on
// reversed hats, a Slicer + Chorus on the arp (which also carries
// its own embedded Sequence), DJ decks crossfading bass+drums
// against hats+arp, Morph XY over filter/slicer, SYNC'd bass with
// section automation, arp Playhead + pitched head, a pitched
// per-pad clap roll in the rack, Looper granulator, effect/event
// wires and an LFO.
// Synthesized from scratch, so it needs no binary assets; synthesis
// is deterministic (seeded noise), so repeat untouched loads dedupe by
// content hash instead of storing new orphan sources.
//
// Layout is poles-friendly: x on the 120px grid, rows spaced so card
// bottoms land near pole tops (480px pitch) when the Poles background
// is on, and named color groups so Arrange keeps the same families.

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

// One A3 note for the keys/Sequencer card: sine fundamental + a little
// saw harmonic, decaying over the full 2s region so the ADSR has
// something to shape at any pitch.
function pluckNote(): Blob {
  const samples = new Float32Array(seconds * rate);
  pluck(samples, 0, 220, seconds, "sine", 0.55, 2.2);
  pluck(samples, 0, 440, seconds, "saw", 0.12, 3.5);
  return encodeWave([samples], rate);
}

// One 2s kit file sliced by the rack: kick / snare / hat / clap in
// 0.5s slots. Deterministic seeded noise, like the hats loop.
function drumKit(): Blob {
  const samples = new Float32Array(seconds * rate);
  let seed = 987654321;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 1073741824 - 1; };
  const noiseBurst = (start: number, length: number, gain: number, decay: number, highpass: boolean) => {
    const from = Math.floor(start * rate);
    let previous = 0;
    for (let i = 0; i < length * rate && from + i < samples.length; i += 1) {
      const noise = random();
      const value = highpass ? noise - previous : noise;
      previous = noise;
      samples[from + i] += value * gain * Math.exp(-i / rate * decay);
    }
  };
  // Kick: sine pitch drop 120→45Hz.
  let phase = 0;
  for (let i = 0; i < 0.45 * rate; i += 1) {
    const t = i / rate;
    phase += (45 + 75 * Math.exp(-t * 30)) / rate;
    samples[i] += Math.sin(2 * Math.PI * phase) * 0.9 * Math.exp(-t * 9);
  }
  // Snare: noise + 190Hz body. Hat: short highpassed noise.
  // Clap: three quick noise bursts into a tail.
  noiseBurst(0.5, 0.3, 0.5, 18, false);
  pluck(samples, 0.5, 190, 0.15, "sine", 0.35, 25);
  noiseBurst(1.0, 0.12, 0.32, 55, true);
  for (const offset of [0, 0.03, 0.06]) noiseBurst(1.5 + offset, 0.05, 0.4, 60, true);
  noiseBurst(1.56, 0.3, 0.3, 14, true);
  return encodeWave([samples], rate);
}

function soundCard(id: string, audio: DemoAudio, name: string, color: StoredSoundThing["color"],
  position: { x: number; y: number }, volumeDb: number,
  extra: Partial<StoredSoundThing> = {}): StoredSoundThing {
  return {
    id, sourceId: audio.sourceId, sourceName: name, duration: audio.duration, waveform: audio.waveform,
    position, color, playbackRate: 1, volumeDb, loop: true,
    sampleStart: 0, sampleEnd: audio.duration, loopStart: 0, loopEnd: audio.duration,
    ...extra,
  };
}

// Five grid steps: at six, the wider Sound cards push the demo's
// fit zoom under the overview threshold on a 1440px screen, so the
// first-run demo opens as tiles with controls hidden (CI #335). At
// five the demo cards take the narrow layout (530px, 70px port gap)
// and fit as full cards; wide cards still apply to sparse projects.
const col = (index: number) => index * 600;
const rowY = [0, 1020]; // sound cards grew with the embedded Sequence strip

export async function buildDemoWorkspace(manage: ManageDemoAudio): Promise<WorkspaceSnapshot | null> {
  const [bass, hats, arp, pluckAudio, drums] = await Promise.all([
    manage(bassLoop(), "Demo bass.wav"),
    manage(hatLoop(), "Demo hats.wav"),
    manage(arpLoop(), "Demo arp.wav"),
    manage(pluckNote(), "Demo pluck.wav"),
    manage(drumKit(), "Demo drums.wav"),
  ]);
  if (!bass || !hats || !arp || !pluckAudio || !drums) return null;
  const column = (lengthBeats: number,
    cells: PatternCell[]) =>
    ({ cells, lengthBeats });
  const steps = (on: number[], length = 16) => Array.from({ length }, (_, step) => on.includes(step));
  // Rack groove: pad 0 kick, 1 snare, 2 hat, 3 clap (16th steps).
  const groove = Array.from({ length: 16 }, (_, step) => [
    ...([0, 7, 8].includes(step) ? [0] : []),
    ...([4, 12].includes(step) ? [1] : []),
    ...(step % 2 === 0 ? [2] : []),
    ...(step === 14 || step === 15 ? [3] : []),
  ]);
  return {
    hasUnsavedChanges: false,
    masterBpm: 120,
    colorGroups: { blue: "Bass", gray: "Drums", pink: "Melody", purple: "Keys", amber: "Chains" },
    soundThings: [
      // Merged sound cards: loop transport + keys/ADSR on every card.
      soundCard("demo-bass", bass, "Demo bass.wav", "blue", { x: col(0), y: rowY[0] }, -9, {
        // Real SYNC: 4 beats · 120 BPM → master, beat ticks on the
        // waveform, live toggle. Section automation dips beat 3.
        tempo: { originalBpm: 120, sync: "repitch", quantize: "bar" },
        sectionAutomation: { start: 1, end: 1.5,
          level: [{ x: 0, value: 0 }, { x: 0.5, value: -9 }, { x: 1, value: 0 }],
          pitch: [{ x: 0, value: 0 }, { x: 1, value: 0 }] },
      }),
      soundCard("demo-hats", hats, "Demo hats.wav", "gray", { x: col(1), y: rowY[0] }, -12, {
        // Non-destructive Reverse toggle on: selection plays End → Start.
        reversePlayback: true,
      }),
      soundCard("demo-arp", arp, "Demo arp.wav", "pink", { x: col(2), y: rowY[0] }, -9, {
        // Multi-playhead: head 2 loops the arp's second half backwards
        // at half speed, panned right, under the main head.
        playheads: [{ start: 0.5, end: 1, speed: 0.5, direction: -1, pan: 70, pitch: 12, speedEnd: 1 }],
        playheadStart: 0.5,
        // Embedded Sequence: press its Play to retrigger the arp as
        // pitched notes; steps and piano roll are one pattern.
        ownSequence: { length: 16, rows: [{ cardId: "demo-arp", steps: steps([0, 6, 10]),
          roll: [{ step: 0, midi: 60, length: 4 }, { step: 6, midi: 64, length: 3 },
            { step: 10, midi: 67, length: 4 }] }] },
      }),
      // The keys card: one-shot note (Mode can flip it to a loop),
      // root A3 so the C3–C5 strip plays true pitches.
      soundCard("demo-pluck", pluckAudio, "Demo pluck.wav", "purple", { x: col(0), y: rowY[0] }, -8, {
        loop: false, deviceParentId: "demo-device",
        instrument: { ...defaultInstrument, rootNote: 57, decay: 0.4, sustain: 0.35, release: 0.3 },
      }),
      {
        // Dream Synth device: pluck + Delay + Granulator collapsed
        // behind macros. Double-click opens inside; macros start at
        // the inside knobs' positions so creating it changed no sound.
        id: "demo-device", sourceId: "", sourceName: "Dream Pluck", duration: 0, waveform: [],
        position: { x: col(3), y: rowY[0] }, color: "purple", playbackRate: 1, volumeDb: -6, loop: false,
        sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0, mode: "device",
        device: {
          childIds: ["demo-pluck", "demo-delay", "demo-granulator"],
          macros: [
            { name: "Echo", value: 35, targets: [{ targetId: "demo-delay", parameter: "mix", min: 0, max: 100 }] },
            { name: "Space", value: 40, targets: [{ targetId: "demo-granulator", parameter: "mix", min: 0, max: 100 }] },
            { name: "Pitch", value: 58, targets: [{ targetId: "demo-granulator", parameter: "grainPitch", min: 0, max: 100 }] },
            { name: "Density", value: 30, targets: [{ targetId: "demo-granulator", parameter: "grainDensity", min: 0, max: 100 }] },
          ],
          audioInputs: ["demo-delay", "demo-granulator"], audioOutputs: ["demo-delay", "demo-granulator"],
          noteInputs: ["demo-pluck"], noteOutputs: ["demo-pluck"], modulationOutputs: [],
        },
      },
      {
        id: "demo-pattern", sourceId: "", sourceName: "Chain 1", duration: 0, waveform: [],
        position: { x: col(4), y: rowY[0] }, color: "amber", playbackRate: 1, volumeDb: -6, loop: false,
        sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0, mode: "pattern",
        pattern: { swing: 15, gate: 90, seed: 7, columns: [
          // Nested Chain 2, explicitly repeated: 4 beats ×2. Each pass
          // restarts the inner bass/arp polymeter on the bar.
          column(8, [{ cardId: "demo-chain-inner", beats: 4, repeats: 2 }]),
          // Parallel lane: hats run beside the nested Chain.
          column(8, [{ cardId: "demo-hats", beats: 4 }, { cardId: "demo-hats", beats: 4 }]),
        ] },
      },
      {
        // Drum rack: kit slices on pads 1-4 with its own groove; the
        // Sequencer row below restarts the groove each bar, pads stay
        // playable live over it.
        id: "demo-drums", sourceId: drums.sourceId, sourceName: "Demo drums.wav",
        duration: drums.duration, waveform: drums.waveform,
        position: { x: col(4), y: rowY[1] }, color: "gray", playbackRate: 1, volumeDb: -8, loop: false,
        sampleStart: 0, sampleEnd: drums.duration, loopStart: 0, loopEnd: drums.duration,
        mode: "drumRack",
        rack: {
          mode: "manual", sensitivity: 60, bpm: 120, beatDivision: 1, regions: 4, pads: [],
          slices: {
            0: { start: 0, end: 0.45, volumeDb: 0, choke: 0 },
            1: { start: 0.5, end: 0.95, volumeDb: -2, choke: 0 },
            2: { start: 1, end: 1.45, volumeDb: -6, choke: 1 },
            3: { start: 1.5, end: 2, volumeDb: -4, choke: 0 },
          },
          sequence: { length: 16, steps: groove,
            euclid: { 2: { hits: 8, rotation: 0, probability: 100, seed: 1 } },
            // Clap pad owns a piano roll: low pickup into a pitched-up
            // clap (C4 = pad as-is, other keys pitch it, FL-style).
            rollPads: [3],
            roll: [{ step: 14, midi: 55, length: 1, pad: 3 },
              { step: 15, midi: 67, length: 1, pad: 3 }] },
        },
      },
      {
        id: "demo-sequencer", sourceId: "", sourceName: "Sequencer 1", duration: 0, waveform: [],
        position: { x: col(0), y: 1200 }, color: "purple", playbackRate: 1, volumeDb: -6, loop: false,
        sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0, mode: "sequencer",
        sequencer: { length: 16, timing: { tightness: 80, swing: 20 }, rows: [
          // Piano-roll melody on a 12-step cycle (polymeter against
          // the 16-step rows): open Roll to see/edit the notes, the
          // steps mirror their starts. Euclid settings stay live.
          { cardId: "demo-pluck", length: 12, steps: steps([0, 2, 5, 7, 10], 12),
            roll: [{ step: 0, midi: 57, length: 2, velocity: 0.95 },
              { step: 2, midi: 60, length: 2, velocity: 0.8 },
              { step: 5, midi: 64, length: 2, velocity: 0.9 },
              { step: 7, midi: 67, length: 2, velocity: 0.85 },
              { step: 10, midi: 64, length: 2, velocity: 0.75 }],
            euclid: { hits: 5, rotation: 0, probability: 100, seed: 1 } },
          { cardId: "demo-drums", steps: steps([0]) },
          // Effect row: Shuffler Chance locks up on offbeats.
          { cardId: "demo-shuffler", steps: steps([2, 6, 10, 14]),
            effect: { mode: "lock", parameter: "shuffleChance", lockValue: 90,
              locks: Array.from({ length: 16 }, (_, step) => [2, 6, 10, 14].includes(step) ? 90 : null) } },
          // Send row: only the pluck feeds the Delay on step 15;
          // closing the send lets the echo tail ring over the bar.
          { cardId: "demo-delay", steps: steps([14]),
            effect: { mode: "send", sendSourceId: "demo-pluck" } },
        ] },
      },
      {
        // Inner Chain (nested inside Chain 1): bass lane against a
        // 6-beat arp lane — polymeter. Tucked under the Filter so the
        // demo keeps its existing footprint and fit zoom.
        id: "demo-chain-inner", sourceId: "", sourceName: "Chain 2", duration: 0, waveform: [],
        position: { x: col(1), y: 1560 }, color: "amber", playbackRate: 1, volumeDb: -6, loop: false,
        sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0, mode: "pattern",
        pattern: { columns: [
          column(8, [{ cardId: "demo-bass", beats: 4 }, { cardId: "demo-bass", beats: 4 }]),
          column(6, [{ cardId: "demo-arp", beats: 4, regionStart: 50, regionEnd: 100, chance: 90, lockPan: 40 }, { cardId: null, beats: 2 }]),
        ] },
      },
      {
        // Morph XY: A = dark filter + gentle slicer, B = open filter
        // + wild slicer; drag the pad (or Auto-mutate) to blend.
        id: "demo-morph", sourceId: "", sourceName: "Morph 1", duration: 0, waveform: [],
        position: { x: col(2), y: 1590 }, color: "gray", playbackRate: 1, volumeDb: -6, loop: false,
        sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0, mode: "empty",
        morph: { ...defaultMorph, x: 25, y: 25, autoMutate: true, autoMutateBars: 8,
          states: [
            { "demo-filter": { params: { cutoff: 15 } }, "demo-shuffler": { params: { shuffleChance: 20 } } },
            { "demo-filter": { params: { cutoff: 85 } }, "demo-shuffler": { params: { shuffleChance: 90 } } },
            null, null],
          original: { "demo-filter": { params: { cutoff: 15 } }, "demo-shuffler": { params: { shuffleChance: 20 } } } },
      },
      {
        // DJ decks: Deck A = bass + drums, Deck B = hats + arp, fader
        // centered with +3 dB deck gain compensating the equal-power
        // dip, so the demo mix is unchanged until you move it. Sync +
        // Key lock armed on A; EQ kills/filter/cue per deck, and
        // Perform → Decks shows the same panels.
        id: "demo-decks", sourceId: "", sourceName: "DJ decks", duration: 0, waveform: [],
        position: { x: col(3), y: 1560 }, color: "amber", playbackRate: 1, volumeDb: -6, loop: false,
        sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0, mode: "empty",
        crossfader: { a: ["demo-bass", "demo-drums"], b: ["demo-hats", "demo-arp"], position: 50,
          decks: {
            a: { gainDb: 3, lowDb: 0, midDb: 0, highDb: 0, filter: 0, sync: true, keyLock: true },
            b: { gainDb: 3, lowDb: 0, midDb: 0, highDb: 0, filter: 0 },
          } },
      },
    ],
    // Scene pads: launch Intro and it auto-advances every 2 bars —
    // nested Chain alone, then the parent Chain adds hats, then the
    // Sequencer brings in pluck + drum groove. Full holds.
    scenes: [
      { name: "Intro", cards: ["demo-chain-inner"], color: "blue", bars: 2 },
      { name: "Groove", cards: ["demo-pattern"], color: "amber", bars: 2 },
      { name: "Full", cards: ["demo-pattern", "demo-sequencer"], color: "pink" },
    ],
    routing: {
      // Filter below the hats card, which is ~1092 tall (multisample+keys).
      filters: [{ id: "demo-filter", name: "Filter 1", position: { x: col(1), y: 1200 }, color: "blue",
        settings: { ...defaultFilter, cutoff: 900 } }],
      delays: [{ id: "demo-delay", name: "Delay 1", position: { x: col(1), y: rowY[0] }, color: "pink",
        deviceParentId: "demo-device",
        settings: { ...defaultDelay, beats: 0.75, feedback: 40, mix: 35 } }],
      granulators: [{ id: "demo-granulator", name: "Granulator 1", position: { x: col(2), y: rowY[0] }, color: "purple",
        deviceParentId: "demo-device",
        settings: { ...defaultGranulator, pitch: 12, density: 18, mix: 40, looper: true, feedback: 70 } }],
      // Tape warms/wows the hats; try Stop for a tape-stop glide.
      // One grid step below the row: the arp card above it is taller
      // than the row gap (multi-playhead row), so rowY[1] overlapped it.
      tapes: [{ id: "demo-tape", name: "Tape 1", position: { x: col(2), y: 1230 }, color: "amber",
        settings: { ...defaultTape, wow: 30, warmth: 45, mix: 55 } }],
      // Shuffler rearranges the arp bar, same seed every bar. It sits
      // in the open space under the Dream Pluck device, beside the
      // arp it processes — under the drum rack (the old spot) it was
      // buried inside the rack, which is far taller than a row gap.
      shufflers: [{ id: "demo-shuffler", name: "Slicer 1", position: { x: col(3), y: 480 }, color: "pink",
        settings: { ...defaultShuffler, division: 8, chance: 55, reverse: 20, seed: 7, mix: 60 } }],
      // Chorus (Modulation FX) widening the arp in parallel with its
      // dry master send; Flanger/Phaser/Tremolo/Autopan are one
      // segmented click away. Below the Sequencer, in the open
      // corner of the demo footprint.
      utilityFxs: [{ id: "demo-chorus", name: "Chorus 1", position: { x: col(0), y: 2100 }, color: "pink",
        settings: { ...defaultModulationFx, mode: "chorus", rate: 0.6, depth: 55, feedback: 20, mix: 45 } }],
      routes: [
        { soundId: "demo-bass", filterId: "demo-filter" },
        { soundId: "demo-pluck", filterId: "demo-delay" },
        { soundId: "demo-pluck", filterId: "demo-granulator" },
        { soundId: "demo-hats", filterId: "demo-tape" },
        { soundId: "demo-arp", filterId: "demo-shuffler" },
        { soundId: "demo-arp", filterId: "demo-chorus" },
      ],
      masterSends: ["demo-arp", "demo-hats"],
      modulators: [{ id: "demo-lfo", name: "LFO 1", position: { x: col(3), y: rowY[1] }, color: "purple",
        settings: { ...defaultLfo, depth: 45, smooth: 40 } }],
      modulations: [{ sourceId: "demo-lfo", targetId: "demo-filter", parameter: "cutoff", strength: 60 }],
      // Event wire: every 4th bass loop, the Slicer randomizes.
      eventLinks: [{ sourceId: "demo-bass", targetId: "demo-shuffler", trigger: "loop", action: "randomize", every: 4 }],
    },
  };
}
