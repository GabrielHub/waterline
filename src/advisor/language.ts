import { singular, terms } from "../data/names";

/**
 * Lower case, no apostrophes, one spelling for words that have several, single spaces. Digits, points, percent signs
 * and question marks stay, because the numbers in a question matter.
 */
export function clean(raw: string): string {
  let text = raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['\u2018\u2019`]/g, "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\bw\//g, " with ")
    .replace(/&|\+/g, " and ")
    .replace(/\u00ba/g, "\u00b0")
    .replace(/(\d),(\d{3})\b/g, "$1$2")
    .replace(/(\d),(\d)/g, "$1.$2");
  for (const [pattern, word] of SAME_WORD) text = text.replace(pattern, word);
  return text.replace(/\s+/g, " ").trim();
}

const SAME_WORD: readonly (readonly [RegExp, string])[] = [
  [/\bcolor/g, "colour"],
  [/\bliter(s?)\b/g, "litre$1"],
  [/\bfertilizer/g, "fertiliser"],
  [/\bfertilize\b/g, "fertilise"],
  [/\bgray\b/g, "grey"],
  [/\bmold/g, "mould"],
  [/\bbeta(s?)\b(?! (channel|test))/g, "betta$1"],
  [/\bcorry(s?)\b/g, "cory$1"],
  [/\bcorries\b/g, "cories"],
  [/\bangels\b/g, "angelfish"],
  [/\bplanty\b/g, "platy"],
  [/\balgea\b|\balgee\b|\balge\b/g, "algae"],
  [/\baqua ?soil\b/g, "aqua soil"],
  [/\bdrift wood\b/g, "driftwood"],
  [/\bferts?\b/g, "fertiliser"],
  // On its own, a "peacock" is the cichlid from Lake Malawi.
  [/(?<!\bblue )\bpeacock(s?)\b(?! (?:gudgeon|gob|bass|eel|moss|fern|cichlid))/g, "blue peacock$1"],
  [/(?<!\b(?:yellow|white|chem|in|the) )\blabs\b/g, "yellow labs"],
  [/\bapistos?\b/g, "apistogramma"],
  [/\bcrystal reds?\b(?! shrimp)/g, "crystal red shrimp"],
  [/\b(?:red )?cherries\b/g, "cherry shrimp"],
  [/\bfancies\b/g, "fancy goldfish"],
  [/\bpandas\b/g, "panda corydoras"],
  [/\bsterbais?\b/g, "sterbas"],
  [/\bwhiteclouds?\b/g, "white clouds"],
  [/(?<!\brotala )\bmacrandra\b/g, "rotala macrandra"],
  [/\b(?:seachem )?prime\b|\baqua ?safe\b/g, "water conditioner"],
  [/\b(?:seachem |flourish )?excel\b|\beasy ?carbo\b/g, "liquid carbon"],
  [/\bpoop(s|ing|ed|y)?\b/g, "poo$1"],
  [/\bfeces\b/g, "faeces"],
  [/\bfish ?tank\b/g, "tank"],
  // "Would assassin snails go for my shrimp".
  [
    /\bgo(?:es|ing)? (?:for|after) (?=(?:my |the |our |any |other )?(?:shrimps?|snails?|fry|bab(?:y|ies)|tetras?|guppies|fish)\b)/g,
    "eat ",
  ],
  [/\bcent(?:re|er) ?piece\b/g, "centrepiece"],
  [/\bgonna\b/g, "going to"],
  [/\bwanna\b/g, "want to"],
  [/\bu\b/g, "you"],
  [/\bur\b/g, "your"],
  [/\bpls\b|\bplz\b/g, "please"],
  [/\bthx\b|\bty\b/g, "thanks"],
  [
    /\b(?:the |my |our )?(?:power|electricity) (?:(?:is|has|have|just|went|goes|gone|been|was) )*(?:out|off|down|fails|failed|failure)\b|\bwithout (?:power|electricity)\b|\bblackout\b(?= (?:no|and the) power)/g,
    "power cut",
  ],
];

/** Where people say they live, in the words of a question. Some of them are also in the names of fish. */
export const PLACES =
  "texas florida california louisiana georgia hawaii arizona germany france england britain uk ireland scotland wales canada ontario australia queensland victoria usa us states america europe eu india japan china spain italy poland netherlands belgium austria switzerland sweden norway denmark finland portugal brazil mexico singapore malaysia thailand".split(
    " ",
  );

const UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
};

/** "6", "six" or "x6" as a number. Null for anything else. */
export function numberOf(word: string): number | null {
  const digits = /^x?(\d+)x?$/.exec(word);
  if (digits) return Number(digits[1]);
  return Object.hasOwn(UNITS, word) ? UNITS[word] : null;
}

const COUNTED = Object.keys(UNITS).join("|");
const SIZE_IN_WORDS = new RegExp(
  `\\b(?:(${COUNTED})[ -])?(${COUNTED})( and a half)?[ -](?=(?:gal|gallons?|lit(?:re|er)s?)\\b)`,
  "gi",
);
/** "A twenty-five gallon tank" and "two and a half gallons" with the size in digits. */
export const sizesInDigits = (text: string): string =>
  text
    .replace(SIZE_IN_WORDS, (_, tens: string | undefined, last: string, half?: string) => {
      const [high, low] = [UNITS[tens?.toLowerCase() ?? "zero"], UNITS[last.toLowerCase()]];
      // "Two hundred" and "twenty-five" are one number each, and "two ten gallon tanks" are two of them.
      const hundreds = low === 100 && high > 0;
      const added = high >= 20 && low < 10;
      const size = hundreds ? low * high : added ? high + low : low;
      const before = tens && !hundreds && !added ? `${tens} ` : "";
      return `${before}${size + (half ? 0.5 : 0)} `;
    })
    .replace(/\bhalf(?: a)?[ -](?=(?:gal|gallon|lit(?:re|er))\b)/gi, "0.5 ");

/** Words between a number and the animal it counts: "six more small male guppies". */
const BETWEEN = new Set(
  "more extra additional another other of new baby young adult juvenile small smaller little tiny big bigger large male female the my some red blue green yellow orange black white gold pair"
    .split(" ")
    .map(singular),
);
/** Words for an unstated number of animals. */
const VAGUE = new Set([
  "few",
  "several",
  "some",
  "group",
  "school",
  "shoal",
  "bunch",
  "lot",
  "more",
]);

export interface Count {
  /** Null when no number was given, or only "a few". */
  count: number | null;
  /** "a few", "a school of", "some more". */
  vague: boolean;
}

/** The number that belongs to the words at start..end: "six more X", "a pair of X", "X x 6". */
export function countAt(tokens: readonly string[], start: number, end: number): Count {
  let vague = false;
  for (let i = start - 1; i >= Math.max(0, start - 6); i--) {
    const word = tokens[i];
    const n = numberOf(word);
    if (n !== null) return { count: n, vague: false };
    if (word === "dozen") {
      if (tokens.slice(Math.max(0, i - 2), i).includes("half")) return { count: 6, vague: false };
      return { count: 12 * (numberOf(tokens[i - 1] ?? "") ?? 1), vague: false };
    }
    if (word === "pair" || word === "couple") return { count: 2, vague: false };
    if (word === "trio") return { count: 3, vague: false };
    if (word === "single" || word === "another") return { count: 1, vague: false };
    if (word === "a" || word === "an") return { count: vague ? null : 1, vague };
    if (VAGUE.has(word)) {
      vague = true;
      continue;
    }
    if (!BETWEEN.has(word)) break;
  }
  const next = tokens[end];
  if (next === "x" && numberOf(tokens[end + 1] ?? "") !== null)
    return { count: numberOf(tokens[end + 1]), vague: false };
  if (next && /^x\d+$/.test(next)) return { count: numberOf(next), vague: false };
  return { count: null, vague };
}

interface PhraseMatch<T> {
  item: T;
  text: string;
  start: number;
  end: number;
}

/** Exact phrases, longest first, in the normalised word list that names are matched in. */
export class PhraseIndex<T> {
  private readonly phrases = new Map<string, { item: T; weight: number }>();
  private longest = 1;

  /** When two records share a phrase the heavier one keeps it. */
  add(phrase: string, item: T, weight = 0): void {
    const list = terms(phrase);
    if (!list.length) return;
    const key = list.join(" ");
    const old = this.phrases.get(key);
    if (old && old.weight >= weight) return;
    this.phrases.set(key, { item, weight });
    this.longest = Math.max(this.longest, list.length);
  }

  get(phrase: string): T | undefined {
    return this.phrases.get(terms(phrase).join(" "))?.item;
  }

  scan(tokens: readonly string[]): PhraseMatch<T>[] {
    const found: PhraseMatch<T>[] = [];
    for (let i = 0; i < tokens.length;) {
      let step = 1;
      for (let n = Math.min(this.longest, tokens.length - i); n > 0; n--) {
        const text = tokens.slice(i, i + n).join(" ");
        const hit = this.phrases.get(text);
        if (!hit) continue;
        found.push({ item: hit.item, text, start: i, end: i + n });
        step = n;
        break;
      }
      i += step;
    }
    return found;
  }
}

/** Where something stands in a list of words. */
export interface Span {
  start: number;
  end: number;
}
export const overlaps = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end;
export const lengthOf = ({ start, end }: Span): number => end - start;
