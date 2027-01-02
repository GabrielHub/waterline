import { z } from "zod";

/**
 * Data contracts for the knowledge base. Every record in src/data/kb/*.json is
 * validated against these schemas by `node scripts/validate-kb.ts`.
 * Metric units throughout: cm, litres, Celsius, dGH, dKH, ppm (mg/L), USD.
 */

const range = z
  .tuple([z.number(), z.number()])
  .refine(([a, b]) => a <= b, "range must be [low, high]");
const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "kebab-case id");
const caution = z.enum(["yes", "caution", "no"]);

export const Source = z.object({ title: z.string().min(3), url: z.url() });
export const Confidence = z.enum(["high", "medium", "low"]);

export const SPECIES_GROUPS = [
  "tetra",
  "rasbora",
  "danio-minnow",
  "barb",
  "livebearer",
  "betta",
  "gourami",
  "dwarf-cichlid",
  "american-cichlid",
  "malawi-cichlid",
  "tanganyika-cichlid",
  "other-african-cichlid",
  "asian-cichlid",
  "angelfish-discus",
  "corydoras",
  "pleco",
  "loach",
  "small-catfish",
  "large-catfish",
  "algae-eater",
  "rainbowfish",
  "killifish",
  "goby",
  "puffer",
  "goldfish-koi",
  "pencilfish-hatchetfish",
  "oddball",
  "monster-fish",
  "ray",
  "shrimp",
  "snail",
  "crab",
  "crayfish",
  "clam",
  "amphibian",
  "turtle",
] as const;

export const SPECIES_FLAGS = [
  "fin-nipper",
  "long-fins",
  "predator",
  "jumper",
  "digger",
  "territorial",
  "conspecific-aggression",
  "needs-cover",
  "air-breather",
  "scaleless",
  "blackwater",
  "hard-water",
  "brackish",
  "cool-water",
  "fine-sand",
  "medication-sensitive",
  "nocturnal",
  "wood-eater",
  "snail-eater",
  "shrimp-eater",
  "plant-eater",
  "species-only",
  "burrower",
  "slow-eater",
  "high-oxygen",
  "escape-artist",
  "semi-aquatic",
  "venomous",
  "electric",
  "hybrid",
  "not-recommended",
  "wild-caught",
  "invasive-regulated",
  "hybridises",
  "one-male",
] as const;

export const Species = z.object({
  id,
  name: z.string(),
  scientific: z.string(),
  /** Other common or trade names, L-numbers, old scientific names. Searchable. */
  aliases: z.array(z.string()),
  /** What to call it inside a sentence, where `name` does not work there: "goldfish". From research/short-names.json. */
  shortName: z.string().optional(),
  /** Colour strains / line-bred forms with the same care. Searchable. */
  varieties: z.array(z.string()),
  /** Slugs from research/checklist.txt that this record covers. */
  covers: z.array(z.string()),
  /** Published lists of popular aquarium animals name it, so an ordinary shop is likely to have it. */
  popular: z.literal(true).optional(),
  kind: z.enum(["fish", "shrimp", "snail", "crab", "crayfish", "clam", "amphibian", "turtle"]),
  group: z.enum(SPECIES_GROUPS),
  origin: z.string(),
  /** Realistic adult length in cm (total length for fish, shell length for turtles, shell width otherwise). */
  sizeCm: z.number().positive(),
  bodyShape: z.enum(["slender", "standard", "deep", "stocky", "eel", "flat", "invert"]),
  /** Longest fish it is known to swallow, for a mouth that its length does not tell: a big gape, or a small one. */
  swallowsCm: z.number().positive().optional(),
  minTankL: z.number().positive(),
  minTankLengthCm: z.number().positive(),
  tempC: range,
  ph: range,
  gh: range,
  minGroup: z.number().int().min(1),
  groupNote: z.string(),
  levels: z.array(z.enum(["bottom", "mid", "top"])).min(1),
  /** 1 = sits still, 3 = steady cruiser, 5 = constant fast swimmer. */
  activity: z.number().int().min(1).max(5),
  temperament: z.enum(["peaceful", "semi-aggressive", "aggressive"]),
  difficulty: z.enum(["easy", "moderate", "advanced"]),
  breeding: z.enum(["easy", "moderate", "advanced", "not-in-aquaria"]),
  diet: z.enum(["herbivore", "omnivore", "carnivore", "detritivore", "filter-feeder"]),
  foods: z.array(z.string()).min(1),
  /** Waste relative to a typical omnivore of the same mass. 1 = typical; messy eaters 1.3-2; shrimp/tetras ~0.8-1. */
  wasteFactor: z.number().min(0.1).max(2.5),
  flow: z.enum(["low", "moderate", "high"]),
  plantSafe: caution,
  shrimpSafe: caution,
  flags: z.array(z.enum(SPECIES_FLAGS)),
  /** Read from its texts by scripts/build-kb.ts, for the rules: it goes only into a tank that has run for months. */
  oldTank: z.literal(true).optional(),
  /** The same: it hunts full-grown dwarf shrimp, not only the young. */
  huntsShrimp: z.literal(true).optional(),
  /** The same: its own advice rules salt out. */
  noSalt: z.literal(true).optional(),
  /** The same for the simulator: how closely a group keeps together, and how the body hangs in the water. */
  shoal: z.enum(["tight", "loose"]).optional(),
  poise: z.enum(["head-up", "head-down"]).optional(),
  /** Where US readers find it: in chain pet shops, in aquarium shops, or to order. From shop listings seen in January 2027. */
  soldAt: z.enum(["chain", "specialist", "order"]).optional(),
  /** How it breeds, where its records or its closest relatives tell. */
  breedingMethod: z
    .enum([
      "livebearer",
      "egg-scatterer",
      "plant-spawner",
      "substrate-spawner",
      "cave-spawner",
      "mouthbrooder",
      "bubble-nester",
      "annual",
      "egg-carrier",
      "egg-layer",
      "varies",
    ])
    .optional(),
  /** 1-3 plain sentences for the animals most people breed: what sets it off, and who eats the young. */
  breedingNote: z.string().optional(),
  /** Width over height of its engraving, drawn once by the same script, so that a page can lay it out unseen. */
  engravedAspect: z.number().positive().optional(),
  /** Species ids and groups that its own advice rules out as company, where no other trait tells. */
  notWith: z.array(z.string()).min(1).optional(),
  lifespanYears: range,
  priceUsd: range,
  /** 1-3 plain sentences: who it lives well with and who it does not. */
  compatibility: z.string(),
  /** 1-3 plain sentences: the one or two things that decide success. */
  care: z.string(),
  sexing: z.string(),
  /** Appearance hints used to pick and tint a 3D model. */
  look: z.object({
    primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    pattern: z.enum([
      "plain",
      "neon-stripe",
      "lateral-stripe",
      "vertical-bars",
      "spots",
      "marbled",
      "two-tone",
      "mottled",
      "translucent",
    ]),
    fins: z.enum(["short", "long", "flowing", "none"]),
  }),
  sources: z.array(Source).min(1),
  confidence: Confidence,
});

export const Plant = z.object({
  id,
  name: z.string(),
  scientific: z.string(),
  aliases: z.array(z.string()),
  form: z.enum([
    "rosette",
    "stem",
    "carpet",
    "epiphyte",
    "moss",
    "floating",
    "bulb",
    "fern",
    "algae-ball",
  ]),
  placement: z
    .array(z.enum(["foreground", "midground", "background", "floating", "hardscape"]))
    .min(1),
  light: z.enum(["low", "medium", "high"]),
  /** Useful PAR at the leaf, umol/m2/s. */
  par: range,
  co2: z.enum(["not-needed", "helpful", "required"]),
  growth: z.enum(["slow", "medium", "fast"]),
  difficulty: z.enum(["easy", "moderate", "advanced"]),
  heightCm: range,
  widthCm: range,
  tempC: range,
  ph: range,
  gh: range,
  feeding: z.enum(["roots", "water-column", "both"]),
  /** Needs a nutrient-rich substrate or root tabs. */
  richSubstrate: z.boolean(),
  /** 1 = negligible nitrate uptake, 5 = nutrient sponge. */
  nutrientUptake: z.number().int().min(1).max(5),
  /** Survives plant-eating or digging fish such as goldfish and most cichlids. */
  toughAgainstFish: z.boolean(),
  colour: z.enum(["green", "red", "bronze", "purple", "variegated"]),
  /** A house plant that shops sell for tanks: "no" drowns under water, "roots-only" grows with its leaves in the air. */
  underwater: z.enum(["no", "roots-only"]).optional(),
  /** For those: ids of water plants that look much like it. */
  instead: z.array(z.string()).optional(),
  /** Width and height of the plant in its engraving at full growth. From scripts/build-kb.ts, as for the animals. */
  engravedCm: z.tuple([z.number().positive(), z.number().positive()]).optional(),
  propagation: z.string(),
  care: z.string(),
  problems: z.string(),
  priceUsd: range,
  sources: z.array(Source).min(1),
  confidence: Confidence,
});

export const Material = z.object({
  id,
  name: z.string(),
  aliases: z.array(z.string()),
  type: z.enum(["substrate", "rock", "wood", "botanical", "decor-material"]),
  /** What it does to the water. */
  ph: z.enum(["raises", "neutral", "lowers"]),
  hardness: z.enum(["raises", "neutral", "lowers"]),
  tannins: z.enum(["none", "light", "heavy"]),
  /** Only for substrates. */
  grainMm: range.nullable(),
  nutrientRich: z.boolean(),
  /** Months until buffering or nutrients are largely spent; null when it does not wear out. */
  activeMonths: z.number().nullable(),
  /** Bulk density, kg per litre, for amount and weight estimates. */
  densityKgPerL: z.number().positive(),
  priceUsdPerKg: range,
  safeForBottomDwellers: caution,
  bestFor: z.string(),
  avoidWhen: z.string(),
  prep: z.string(),
  sources: z.array(Source).min(1),
  confidence: Confidence,
});

export const Equipment = z.object({
  id,
  name: z.string(),
  category: z.enum([
    "filter",
    "heater",
    "light",
    "air",
    "co2",
    "tank",
    "stand",
    "test",
    "conditioner",
    "fertiliser",
    "food",
    "tool",
    "lid",
    "chiller",
    "sterilizer",
  ]),
  summary: z.string(),
  bestFor: z.string(),
  drawbacks: z.string(),
  sizing: z.string(),
  /** Tank volumes this price row applies to. */
  forTankL: range,
  priceUsd: range,
  /** Running cost inputs. */
  watts: range.nullable(),
  replacementUsdPerYear: range,
  maintenance: z.string(),
  sources: z.array(Source).min(1),
  confidence: Confidence,
});

export const Problem = z.object({
  id,
  name: z.string(),
  aliases: z.array(z.string()),
  category: z.enum([
    "disease",
    "parasite",
    "water-quality",
    "algae",
    "plant-deficiency",
    "behaviour",
    "pest",
    "equipment",
  ]),
  /** What the keeper sees. Short phrases used for matching. */
  signs: z.array(z.string()).min(2),
  cause: z.string(),
  urgency: z.enum(["act-today", "act-this-week", "watch"]),
  firstSteps: z.array(z.string()).min(1),
  treatment: z.string(),
  prevention: z.string(),
  /** Conflicts worth warning about, e.g. copper with shrimp. */
  cautions: z.array(z.string()),
  sources: z.array(Source).min(1),
  confidence: Confidence,
});

export const Article = z.object({
  id,
  title: z.string(),
  category: z.enum([
    "getting-started",
    "water",
    "fish-care",
    "plants",
    "equipment",
    "aquascaping",
    "health",
    "maintenance",
    "special-tanks",
    "ethics-safety",
    "costs",
  ]),
  summary: z.string(),
  tags: z.array(z.string()).min(2),
  /** How long it takes to read. Counted by scripts/build-kb.ts, because lists do not hold the text. */
  minutes: z.number().int().positive().default(1),
  /** Questions a keeper would type that this article answers. */
  questions: z.array(z.string()).min(3),
  keyFacts: z.array(z.object({ label: z.string(), value: z.string() })).min(2),
  sections: z.array(z.object({ heading: z.string(), body: z.string().min(80) })).min(3),
  related: z.array(z.string()),
  sources: z.array(Source).min(2),
  confidence: Confidence,
});

export const GlossaryTerm = z.object({
  id,
  term: z.string(),
  definition: z.string(),
  related: z.array(z.string()),
});

/** One constant used by the stocking or chemistry model, with its provenance. */
export const ModelParameter = z.object({
  id,
  name: z.string(),
  value: z.number(),
  low: z.number(),
  high: z.number(),
  unit: z.string(),
  usedFor: z.string(),
  derivation: z.string(),
  sources: z.array(Source).min(1),
  confidence: Confidence,
});

export const PRODUCT_KINDS = [
  "kit",
  "filter",
  "heater",
  "light",
  "air",
  "co2",
  "test",
  "conditioner",
  "bacteria",
  "water-additive",
  "fertiliser",
  "medicine",
  "food",
  "substrate",
  "media",
  "ornament",
  "plastic-plant",
  "tool",
] as const;

/** What a bottle can harm. Each comes from a label, a data sheet or a veterinary text among the sources. */
export const PRODUCT_RISKS = [
  "shrimp",
  "snails",
  "scaleless-fish",
  "labyrinth-fish",
  "plants",
  "filter-bacteria",
  "stains-silicone",
  "lowers-oxygen",
] as const;

/** One thing with a brand on it, as a US shop sells it. Figures are the maker's own unless a field says otherwise. */
export const Product = z.object({
  id,
  brand: z.string(),
  /** What the box says, without the brand: "AquaClear 50". */
  model: z.string(),
  /** Brand and model as people say it: "Fluval AquaClear 50". Written by scripts/build-kb.ts. */
  name: z.string().default(""),
  /** Other ways people type it, old names and sizes: "AC50", "Hagen AquaClear 50". Searchable. */
  aliases: z.array(z.string()),
  kind: z.enum(PRODUCT_KINDS),
  /** The record of its type in the library: an equipment id, or a material id for substrates and ornaments. */
  equipmentId: id.optional(),
  materialId: id.optional(),
  /** The 3D piece in public/assets/decor or hardscape that looks most like it. */
  asset: z.string().optional(),
  /** What it is and what it does, in one or two plain sentences. */
  summary: z.string(),
  /** Tank sizes the maker names, L. */
  makerTankL: range.optional(),
  /** Filters and pumps: the flow on the box, L per hour. */
  ratedLph: z.number().positive().optional(),
  watts: z.number().positive().optional(),
  /** Length, width and height, cm. */
  sizeCm: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]).optional(),
  /** Hides and ornaments: the widest opening an animal can use, cm. */
  openingCm: z.number().positive().optional(),
  /** How it is sold: "500 mL bottle", "9 L bag". */
  pack: z.string().optional(),
  /** Water the pack treats in all at the label's usual rate, L. Never for medicines. */
  packTreatsL: z.number().positive().optional(),
  /** Medicines and water products: what is in it, as the label names it. */
  active: z.array(z.string()).optional(),
  /** Medicines: ids of problems that it treats, and that people wrongly buy it for. */
  treats: z.array(z.string()).optional(),
  notFor: z.array(z.string()).optional(),
  risks: z.array(z.enum(PRODUCT_RISKS)).optional(),
  /** Medicines: whether carbon or resin takes it out of the water, so that it has to come out of the filter first. */
  removeCarbon: z.boolean().optional(),
  /** Who should buy it and when. */
  goodFor: z.string(),
  /** What the box does not say, or what goes wrong. */
  watchOut: z.string(),
  priceUsd: range,
  sources: z.array(Source).min(1),
  /** Month in which the sources were read: "2027-01". */
  checked: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/),
  confidence: Confidence,
});

export type Product = z.infer<typeof Product>;
export type Species = z.infer<typeof Species>;
export type Plant = z.infer<typeof Plant>;
export type Material = z.infer<typeof Material>;
export type Equipment = z.infer<typeof Equipment>;
export type Problem = z.infer<typeof Problem>;
export type Article = z.infer<typeof Article>;
export type GlossaryTerm = z.infer<typeof GlossaryTerm>;
export type ModelParameter = z.infer<typeof ModelParameter>;
export type Source = z.infer<typeof Source>;

export const SCHEMAS = {
  species: Species,
  plants: Plant,
  materials: Material,
  equipment: Equipment,
  problems: Problem,
  articles: Article,
  glossary: GlossaryTerm,
  parameters: ModelParameter,
  products: Product,
} as const;
export type KbKind = keyof typeof SCHEMAS;
