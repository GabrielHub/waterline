import { advisorCopy as say } from "../copy/advisor";
import type { Kb } from "../data/kb";
import { terms } from "../data/names";
import type { Plant, Species } from "../data/schema";
import { lowerName, pluralName, pluralWord, sentence } from "../domain/names";
import { nitrateTarget } from "../domain/limits";
import { animalsInside, recentReadings } from "../domain/readings";
import { isInvertebrate } from "../domain/salt";
import { stocking, stockRows, tankFit } from "../domain/stocking";
import type { TankDesign } from "../domain/types";
import { BASICS } from "./basics";
import type { Basic } from "./basics";
import type { Ear, Guess } from "./ear";
import { aroundIn } from "./ear/around";
import { MOST_CHOICES, SURE, WORTH_ASKING } from "./ear/model";
import { clean } from "./language";
import { meaningOf, MEANINGS } from "./meanings";
import type { Group, Meaning, Stands, State, Variant } from "./meanings";
import type { Named } from "./mentions";
import { ILLNESS } from "./answers/health";
import { namesAspect } from "./answers/keeping";
import { hasValues, read, withToxin } from "./read";
import type { Choice, Intent, Topic } from "./types";
import { understand } from "./understand";
import type { Query, Reply } from "./understand";
import { unsaid, whoIsMeant } from "./who";

/** At this chance a sign of illness is not passed over for a harmless meaning. */
const MAY_BE_ILL = 0.15;

/** Above this stocking level, in percent, more animals are no help to those that are here. */
const MOST_FULL = 90;

/** How many of the likeliest meanings are weighed against each other. */
const MOST_COMPARED = 5;

/** What the ear knows besides the question. */
interface Scene {
  design: TankDesign;
  kb: Kb;
  topic: Topic | null;
  now: Date;
  /** The question by the rules, without the question before it. */
  plain: Query;
  /** The animals it is about, whether it names them or not. */
  who: Named<Species>[];
}

/* -------------------------------------------------------------- the slots */

const VALUES: readonly (readonly [RegExp, string])[] = [
  [/\bammonia\b/, "ammonia"],
  [/\bnitrites?\b/, "nitrite"],
  [/\bnitrates?\b/, "nitrate"],
  [/\bph\b|\bacid\w*\b|\balkaline\b/, "pH"],
  [/\bkh\b|\balkalinity\b/, "KH"],
  [/\bgh\b|\bhard(ness|er)?\b|\bsoft(er|en)?\b/, "GH"],
];
const valueIn = (text: string): string | undefined =>
  VALUES.find(([pattern]) => pattern.test(text))?.[1];

/** The value a question is about: named in it, or in the one before, or the one that the last test calls for. */
function valueMeant({ plain, topic, design, now }: Scene): string | undefined {
  const last = recentReadings(design, now);
  return (
    valueIn(plain.text) ??
    valueIn(clean(topic?.question ?? "")) ??
    (last?.ammonia ? "ammonia" : last?.nitrite ? "nitrite" : undefined)
  );
}

const called = (animal: Named<Species>): string =>
  animal.generic ? pluralWord(animal.text) : pluralName(animal.item.name);

const lives = ({ design, kb }: Scene, { item, generic, text }: Named<Species>): boolean =>
  stockRows(design, kb).some(
    ({ species }) => species.id === item.id || (generic && terms(species.name).includes(text)),
  );

const EMPTY = (design: TankDesign): TankDesign => ({ ...design, livestock: [] });

/** The only kind in the tank stands in for the second of two animals: "can neon tetras live with him". */
function pairOf(scene: Scene): Named<Species>[] {
  const { who, design, kb, topic, plain } = scene;
  if (who.length !== 1) return who;
  const besides = (animals: readonly Named<Species>[]): Named<Species>[] =>
    animals.filter((a) => a.item.id !== who[0].item.id);
  const others = besides(whoIsMeant({ text: plain.text, animals: [] }, design, kb, topic));
  if (others.length === 1) return [others[0], who[0]];
  // "Would he go for it", after "could I add a nerite snail": he is the betta that lives here, and it is the snail.
  const before = others.length
    ? []
    : besides(whoIsMeant({ text: "it", animals: [] }, EMPTY(design), kb, topic));
  return before.length === 1 ? [who[0], before[0]] : who;
}

type Slots = Partial<Record<Slot, string>>;
type Slot = "animal" | "other" | "mine" | "plant" | "material" | "problem" | "term" | "value";
const SLOT = /\{(\w+)\}/g;
const slotsOf = (text: string): Slot[] => [...text.matchAll(SLOT)].map(([, slot]) => slot as Slot);
const filled = (text: string, slots: Slots): string | null =>
  slotsOf(text).every((slot) => slots[slot] !== undefined)
    ? text.replace(SLOT, (_, slot: string) => slots[slot as Slot] ?? "")
    : null;

const NEEDS_TWO = "{other}";

function slotsFor(scene: Scene, meaning: Meaning): Slots {
  const { plain, topic, kb } = scene;
  const [first, second] = meaning.ask.includes(NEEDS_TWO) ? pairOf(scene) : scene.who;
  const plant = plain.plants[0]?.item ?? kb.plantsById.get(topic?.plants[0]?.id ?? "");
  const material = plain.materials[0] ?? kb.materialsById.get(topic?.materials[0] ?? "");
  const problem = plain.problems[0] ?? kb.problemsById.get(topic?.problems[0] ?? "");
  const [term] = plain.terms;
  return {
    animal: first && called(first),
    mine: first && (lives(scene, first) ? `my ${called(first)}` : called(first)),
    other: second && called(second),
    plant: plant && lowerName(plant.name),
    material: material ? lowerName(material.name) : (plain.thing ?? undefined),
    problem: problem && lowerName(problem.name),
    term: term?.term,
    value: valueMeant(scene),
  };
}

/* --------------------------------------------------- which answer it gets */

const WRITTEN: ReadonlyMap<string, Basic> = new Map(BASICS.map((b) => [b.headline, b]));
/** The written answer behind a first sentence in the copy file. */
export const writtenFor = (key: keyof typeof say.basics): Basic | undefined =>
  WRITTEN.get(say.basics[key]);

function statesOf({ design, kb, now, who, topic }: Scene): ReadonlySet<State> {
  const last = recentReadings(design, now);
  const rows = stockRows(design, kb);
  const kinds = design.livestock.filter((l) => l.count > 0).length;
  const meant = who.length ? who.map((a) => a.item) : rows.map((r) => r.species);
  const lives = (group: Species["group"]): boolean => rows.some((r) => r.species.group === group);
  const states: [State, boolean][] = [
    ["planning", design.status === "planning"],
    ["cycling", design.status === "cycling"],
    ["stocked", kinds > 0 && design.status !== "planning"],
    ["moved-in", animalsInside(design) === "yes"],
    ["empty", kinds === 0],
    ["alone", kinds === 1],
    ["shelled", rows.some(({ species }) => isInvertebrate(species))],
    ["goldfish", lives("goldfish-koi")],
    ["malawi", lives("malawi-cichlid")],
    [
      "cramped",
      kinds > 0 && meant.some((species) => tankFit(design, species).shortfall === "stop"),
    ],
    ["full", kinds > 0 && stocking(design, kb).percent > MOST_FULL],
    ["fresh", topic === null],
    ["old-water", (last?.nitrate ?? 0) > nitrateTarget(design, kb)],
    // Ammonia in a tank that is cycling without animals is what makes it cycle.
    [
      "toxic",
      Boolean(last?.ammonia || last?.nitrite) && (design.status === "running" || kinds > 0),
    ],
  ];
  return new Set(states.flatMap(([state, is]) => (is ? [state] : [])));
}

/** The words of a question with what its animals are: "is he sleeping" is about a betta. */
const saidOf = ({ plain, who }: Scene): string =>
  [
    plain.text,
    ...who.map(({ item }) => `${item.kind} ${item.group} ${pluralName(item.name)}`.toLowerCase()),
    // The words as typed: "the power was out" has become "power cut" by now.
    plain.raw.toLowerCase(),
  ].join(" ");

/** Words that point at what was said before. */
const LEANS = /\b(it|its|that|this|they|them|he|him|she|her)\b/;

/** What `ask` needs and nobody named. */
const lackingIn = (scene: Scene, meaning: Meaning): Slot | undefined => {
  const slots = slotsFor(scene, meaning);
  return slotsOf(meaning.ask).find((slot) => slots[slot] === undefined);
};

function variantOf(scene: Scene, meaning: Meaning): Variant | undefined {
  const { variants = [] } = meaning;
  const states = new Set(statesOf(scene));
  if (lackingIn(scene, meaning)) states.add("none");
  // "Can I use salt for that" is about the white spots of the question before.
  const before = meaning.group === "signs" && LEANS.test(scene.plain.text) && scene.topic;
  const said = before ? `${saidOf(scene)} ${clean(before.question)}` : saidOf(scene);
  return variants.find(
    ({ words, when = [] }) =>
      (!words || words.test(said)) && [when].flat().every((state) => states.has(state)),
  );
}

const ANSWERS: readonly (keyof Stands)[] = ["as", "asAll", "basic", "problem", "reply"];

/** The question as a button asks it, or null when it lacks the animal or thing that it is about. */
function askedAs(scene: Scene, meaning: Meaning): string | null {
  const slots = slotsFor(scene, meaning);
  const variant = variantOf(scene, meaning);
  const text = [variant?.ask, meaning.ask, meaning.askAll]
    .map((ask) => (ask === undefined ? null : filled(ask, slots)))
    .find((ask) => ask !== null);
  return text === undefined ? null : sentence(text);
}

/* ---------------------------------------------- questions known for certain */

const plainly = (text: string): string => clean(text).replace(/[\s?.!]+$/, "");
const patternOf = (template: string): RegExp =>
  new RegExp(
    `^${plainly(template.replace(SLOT, " slot "))
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/ ?\bslot\b ?/g, (gap) => gap.replace("slot", "(.+)"))}$`,
  );

/** Every question that a button can ask, those without a gap first. */
const LABELS = MEANINGS.flatMap((meaning) =>
  [meaning.ask, meaning.askAll, ...(meaning.variants ?? []).map((v) => v.ask)].flatMap((ask) =>
    ask === undefined ? [] : [{ meaning, slots: slotsOf(ask), pattern: patternOf(ask) }],
  ),
).sort((a, b) => a.slots.length - b.slots.length);

/** The meaning whose own question this is. What stands in a gap has to be known. */
function labelled(scene: Scene): Meaning | undefined {
  const text = plainly(scene.plain.raw);
  return LABELS.find(({ meaning, slots, pattern }) => {
    if (!pattern.test(text)) return false;
    if (!slots.length) return true;
    const { plain } = scene;
    const has: Partial<Record<Slot, boolean>> = {
      animal: plain.animals.length > 0,
      other: plain.animals.length > 1,
      plant: plain.plants.length > 0,
      material: plain.materials.length > 0,
      problem: plain.problems.length > 0,
      term: plain.terms.length > 0,
      value: valueIn(plain.text) !== undefined,
    };
    return slots.every((slot) => has[slot]) && slotsFor(scene, meaning)[slots[0]] !== undefined;
  })?.meaning;
}

/** The name of a guide or a problem alone says exactly what it wants. */
function isTitle({ raw }: Query, kb: Kb): boolean {
  const text = plainly(raw);
  return (
    kb.articles.some((a) => plainly(a.title) === text) ||
    kb.problems.some((p) => [p.name, ...p.aliases].some((x) => plainly(x) === text))
  );
}

const isPrinted = ({ raw }: Query, kb: Kb): boolean =>
  kb.articles.some((a) => a.questions.some((x) => plainly(x) === plainly(raw)));

const ONLY_A_NAME =
  /^(the|my|a|an|and|or|ok|okay|so|then|what|about|how|for|with|to|of|i|mean|meant|it|is|its|one|xname)$/;

/** "The tetras", after "which animal do you mean", or "and the shrimp": the same question about another animal. */
function repeated({ plain, topic }: Scene): Meaning | undefined {
  const before = topic?.meaning === undefined ? undefined : meaningOf(topic.meaning);
  if (!before || !plain.animals.length || !before.ask.includes("{animal}")) return undefined;
  const rest = plain.tokens.filter((_, i) => !plain.animals.some((a) => i >= a.start && i < a.end));
  return rest.every((word) => ONLY_A_NAME.test(word)) ? before : undefined;
}

/** "Red cherry shrimp" and nothing else: what is there to know about them. */
const onlyNamed = ({ plain: { animals, tokens } }: Scene): Meaning | undefined =>
  animals.length === 1 && animals[0].start === 0 && animals[0].end === tokens.length
    ? meaningOf("about")
    : undefined;

/* --------------------------------------------------- from a meaning to a query */

/** Questions that the rules read closely: numbers, wishes and names. Where they agree with the ear, their reading stands. */
const CLOSELY: ReadonlySet<Intent> = new Set<Intent>([
  "add",
  "how-many",
  "together",
  "swap",
  "remove",
  "suggest",
  "suggest-plants",
  "plant",
  "material",
  "compare",
  "cost",
  "water-change",
  "algae",
  "define",
  "legal",
]);

const ask = (scene: Scene, reply: Reply, meaning?: Meaning): Query => ({
  ...scene.plain,
  intent: "general",
  reply,
  typed: scene.plain.text,
  ...(meaning && { meaning: meaning.id }),
});

const EXAMPLE = { animal: "neon-tetra", plant: "java-fern", value: "nitrate" };

/** Asks which animal, plant or value a question is about, with those of this tank as buttons. */
function whichOf(scene: Scene, meaning: Meaning, slot: Slot): Query | null {
  const { design, kb } = scene;
  const choice = (label: string, name: string): Choice | null => {
    const question = filled(meaning.ask, { ...slotsFor(scene, meaning), [slot]: name });
    return question === null ? null : { label: sentence(label), question: sentence(question) };
  };
  const reply = (say: "whichAnimal" | "whichPlant" | "whichValue", names: string[]) => {
    const choices = names.flatMap((name) => choice(name, name) ?? []);
    const example = kb.speciesById.get(EXAMPLE.animal);
    const plant = kb.plantsById.get(EXAMPLE.plant);
    const model = {
      whichAnimal: example ? pluralName(example.name) : "",
      whichPlant: plant ? lowerName(plant.name) : "",
      whichValue: EXAMPLE.value,
    }[say];
    return ask(
      scene,
      { say, choices, example: choice(model, model)?.question ?? meaning.ask },
      meaning,
    );
  };
  if (slot === "animal")
    return reply(
      "whichAnimal",
      stockRows(design, kb).map(({ species }) => pluralName(species.name)),
    );
  if (slot === "plant") {
    const plants = design.plants.flatMap((p) => kb.plantsById.get(p.plantId) ?? []);
    return reply("whichPlant", [...new Set(plants.map((p: Plant) => lowerName(p.name)))]);
  }
  return slot === "value" ? reply("whichValue", ["ammonia", "nitrite", "nitrate", "pH"]) : null;
}

/** Fills the question that a meaning stands for with the animals and numbers of the one that was asked. */
function worded(
  scene: Scene,
  meaning: Meaning,
  text: string,
  { intent, loose }: Pick<Query, "loose"> & { intent?: Intent },
): Query {
  const { plain, design, kb } = scene;
  const typed = plain.text;
  const asked = understand(text, design, kb, null);
  const who = meaning.ask.includes(NEEDS_TWO) ? pairOf(scene) : scene.who;
  const meant = intent ?? asked.intent;
  const isNamed = plain.animals.length > 0 || !asked.animals.length;
  if (
    CLOSELY.has(meant) &&
    plain.intent === meant &&
    isNamed &&
    plain.animals.length >= asked.animals.length
  )
    return { ...plain, meaning: meaning.id };
  // The names in the question say more than those in the wording: a strain, a number, a guess at the spelling.
  const animals = asked.animals.map((a, i) =>
    who[i]
      ? { ...who[i], text: who[i].generic ? who[i].text : a.text, start: a.start, end: a.end }
      : a,
  );
  const about = asked.animals.length ? animals : meant === "suggest" ? plain.animals : [];
  const kept = stockRows(design, kb).map(({ species, count }) => unsaid(species, count));
  return {
    ...asked,
    raw: plain.raw,
    typed,
    intent: meant,
    animals: meant === "together" && !about.length ? kept : about,
    settled: asked.settled.map((s) => animals[asked.animals.indexOf(s)] ?? s),
    plants: asked.plants.length ? asked.plants : meant === "plant" ? plain.plants : [],
    wishes: {
      ...asked.wishes,
      ...(meant === "suggest" || meant === "suggest-plants" ? plain.wishes : {}),
    },
    readings: { ...plain.readings, ...asked.readings },
    unknown: [],
    meaning: meaning.id,
    loose,
  };
}

const ASKS_WHY =
  /^(why (is|are|do|does|did|has|have|cant|wont|dont)|what (is|are|causes) (the|this|these|that|those)|whats (the|this|that)) /;

const FILLERS = new Set(
  "a an the my our your his her its their this that these those it he she him they them i we you me is are am be do does did can could should would will to in on of for at with and or have has get any some please really still".split(
    " ",
  ),
);
/** Words that turn a question round, or ask about the harm in place of the use. */
const TURNS =
  /\b(without|skip\w*|avoid|not|no|never|dont|doesnt|cant|wont|off|out|stop\w*|unplug\w*|instead|less|too|small|bad|wrong|harm\w*|danger\w*|unsafe|kill\w*|hurt\w*|poison\w*|toxic)\b/g;
const ENOUGH_ALIKE = 2 / 3;
/** Meanings where a yes always means "go ahead", and questions that ask for one. */
const PERMITS =
  /^(add-these|live-together|grow-this|release|used-filter|people-food|saltwater|cycle-ammonia)$/;
const ASKS_LEAVE = /^(can|could|may|should|will|would|do|does|is|are)\b/;

/** Whether a question was typed so much like the one it stands for that a yes or no answers both. */
function asksTheSame({ plain, who }: Scene, { id }: Meaning, asks: readonly string[]): boolean {
  const names = new Set(who.flatMap((a) => terms(`${a.text} ${a.item.name}`)));
  const contentOf = (text: string): string[] =>
    terms(text).filter((word) => !FILLERS.has(word) && !names.has(word));
  const turnsOf = (text: string): string => [...new Set(clean(text).match(TURNS))].sort().join(" ");
  if (PERMITS.test(id) && ASKS_LEAVE.test(plain.text) && !turnsOf(plain.raw)) return true;
  const typed = new Set(contentOf(plain.raw));
  return asks.some((ask) => {
    const words = contentOf(ask.replace(SLOT, ""));
    const shared = words.filter((word) => typed.has(word)).length;
    return shared >= words.length * ENOUGH_ALIKE && turnsOf(ask) === turnsOf(plain.raw);
  });
}

/** What people go on to ask about an illness, and its own record knows better than a general answer. */
const GOES_ON =
  /^(recover|which-medicine|catching|about-illness|what-now|how-urgent|watch-for|treat-all|others-die|harmful|get-rid|eats-it)$/;
const ABOUT_THAT = /^(harmful|get-rid|eats-it)$/;
/** "Do I turn up the heat" is about the illness too, and in no way about a tank that is too warm. */
const HEAT = /\b(heat\w*|temp\w*|warm\w*)\b/;

/** The degrees in a question that is known to be about them: "could I drop it to 26". */
const warmthIn = ({ text, readings }: Query): number | undefined => {
  const [bare] = text.match(/\b(1[0-9]|2\d|3[0-5])(\.\d)?\b/) ?? [];
  return readings.tempC ?? (bare === undefined ? undefined : Number(bare));
};

const ABOUT_ANIMALS: ReadonlySet<Group> = new Set<Group>(["room", "food", "life", "signs"]);

/** The question that a meaning stands for, asked about whom and what this one is about. */
function meant(scene: Scene, meaning: Meaning, depth = 0): Query | null {
  const { plain, who, kb } = scene;
  const slots = slotsFor(scene, meaning);
  const variant = variantOf(scene, meaning);
  const lacking = lackingIn(scene, meaning);
  const answers = variant && ANSWERS.some((key) => variant[key] !== undefined) ? variant : meaning;
  const { as, asAll, basic, problem, reply, intent = meaning.intent } = answers;
  if (lacking && meaning.askAll === undefined && !basic && !problem && !reply) {
    const other = meaning.without === undefined ? undefined : meaningOf(meaning.without);
    if (other?.id === "library") return null;
    return other && depth < 2 ? meant(scene, other, depth + 1) : whichOf(scene, meaning, lacking);
  }
  const asks = variant?.ask ? [variant.ask] : [meaning.ask, meaning.askAll ?? meaning.ask];
  const loose = asksTheSame(scene, meaning, asks) ? undefined : true;
  const base: Query = {
    ...plain,
    loose,
    // A filter that rattles is no illness of the shrimp in the tank.
    animals: ABOUT_ANIMALS.has(meaning.group) ? who : plain.animals,
    typed: plain.text,
    meaning: meaning.id,
  };
  if (reply) return ask(scene, { say: reply }, meaning);
  const illness = kb.problemsById.get(scene.topic?.problems[0] ?? "");
  // "Is it harmful", after an answer that was about no problem of the library: that answer has said so.
  const before = !illness && ABOUT_THAT.test(meaning.id) && scene.topic?.meaning;
  const same = before && !ABOUT_THAT.test(before) && !depth ? meaningOf(before) : undefined;
  if (same && !plain.problems.length) return meant(scene, same, depth + 1);
  const goesOn =
    illness &&
    (GOES_ON.test(meaning.id) ||
      (/^(right-temperature|too-|heater-)/.test(meaning.id) &&
        HEAT.test(plain.text) &&
        ILLNESS.has(illness.category)));
  if (goesOn && !variant && !plain.problems.length)
    return { ...base, intent: "health", problems: [illness], after: plain.text };
  const written = basic && writtenFor(basic);
  // A harmless explanation is no use while the water is poisonous.
  if (written && !(written.normal && statesOf(scene).has("toxic")))
    return { ...base, intent: "general", basic: written };
  if (written) return { ...base, intent: "health" };
  const record = problem === undefined ? undefined : kb.problemsById.get(problem);
  if (record)
    return {
      ...base,
      intent: "health",
      problems: [record],
      // Someone with an ill animal or a cracked tank needs to know what to do before why it happens.
      text: plain.text.replace(ASKS_WHY, ""),
      said: plain.said.replace(ASKS_WHY, ""),
    };
  const warmth = meaning.id === "lower-heat" ? warmthIn(plain) : undefined;
  if (warmth !== undefined)
    return worded(scene, meaning, `is ${warmth} degrees ok`, { intent: "temperature" });
  const one = [as, meaning.ask];
  const all = [asAll, meaning.askAll];
  const text = (
    lacking ? [...all, ...one] : [as, ...(as === undefined ? [] : [asAll]), ...one, ...all]
  )
    .map((wording) => (wording === undefined ? null : filled(wording, slots)))
    .find((wording) => wording !== null);
  return text === undefined ? null : worded(scene, meaning, text, { intent, loose });
}

/* ------------------------------------------------------------- the decision */

/** A product that is called by its name is what the question is about. */
const BY_ITS_NAME =
  /^(?!(medic|meds|antibiotic|(de)?worm|painkill|aquarium|table|epsom|sea|rock|cooking|plain|salt)).+/;

/** Nobody means these by a question that could be about something else. */
const NEVER_OFFERED: ReadonlySet<string> = new Set(["library", "help", "thanks", "off-topic"]);

const names = ({ animals, materials, plants }: Query): boolean =>
  animals.length + materials.length + plants.length > 0;

/**
 * Calculations that work with what a question names or measures, where the answer behind a meaning is a general one:
 * "does anubias need soil", "my tank is 31 degrees". The rules find them, and the ear tells whether they are meant.
 */
const CLOSER: Partial<
  Record<Intent, { means: RegExp; reads?: (q: Query, id: string) => boolean }>
> = {
  add: {
    means: /^(add-these|children|price-of|introduce|cycle-with-fish|cycle-faster|fish-now)$/,
    reads: (q) => q.animals.length > 0,
  },
  algae: {
    means: /^(clean-up-crew|hair-algae|black-tufts|green-film|brown-film|slime-sheets|algae)$/,
  },
  compare: { means: /^(word|compare|filter-size)$/ },
  cost: {
    means: /^(cost-|price-of$|feed-how-much$)/,
    reads: (q) => /\b(costs?|expensive|price|pay)\b/.test(q.text),
  },
  care: {
    means: /^(about|aggressive|company|habitat|messiest)$/,
    reads: (q) => namesAspect(q.text),
  },
  cycle: {
    means: /^(fish-now|cycle-done|set-up|add-)/,
    reads: (q, id) =>
      !id.startsWith("add-") || q.animals.length > 0 || /^when\b|\border\b/.test(q.text),
  },
  feeding: {
    means: /^(feed-|fry-food$)/,
    reads: (q, id) => id !== "fry-food" || (q.animals.length > 0 && /\bmuch\b/.test(q.text)),
  },
  filter: {
    means: /^(filter-(size|enough)|used-filter|flow-too-strong)$/,
    reads: (q, id) => {
      if (id === "filter-enough") return /\b(second|two|another|extra|buy|get)\b/.test(q.text);
      if (id === "used-filter") return /\btwo\b/.test(q.text);
      if (/\bsponge\b/.test(q.text)) return false;
      return id === "filter-size" || (names(q) && /\btoo (strong|fast)\b/.test(q.text));
    },
  },
  legal: { means: /^(legal|library|add-these|price-of|grow-this|floating-too-many)$/ },
  light: { means: /^light-/, reads: (q) => !TOO_MUCH.test(q.text) },
  material: {
    means:
      /^(material-safe|found-outside|blackwater|library|(lower|raise)-value|substrate-(which|swap|needed)|plant-soil|which-medicine|fertiliser-safe)$/,
    // "Would more iron do it" and "is there copper in fertiliser" are about the food of plants, not about a piece of metal.
    reads: (q, id) =>
      names(q) && !(id === "fertiliser-safe" && /\b(iron|fertiliser|plant food)\b/.test(q.text)),
  },
  medicine: {
    means: /./,
    reads: (q, id) =>
      BY_ITS_NAME.test(q.treatment?.name ?? "")
        ? meaningOf(id)?.group !== "signs"
        : /^(salt|material-safe|fertiliser-safe)$/.test(id)
          ? !q.follows && !/\bneed\b/.test(q.text)
          : id === "which-medicine" && !/\b(shrimps?|snails?|copper)\b/.test(q.text),
  },
  parameter: {
    means: /^(water-ok|right-value)$/,
    reads: (q) => valueIn(q.text) !== undefined && /\bmy\b/.test(q.text),
  },
  plant: { means: /^(grow-this|plant-(this|soil|light)|plants-slow|co2-needed)$/, reads: names },
  remove: {
    means: /^(take-out|rehome|trim-plants|plants-)/,
    reads: (q, id) => (id === "rehome" ? /\bshould\b/.test(q.text) : names(q)),
  },
  substrate: {
    means: /^(substrate-(which|depth|swap|needed)|material-safe|library)$/,
    // Sand from outside is not the clean sand of a shop, and "how do I swap it" is not "which one".
    reads: (q, id) =>
      !/\b(beach|river|garden|outside|found)\b/.test(q.text) &&
      !(id === "substrate-swap" && /\b(how|when|last|replac\w*)\b/.test(q.text)) &&
      !(id === "substrate-which" && /\bor\b/.test(q.text) && q.materials.length < 2) &&
      (!/^(library|substrate-needed)$/.test(id) || q.materials.length > 0),
  },
  "suggest-plants": { means: /^(plant-(ideas|light)|grow-this|add-these)$/ },
  suggest: {
    means:
      /^(mates|what-next|clean-up-crew|easy-fish|add-these|how-many-of|cost-start|price-of|tiny-tank|tank-to-buy)$/,
    reads: (q, id) => id !== "price-of" || !q.animals.length,
  },
  tasks: { means: /^time-needed$/ },
  temperature: {
    means: /^(too-(warm|cold)|right-temperature|heater-too-hot)$/,
    reads: (q) => q.readings.tempC !== undefined,
  },
  together: {
    means: /^(live-together|swap|company|fighting|babies)$/,
    reads: (q) => q.animals.length > 1,
  },
  "water-change": {
    means: /^(water-change|change-)/,
    reads: (q) => /\d ?(%|percent)/.test(q.text),
  },
};
const isCloser = (q: Query, { id }: Meaning): boolean => {
  const closer = CLOSER[q.intent];
  return Boolean(closer?.means.test(id) && (closer.reads?.(q, id) ?? true));
};

/** An answer that somebody wrote for these very words says more than a calculation. */
const hasItsOwn = (variant: Variant | undefined): boolean =>
  Boolean(variant?.problem ?? (variant?.words && variant.basic));

const TOO_MUCH = /\btoo (strong|bright|much|intense|high)\b/;

/**
 * A reading that comes with a question of its own: "nitrate is only 5, too low for this many plants" is about the plants,
 * and "ph has dropped to 6.2, has the cycle stalled" about the cycle. The reading alone would be judged for the animals.
 */
const WITH_A_VALUE: readonly { means: string; words: RegExp; when?: State }[] = [
  {
    means: "plants-nitrate-low",
    words:
      /^(?=.*\bnitrates?\b)(?=.*\b(plants?|planted|carpet|stems?)\b).*\b(low|enough|only|more|hungry|starv\w*)\b/,
  },
  {
    means: "cycle-stuck",
    words:
      /^(?=.*\b(cycl\w*|bacteria|filter)\b).*\b(stall\w*|stuck|stopp?\w*|crash\w*|died|dead|paus\w*)\b/,
    when: "cycling",
  },
];
const askedWithValue = (scene: Scene): Meaning | undefined => {
  const states = statesOf(scene);
  const found = WITH_A_VALUE.find(
    ({ words, when }) => words.test(scene.plain.text) && (!when || states.has(when)),
  );
  return found && !states.has("toxic") ? meaningOf(found.means) : undefined;
};

/** "What about 28 then", after "could I turn the heater down to 26". */
const repeatedWarmth = ({ plain, topic }: Scene): Meaning | undefined =>
  topic?.meaning === "lower-heat" && warmthIn(plain) !== undefined && plain.tokens.length <= 7
    ? meaningOf("lower-heat")
    : undefined;

/** Whether two readings of a question end in the same answer. */
const answersLike = (a: Query, b: Query): boolean =>
  a.intent === b.intent &&
  a.basic?.headline === b.basic?.headline &&
  (a.intent !== "general" || a.basic !== undefined) &&
  (a.intent !== "health" || a.problems[0]?.id === b.problems[0]?.id);

/** Intents with one answer for a tank, however they are put. The others answer what the words ask: how big, how old. */
const ONE_ANSWER: ReadonlySet<Intent> = new Set<Intent>([
  "general",
  "health",
  "suggest",
  "suggest-plants",
  "add",
  "together",
  "how-many",
  "status",
  "water-change",
  "legal",
]);
const isSame = (a: Query, b: Query): boolean =>
  answersLike(a, b) && (ONE_ANSWER.has(a.intent) || a.text === b.text);

/** The likeliest meanings as questions to choose from. */
function choicesFrom(scene: Scene, guesses: readonly Guess[]): Choice[] {
  const texts = guesses.flatMap(({ meaning: id, chance }) => {
    const meaning = NEVER_OFFERED.has(id) || chance < WORTH_ASKING ? undefined : meaningOf(id);
    return (meaning && askedAs(scene, meaning)) ?? [];
  });
  return [...new Set(texts)]
    .slice(0, MOST_CHOICES)
    .map((text) => ({ label: text, question: text }));
}

/**
 * Reads a question with the ear: what it means, and whom it is about. The rules still read what they read exactly: a link,
 * a test result, a question from a button. They also answer what is about aquariums but not among the meanings.
 */
export function hear(
  question: string,
  design: TankDesign,
  kb: Kb,
  topic: Topic | null,
  now: Date,
  ear: Ear,
  /** The id of the meaning, where the words leave no doubt. */
  sure?: string,
): Query {
  const rules = (): Query => read(question, design, kb, topic, now);
  const plain = understand(withToxin(question, design, now), design, kb, null);
  if (plain.linked) return rules();
  const scene: Scene = {
    design,
    kb,
    topic,
    now,
    plain,
    who: whoIsMeant(plain, design, kb, topic),
  };
  if (hasValues(plain)) {
    const about = askedWithValue(scene);
    return (about && meant(scene, about)) ?? rules();
  }
  const known = sure === undefined ? undefined : meaningOf(sure);
  const certain =
    labelled(scene) ??
    (known && !lackingIn(scene, known) ? known : undefined) ??
    repeated(scene) ??
    repeatedWarmth(scene) ??
    onlyNamed(scene);
  if (certain) return meant(scene, certain) ?? rules();
  if (isTitle(plain, kb)) return rules();
  // "Why?" and "what about four then" say nothing without the question before.
  const leaning = topic && rules();
  if (leaning?.follows && leaning.intent === "why") return leaning;

  const guesses = ear.hear(
    kb,
    question,
    aroundIn({
      status: design.status,
      toxic: statesOf(scene).has("toxic"),
      after: topic?.meaning,
    }),
  );
  const search: Query = { ...plain, intent: "general" };
  const likely = guesses.filter((g) => g.chance >= WORTH_ASKING).slice(0, MOST_COMPARED);
  const readings = likely.flatMap(({ meaning: id, chance }) => {
    const meaning = meaningOf(id);
    if (!meaning) return [];
    return [{ meaning, chance, query: (id !== "library" && meant(scene, meaning)) || search }];
  });
  const [best] = readings;
  if (!best) return search;
  const ill = guesses.find((g) => meaningOf(g.meaning)?.group === "signs");
  const mayBeIll = best.meaning.group !== "signs" && (ill?.chance ?? 0) >= MAY_BE_ILL;
  // Meanings that end in the same answer need no choice between them.
  const chance = readings.reduce(
    (sum, r) => (r === best || isSame(r.query, best.query) ? sum + r.chance : sum),
    0,
  );
  const byRules = rules();
  const isSure = chance >= SURE && !mayBeIll;
  const closer = (isSure ? [best] : readings).find(
    (r) => isCloser(byRules, r.meaning) && !hasItsOwn(variantOf(scene, r.meaning)),
  );
  if (closer) {
    // "What does he eat" names nobody, and the rules would add up the food of the whole tank.
    const isTheirs =
      byRules.intent === "feeding" && !byRules.animals.length && plain.follows === null;
    return {
      ...byRules,
      ...(isTheirs && scene.who.length === 1 && { animals: scene.who }),
      meaning: closer.meaning.id,
    };
  }
  if (isSure) return best.query;
  // A guide that answers this very question is better than a question back.
  if (isPrinted(plain, kb)) return byRules;
  // Where the ear hesitates, the rules decide between the meanings it has in mind.
  const agreed = readings.find(({ query }) => !query.reply && answersLike(query, byRules));
  if (agreed) return agreed.query;
  const choices = choicesFrom(scene, mayBeIll && ill ? [ill, ...guesses] : guesses);
  return choices.length > 1 || (choices.length && best.meaning.id !== "library")
    ? ask(scene, { say: "unsure", choices })
    : search;
}
