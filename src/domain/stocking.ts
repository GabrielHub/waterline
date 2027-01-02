import type { KbFacts } from "../data/kb";
import type { Species } from "../data/schema";
import { stockingCopy } from "../copy/stocking";
import { grossLitres, waterLitres } from "./geometry";
import { pluralName, sentence } from "./names";
import type { FilterStrength, PlantLevel, Preferences, StockingMethod, TankDesign } from "./types";
import { CM_PER_IN, fmtLength, fmtVolume, L_PER_US_GAL, METRIC } from "./units";

/*
 * The bioload model
 * -----------------
 * An animal uses a tank in two ways, and each has a cost in litres:
 *
 *   litres = WASTE_L * mass^0.8 * activity * wasteFactor   water needed to dilute and process its waste
 *          + ROOM_L * length^0.7 * sharing                 water it needs to itself, fish and other swimmers only
 *
 * mass         a * length^3 in grams, with `a` from the body shape and length including the tail. An ordinary
 *              spindle-shaped fish is close to 0.011. All values lie inside the ranges collected in the knowledge
 *              base (parameters length-weight-a-*), but deep (0.016) and stocky (0.020) are well below its central
 *              estimates of 0.029 and 0.025. They were lowered to meet the calibration set, so adult weights for
 *              those two shapes read light and should not be quoted as real weights.
 * mass^0.8     resting oxygen use across fish species rises with mass to the power 0.80 (Clarke and Johnston 1999;
 *              parameter oxygen-use-mass-exponent), and food eaten and ammonia released follow it. This is why one
 *              large fish loads a tank less than the same weight of small ones, and far more than the same length.
 * activity     swimming raises food intake, but fish at home are fed to a schedule, so the effect is small: a rating
 *              of 1 to 5 maps to 0.9 to 1.1.
 * wasteFactor  from the knowledge base: messy eaters lose more food to the water.
 * length^0.7   the distance fish keep from each other grows with body size, but more slowly.
 * sharing      a loner holds its own space, while the space of fish in a school overlaps. It falls from 1 for a
 *              solitary species towards 0.5 for a large school.
 *
 * The result never says that the smallest group overfills the smallest tank that the knowledge base names for it: the
 * model reads heavy for a few large loaches and cichlids, whose recorded length few reach at home.
 *
 * WASTE_L, ROOM_L, the 0.7 and the deep and stocky shapes are fitted, not measured. They were set so that stocking
 * plans most keepers agree on land where those keepers would put them. That set is in stocking.test.ts.
 */
const METABOLIC_EXPONENT = 0.8;
const WASTE_L = 0.55;
const ROOM_EXPONENT = 0.7;
const ROOM_L = 1.25;
/** Share of its smallest tank that the smallest group uses at most. The rest is substrate, stones and some margin. */
const MOST_OF_SMALLEST = 0.75;

/** Grams per cubic centimetre of total length. */
const SHAPE_MASS: Record<Species["bodyShape"], number> = {
  slender: 0.0065,
  standard: 0.0115,
  deep: 0.016,
  stocky: 0.02,
  eel: 0.002,
  flat: 0.011,
  invert: 0.01,
};

/** Living tissue for animals whose size is a shell or carapace, or whose build is nothing like a fish. */
const KIND_MASS: Partial<Record<Species["kind"], number>> = {
  shrimp: 0.01,
  crayfish: 0.03,
  snail: 0.1,
  clam: 0.08,
  crab: 0.2,
  turtle: 0.15,
};

/** These crawl on surfaces and do not hold open water. */
const CRAWLERS: ReadonlySet<Species["kind"]> = new Set([
  "shrimp",
  "snail",
  "crab",
  "crayfish",
  "clam",
]);

export type StockingBand = "comfortable" | "moderate" | "full" | "high" | "severe";

export interface SpeciesShare {
  speciesId: string;
  name: string;
  count: number;
  usedL: number;
  /** Percent of the tank's capacity these animals use. */
  percent: number;
  /** 0..1 of everything used. */
  share: number;
  /** How many more of the same species fit before 100 percent. */
  headroom: number;
  /** False when the tank is too small or too short for this species, whatever the percentage. */
  fits: boolean;
  /** Plain sentence saying which minimum is not met, or null. */
  reason: string | null;
}

export interface StockingResult {
  percent: number;
  usedL: number;
  capacityL: number;
  band: StockingBand;
  perSpecies: SpeciesShare[];
  method: StockingMethod;
}

export const FILTER_BONUS: Record<FilterStrength, number> = {
  standard: 0,
  heavy: 0.13,
  "very-heavy": 0.23,
};
export const PLANT_BONUS: Record<PlantLevel, number> = {
  none: 0,
  light: 0.03,
  moderate: 0.07,
  heavy: 0.1,
};

/** Judges the whole number that readers see, so that 70% never carries two names. */
export function bandFor(percent: number): StockingBand {
  const shown = Math.round(percent);
  if (shown <= 70) return "comfortable";
  if (shown <= 90) return "moderate";
  if (shown <= 100) return "full";
  return shown <= 175 ? "high" : "severe";
}

/** Estimated adult mass in grams. */
export const adultMassG = (s: Pick<Species, "kind" | "bodyShape" | "sizeCm">): number =>
  (KIND_MASS[s.kind] ?? SHAPE_MASS[s.bodyShape]) * s.sizeCm ** 3;

/** Waste of one adult, for comparing groups of animals with each other. */
export const wasteEach = (s: Species): number =>
  adultMassG(s) ** METABOLIC_EXPONENT * s.wasteFactor;

/** Litres of tank one adult uses. See the note at the top of this file. */
export function bioloadLitres(species: Species): number {
  const activity = 1 + 0.05 * (species.activity - 3);
  const waste =
    WASTE_L * adultMassG(species) ** METABOLIC_EXPONENT * activity * species.wasteFactor;
  if (CRAWLERS.has(species.kind)) return waste;
  const sharing = 0.5 + 0.5 / species.minGroup;
  const load = waste + ROOM_L * species.sizeCm ** ROOM_EXPONENT * sharing;
  return species.kind === "fish"
    ? Math.min(load, (species.minTankL * MOST_OF_SMALLEST) / species.minGroup)
    : load;
}

/** The length rules were made for slim fish. A shrimp or snail counts for a tenth of its length. */
const ruleLengthCm = (s: Species): number => s.sizeCm * (CRAWLERS.has(s.kind) ? 0.1 : 1);

/** Litres one adult uses under a given method. */
export function litresEach(species: Species, method: StockingMethod): number {
  switch (method) {
    case "bioload":
      return bioloadLitres(species);
    case "inch-per-gallon":
      return (ruleLengthCm(species) / CM_PER_IN) * L_PER_US_GAL;
    case "cm-per-litre":
      return ruleLengthCm(species);
  }
}

/** Real water volume, plus the allowance for extra filtration and plants. */
export const capacityLitres = (design: TankDesign): number =>
  waterLitres(design) *
  (1 + FILTER_BONUS[design.equipment.filterStrength] + PLANT_BONUS[design.plantLevel]);

/**
 * Minimums are round figures, and tanks are sold in sizes that fall a little short of them: 57 L for 60, 72 L for 80,
 * 210 L for 240, or 76 cm for 80. A tank within the slack counts as large enough on every page.
 */
const VOLUME_SLACK = 0.87;
const LENGTH_SLACK = 0.95;

/**
 * The minimums here come from careful sources, and shops, clubs and other calculators often name less. So a tank that is
 * a little small gets a note. One with less than this share of a minimum is too small, and says so on every page.
 */
const LITTLE_SHORT = 0.8;

/**
 * Between the two is a step for small fish only. Shops and clubs keep one group of them in a 10-gallon tank, which is
 * about two thirds of what the records here ask for, and a little less when its sides are rounded to whole centimetres.
 * That takes care: less water fouls sooner. It makes up for missing
 * water, but not for missing length to swim, and not for a fish that is pushy or hard to keep.
 */
const SMALL_SHORT = 0.63;
const SMALL_FISH_CM = 6;
const bearsLess = (s: Species): boolean =>
  s.kind === "fish" &&
  s.sizeCm <= SMALL_FISH_CM &&
  s.temperament === "peaceful" &&
  s.difficulty !== "advanced";

export interface TankFit {
  volumeOk: boolean;
  lengthOk: boolean;
  /** Share of the harder minimum that the tank reaches, 1 or more when both are met. */
  ratio: number;
  /**
   * "stop" when the tank is too small, "warn" when it takes care to keep one group of small fish in it, "note" when it
   * is a little short of the minimum, null when it is large enough.
   */
  shortfall: "stop" | "warn" | "note" | null;
  /** Large enough, or so little short of it that the animals can live there. Not when it takes care: see `shortfall`. */
  workable: boolean;
}

/** Animals up to this activity rating hardly swim lengths. */
const CALM = 2;
const SHORTEST = 0.75;

/**
 * The share of the minimum length that the tank gives. Fish use length to swim and floor to claim ground (article
 * choosing-tank-size). For calm ones a cube makes up for some length when it has the floor of a tank of the minimum
 * length that is half as deep, so a betta is fine in a 30 cm cube.
 */
function lengthShare({ tank }: TankDesign, { activity, minTankLengthCm }: Species): number {
  const length = tank.lengthCm / minTankLengthCm;
  const floor = (tank.lengthCm * tank.widthCm) / (minTankLengthCm ** 2 / 2);
  return activity <= CALM && length >= SHORTEST && floor >= 1 ? Math.max(1, length) : length;
}

/** Compares the nominal tank size with the species' minimum volume and length. */
export function tankFit(design: TankDesign, species: Species): TankFit {
  const volume = grossLitres(design.tank) / species.minTankL;
  const length = lengthShare(design, species);
  const volumeOk = volume >= VOLUME_SLACK;
  const lengthOk = length >= LENGTH_SLACK;
  const ratio = Math.min(volume, length);
  const withCare = volume >= SMALL_SHORT && length >= LITTLE_SHORT && bearsLess(species);
  const shortfall =
    volumeOk && lengthOk ? null : ratio >= LITTLE_SHORT ? "note" : withCare ? "warn" : "stop";
  return {
    volumeOk,
    lengthOk,
    ratio,
    shortfall,
    workable: shortfall === null || shortfall === "note",
  };
}

/** The most of a species to keep here, whatever room is left: one group where the tank is small for it. */
export const mostKept = (design: TankDesign, species: Species): number => {
  const { shortfall } = tankFit(design, species);
  return shortfall === "stop" ? 0 : shortfall === "warn" ? species.minGroup : Infinity;
};

/** Which minimum the tank misses, in one sentence or two, or null when the animals can live there. */
export function fitReason(design: TankDesign, species: Species, prefs: Preferences): string | null {
  const { volumeOk, lengthOk, shortfall } = tankFit(design, species);
  if (shortfall !== "stop") return null;
  const animals = sentence(pluralName(species.name));
  const need = fmtVolume(species.minTankL, prefs);
  const have = fmtVolume(grossLitres(design.tank), prefs);
  const needLength = fmtLength(species.minTankLengthCm, prefs);
  const haveLength = fmtLength(design.tank.lengthCm, prefs);
  if (lengthOk) return stockingCopy.tooSmall({ animals, need, have });
  if (volumeOk) return stockingCopy.tooShort({ animals, need: needLength, have: haveLength });
  return stockingCopy.tooSmallAndShort({ animals, need, have, needLength, haveLength });
}

/** Known animals with a count above zero, one row per species. Ids missing from the knowledge base are left out. */
export function stockRows(design: TankDesign, kb: KbFacts): { species: Species; count: number }[] {
  const rows = new Map<string, { species: Species; count: number }>();
  for (const { speciesId, count } of design.livestock) {
    const species = kb.speciesById.get(speciesId);
    if (!species || !(count > 0)) continue;
    const row = rows.get(speciesId);
    if (row) row.count += count;
    else rows.set(speciesId, { species, count });
  }
  return [...rows.values()];
}

const roomFor = (freeL: number, eachL: number): number =>
  // The small allowance stops a stock level of exactly 100 percent from being lost to rounding.
  Math.max(0, Math.floor(freeL / eachL + 1e-9));

/** Stocking level of the design. Animals missing from the knowledge base are left out. */
export function stocking(
  design: TankDesign,
  kb: KbFacts,
  prefs: Preferences = METRIC,
): StockingResult {
  const method = design.stockingMethod;
  const capacityL = Math.max(0.1, capacityLitres(design));
  const rows = stockRows(design, kb).map((r) => ({ ...r, each: litresEach(r.species, method) }));
  const usedL = rows.reduce((sum, r) => sum + r.each * r.count, 0);
  const perSpecies = rows
    .map(({ species, count, each }): SpeciesShare => {
      const reason = fitReason(design, species, prefs);
      return {
        speciesId: species.id,
        name: species.name,
        count,
        usedL: each * count,
        percent: (each * count * 100) / capacityL,
        share: usedL > 0 ? (each * count) / usedL : 0,
        headroom: Math.max(
          0,
          Math.min(mostKept(design, species) - count, roomFor(capacityL - usedL, each)),
        ),
        fits: reason === null,
        reason,
      };
    })
    .sort((a, b) => b.usedL - a.usedL);
  const percent = (usedL * 100) / capacityL;
  return { percent, usedL, capacityL, band: bandFor(percent), perSpecies, method };
}

/**
 * How many more of a species fit before 100 percent. Zero when the tank is too small for the
 * species, because spare capacity does not make a tank longer, and no more than one group when it is small for it.
 */
export function headroom(design: TankDesign, kb: KbFacts, species: Species): number {
  const { capacityL, usedL, method, perSpecies } = stocking(design, kb);
  const kept = perSpecies.find((s) => s.speciesId === species.id)?.count ?? 0;
  const most = mostKept(design, species) - kept;
  return Math.max(0, Math.min(most, roomFor(capacityL - usedL, litresEach(species, method))));
}
