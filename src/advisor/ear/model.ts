import type { Feature } from "./features";

/** How likely a meaning has to be for an answer. A wrong one counts three times as much as asking back. */
export const SURE = 0.55;
/** What a question on a button has to reach beside the likeliest one. */
export const WORTH_ASKING = 0.08;
export const MOST_CHOICES = 3;

/** What `scripts/train-ear.ts` writes. Tables of numbers are bytes in base64, which is short and stays on one line. */
export interface ModelFile {
  /** Ids with a space between them. */
  meanings: string;
  /** A multiple of four, because four numbers share a byte. */
  dimensions: number;
  /** Divides the scores, so that a probability of 0.8 is right about eight times in ten. */
  temperature: number;
  /** Hashes of the features in ascending order, as 32-bit numbers. */
  hashes: string;
  /** A row for each feature: -3, -1, 1 or 3, as two bits each, the first in the lowest two. */
  features: string;
  /** What one step is worth in each row, as a byte that `stepOf` reads. */
  featureSteps: string;
  /** A row of 8-bit numbers for each meaning, and its steps in the same way. */
  outputs: string;
  outputSteps: string;
  /** One for each meaning, as 32-bit floats. */
  biases: string;
}

export interface Guess {
  meaning: string;
  /** 0 to 1. */
  chance: number;
}

export interface Model {
  /** All meanings, the likeliest first. */
  guess(features: readonly Feature[]): Guess[];
}

const STEPS_PER_E = 12;
/** A byte for a step, and the step for a byte. Neighbours differ by 8%. */
export const byteFor = (step: number): number =>
  Math.min(255, Math.max(0, Math.round(Math.log(step) * STEPS_PER_E) + 128));
export const stepOf = (byte: number): number => Math.exp((byte - 128) / STEPS_PER_E);

function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

function indexIn(sorted: Uint32Array, value: number): number {
  let low = 0;
  let high = sorted.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] === value) return middle;
    if (sorted[middle] < value) low = middle + 1;
    else high = middle - 1;
  }
  return -1;
}

export function openModel(file: ModelFile): Model {
  const { dimensions, temperature } = file;
  const meanings = file.meanings.split(" ");
  const hashes = new Uint32Array(bytesOf(file.hashes).buffer);
  const rows = bytesOf(file.features);
  const outputs = new Int8Array(bytesOf(file.outputs).buffer);
  const biases = new Float32Array(bytesOf(file.biases).buffer);
  const [rowSteps, outputSteps] = [file.featureSteps, file.outputSteps].map((text) =>
    Float64Array.from(bytesOf(text), stepOf),
  );
  const width = dimensions / 4;
  if (
    rows.length !== hashes.length * width ||
    rowSteps.length !== hashes.length ||
    outputs.length !== meanings.length * dimensions ||
    outputSteps.length !== meanings.length
  )
    throw new Error("The model file is damaged");

  return {
    guess(features) {
      const sum = new Float64Array(dimensions);
      for (const { hash, weight } of features) {
        const row = indexIn(hashes, hash);
        if (row < 0) continue;
        const step = weight * rowSteps[row];
        for (let d = 0; d < dimensions; d++) {
          const four = rows[row * width + (d >> 2)];
          sum[d] += step * (2 * ((four >> (2 * (d & 3))) & 3) - 3);
        }
      }
      const scores = meanings.map((_, m) => {
        let score = 0;
        for (let d = 0; d < dimensions; d++) score += sum[d] * outputs[m * dimensions + d];
        return (score * outputSteps[m] + biases[m]) / temperature;
      });
      const most = Math.max(...scores);
      const powers = scores.map((score) => Math.exp(score - most));
      const all = powers.reduce((a, b) => a + b, 0);
      return meanings
        .map((meaning, m) => ({ meaning, chance: powers[m] / all }))
        .sort((a, b) => b.chance - a.chance);
    },
  };
}
