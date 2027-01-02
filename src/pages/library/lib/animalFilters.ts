import { names } from "../../../copy/names";
import type { Species } from "../../../data";
import type { WaterSpec } from "../../../domain/types";
import { modelFor } from "../../../ui";
import { readList, readNumber, readOne } from "./params";
import type { Patch } from "./params";

export const GROUPS = Object.keys(names.groups) as Species["group"][];
export const TEMPERAMENTS = ["peaceful", "semi-aggressive", "aggressive"] as const;
export const DIFFICULTIES = ["easy", "moderate", "advanced"] as const;
export const LEVELS = ["top", "mid", "bottom"] as const;
export const ACTIVITIES = ["calm", "steady", "lively"] as const;
export const WATERS = ["any", "mine", "soft", "hard", "cool", "brackish"] as const;
export const FITS = ["any", "yes", "maybe"] as const;
/** Ways to breed that a list can be narrowed to. Where the sources give no clear account there is nothing to look for. */
export const METHODS = [
  "livebearer",
  "egg-scatterer",
  "plant-spawner",
  "substrate-spawner",
  "cave-spawner",
  "mouthbrooder",
  "bubble-nester",
  "egg-carrier",
  "annual",
  "egg-layer",
] as const satisfies readonly Species["breedingMethod"][];
export const ANIMAL_SORTS = ["easy", "name", "small", "large", "tank", "price"] as const;
/** Stops of the two sliders, in cm and litres. The step after the last one means no limit. */
export const SIZE_STOPS = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 50] as const;
export const TANK_STOPS = [10, 20, 40, 60, 80, 100, 150, 200, 300, 500, 1000] as const;

export type AnimalSort = (typeof ANIMAL_SORTS)[number];
export type Activity = (typeof ACTIVITIES)[number];
export type Method = (typeof METHODS)[number];

export interface AnimalFilters {
  query: string;
  fit: (typeof FITS)[number];
  group: Species["group"] | null;
  temperament: Species["temperament"][];
  difficulty: Species["difficulty"][];
  level: Species["levels"][number][];
  activity: Activity[];
  maxSizeCm: number | null;
  maxTankL: number | null;
  water: (typeof WATERS)[number];
  /** Only what chain pet shops were seen to sell. */
  chain: boolean;
  method: Method[];
  easyToBreed: boolean;
  /** Null means the order was not chosen: relevance while searching, easiest first otherwise. */
  sort: AnimalSort | null;
}

export const readAnimalFilters = (p: URLSearchParams): AnimalFilters => ({
  query: p.get("q")?.trim() ?? "",
  fit: readOne(p, "fit", FITS) ?? "any",
  group: readOne(p, "group", GROUPS),
  temperament: readList(p, "temper", TEMPERAMENTS),
  difficulty: readList(p, "care", DIFFICULTIES),
  level: readList(p, "level", LEVELS),
  activity: readList(p, "activity", ACTIVITIES),
  maxSizeCm: readNumber(p, "size"),
  maxTankL: readNumber(p, "tank"),
  water: readOne(p, "water", WATERS) ?? "any",
  chain: p.get("sold") === "chain",
  method: readList(p, "method", METHODS),
  easyToBreed: p.get("breeding") === "easy",
  sort: readOne(p, "sort", ANIMAL_SORTS),
});

/** Everything the "Clear filters" button removes. The order stays as it was. */
export const NO_ANIMAL_FILTERS: Patch = {
  q: null,
  fit: null,
  group: null,
  temper: null,
  care: null,
  level: null,
  activity: null,
  size: null,
  tank: null,
  water: null,
  sold: null,
  method: null,
  breeding: null,
};

export const activityOf = (s: Pick<Species, "activity">): Activity =>
  s.activity <= 2 ? "calm" : s.activity === 3 ? "steady" : "lively";

const holds = ([low, high]: readonly [number, number], value: number): boolean =>
  low <= value && value <= high;

function suitsWater(s: Species, wanted: AnimalFilters["water"], mine: WaterSpec): boolean {
  switch (wanted) {
    case "any":
      return true;
    case "mine":
      return holds(s.tempC, mine.tempC) && holds(s.ph, mine.ph) && holds(s.gh, mine.gh);
    case "soft":
      return s.flags.includes("blackwater") || (s.ph[0] <= 6 && s.gh[0] <= 4);
    case "hard":
      return s.flags.includes("hard-water") || (s.ph[1] >= 8 && s.gh[1] >= 18);
    case "cool":
      return s.flags.includes("cool-water") || s.tempC[0] <= 18;
    case "brackish":
      return s.flags.includes("brackish");
  }
}

const oneOf = <T>(chosen: readonly T[], value: T): boolean =>
  !chosen.length || chosen.includes(value);

/** Every filter except the text and the fit with the tank, which need more than the record itself. */
export const matchesAnimal = (s: Species, f: AnimalFilters, mine: WaterSpec): boolean =>
  (f.group === null || s.group === f.group) &&
  oneOf(f.temperament, s.temperament) &&
  oneOf(f.difficulty, s.difficulty) &&
  (!f.level.length || s.levels.some((l) => f.level.includes(l))) &&
  oneOf(f.activity, activityOf(s)) &&
  (f.maxSizeCm === null || s.sizeCm <= f.maxSizeCm) &&
  (f.maxTankL === null || s.minTankL <= f.maxTankL) &&
  (!f.chain || s.soldAt === "chain") &&
  (!f.method.length || f.method.some((method) => method === s.breedingMethod)) &&
  (!f.easyToBreed || s.breeding === "easy") &&
  suitsWater(s, f.water, mine);

const EASE: Record<Species["difficulty"], number> = { easy: 0, moderate: 1, advanced: 2 };
const byName = (a: Species, b: Species): number => a.name.localeCompare(b.name);
const price = (s: Species): number => (s.priceUsd[0] + s.priceUsd[1]) / 2;

/**
 * Easy animals first. Among equally easy ones, those with their own picture and a low price lead, because they are
 * the ones a shop is likely to have.
 */
function byEase(): (a: Species, b: Species) => number {
  const rank = new Map<string, number>();
  const rankOf = (s: Species): number => {
    let value = rank.get(s.id);
    if (value === undefined) {
      value =
        EASE[s.difficulty] * 100 +
        (s.flags.includes("not-recommended") ? 1000 : 0) +
        (modelFor(s)?.exact ? 0 : 30) +
        Math.min(29, price(s));
      rank.set(s.id, value);
    }
    return value;
  };
  return (a, b) => rankOf(a) - rankOf(b) || byName(a, b);
}

export function sortAnimals(items: readonly Species[], sort: AnimalSort): Species[] {
  const order: Record<AnimalSort, () => (a: Species, b: Species) => number> = {
    easy: byEase,
    name: () => byName,
    small: () => (a, b) => a.sizeCm - b.sizeCm || byName(a, b),
    large: () => (a, b) => b.sizeCm - a.sizeCm || byName(a, b),
    tank: () => (a, b) => a.minTankL - b.minTankL || byName(a, b),
    price: () => (a, b) => price(a) - price(b) || byName(a, b),
  };
  return [...items].sort(order[sort]());
}
