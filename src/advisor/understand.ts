import type { Kb } from "../data/kb";
import { terms } from "../data/names";
import type { Plant, Species } from "../data/schema";
import type { TankDesign } from "../domain/types";
import type { Basic } from "./basics";
import { intentOf } from "./intent";
import type { Findings } from "./intent";
import { clean, lengthOf, numberOf, overlaps } from "./language";
import type { Label } from "./labels";
import { gearIn, lexiconFor } from "./lexicon";
import { findNames, keptOf, membersOf, reallyAnimals, settledIn } from "./mentions";
import type { Named } from "./mentions";
import type { Goods } from "./products";
import { calledHigh, readingsIn } from "./readings";
import type { Aspect } from "./shop";
import { objectOf, treatmentIn } from "./treatments";
import type { Choice, Intent, TestValues, Topic } from "./types";
import { wishesIn } from "./wishes";

export interface Query extends Findings {
  raw: string;
  /** The text as a list of normalised words. Positions of names refer to it. */
  tokens: readonly string[];
  intent: Intent;
  /** Words that nothing in the library explains. */
  unknown: readonly string[];
  /** Numbers are the total to end up with ("can I keep 24"), not an addition. */
  total: boolean;
  /** The earlier topic this question leans on, if it does. */
  follows: Topic | null;
  /** One page of the library is meant, so no rule may send the question elsewhere. */
  linked: boolean;
  /** A question about the method itself, as distinct from an animal or a reading in such a tank. */
  walstad?: "method" | "depth" | "filter" | "cycle" | "changes";
  /** Things with a brand in the question, and what is asked about them. */
  goods?: Goods;
  /** The words of a shop, which stand for no single record. */
  label?: Label;
  aspect?: Aspect;
  /** The written answer that an everyday wording stands for. */
  basic?: Omit<Basic, "asks">;
  /** What is asked now about the illness of the answer before: "will he die", "what medicine". */
  after?: string;
  /** The question as it was typed, tidied, where `text` is another wording of it. */
  typed?: string;
  /** What the ear heard, as the id of a meaning. */
  meaning?: string;
  /** The ear put the question in other words, perhaps the other way round, so a bare yes or no could mislead. */
  loose?: true;
  /** What to say where no calculation and no record is needed, or where the question has to be asked back. */
  reply?: Reply;
}

export type Reply =
  | { say: "thanks" | "offTopic" | "app" | "mine" | "cannotSee" }
  /** Several meanings are likely. */
  | { say: "unsure"; choices: readonly Choice[] }
  /** The meaning is clear, and who or what it is about is not. */
  | {
      say: "whichAnimal" | "whichPlant" | "whichValue";
      choices: readonly Choice[];
      example: string;
    };

/** What people call animals, and the words that point at some without a name: "2 more", "it". */
const LIVING =
  /^(\w+ )?(more|it|them|one|ones|some|others?|another|this|that|these|those|\d+)$|\b(fish|animals?|plants?|mates?|friends?|company|companions?|babies|fry|something|anything)\b/;

/** Signs that a question continues the one before it. */
const LEANS =
  /^(and|also|plus|or|what about|how about|what if|but|then|instead|ok|okay|so)\b|\b(they|them|it|its|those|these|that|this one|their|he|she|him|her|one|ones|instead|too|as well|same)\b/;

const WORD = /[a-z0-9]+/g;

/** The kind an animal is, in a word that no rule takes for sand, salt or ice: "cichlid". */
function kindIn({ text, item }: Named<Species>): string {
  const last = text.split(" ").at(-1) ?? "";
  return terms(item.group).includes(last) ? last : item.kind;
}

/**
 * A question with each animal's name cut to its kind, because "silver dollars" ask for no price and a "sand cichlid" for
 * no sand. `written` is the question before its spelling was corrected, or the corrected `text` itself.
 */
function unnamed(written: string, text: string, animals: readonly Named<Species>[]): string {
  const fixed = [...text.matchAll(WORD)];
  const words = [...written.matchAll(WORD)];
  const end = (word: RegExpExecArray): number => word.index + word[0].length;
  let out = "";
  let from = 0;
  let next = 0;
  for (const animal of animals) {
    if (animal.generic || animal.end - animal.start < 2) continue;
    const spans = fixed.flatMap((_, i) =>
      fixed.slice(i, i + animal.end - animal.start + 2).map((__, n) => [i, i + n] as const),
    );
    const place = spans.find(
      ([a, b]) =>
        a >= next && terms(text.slice(fixed[a].index, end(fixed[b]))).join(" ") === animal.text,
    );
    if (!place || !words[place[1]]) continue;
    const [first, last] = place;
    const kind = kindIn(animal);
    const many = words[last][0].endsWith("s") && !/(s|fish|shrimp)$/.test(kind);
    out += `${written.slice(from, words[first].index)}${kind}${many ? "s" : ""}`;
    from = end(words[last]);
    next = last + 1;
  }
  return out + written.slice(from);
}

/** Leaves the animals that live there already out of a question about adding others: "2 guppies in with my betta". */
function guestsOnly(
  { animals, settled }: Findings,
  intent: Intent,
  design: TankDesign,
  kb: Kb,
): Pick<Query, "intent"> & Partial<Pick<Query, "animals">> {
  if (!settled.length || (intent !== "add" && intent !== "how-many")) return { intent };
  const guests = animals.filter((a) => !settled.includes(a));
  if (intent === "how-many") return { intent, animals: guests };
  const isHere = ({ item, text }: Named<Species>): boolean =>
    keptOf(design, [item, ...membersOf(kb, text)]).length > 0;
  // A betta that this tank does not have still has to get along with the newcomers.
  if (guests.length)
    return settled.every(isHere) ? { intent, animals: guests } : { intent: "together" };
  return { intent };
}

/** The page of the library whose link asks this question, for questions that the library writes itself. */
function linkedPage(raw: string, kb: Kb): Pick<Query, "intent" | "terms" | "problems"> | null {
  const is = (name: string, other: string): boolean => name.toLowerCase() === other.toLowerCase();
  const meant = /^what does (.+) mean for my tank\??$/i.exec(raw.trim())?.[1];
  const term = meant && kb.glossary.find((g) => is(g.term, meant));
  if (term) return { intent: "define", terms: [term], problems: [] };
  const feared = /^could [“"](.+)[”"] be the problem in my tank\?/i.exec(raw.trim())?.[1];
  const problem = feared && kb.problems.find((p) => is(p.name, feared));
  return problem ? { intent: "health", terms: [], problems: [problem] } : null;
}

/** A named method is more specific than the model's general answers about cycling or aquasoil. */
function walstadQuestion(q: Query): Query["walstad"] {
  const { text, intent } = q;
  if (q.animals.length || q.plants.length || q.problems.length || Object.keys(q.readings).length)
    return;
  const named = /\b(walstads?|dirted|ecology of (the )?planted aquarium)\b/.test(text);
  if (
    intent === "substrate" &&
    /\b(depth|how (much|thick|deep))\b/.test(text) &&
    (named || /\b(dirt|potting soil)\b/.test(text))
  )
    return "depth";
  if (!named) return;
  if (calledHigh(text)) return;
  if (intent === "water-change") return "changes";
  if (
    (intent === "filter" || intent === "substrate") &&
    /\b(filters?|filtration)\b/.test(text) &&
    /\b(need|without|skip|remove|no|necessary)\b/.test(text) &&
    !/\b(size|which|what (kind|type|filter)|flow|turnover|strong|large|big)\b/.test(text)
  )
    return "filter";
  if (intent === "parameter" && /\b(affect|take up|use|absorb|remove)\b.*\bammonia\b/.test(text))
    return "method";
  if (intent === "cycle" || (intent === "parameter" && /\b(add|dose)\b.*\bammonia\b/.test(text)))
    return "cycle";
  if (intent === "general" || intent === "define" || intent === "substrate") return "method";
}

/** The record for a person who felt a current in the water. */
export const SHOCK_ID = "electric-shock-from-tank";

/** "I got a shock from the tank", "my hand tingles in the water": a person was hurt, and not a fish. */
const SHOCKED = new RegExp(
  [
    "\\b(shock|zap|jolt|buzz|electrocute|tingle)(s|ed|ing|ped|ping)? (me|us|my (left |right )?(hands?|arms?|fingers?|skin|son|daughter|kids?|child|wife|husband|partner))\\b",
    "\\b(give|gives|giving|gave|given) (me|us|my \\w+) (\\w+ ){0,3}(shocks?|zaps?|jolts?|tingles?)\\b",
    "\\b(i|ive|im|we|weve|my (hands?|arms?|fingers?|skin|son|daughter|kids?|child|wife|husband|partner)) ((?!(my|the|our)\\b)\\w+ ){0,3}(got|get|getting|had|felt|feel|feels|feeling|received|been|was|were) (\\w+ ){0,3}(shock(s|ed)?|zap(s|ped)?|jolt(s|ed)?|tingl(e|es|ing|y)|electrocuted)\\b",
    "^(just |ive |been )*(got|getting|been) (\\w+ ){0,3}(shock(ed)?|zapped|electrocuted)\\b",
    "\\bmy (left |right )?(hands?|arms?|fingers?|skin) (\\w+ ){0,2}tingl\\w*",
    "\\b(water|tank|aquarium|heater|filter|lamp|lid) (\\w+ ){0,2}(shocks|shocked|zaps|zapped|tingles|tingled)\\b(?! (my|the|our|a|his|her|its)\\b)",
  ].join("|"),
);
/** A surprise, or water that an animal was not used to. "Can I get a shock" asks what might happen. */
const NO_CURRENT =
  /\b(temperature|temp|thermal|ph|osmotic|cold|heat|acclimation) shock|\bshock(ed)? (at|how|that|to|because|by how|my|the (fish|shrimp|plants?))\b|\bshock when i (saw|read|heard)\b|^(can|could|will|do) \b(?!.*\b(just|i felt)\b)/;
const isShocked = (said: string): boolean => SHOCKED.test(said) && !NO_CURRENT.test(said);

export function understand(raw: string, design: TankDesign, kb: Kb, previous: Topic | null): Query {
  const lexicon = lexiconFor(kb);
  const { text, guessed, unknown } = lexicon.correct(clean(raw));
  const found = findNames(kb, text, guessed);
  const { tokens } = found;
  // "Spots on the glass" are on the tank itself.
  const named = lexicon.materials
    .scan(tokens)
    .filter((m) => m.text !== "glass" || !/\b(the|my|on|off) glass\b/.test(text));
  const problems = lexicon.problems.scan(tokens);
  // "Peat moss" is no moss.
  const plants = found.plants.filter(
    (p) => !named.some((m) => overlaps(m, p) && lengthOf(m) > lengthOf(p)),
  );
  const animals = reallyAnimals(found.animals, named, problems);
  const names = [...animals, ...plants].filter((n) => !n.generic);
  const said = unnamed(text, text, animals);
  // "Can I put salt in with my betta" wants to add salt. The betta is there already.
  const object = objectOf(said);
  const isNamed =
    object !== null &&
    [...animals.map(kindIn), ...[...animals, ...plants, ...named].map((n) => n.text)].some((name) =>
      ` ${terms(object).join(" ")} `.includes(` ${name} `),
    );
  /** Records named outside the names of animals and plants, so that "copper tetra" is not about copper. */
  const outside = <T>(found: readonly { item: T; start: number; end: number }[]): T[] => [
    ...new Set(found.filter((m) => !names.some((n) => overlaps(n, m))).map((m) => m.item)),
  ];
  const findings: Findings = {
    text,
    said,
    animals,
    settled: settledIn(kb, design, tokens, animals),
    plants,
    materials: outside(named),
    problems: outside(problems),
    terms: outside(lexicon.glossary.scan(tokens)),
    gear: gearIn(said),
    readings: valuesIn(text),
    wishes: wishesIn(said),
    treatment:
      isNamed && !/\bcopper\b/.test(said)
        ? null
        : treatmentIn(unnamed(clean(raw), text, animals), unknown),
    thing: isNamed || (object !== null && LIVING.test(object)) ? null : object,
  };
  const query: Query = {
    ...findings,
    ...guestsOnly(findings, intentOf(findings, design), design, kb),
    raw,
    tokens,
    unknown,
    total:
      /\b(have|keep|keeping|house|live|total)\b/.test(text) &&
      !/\b(add|adding|more|another|extra|buy|get)\b/.test(text),
    follows: null,
    linked: false,
  };
  const shock = isShocked(said) ? kb.problemsById.get(SHOCK_ID) : undefined;
  const page = shock
    ? { intent: "health" as const, terms: [], problems: [shock] }
    : linkedPage(raw, kb);
  const walstad =
    !page || page.terms[0]?.id === "walstad-method" ? walstadQuestion(query) : undefined;
  if (walstad)
    return {
      ...query,
      linked: true,
      intent: walstad === "changes" ? "water-change" : "general",
      walstad,
    };
  if (page)
    return { ...query, ...page, linked: true, animals: [], plants: [], materials: [], thing: null };
  if (!previous) return query;
  return LEANS.test(text) || isFragment(query) || refines(query, previous)
    ? followUp(query, previous, kb, design)
    : query;
}

/** The results in a question. A toxin called high without a number counts for more than the zeros beside it. */
function valuesIn(text: string): TestValues {
  const found = readingsIn(text);
  const high = calledHigh(text);
  return high && found[high] === undefined && !found.ammonia && !found.nitrite ? {} : found;
}

/** "How many?", "any others?": too short to mean anything without what came before. */
const isFragment = (q: Query): boolean =>
  q.intent === "why" ||
  (q.intent === "general" &&
    q.tokens.length <= 4 &&
    !q.animals.length &&
    !q.plants.length &&
    !q.materials.length &&
    !q.terms.length);

/** A number on its own: "what about 4 instead", "just two then". */
function loneCount(tokens: readonly string[]): number | null {
  // "One" is more often a pronoun: "the blue one".
  if (/\b(just|only|even|with) (a single )?one\b/.test(tokens.join(" "))) return 1;
  const word = tokens.find((t) => t !== "one" && numberOf(t) !== null);
  return word === undefined ? null : numberOf(word);
}

const recall = <T extends { id: string }>(
  rows: Topic["animals"],
  records: ReadonlyMap<string, T>,
): Named<T>[] =>
  rows.flatMap(({ id, count }) => {
    const item = records.get(id);
    const place = { text: id, start: 0, end: 0 };
    return item
      ? [{ item, count, vague: false, generic: false, approximate: false, ...place }]
      : [];
  });

/** One animal does something to another: "will he eat them", "would they fight". */
const MEETS =
  /\b(he|she|it|they)\b.*\b(eat|attack|fight|kill|nip|bother|bully|hurt|harm|chase)\b.*\b(him|her|it|them|each other)\b/;

/** Questions that can be asked again about another animal, plant or material. */
const REPEATABLE: ReadonlySet<Intent> = new Set<Intent>([
  "add",
  "how-many",
  "remove",
  "plant",
  "material",
  "feeding",
  "care",
  "cost",
]);

/** "Something more colourful", "a bottom dweller", after a suggestion. */
const refines = (q: Query, { intent }: Topic): boolean =>
  (intent === "suggest" || intent === "suggest-plants") &&
  q.tokens.length <= 6 &&
  (q.intent === intent || q.intent === "general" || q.intent === "define");

const LEARN: ReadonlySet<Intent> = new Set<Intent>(["care", "feeding"]);

const COSTS_OF_TANK =
  /^(?!.*\b(they|them|these|those|each one)\b).*(\b(run(ning)?|month(ly)?|year(ly)?|set ?up|upkeep|maintain|bills?|in total|altogether)\b|\bthe (whole )?(tank|aquarium)\b)/;

/** Fills in what a short question leaves out from the one before it. */
function followUp(q: Query, topic: Topic, kb: Kb, design: TankDesign): Query {
  const animals: Named<Species>[] = recall(topic.animals, kb.speciesById);
  const plants: Named<Plant>[] = recall(topic.plants, kb.plantsById);
  const linked: Query = { ...q, follows: topic };
  if (q.intent === "why") return linked;
  // "How much does it cost to run each month" is about the tank, whatever came before.
  if (q.intent === "cost" && COSTS_OF_TANK.test(q.text)) return q;

  // "A small one then", after an animal that grows too big, asks for a smaller kind.
  if (
    animals.length === 1 &&
    !q.animals.length &&
    /\b(small(er)?|little|tiny|mini|dwarf) (one|ones|kind|type|sort|version|species)\b/.test(
      q.text,
    ) &&
    !/\bjust one\b/.test(q.text) &&
    ["add", "how-many", "together", "care"].includes(topic.intent)
  ) {
    const [animal] = animals;
    return {
      ...linked,
      intent: "suggest",
      animals: [
        {
          ...animal,
          count: null,
          generic: true,
          text: kindIn({ ...animal, text: terms(animal.item.name).join(" ") }),
        },
      ],
      wishes: { size: "small" },
    };
  }

  // "Any others?" and "something more colourful" go on from a suggestion, with the same wishes as before.
  const traits = Object.entries(q.wishes).filter(([, value]) => value !== undefined);
  const others = /\b(others?|else|different|another|alternatives?)\b/.test(q.text);
  if (
    (topic.intent === "suggest" || topic.intent === "suggest-plants") &&
    !q.animals.length &&
    !q.plants.length &&
    (others || (traits.length > 0 && q.intent !== "health"))
  )
    return {
      ...linked,
      intent: topic.intent,
      wishes: { ...wishesIn(clean(topic.question)), ...Object.fromEntries(traits) },
    };

  if (!q.animals.length && !q.plants.length && !q.materials.length) {
    // "Will he eat them" is about the animals here and the newcomer.
    if (animals.length === 1 && MEETS.test(q.text)) {
      const [newcomer] = animals;
      const others = design.livestock.filter(
        (l) => l.count > 0 && l.speciesId !== newcomer.item.id,
      );
      const here = recall(
        others.map((l) => ({ id: l.speciesId, count: null })),
        kb.speciesById,
      );
      if (here.length) return { ...linked, intent: "together", animals: [...here, newcomer] };
    }
    const count = Object.keys(q.readings).length ? null : loneCount(q.tokens);
    const aboutTime = /\b(how|when|litres?|gallons?|days?|weeks?|hours?|minutes?)\b/.test(q.text);
    // "What about 4 instead?" keeps the subject and changes the number.
    if (count !== null && !aboutTime && animals.length)
      return {
        ...linked,
        intent: topic.intent === "remove" ? "remove" : "add",
        animals: animals.map((a) => ({ ...a, count })),
      };
    if (count !== null && !aboutTime && plants.length)
      return { ...linked, intent: "plant", plants: plants.map((p) => ({ ...p, count })) };
    // "How big do they get?" keeps the subject and changes the question.
    const subject: Query = {
      ...linked,
      animals,
      plants,
      materials: topic.materials.flatMap((id) => kb.materialsById.get(id) ?? []),
      problems: q.problems.length
        ? q.problems
        : topic.problems.flatMap((id) => kb.problemsById.get(id) ?? []),
    };
    if (/\b(what|which|something|anything)\b.*\b(instead|else)\b/.test(q.text) && animals.length)
      return { ...linked, intent: "suggest" };
    // "How big do they get?" after a pair of species is about the first of them.
    const first = { ...subject, animals: animals.slice(0, 1) };
    const alone = intentOf(first, design);
    // The animals of the last question do not make this one about an illness.
    if (alone === "health" && q.intent === "general" && !topic.problems.length)
      return { ...subject, intent: "general" };
    return LEARN.has(alone) && !/\b(each other|together|both)\b/.test(q.text)
      ? { ...first, intent: alone }
      : { ...subject, intent: intentOf(subject, design) };
  }

  // "And with shrimp?" and "can I add shrimp too?" keep the subject and add a companion.
  if (
    q.animals.length &&
    animals.length &&
    /\b(with|too|as well|also|plus|together|alongside)\b|\b(they|it|he|she)\b.*\b(eat|attack|fight|kill|nip|bother|bully|hurt|harm|chase|like)\b|\b(eat|attack|fight|kill|nip|bother|bully|hurt|harm|chase)\b.*\b(them|it|him|her)\b/.test(
      q.text,
    )
  ) {
    const others = q.animals.filter((a) => !animals.some((b) => b.item.id === a.item.id));
    const adding =
      (topic.intent === "add" || topic.intent === "suggest" || topic.intent === "how-many") &&
      /\b(too|as well|also|plus)\b/.test(q.text);
    return { ...linked, animals: [...animals, ...others], intent: adding ? "add" : "together" };
  }

  // "What about guppies?" asks the same thing about something else.
  const asksAgain =
    /^((and|or|but|ok|okay|so|then|also) )?(what about|how about|what if)\b|^(and|or)\b/;
  const bare = q.intent === "add" || q.intent === "plant" || q.intent === "material";
  if (!bare || !asksAgain.test(q.text)) return q;
  if (topic.intent === "together" && animals.length > 1 && q.animals.length === 1)
    return { ...linked, animals: [animals[0], q.animals[0]], intent: "together" };
  const same =
    topic.intent === "plant"
      ? q.plants.length
      : topic.intent === "material"
        ? q.materials.length
        : q.animals.length;
  return REPEATABLE.has(topic.intent) && same ? { ...linked, intent: topic.intent } : q;
}
