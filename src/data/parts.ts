import type { Article, KbKind, Species } from "./schema";

/**
 * How the library is cut into files. Pages name the parts they read, so that nobody waits for texts that are not on
 * the page. No runtime imports: scripts/build-kb.ts writes the files with what stands here.
 */

/** Fields that only pages of single records and the search read. They lie in "<kind>-texts". */
export const LONG_TEXTS = {
  species: ["groupNote", "compatibility", "care", "sexing", "breedingNote", "sources"],
  plants: ["propagation", "care", "problems", "sources"],
  materials: ["avoidWhen", "sources"],
  equipment: ["bestFor", "drawbacks", "sizing", "maintenance", "sources"],
  parameters: ["usedFor", "derivation", "sources"],
  problems: ["cause", "firstSteps", "treatment", "prevention", "cautions", "sources"],
  articles: ["keyFacts", "sections", "sources"],
  products: ["goodFor", "watchOut", "sources"],
} as const satisfies Partial<Record<KbKind, readonly string[]>>;

export type TextKind = keyof typeof LONG_TEXTS;
/** One file: the records of a kind as lists and rules need them, or their long texts. */
export type KbPart = KbKind | `${TextKind}-texts`;

/** What the rules about a tank read and what the drawing of it needs. Enough for every page that plans one. */
export const FACTS = [
  "species",
  "plants",
  "materials",
  "equipment",
  "parameters",
] as const satisfies readonly KbPart[];

/** Everything, the useful things first. For the search and for answers. */
export const KB_PARTS = [
  ...FACTS,
  "articles",
  "problems",
  "products",
  "glossary",
  "species-texts",
  "plants-texts",
  "materials-texts",
  "equipment-texts",
  "problems-texts",
  "articles-texts",
  "parameters-texts",
  "products-texts",
] as const satisfies readonly KbPart[];

/** Records with the texts of the other file put back in. */
export function withTexts<R extends { id: string }>(
  rows: readonly R[],
  texts: readonly { id: string }[],
): R[] {
  const byId = new Map(texts.map((row) => [row.id, row]));
  return rows.map((row) => ({ ...row, ...byId.get(row.id) }));
}

/** What a rule quotes stays with the record: why an animal is unsuitable, and whom it cannot live with. */
export const isQuoted = (field: string, { flags, notWith }: Species): boolean =>
  (field === "care" && flags.includes("not-recommended")) ||
  (field === "compatibility" && notWith !== undefined);

const WORDS_PER_MINUTE = 220;
export function readingMinutes({ sections }: Pick<Article, "sections">): number {
  const words = sections
    .map((section) => section.body)
    .join(" ")
    .split(/\s+/);
  return Math.max(1, Math.round(words.length / WORDS_PER_MINUTE));
}

/** An old tank may also bring out colours or feed fry, which is no reason to wait. */
const NOT_A_NEED = /colou?r|bring out|come up|\bfry\b/i;
/** The ways the records ask for a tank that has run for months. A mature filter alone is not one of them. */
const OLD_TANK = [
  /\ban? (?:[\w-]+,? ){0,5}?(?:mature|matured|well-matured|settled|established),? (?:[\w-]+,? ){0,5}?tank\b/i,
  /\btank (?:that )?(?:is|has) (?:well )?matured?\b/i,
  /\bmature,? (?:[\w-]+,? )?(?:water|algae|stones)\b/i,
  /\bmonths old\b/i,
  /\b(?:run|running|grown?|matured?)\b[^.;]{0,40}\bfor (?:\w+ ){0,4}months\b/i,
  /\bnew(?:ly set up)? tanks?\b/i,
  /\bimmature\b/i,
];

/** Shrimp that are not only the young ones: "hunt dwarf shrimp", but not "take baby shrimp". */
const TAKES_ADULTS =
  /\b(hunts?|eats?|picks? off|skip)\b[^.]*?(?<!\b(?:baby|newborn|young|most|other) )(?<!\b(?:baby|newborn|young) (?:dwarf|cherry) )\bshrimp\b(?! fry\b)|\bincluding adult \w+, may be eaten\b/i;
const SPARES_ADULTS =
  /\badults? (\w+ ){0,3}(are|is|usually|normally|generally|mostly|ignore|leave|survive|cope|safe)\b/i;

/**
 * What the rules and the simulator need from the texts of an animal, read once when the library is built. Rules never
 * read the texts themselves: on most pages those are not there.
 */
export function readTexts({
  name,
  care,
  groupNote,
  group,
  compatibility,
}: Pick<Species, "name" | "care" | "groupNote" | "group" | "compatibility">): Pick<
  Species,
  "oldTank" | "huntsShrimp" | "noSalt" | "shoal" | "poise"
> {
  const oldTank = care
    .split(/(?<=[.!?])\s+/)
    .some((line) => !NOT_A_NEED.test(line) && OLD_TANK.some((words) => words.test(line)));
  // The records of the dwarf shrimp name these two groups.
  const huntsShrimp =
    group === "betta" ||
    group === "dwarf-cichlid" ||
    compatibility
      .split(/(?<=[.!?])\s+/)
      .some((line) => TAKES_ADULTS.test(line) && !SPARES_ADULTS.test(line));
  const tight = /tight(est|ly)?\b[^.]*\b(school|shoal)|(school|shoal)s? tight/i.test(groupNote);
  const loose = /\bloose(ly)?\b/i.test(groupNote);
  const notes = `${groupNote} ${care}`;
  const up = /head[- ]up/i.test(notes);
  const down = /head[- ]down|headstand/i.test(`${notes} ${name}`);
  return {
    ...(oldTank && { oldTank }),
    ...(huntsShrimp && { huntsShrimp }),
    ...(/\b(avoid|not add|keep) salt\b/i.test(care) && { noSalt: true }),
    ...(tight !== loose && { shoal: tight ? "tight" : "loose" }),
    ...((up || down) && { poise: up ? "head-up" : "head-down" }),
  };
}
