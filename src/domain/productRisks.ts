import type { KbFacts } from "../data/kb";
import type { Plant, Product, Species } from "../data/schema";
import { animalsInside } from "./readings";
import { isHarmedBySalt, isInvertebrate } from "./salt";
import { stockRows } from "./stocking";
import type { TankDesign } from "./types";

/*
 * What a medicine, another bottle or a thing that stands in the water can harm in a tank. This is the one rule for the
 * library, Ask and the shopping list, and each of them has its own words for it. The warnings come from the product's
 * record, and who they are about from the records of the animals.
 */

/** In the order in which they are told: what dies first. */
export const RISKS = [
  "ammonia",
  "shrimp",
  "snails",
  "salt",
  "scaleless-fish",
  "labyrinth-fish",
  "plants",
  "lowers-oxygen",
  "filter-bacteria",
  "stains-silicone",
] as const satisfies readonly (NonNullable<Product["risks"]>[number] | "ammonia" | "salt")[];
/**
 * "ammonia" and "salt" have no tag of their own: the product's active part says it. "named" is for animals that no tag
 * covers and that the text speaks of.
 */
export type Risk = (typeof RISKS)[number] | "named";

export interface Harm {
  risk: Risk;
  /** "no": do not use it with them in the tank. "maybe": it takes care. "info": a mark on the glass, or nobody here. */
  level: "no" | "maybe" | "info";
  /** Who it is about, of those in the tank. */
  animals: readonly Species[];
  plants: readonly Plant[];
  /** Nothing is on record, but the text about the product speaks of them. */
  mentioned?: true;
}

const WITHOUT_SCALES: ReadonlySet<Species["group"]> = new Set<Species["group"]>([
  "corydoras",
  "pleco",
  "small-catfish",
  "large-catfish",
  "loach",
  "ray",
]);
/** Otocinclus and whiptails are armoured catfish. In their group the sensitive ones are all of these. */
const isCatfishLike = ({ group, flags }: Species): boolean =>
  WITHOUT_SCALES.has(group) || (group === "algae-eater" && flags.includes("medication-sensitive"));
/** Animals with bones that take medicines badly in general. */
export const isDelicate = (s: Species): boolean =>
  !isInvertebrate(s) &&
  (s.flags.includes("medication-sensitive") || s.flags.includes("scaleless") || isCatfishLike(s));

const LABYRINTH: ReadonlySet<Species["group"]> = new Set<Species["group"]>(["betta", "gourami"]);
/** The pikehead is a gourami in all but its group. */
const isLabyrinth = ({ group, scientific }: Species): boolean =>
  LABYRINTH.has(group) || scientific.startsWith("Luciocephalus");

const isCrustacean = ({ kind }: Species): boolean =>
  kind === "shrimp" || kind === "crab" || kind === "crayfish";
const isMollusc = ({ kind }: Species): boolean => kind === "snail" || kind === "clam";

/** The animals that a warning is about. Labels say "shrimp" and "snails" and mean their relatives as well. */
const AT_RISK: Partial<Record<Risk, (species: Species) => boolean>> = {
  ammonia: () => true,
  shrimp: isCrustacean,
  snails: isMollusc,
  salt: isHarmedBySalt,
  // Catfish and loaches have bony plates or very small scales, and labels count them in.
  "scaleless-fish": (s) =>
    !isInvertebrate(s) && (s.flags.includes("scaleless") || isCatfishLike(s)),
  "labyrinth-fish": isLabyrinth,
  // All of them need it. These feel it first.
  "lowers-oxygen": ({ flags }) => flags.includes("high-oxygen"),
};

/** How the texts speak of what a tag is for. */
const WORDS = {
  shrimp: /\b(shrimps?|invertebrates?|crabs?|crayfish)\b/i,
  snails: /\b(snails?|invertebrates?|mussels?|clams?)\b/i,
  "scaleless-fish": /\b(scaleless|catfish|loach(es)?|corydoras)\b/i,
  plants: /\bplants?\b/i,
  "filter-bacteria": /\b(filter|ammonia)\b/i,
} as const;
/** Animals without a tag that a label can still warn about: how the texts speak of them, and who they are. */
const NAMED: readonly (readonly [RegExp, (species: Species) => boolean])[] = [
  [/\b(goldfish|koi)\b/i, ({ group }) => group === "goldfish-koi"],
  [/\b(sting)?rays?\b/i, ({ group }) => group === "ray"],
  [/\b(bettas?|gouramis?|labyrinth)\b/i, isLabyrinth],
  [/\b(amphibians?|frogs?|newts?|axolotls?)\b/i, ({ kind }) => kind === "amphibian"],
  [
    /\btetras?\b/i,
    ({ group, name }) => group === "pencilfish-hatchetfish" || /\btetra\b/i.test(name),
  ],
  [/\bturtles?\b/i, ({ kind }) => kind === "turtle"],
  [/\beels?\b/i, ({ name }) => /\beel\b/i.test(name)],
  [/\bsharks?\b/i, ({ name }) => /\bshark\b/i.test(name)],
  [/\bpencilfish\b/i, ({ name }) => /\bpencilfish\b/i.test(name)],
  [
    /\belephant ?nose/i,
    ({ name, aliases }) => [name, ...aliases].some((n) => /elephant ?(nose|fish)/i.test(n)),
  ],
];
/**
 * Goods other than medicines whose notes on an animal come before "Fits in your tank": a hide that bettas get stuck in,
 * a plant food that kills shrimp by overdose. The notes on a filter say how to guard it, and the flow is judged apart.
 */
const NOTED: ReadonlySet<Product["kind"]> = new Set<Product["kind"]>([
  "ornament",
  "plastic-plant",
  "substrate",
  "kit",
  "air",
  "fertiliser",
  "water-additive",
]);
/** Their notes name animals for what they do and not for a shared weakness, so each name means only itself. */
const IN_NOTES: typeof NAMED = [
  ...NAMED,
  [/\b(shrimps?|crabs?|crayfish)\b/i, isCrustacean],
  [/\bsnails?\b/i, isMollusc],
  [/\bcorydoras\b/i, ({ group }) => group === "corydoras"],
  [/\bloach(es)?\b/i, ({ group }) => group === "loach"],
  [/\bplecos?\b/i, ({ group }) => group === "pleco"],
  [/\bcatfish\b/i, (s) => isCatfishLike(s) && s.group !== "loach" && s.group !== "ray"],
];
/** What everybody wants to know about a medicine, whether or not it is on record. */
const ASKED = Object.keys(WORDS) as (keyof typeof WORDS)[];

/** The notes without the maker's name: "the larger Tetra kits" are no tetras. */
const notesOf = ({ watchOut = "", brand }: Partial<Pick<Product, "watchOut" | "brand">>): string =>
  brand
    ? watchOut.replaceAll(new RegExp(`\\b${brand.replace(/\W/g, "\\$&")}\\b`, "g"), "")
    : watchOut;

/** Whether its notes can warn about an animal, and have not come yet. Every record has notes. */
export const isUnread = ({ kind, watchOut }: Product): boolean =>
  !watchOut && (kind === "medicine" || NOTED.has(kind));

/** What neither a warning nor the text says anything about. */
export const unlistedIn = ({
  risks = [],
  watchOut = "",
}: Partial<Product>): (keyof typeof WORDS)[] =>
  ASKED.filter((risk) => !risks.includes(risk) && !WORDS[risk].test(watchOut));

const contains = ({ active = [] }: Pick<Product, "active">, what: RegExp): boolean =>
  active.some((name) => what.test(name));
/** Warnings that the active part gives and no tag. Disinfectants whose name ends in "ammonium chloride" are another thing. */
const BY_CONTENT: Partial<Record<Risk, RegExp>> = {
  ammonia: /^ammoni(a|um chloride)\b/i,
  salt: /\bsodium chloride\b/i,
};
/** Bottled ammonia, which starts a filter in a tank without animals. */
export const isAmmonia = (product: Pick<Product, "active">): boolean =>
  contains(product, BY_CONTENT.ammonia ?? /^$/);

/** The animals in a tank, or in its plan, that a test picks out. */
const keptWhere = (
  design: TankDesign,
  kb: KbFacts,
  test: (species: Species) => boolean,
): Species[] =>
  stockRows(design, kb)
    .map((row) => row.species)
    .filter(test);

/** The warnings on a product, those that touch this tank first. Its text counts once that is loaded. */
export function harmsOf(product: Product, design: TankDesign, kb: KbFacts): Harm[] {
  const { risks = [], kind } = product;
  const notes = notesOf(product);
  const stocked = keptWhere(design, kb, () => true).length > 0;
  // A planned tank has no filter bacteria yet, and one that holds water has them with or without animals.
  const alive = stocked || design.status !== "planning";
  const planted = design.plants
    .filter((p) => p.count > 0)
    .flatMap((p) => kb.plantsById.get(p.plantId) ?? []);
  const levelOf = (risk: Risk, named: number): Harm["level"] => {
    switch (risk) {
      case "ammonia":
        // It goes in before the first animals, so a plan that lists some is no reason against it.
        return named && animalsInside(design) !== "no" ? "no" : "info";
      case "shrimp":
      case "snails":
      case "salt":
        return named ? "no" : "info";
      case "filter-bacteria":
        return alive ? "maybe" : "info";
      case "lowers-oxygen":
        return stocked ? "maybe" : "info";
      case "stains-silicone":
        return "info";
      default:
        return named ? "maybe" : "info";
    }
  };
  const harm = (risk: Risk): Harm => {
    const test = AT_RISK[risk];
    const animals = test ? keptWhere(design, kb, test) : [];
    const plants = risk === "plants" ? planted : [];
    return { risk, animals, plants, level: levelOf(risk, animals.length + plants.length) };
  };
  const warned = RISKS.filter((risk) => {
    const content = BY_CONTENT[risk];
    return content ? contains(product, content) : risks.some((tag) => tag === risk);
  });
  const mentioned =
    kind === "medicine"
      ? ASKED.filter((risk) => !risks.includes(risk) && WORDS[risk].test(notes))
      : [];
  const clear = warned.map(harm);
  const named = new Set(animalsIn(clear));
  const words = kind === "medicine" ? NAMED : NOTED.has(kind) ? IN_NOTES : [];
  const others = keptWhere(
    design,
    kb,
    (s) => !named.has(s) && words.some(([text, isIt]) => text.test(notes) && isIt(s)),
  );
  return [
    ...clear,
    ...[
      ...mentioned.map(harm),
      ...(others.length
        ? [{ risk: "named", animals: others, plants: [], level: "maybe" } satisfies Harm]
        : []),
    ]
      // Who has a clear warning already needs no second, weaker one.
      .filter(
        ({ level, animals }) =>
          level !== "info" && !(animals[0] && animals.every((s) => named.has(s))),
      )
      .map((h): Harm => ({ ...h, level: "maybe", mentioned: true })),
  ].toSorted(
    (a, b) =>
      ORDER[a.level] - ORDER[b.level] || Number(a.mentioned ?? 0) - Number(b.mentioned ?? 0),
  );
}

const ORDER: Record<Harm["level"], number> = { no: 0, maybe: 1, info: 2 };

export const worstOf = (harms: readonly Harm[]): Harm["level"] => harms[0]?.level ?? "info";

/** Every animal that a warning names, once. */
export const animalsIn = (harms: readonly Harm[]): Species[] => [
  ...new Set(
    harms.filter((h) => h.risk !== "lowers-oxygen" && h.level !== "info").flatMap((h) => h.animals),
  ),
];

/** Animals that only the text speaks of, where the first warning is about something else. */
export function toldBeside(harms: readonly Harm[]): Species[] {
  const told = harms.filter((h) => h.mentioned);
  if (animalsIn(harms.filter((h) => !h.mentioned)).length) return animalsIn(told);
  if (told.some((h) => h.risk === "named"))
    return animalsIn(told.filter((h) => h.risk !== "named"));
  return harms.some((h) => h.level !== "info" && !h.mentioned) ? animalsIn(told) : [];
}

/**
 * Animals in the tank that take medicines badly in general, and that no warning on this one names. Nobody may have
 * tried it on them.
 */
export function sensitiveBeside(
  harms: readonly Harm[],
  design: TankDesign,
  kb: KbFacts,
): readonly Species[] {
  const named = new Set(animalsIn(harms));
  return keptWhere(design, kb, (s) => !named.has(s) && (isInvertebrate(s) || isDelicate(s)));
}

/**
 * Animals in the tank other than fish that no warning on a medicine names. Medicines are made for fish, so silence about
 * shrimp, snails, frogs and turtles means nothing good. What the text says about them counts as no clear word.
 */
export const unprovenFor = (harms: readonly Harm[], design: TankDesign, kb: KbFacts): Species[] => {
  const named = new Set(animalsIn(harms.filter((h) => !h.mentioned)));
  return keptWhere(design, kb, (s) => s.kind !== "fish" && !named.has(s));
};

/** Medicines for one illness, those that harm the least of this tank first. */
export function gentlestFirst(
  products: readonly Product[],
  design: TankDesign,
  kb: KbFacts,
): { product: Product; harms: Harm[]; unproven: Species[] }[] {
  const rows = products.map((product) => {
    const harms = harmsOf(product, design, kb);
    const unproven = unprovenFor(harms, design, kb);
    return {
      product,
      harms,
      unproven,
      // A warning that nobody has written down must not put a medicine before one that says what it kills.
      level: unproven.length ? ORDER.no : ORDER[worstOf(harms)],
      atRisk: animalsIn(harms).length + unproven.length,
      count: harms.filter((h) => h.level !== "info").length,
    };
  });
  return rows
    .toSorted(
      (a, b) =>
        b.level - a.level ||
        a.atRisk - b.atRisk ||
        a.count - b.count ||
        a.product.name.localeCompare(b.product.name),
    )
    .map(({ product, harms, unproven }) => ({ product, harms, unproven }));
}
