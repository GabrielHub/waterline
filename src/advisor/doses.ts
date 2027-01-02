import type { Reason } from "./types";

/**
 * Ask never says how much of a medicine to give, because that depends on the product, and the label decides. Some
 * records of the library do name the amounts that vets use, so those sentences stay on their pages.
 */
const AMOUNT =
  /\b\d[\d.]*( to \d[\d.]*)? ?(mg|g|ml|teaspoons?|tablespoons?|tsp|tbsp|drops|capfuls?|tablets?|packets?|sachets?)\b(?! (of tank water|as caco3))|\b(an?|one|two|three|four|five|half an?) (level |heaped )?(teaspoon|tablespoon|capful|drop|tablet|packet|sachet)s?\b|\bmg per kg\b/i;
const REMEDY =
  /\b(salts?|chloride|clove oil|peroxide|fenbendazole|levamisole|praziquantel|formalin|metronidazole|diflubenzuron|copper sul\w+|medicines?|medication|drug|baths?|dips?|mg per kg)\b/i;
/** What the medicines of the library are called. review.test.ts compares it with them. */
const BRAND =
  /\b(bettafix|melafix|pimafix|erythromycin|fin (&|and) body cure|furan-?2|general cure|ick cure|faunamor|expel-?p|fixick|coppersafe|maracyn|paracleanse|betta revive|ich-?x|prazipro|methylene blue|malachite green|rid-?ich|herbtana|safe-guard|cupramine|seachem focus|kanaplex|metroplex|neoplex|paraguard|polyguard|sulfaplex|ick guard|lifeguard)\b/i;
/** Salt in the water of brackish animals or of baby brine shrimp is no medicine, nor is ammonia for an empty tank. */
const NO_REMEDY = /\b(marine salt|brackish|hatch\w*|ammonium|alkalinity|conductivity|tds)\b/i;

export const isDose = (sentence: string): boolean =>
  AMOUNT.test(sentence) &&
  (BRAND.test(sentence) || (REMEDY.test(sentence) && !NO_REMEDY.test(sentence)));

/** Peroxide against algae on a stone is measured out too, but no vet is needed for that. */
export const isForAlgae = (sentence: string): boolean => /\bperoxide\b/i.test(sentence);

/**
 * The start of a sentence that is still being written. It may go on to name a medicine, so an amount waits until the
 * sentence is whole.
 */
export function withoutOpenDose(text: string): string {
  const from = Math.max(0, ...[...text.matchAll(/[.!?]\s+/g)].map((m) => m.index + m[0].length));
  const amount = AMOUNT.exec(text.slice(from));
  return amount ? text.slice(0, from + amount.index).trimEnd() : text;
}

/** Text without its sentences about amounts. */
export const dropDoses = (text: string): string =>
  text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !isDose(sentence))
    .join(" ");

/** A point without its sentences about amounts, or null when nothing is left of it. */
export function withoutDose({ text, detail, ...rest }: Reason): Reason | null {
  const [first, more] = [dropDoses(text), detail ? dropDoses(detail) : ""];
  if (!first) return more ? { ...rest, text: more } : null;
  return { ...rest, text: first, ...(more && { detail: more }) };
}
