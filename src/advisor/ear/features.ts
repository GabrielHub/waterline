import { subjectsOf } from "./concepts";
import { isClass, widerClass } from "./tokens";
import type { Heard } from "./tokens";

export interface Feature {
  /** 32 bits that stand for the feature. */
  hash: number;
  weight: number;
}

/** FNV-1a. */
export function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Letters in a part of a word. Longer parts filled the file and made the model worse on new questions. */
const PART = 3;
/** What each thing around the question weighs. The words of a question of `USUAL` weight come to about 1 together. */
const AROUND = 0.8;
const USUAL = 20;

/** The parts of a word, so that a slip or an ending does not hide it: "feeding" shares most of them with "feed". */
function partsOf(word: string): string[] {
  const whole = `<${word}>`;
  return Array.from({ length: whole.length - PART + 1 }, (_, at) => whole.slice(at, at + PART));
}

/**
 * Words, pairs of neighbours, parts of words and the subjects that words belong to. The parts of one word count together
 * as much as the word. `around` says what the question itself does not: the state of the tank and the question before.
 * That weighs the same however long the question is, so it decides most where there are few words.
 */
export function featuresOf({ words, marks }: Heard, around: readonly string[]): Feature[] {
  const features: Feature[] = [];
  const add = (text: string, weight = 1): void => {
    features.push({ hash: hashOf(text), weight });
  };
  for (const word of words) {
    add(`w:${word}`);
    if (widerClass(word) !== word) add(`w:${widerClass(word)}`);
    for (const subject of subjectsOf(word)) add(`k:${subject}`);
    if (isClass(word)) continue;
    const parts = partsOf(word);
    for (const part of parts) add(`c:${part}`, 1 / parts.length);
  }
  // A pair is about the sentence, where one animal is like another.
  const line = ["^", ...words.map(widerClass), "$"];
  for (let i = 1; i < line.length; i++) add(`p:${line[i - 1]} ${line[i]}`);
  for (const mark of marks) add(`m:${mark}`);
  const all = features.reduce((sum, { weight }) => sum + weight, 0);
  for (const feature of features) feature.weight /= Math.sqrt(all * USUAL);
  for (const text of around) add(`a:${text}`, AROUND);
  return features;
}
