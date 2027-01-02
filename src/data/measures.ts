import {
  CM_PER_IN,
  fmtTempStep,
  KG_PER_LB,
  L_PER_US_GAL,
  numberFor,
  unitLabel,
} from "../domain/units";
import type { Preferences } from "../domain/types";
import type { KbData } from "./search";

/**
 * The library's texts are written in metric units. These functions give the measures inside a sentence in the units the
 * reader chose, so that a page never says "20 gal" in one line and "76 L" in the next.
 */

const NUMBER = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;
/** "40", "18 to 24", "90 x 45 x 6", "151, 208, 284 and 341". */
const RUN = String.raw`${NUMBER}(?:(?: to | x | by | or | and |, | ?[-\u2013] ?)${NUMBER})*`;
const UNITS = String.raw`litres?|L|cm|centimetres|metres?|m|kg per litre|kg|degrees C|degrees(?= of cooling|\.)|degree(?= gap)|\u00b0C|C|ft`;
const MEASURE = new RegExp(
  String.raw`(?<![\w.,/=])(?:(an?|An?) )?(${RUN}) ?(${UNITS})(?![\w/\u00b2\u00b3'\u2019])( \((?:about )?${NUMBER}(?: to ${NUMBER})? (?:US gallons?|gallon|lb)\))?`,
  "g",
);
const NUMBERS = new RegExp(NUMBER, "g");

/** Left alone: sums, which would no longer add up, and the inch-per-gallon rule, which gives both units itself. */
const AS_IT_IS = / = | \/ \d|inch of fish per US gallon/;
/** Differences above 6 C that the texts name as such. Smaller figures are always differences: no tank is that cold. */
const DIFFERENCE = /(?:rise of|difference is above) $/;
const LARGEST_STEP = 6;
/** Degrees without a letter are steps of temperature here, and degrees of hardness everywhere else. */
const BARE_DEGREES = /^degrees?$/;
const ABOUT_HEAT = /\bcool|\bgap\b/;
/** "360 L per hour, not 550", "nearer 45 L than 57": the second figure leaves its unit to the first. */
const SECOND = new RegExp(
  String.raw`(${NUMBER} L(?: per hour)?(?:, not| than) )(${NUMBER})(?=[.,:](?:\s|$)|$)`,
  "g",
);
const LB_PER_GAL = L_PER_US_GAL / KG_PER_LB;

const toNumber = (text: string): number => Number(text.replaceAll(",", ""));
const grouped = (value: number, digits: number): string =>
  value.toLocaleString("en-US", { maximumFractionDigits: digits });

/** Friendly inches for a sentence: 0.4, 1.2, 4, 5.5, 18. */
const inches = (cm: number): string => {
  const value = cm / CM_PER_IN;
  if (value < 3) return grouped(value, 1);
  return grouped(value < 10 ? Math.round(value * 2) / 2 : value, value < 10 ? 1 : 0);
};
const gallons = (litres: number, prefs: Preferences): string => {
  const value = litres / L_PER_US_GAL;
  return value < 1000
    ? numberFor("volume", litres, prefs)
    : grouped(Number(value.toPrecision(3)), 0);
};

/** "60 to 200 litres" is a rough range, and says so in round gallons as well: "15 to 55 gal". */
function isRough(run: string): boolean {
  const [low, high] = (/^(\S+) to (\S+)$/.exec(run) ?? []).slice(1).map(toNumber);
  return low >= 20 && low % 10 === 0 && high % 10 === 0 && high >= low * 1.5;
}
const roundGallons = (litres: number): string =>
  grouped(Math.round(litres / L_PER_US_GAL / 5) * 5, 0);

interface Reading {
  each: (value: number) => string;
  unit: string;
}

function readingOf(unit: string, run: string, before: string, prefs: Preferences): Reading | null {
  const imperial = prefs.length === "in";
  if (unit.startsWith("litre") || unit === "L")
    return prefs.volume === "gal"
      ? { each: isRough(run) ? roundGallons : (v) => gallons(v, prefs), unit: "gal" }
      : null;
  if (unit === "cm" || unit === "centimetres")
    return imperial ? { each: inches, unit: "in" } : null;
  if (unit === "m" || unit.startsWith("metre"))
    return imperial
      ? { each: (v) => grouped((v * 100) / CM_PER_IN / 12, v < 5 ? 1 : 0), unit: "ft" }
      : null;
  if (unit === "ft")
    return imperial
      ? null
      : { each: (v) => grouped(Math.round(v * 1.2 * CM_PER_IN) * 10, 0), unit: "cm" };
  if (unit === "kg per litre")
    return imperial && prefs.volume === "gal"
      ? { each: (v) => grouped(v * LB_PER_GAL, 1), unit: "lb per gallon" }
      : null;
  if (unit === "kg")
    return imperial ? { each: (v) => grouped(v / KG_PER_LB, v < 4 ? 1 : 0), unit: "lb" } : null;
  const degrees = unitLabel("temp", prefs);
  const highest = Math.max(...(run.match(NUMBERS) ?? []).map(toNumber));
  if (highest <= LARGEST_STEP || BARE_DEGREES.test(unit) || DIFFERENCE.test(before))
    return { each: (v) => fmtTempStep(v, prefs).split(" ")[0], unit: degrees };
  return { each: (v) => numberFor("temp", v, prefs), unit: degrees };
}

/** Whether a spoken number starts with a vowel: "an 8 in", "an 11 gal", "an 18 in", "an 80 gal". */
const startsWithVowel = (figure: string): boolean => /^(?:8|11(?!\d)|18(?!\d))/.test(figure);

function inSentence(sentence: string, prefs: Preferences): string {
  if (AS_IT_IS.test(sentence)) return sentence;
  const whole =
    prefs.volume === "gal"
      ? sentence.replace(
          SECOND,
          (_, first: string, second: string) => first + gallons(toNumber(second), prefs),
        )
      : sentence;
  return whole.replace(
    MEASURE,
    (
      found,
      article: string | undefined,
      all: string,
      unit: string,
      aside: string | undefined,
      at: number,
    ) => {
      if (BARE_DEGREES.test(unit) && !ABOUT_HEAT.test(whole)) return found;
      const before = whole.slice(0, at);
      // "pH 8.0 and 25 C": only the last figure is a temperature.
      const own = /pH(?: of)? $/.test(before)
        ? (all.match(new RegExp(`${NUMBER}$`))?.[0] ?? all)
        : all;
      const other = all.slice(0, all.length - own.length);
      const reading = readingOf(unit, own, before, prefs);
      if (!reading) return found;
      if (unit === "kg" && whole.slice(at + found.length).startsWith(" per square")) return found;
      const lead = article ? `${article} ` : "";
      // The text already gives the exact size in the reader's unit: "208 L (55 US gallons)".
      const given = aside?.match(new RegExp(`${NUMBER}(?: to ${NUMBER})?`))?.[0];
      const sameUnit = aside?.includes("lb") ? reading.unit === "lb" : reading.unit === "gal";
      const figures =
        given && sameUnit ? given : own.replace(NUMBERS, (n) => reading.each(toNumber(n)));
      const [low, high, ...rest] = figures.split(" to ");
      const tidy = low === high && !rest.length ? low : figures;
      const text = `${other}${tidy} ${reading.unit}${given && sameUnit ? "" : (aside ?? "")}`;
      if (!article) return lead + text;
      const first = article.startsWith("A") ? "A" : "a";
      return `${first}${startsWithVowel(text) ? "n" : ""} ${text}`;
    },
  );
}

/** One text with every measure in the reader's units. */
export const inUnits = (text: string, prefs: Preferences): string =>
  /\d/.test(text)
    ? text
        .split(/(?<=[.!?]\s+|\n)(?=\S)/)
        .map((sentence) => inSentence(sentence, prefs))
        .join("")
    : text;

/** Fields that are not prose, and the questions people type, which only search reads. */
const AS_WRITTEN = new Set([
  "id",
  "url",
  "sources",
  "look",
  "scientific",
  "aliases",
  "questions",
  "tags",
  "related",
]);

function convert<T>(value: T, prefs: Preferences): T {
  if (typeof value === "string") return inUnits(value, prefs) as T;
  if (Array.isArray(value)) return value.map((v: unknown) => convert(v, prefs)) as T;
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [key, AS_WRITTEN.has(key) ? v : convert(v, prefs)]),
  ) as T;
}

/** Records of one kind in the reader's units. Model constants keep the units of their sources. */
export const recordsInUnits = <K extends keyof KbData>(
  kind: K,
  rows: KbData[K],
  prefs: Preferences,
): KbData[K] => (kind === "parameters" ? rows : convert(rows, prefs));
