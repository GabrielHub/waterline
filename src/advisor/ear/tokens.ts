import type { Kb } from "../../data/kb";
import { terms } from "../../data/names";
import type { Plant, Problem, Species } from "../../data/schema";
import { clean, lengthOf, numberOf, overlaps } from "../language";
import { lexiconFor } from "../lexicon";
import { findNames, reallyAnimals } from "../mentions";

/** A question the way the model sees it. */
export interface Heard {
  /** Its words in order, with a class in place of every animal, plant and number: "how big do xanimal get". */
  words: readonly string[];
  /** What else is in it, for words that stay as they are: a material, an illness, a term of the glossary. */
  marks: readonly string[];
}

const UNIT = (unit: string): RegExp =>
  new RegExp(`\\d+(?:\\.\\d+)? ?-?(?:${unit})(?![a-z0-9])`, "g");

/** Amounts, by what they measure. The first that fits takes the number, and a number alone is left for the end. */
const AMOUNTS: readonly (readonly [RegExp, string])[] = [
  [/[$£€] ?\d+(?:\.\d+)?/g, "xmoney"],
  [UNIT("\\$|£|€|dollars?|usd|bucks|pounds?|quid|euros?"), "xmoney"],
  [UNIT("%|percent"), "xpercent"],
  [UNIT("ppm|mg ?/ ?l|mg per litre"), "xppm"],
  [UNIT("l|litres?|gal|gallons?"), "xlitre"],
  [
    /\d+(?:\.\d+)? ?(?:x|by) ?\d+(?:\.\d+)?(?: ?(?:x|by) ?\d+(?:\.\d+)?)? ?(?:cm|inch(?:es)?|in)?\b/g,
    "xlength",
  ],
  [UNIT("cm|mm|inch(?:es)?|ft|foot|feet"), "xlength"],
  [UNIT("(?:°|degrees?|deg)? ?(?:c|f|celsius|centigrade|fahrenheit)|°|degrees?"), "xdegree"],
  [UNIT("w|watts?"), "xwatt"],
  [UNIT("am|pm|oclock"), "xhour"],
  [/(?<![a-z0-9])\d+(?:\.\d+)?(?![a-z0-9])/g, "xnumber"],
];

const NUMBERS: ReadonlySet<string> = new Set([...AMOUNTS.map(([, word]) => word)]);
const ANIMALS: ReadonlySet<string> = new Set([
  "xbetta",
  "xgoldfish",
  "xcory",
  "xshrimp",
  "xsnail",
  "xfrog",
  "xanimal",
]);
const PLANTS: ReadonlySet<string> = new Set(["xmoss", "xrhizome", "xfloating", "xplant"]);
/** The wider class of a name: a betta is an animal as well. Any other word is itself. */
export const widerClass = (word: string): string =>
  ANIMALS.has(word) ? "xanimal" : PLANTS.has(word) ? "xplant" : word;
/** A class says all there is to say, so its letters mean nothing. */
export const isClass = (word: string): boolean =>
  ANIMALS.has(word) || PLANTS.has(word) || NUMBERS.has(word);

/** Animals that people ask about in ways of their own. */
function classOf({ kind, group }: Species): string {
  if (kind === "shrimp") return "xshrimp";
  if (kind === "snail") return "xsnail";
  if (kind !== "fish") return "xfrog";
  if (group === "betta") return "xbetta";
  if (group === "goldfish-koi") return "xgoldfish";
  return group === "corydoras" ? "xcory" : "xanimal";
}

/** Plants that are tied to wood, or that drift, are asked about in other ways than those in the ground. */
function plantClassOf({ form, id }: Plant): string {
  if (form === "moss" || form === "algae-ball") return "xmoss";
  if (form === "floating") return "xfloating";
  return form === "epiphyte" || /^java-fern|bolbitis/.test(id) ? "xrhizome" : "xplant";
}

const MARK: Record<Problem["category"], string> = {
  "water-quality": "xsign",
  behaviour: "xsign",
  equipment: "xfault",
  parasite: "xillness",
  disease: "xillness",
  "plant-deficiency": "xsign",
  algae: "xalgae",
  pest: "xpest",
};

/** The same for every example the model learns from and every question it is asked. */
export function heardIn(kb: Kb, question: string): Heard {
  const lexicon = lexiconFor(kb);
  const { text, guessed } = lexicon.correct(clean(question));
  const counted = AMOUNTS.reduce((t, [pattern, word]) => t.replace(pattern, ` ${word} `), text);
  const { tokens, animals, plants } = findNames(kb, counted, guessed);
  const materials = lexicon.materials.scan(tokens);
  const problems = lexicon.problems.scan(tokens);
  const names = [
    ...reallyAnimals(animals, materials, problems).map((a) => ({ ...a, word: classOf(a.item) })),
    ...plants.map((p) => ({ ...p, word: plantClassOf(p.item) })),
  ].filter((n) => !materials.some((m) => overlaps(m, n) && lengthOf(m) > lengthOf(n)));
  const words = tokens.flatMap((token, i) => {
    const name = names.find((n) => i >= n.start && i < n.end);
    if (name) return i === name.start ? [name.word] : [];
    // "One" is more often a pronoun than a number.
    return token !== "one" && numberOf(token) !== null ? ["xnumber"] : [token];
  });
  const marks = new Set<string>();
  if (materials.length) marks.add("xmaterial");
  for (const { item } of problems) marks.add(MARK[item.category]);
  if (lexicon.glossary.scan(tokens).length) marks.add("xterm");
  return { words: words.length ? words : terms(question), marks: [...marks] };
}
