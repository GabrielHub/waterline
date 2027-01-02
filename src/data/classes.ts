import { singular, terms } from "./names";
import type { Equipment, Product } from "./schema";

/*
 * Words for a whole class of thing: "heater", "test kit", "medicine". Whoever types one wants to see the heaters, and
 * not first what goes wrong with them.
 */

export interface ThingClass {
  /** As people type it, longest first. */
  words: readonly string[];
  /** Equipment records that belong to it, by the start of their id. */
  equipment?: RegExp;
  /** They come in sizes, so that the order is from small to large. */
  sized?: true;
  /** The glossary entry for things that have no equipment record. */
  term?: string;
  product: Product["kind"];
  /** Where only some of that kind are meant: what the label names as the active part. */
  active?: RegExp;
}

export const CLASSES: readonly ThingClass[] = [
  { words: ["heater"], equipment: /^heater-/, sized: true, product: "heater" },
  {
    words: ["filter"],
    equipment: /^(canister|hang-on-back|internal|matten|sponge|undergravel)-filter|^sump/,
    sized: true,
    product: "filter",
  },
  {
    words: ["led light", "light", "lamp"],
    equipment: /^light-(?!timer)/,
    sized: true,
    product: "light",
  },
  { words: ["air pump"], equipment: /^air-pump/, sized: true, product: "air" },
  { words: ["food"], equipment: /^food-/, product: "food" },
  {
    words: ["water test", "test kit", "test strip"],
    equipment: /^test-(kit|strips)/,
    product: "test",
  },
  {
    words: ["water conditioner", "conditioner", "dechlorinator"],
    equipment: /^conditioner-(?!bottled)/,
    product: "conditioner",
  },
  {
    words: ["fertiliser", "fertilizer", "plant food"],
    equipment: /^fertiliser-/,
    product: "fertiliser",
  },
  { words: ["starter kit", "kit"], equipment: /^tank-kit/, sized: true, product: "kit" },
  { words: ["medicine", "medication", "med"], term: "medication", product: "medicine" },
  { words: ["salt"], term: "aquarium-salt", product: "medicine", active: /sodium chloride/i },
];

/** Say nothing about which of them is meant. */
const FILLER = new Set(
  "a an the for my of to and with in aquarium tank fish best good cheap new freshwater tropical".split(
    " ",
  ),
);
/** Sizes alone are no name either: "small fish tank". */
const SIZES = new Set("small medium large big nano mini tiny huge".split(" "));

const listed = CLASSES.flatMap((of) =>
  of.words.map((phrase) => ({ of, phrase: phrase.split(" ").map(singular) })),
).sort((a, b) => b.phrase.length - a.phrase.length);

/** The words of a search that carry meaning. */
export const meant = (query: readonly string[]): string[] => query.filter((w) => !FILLER.has(w));

/** Whether a search could be the name of something, and is not only "small fish tank". */
export const couldName = (query: readonly string[]): boolean =>
  meant(query).some((w) => !SIZES.has(w));

/** Short for a part of the name in the records. */
const SHORT: Readonly<Record<string, readonly string[]>> = { hob: ["hang", "back"] };

export interface Asked {
  of: ThingClass;
  /** The words for the class itself. */
  phrase: readonly string[];
  /** What the search says beyond it: "canister" in "canister filter". */
  rest: readonly string[];
}

/** The class of thing that a search names, or null. */
export function classIn(query: string): Asked | null {
  const asked = terms(query);
  for (const { of, phrase } of listed) {
    const at = asked.findIndex((_, i) => phrase.every((word, n) => asked[i + n] === word));
    if (at >= 0)
      return {
        of,
        phrase,
        rest: meant([...asked.slice(0, at), ...asked.slice(at + phrase.length)]).flatMap(
          (word) => SHORT[word] ?? word,
        ),
      };
  }
  return null;
}

export const isEquipmentOf = ({ equipment }: ThingClass, { id }: Equipment): boolean =>
  equipment?.test(id) ?? false;

export const isProductOf = ({ product, active }: ThingClass, p: Product): boolean =>
  p.kind === product && (!active || (p.active ?? []).some((name) => active.test(name)));
