import { encodeWave } from "./sampleEditing";

export type ImageSoundMode = "raw" | "scan" | "spectrogram";
export type ImageSoundSettings = { mode: ImageSoundMode; image: string };

export const imageSoundModes: { value: ImageSoundMode; label: string }[] = [
  { value: "spectrogram", label: "Spectrogram" },
  { value: "scan", label: "Brightness scan" },
  { value: "raw", label: "Raw bytes" },
];

const imageExtensions = /\.(png|jpe?g|webp|gif)$/i;
export function isImageFile({ name, type }: Pick<File, "name" | "type">) {
  return ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(type) || imageExtensions.test(name);
}

export function normalizeImageSound(value: unknown): ImageSoundSettings | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { mode, image } = value as Partial<ImageSoundSettings>;
  if ((mode !== "raw" && mode !== "scan" && mode !== "spectrogram")
    || typeof image !== "string" || image.length > 2_800_000
    || !/^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(image)) return undefined;
  return { mode, image };
}

const sampleRate = 44100;

function finish(samples: Float32Array) {
  let peak = 0;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  const gain = peak > 0 ? 0.89 / peak : 0;
  const fade = Math.min(Math.round(sampleRate * 0.005), Math.floor(samples.length / 2));
  for (let i = 0; i < samples.length; i += 1) {
    const edge = i < fade ? i / fade : i >= samples.length - fade ? (samples.length - 1 - i) / fade : 1;
    samples[i] *= gain * edge;
  }
  return samples;
}

export function rawBytesToSamples(bytes: Uint8Array) {
  const seconds = Math.min(6, Math.max(1, bytes.length / sampleRate));
  const count = Math.round(seconds * sampleRate);
  const samples = new Float32Array(count);
  if (!bytes.length) return samples;
  const stride = Math.max(1, bytes.length / count);
  let previous = 0;
  for (let i = 0; i < count; i += 1) {
    const byte = bytes[Math.min(bytes.length - 1, Math.floor(i * stride))];
    // Audacity-style byte-as-sample, lightly tamed so it is texture, not a siren.
    previous = previous * 0.35 + ((byte - 128) / 128) * 0.65;
    samples[i] = previous;
  }
  return finish(samples);
}

export type ImagePixels = { width: number; height: number; brightness: Float32Array };

function columnBrightness(pixels: ImagePixels, x: number) {
  let total = 0;
  for (let y = 0; y < pixels.height; y += 1) total += pixels.brightness[y * pixels.width + x];
  return total / Math.max(1, pixels.height);
}

export function scanToSamples(pixels: ImagePixels) {
  const seconds = 4;
  const samples = new Float32Array(seconds * sampleRate);
  let phase = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const x = Math.min(pixels.width - 1, Math.floor(i / samples.length * pixels.width));
    const brightness = columnBrightness(pixels, x);
    const frequency = 80 * (1200 / 80) ** brightness;
    phase += 2 * Math.PI * frequency / sampleRate;
    samples[i] = Math.sin(phase) * (0.08 + brightness * 0.92)
      + Math.sin(phase * 2) * brightness * 0.25;
  }
  return finish(samples);
}

export function spectrogramToSamples(pixels: ImagePixels) {
  const seconds = 4;
  const columns = 160;
  const rows = 64;
  const samples = new Float32Array(seconds * sampleRate);
  const phases = new Float64Array(rows);
  const frequencies = Array.from({ length: rows }, (_, row) => 60 * (8000 / 60) ** (row / (rows - 1)));
  for (let i = 0; i < samples.length; i += 1) {
    const column = Math.min(columns - 1, Math.floor(i / samples.length * columns));
    const x = Math.min(pixels.width - 1, Math.floor(column / columns * pixels.width));
    const within = (i / samples.length * columns) % 1;
    const envelope = Math.sin(Math.PI * Math.min(1, Math.max(0, within))) ** 0.5;
    let value = 0;
    for (let row = 0; row < rows; row += 1) {
      // Image top = high partials, bottom = low partials.
      const y = Math.min(pixels.height - 1, Math.floor((1 - row / rows) * pixels.height));
      const brightness = pixels.brightness[y * pixels.width + x];
      phases[row] += 2 * Math.PI * frequencies[row] / sampleRate;
      if (brightness > 0.03) value += Math.sin(phases[row]) * brightness ** 1.5;
    }
    samples[i] = value * envelope;
  }
  return finish(samples);
}

async function decodePixels(blob: Blob): Promise<{ pixels: ImagePixels; thumbnail: string }> {
  const bitmap = await createImageBitmap(blob).catch(async () => {
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    } finally {
      URL.revokeObjectURL(url);
    }
  });
  const sourceWidth = "naturalWidth" in bitmap ? bitmap.naturalWidth : bitmap.width;
  const sourceHeight = "naturalHeight" in bitmap ? bitmap.naturalHeight : bitmap.height;
  if (!sourceWidth || !sourceHeight) throw new Error("That picture could not be read.");
  const scale = Math.min(1, 256 / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("That picture could not be read.");
  context.fillStyle = "#000";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  if ("close" in bitmap) bitmap.close();
  const data = context.getImageData(0, 0, width, height).data;
  const brightness = new Float32Array(width * height);
  for (let i = 0; i < brightness.length; i += 1) {
    const alpha = data[i * 4 + 3] / 255;
    brightness[i] = alpha * (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
  }
  return { pixels: { width, height, brightness }, thumbnail: canvas.toDataURL("image/png") };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function imageToSound(blob: Blob, mode: ImageSoundMode) {
  const [{ pixels, thumbnail }, bytes] = await Promise.all([
    decodePixels(blob),
    blob.arrayBuffer().then((buffer) => new Uint8Array(buffer)),
  ]);
  const samples = mode === "raw" ? rawBytesToSamples(bytes)
    : mode === "scan" ? scanToSamples(pixels) : spectrogramToSamples(pixels);
  // Keep the original picture for regeneration/thumbnail when reasonably
  // sized; otherwise the downscaled PNG stands in for both.
  const image = blob.size <= 1_800_000 ? await blobToDataUrl(blob) : thumbnail;
  return {
    wav: encodeWave([samples], sampleRate),
    settings: { mode, image } satisfies ImageSoundSettings,
  };
}

export async function regenerateImageSound(settings: ImageSoundSettings, mode: ImageSoundMode) {
  const blob = await (await fetch(settings.image)).blob();
  const result = await imageToSound(blob, mode);
  return { wav: result.wav, settings: { mode, image: settings.image } };
}
