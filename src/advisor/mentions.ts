import type { Kb } from "../data/kb";
import { singular, terms, words } from "../data/names";
import type { Mention } from "../data/names";
import type { Plant, Species } from "../data/schema";
import type { TankDesign } from "../domain/types";
import { countAt, lengthOf, overlaps, PLACES } from "./language";
import type { Span } from "./language";

export interface Named<T> {
  item: T;
  variety?: string;
  count: number | null;
  /** "A few", "a school of": a number is wanted but not given. */
  vague: boolean;
  /** Only the kind was named: "tetras", "snails". */
  generic: boolean;
  /** The spelling was off, so this is the closest name. */
  approximate: boolean;
  /** What was written. */
  text: string;
  start: number;
  end: number;
}

export interface Found {
  tokens: readonly string[];
  animals: Named<Species>[];
  plants: Named<Plant>[];
}

/** Kinds that keepers name in other words than the library does. */
const KIND_GROUPS: readonly (readonly [RegExp, readonly Species["group"][]])[] = [
  [/^(african|rift( lake)?|lake) cichlid$/, ["malawi-cichlid", "tanganyika-cichlid"]],
  [/^(mbuna|malawi( cichlid)?)$/, ["malawi-cichlid"]],
  [/^tanganyikan?( cichlid)?$/, ["tanganyika-cichlid"]],
  [/^(dwarf|small|nano) cichlid$/, ["dwarf-cichlid"]],
  [/^(american|south american|central american) cichlid$/, ["american-cichlid"]],
  [/^cichlid$/, ["dwarf-cichlid", "american-cichlid", "malawi-cichlid", "tanganyika-cichlid"]],
  [/^catfish$/, ["corydoras", "small-catfish", "large-catfish", "pleco"]],
];

/** Short names, strains and places that are ordinary words in a question about a tank. */
const ORDINARY = new Set(
  "algae african malawi tanganyika american asian indian chinese japanese painted checker upside down group brown green red blue yellow black white orange purple pink native bottom top fish tropical small bladder spot crazy hairy electric fat happy alien all amazon antenna ball balloon bamboo band banana barred bass beauty bellied blushing boomerang brilliant candy chameleon channel clouded comp cope crossing crying desert doctor dollar dust eastern elegant empire everett fairy feather flag florida flying form fox front fuller galaxy general german ghost giraffe gold grey guitar hawk hedge herb hero honey hypo japan jewel kissing knife knight ladder lava leaf least lemon lettuce liberty line london melon metallic midnight mono moonlight moustache mystery name network nibble one paradise para parrot peppered penguin pinecone pineapple ping point poll pong port pretty rabbit rocket rubber rusty savage shadow sleeper slender snow southern spanner sparkling splash splendid strawberry stripe sucker sun super tadpole tail talking tear terror turquoise twig vampire violet volcano walking watermelon weed western whale whisker whitespot wolf wrestling".split(
    " ",
  ),
);
/** "Add a crazy fish" asks for the species of that name. "My crazy fish" is any other fish. */
const isOrdinary = (tokens: readonly string[], m: { text: string; start: number }): boolean =>
  m.text.split(" ").every((w) => ORDINARY.has(w)) &&
  !(m.text === "crazy fish" && /^(a|one|\d+)$/.test(tokens[m.start - 1] ?? ""));

const REGIONS = new Set(PLACES.map(singular));
/** "In Texas" is where somebody lives, not a Texas cichlid. */
const isPlace = (tokens: readonly string[], m: { text: string; start: number }): boolean =>
  REGIONS.has(m.text) && /^(in|from|to|into)$/.test(tokens[m.start - 1] ?? "");

/** "African cichlids" and "dwarf cichlids" say more than the last word alone. */
function widerKind(tokens: readonly string[], m: { text: string; start: number }): string {
  const wider = `${tokens[m.start - 1]} ${m.text}`;
  return KIND_GROUPS.some(([pattern]) => pattern.test(wider)) ? wider : m.text;
}

/** How many kinds a word has to cover before it is no longer the name of one. */
const FAMILY = 4;

/** "Loaches" are a family, although a loach catfish comes down to the same word. */
const isBareKind = (kb: Kb, { item, text, generic, variety }: Mention<Species>): boolean =>
  !generic &&
  variety === undefined &&
  !text.includes(" ") &&
  ![item.name.replace(/\([^)]*\)/g, " "), ...item.aliases].some(
    (name) => words(name).join(" ") === text,
  ) &&
  words(item.name).includes(text) &&
  membersOf(kb, text).length >= FAMILY;

/** Every animal and plant in a question, with its number. `guessed` holds words whose spelling was corrected. */
export function findNames(kb: Kb, text: string, guessed: ReadonlySet<string>): Found {
  const tokens = terms(text);
  const named = <T>(list: readonly Mention<T>[]): Named<T>[] =>
    list
      .filter((m) => !isOrdinary(tokens, m) && !isPlace(tokens, m))
      .map((m) => ({
        item: m.item,
        ...(m.variety === undefined ? {} : { variety: m.variety }),
        ...countAt(tokens, m.start, m.end),
        generic: m.generic,
        approximate: tokens.slice(m.start, m.end).some((w) => guessed.has(w)),
        text: m.generic ? widerKind(tokens, m) : m.text,
        start: m.start,
        end: m.end,
      }));
  const { species, plants } = kb.mentions(text);
  // "Plecostomus" is the common pleco on a label, and "pleco" any of them.
  const isTradeName = /\bplecos?tom/.test(text);
  const animals = species.map((m) =>
    isBareKind(kb, m) && !(isTradeName && m.text === "pleco") ? { ...m, generic: true } : m,
  );
  return { tokens, animals: named(animals), plants: named(plants) };
}

const HOME = /^(tank|aquarium|setup|cube)$/;
const WHOSE = /^(my|our|his|her)$/;
/** What may stand between "with my" and the animals: "with my 3 old goldfish". */
const DESCRIBING =
  /^(my|our|his|her|the|these|those|all|both|one|two|three|four|five|six|\d+|old|other|current|existing|male|female|big|little)$/;

/** "Slate" alone is the stone and not a catfish, and "green spot algae" is not a green spot cichlid. */
export const reallyAnimals = (
  animals: readonly Named<Species>[],
  materials: readonly Span[],
  problems: readonly Span[],
): Named<Species>[] =>
  animals.filter(
    (a) =>
      !problems.some((p) => overlaps(p, a) && lengthOf(p) > lengthOf(a)) &&
      (lengthOf(a) >= a.item.name.split(" ").length ||
        !materials.some((m) => m.start <= a.start && m.end >= a.end)),
  );

/**
 * Animals that say whose tank is meant and that nobody asks to add: "my shrimp tank", "in with my goldfish", "I have a
 * betta, can I ...". Without "my" they have to live in this tank: "with the corydoras".
 */
export function settledIn(
  kb: Kb,
  design: TankDesign,
  tokens: readonly string[],
  animals: readonly Named<Species>[],
): Named<Species>[] {
  return animals.filter((animal) => {
    if (HOME.test(tokens[animal.end] ?? "")) return true;
    let at = animal.start - 1;
    while (at >= 0 && DESCRIBING.test(tokens[at])) at -= 1;
    const before = tokens.slice(at + 1, animal.start);
    if (/^(have|got|own|keep)$/.test(tokens[at] ?? ""))
      return (
        /^(i|we|ive|weve|already)$/.test(tokens[at - 1] ?? "") &&
        !/^(can|could|should|may|do|if|when)$/.test(tokens[at - 2] ?? "") &&
        tokens.length > animal.end + 2
      );
    if (!/^(with|to|for|alongside|join)$/.test(tokens[at] ?? "")) return false;
    const lives = keptOf(design, [animal.item, ...membersOf(kb, animal.text)]);
    return before.some((w) => WHOSE.test(w)) || (lives.length > 0 && tokens[at] !== "for");
  });
}

/** Cheap, easy and widely sold animals are what a bare "tetras" or "a snail" usually means. */
export function popularity(s: Species): number {
  const price = (s.priceUsd[0] + s.priceUsd[1]) / 2;
  let score = { easy: 3, moderate: 1.5, advanced: 0 }[s.difficulty];
  score -= 0.7 * Math.log2(price + 1);
  score += Math.min(1.5, (s.covers.length + s.varieties.length + s.aliases.length) * 0.12);
  score += { high: 0.6, medium: 0, low: -1.5 }[s.confidence];
  if (s.flags.includes("wild-caught")) score -= 0.7;
  if (s.flags.includes("hybrid")) score -= 1;
  if (s.flags.includes("not-recommended")) score -= 4;
  if (s.flags.includes("invasive-regulated")) score -= 1;
  if (s.flags.includes("brackish")) score -= 2;
  return score;
}

/** The last word of a common name mostly says what an animal is: "Altum angelfish", "discus". */
const kindOf = (s: Species): string => terms(s.name.replace(/\([^)]*\)/g, " ")).slice(-1)[0] ?? "";

const families = new WeakMap<Kb, Map<string, Species[]>>();

/** The species a bare kind covers: "tetras", "corydoras", "snails", "dwarf cichlids". */
export function membersOf(kb: Kb, kind: string): Species[] {
  const known = families.get(kb) ?? new Map<string, Species[]>();
  families.set(kb, known);
  const members = known.get(kind) ?? findMembers(kb, kind);
  known.set(kind, members);
  return members;
}

function findMembers(kb: Kb, kind: string): Species[] {
  const wanted = terms(kind);
  const groups = KIND_GROUPS.find(([pattern]) => pattern.test(wanted.join(" ")))?.[1];
  if (groups) return kb.species.filter((s) => groups.includes(s.group));
  // Some groups hold two kinds. Angelfish and discus share one, so there only the name says which an animal is.
  const kinds = new Map<Species["group"], Set<string>>();
  for (const s of kb.species) {
    if (!terms(s.group).includes(kindOf(s))) continue;
    kinds.set(s.group, (kinds.get(s.group) ?? new Set()).add(kindOf(s)));
  }
  return kb.species.filter((s) => {
    const own = new Set([
      ...words(s.kind),
      ...((kinds.get(s.group)?.size ?? 0) > 1 ? [] : terms(s.group)),
      kindOf(s),
      ...terms(s.scientific).slice(0, 1),
    ]);
    return wanted.every((w) => own.has(w));
  });
}

/** Members of a kind that already live in this tank. */
export const keptOf = (design: TankDesign, members: readonly Species[]): Species[] =>
  members.filter((s) => design.livestock.some((l) => l.speciesId === s.id && l.count > 0));
