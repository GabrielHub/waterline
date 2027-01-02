import type { Plant } from "../../../data";
import { growsUnderWater } from "../../../domain/planting";
import { plantPhoto } from "../../../ui/figures/plantPhoto";
import { FITS } from "./animalFilters";
import { readList, readOne } from "./params";
import type { Patch } from "./params";

export const LIGHTS = ["low", "medium", "high"] as const;
export const CO2_NEEDS = ["not-needed", "helpful", "required"] as const;
export const GROWTHS = ["slow", "medium", "fast"] as const;
export const PLANT_CARE = ["easy", "moderate", "advanced"] as const;
export const PLACES = ["foreground", "midground", "background", "hardscape", "floating"] as const;
export const FORMS = [
  "stem",
  "rosette",
  "carpet",
  "epiphyte",
  "fern",
  "moss",
  "bulb",
  "floating",
  "algae-ball",
] as const;
export const PLANT_SORTS = ["easy", "name", "short", "tall", "hungry", "price"] as const;
export type PlantSort = (typeof PLANT_SORTS)[number];

export interface PlantFilters {
  query: string;
  fit: (typeof FITS)[number];
  form: Plant["form"] | null;
  light: Plant["light"][];
  co2: Plant["co2"][];
  growth: Plant["growth"][];
  difficulty: Plant["difficulty"][];
  place: Plant["placement"][number][];
  tough: boolean;
  /** Only the house plants that shops sell for tanks. */
  house: boolean;
  sort: PlantSort | null;
}

export const readPlantFilters = (p: URLSearchParams): PlantFilters => ({
  query: p.get("q")?.trim() ?? "",
  fit: readOne(p, "fit", FITS) ?? "any",
  form: readOne(p, "form", FORMS),
  light: readList(p, "light", LIGHTS),
  co2: readList(p, "co2", CO2_NEEDS),
  growth: readList(p, "growth", GROWTHS),
  difficulty: readList(p, "care", PLANT_CARE),
  place: readList(p, "place", PLACES),
  tough: p.get("tough") === "yes",
  house: p.get("house") === "yes",
  sort: readOne(p, "sort", PLANT_SORTS),
});

export const NO_PLANT_FILTERS: Patch = {
  q: null,
  fit: null,
  form: null,
  light: null,
  co2: null,
  growth: null,
  care: null,
  place: null,
  tough: null,
  house: null,
};

const oneOf = <T>(chosen: readonly T[], value: T): boolean =>
  !chosen.length || chosen.includes(value);

/** Every choice but the name and the order describes a plant to grow in the tank, and a house plant is none. */
const asksForWaterPlant = (f: PlantFilters): boolean =>
  f.fit !== "any" ||
  f.form !== null ||
  f.tough ||
  [f.light, f.co2, f.growth, f.difficulty, f.place].some((chosen) => chosen.length > 0);

export const matchesPlant = (p: Plant, f: PlantFilters): boolean =>
  (f.house
    ? !growsUnderWater(p) && f.fit === "any"
    : growsUnderWater(p) || !asksForWaterPlant(f)) &&
  (f.form === null || p.form === f.form) &&
  oneOf(f.light, p.light) &&
  oneOf(f.co2, p.co2) &&
  oneOf(f.growth, p.growth) &&
  oneOf(f.difficulty, p.difficulty) &&
  (!f.place.length || p.placement.some((place) => f.place.includes(place))) &&
  (!f.tough || p.toughAgainstFish);

const EASE: Record<Plant["difficulty"], number> = { easy: 0, moderate: 1, advanced: 2 };
const LIGHT: Record<Plant["light"], number> = { low: 0, medium: 1, high: 2 };
const byName = (a: Plant, b: Plant): number => a.name.localeCompare(b.name);
/** Among equals, a plant with a photo of its own comes first and one that is only drawn last. */
const photoRank = (p: Plant): number => {
  const photo = plantPhoto(p);
  return photo ? (photo.exact ? 0 : 1) : 2;
};

/** House plants stand behind everything that lives in the water. */
const houseRank = (p: Plant): number => (growsUnderWater(p) ? 0 : 1);

const ORDER: Record<PlantSort, (a: Plant, b: Plant) => number> = {
  easy: (a, b) =>
    houseRank(a) - houseRank(b) ||
    EASE[a.difficulty] - EASE[b.difficulty] ||
    LIGHT[a.light] - LIGHT[b.light] ||
    photoRank(a) - photoRank(b) ||
    byName(a, b),
  name: byName,
  short: (a, b) => a.heightCm[1] - b.heightCm[1] || byName(a, b),
  tall: (a, b) => b.heightCm[1] - a.heightCm[1] || byName(a, b),
  hungry: (a, b) =>
    houseRank(a) - houseRank(b) || b.nutrientUptake - a.nutrientUptake || byName(a, b),
  price: (a, b) => a.priceUsd[0] - b.priceUsd[0] || byName(a, b),
};

export const sortPlants = (items: readonly Plant[], sort: PlantSort): Plant[] =>
  [...items].sort(ORDER[sort]);
