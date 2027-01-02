import { useMemo } from "react";
import { useKb } from "../../../data";
import type {
  Article,
  Equipment,
  Kb,
  Material,
  Plant,
  Problem,
  Product,
  Species,
} from "../../../data";
import { DIRT_ID } from "../../../domain/substrate";
import { GENERAL_GUIDES, SPECIAL_GUIDES } from "./problemGuides";

/* Which guides a page points to. The choice is made here by hand, because a text search ranks whatever shares a
   common word: it sent people with a sick fish to a page about snails. */

const SHOWN = 3;

const pick = (kb: Kb, ids: readonly (string | false)[]): Article[] =>
  [...new Set(ids)].flatMap((id) => (id ? (kb.articlesById.get(id) ?? []) : [])).slice(0, SHOWN);

const ANIMAL_GROUPS: Partial<Record<Species["group"], string>> = {
  betta: "betta-care",
  "goldfish-koi": "goldfish-care",
  shrimp: "shrimp-keeping",
  snail: "aquarium-snails",
  "malawi-cichlid": "african-cichlid-tanks",
  "tanganyika-cichlid": "african-cichlid-tanks",
  amphibian: "axolotls-and-aquatic-frogs",
};
const SMALL_TANK_L = 40;
const LARGE_TANK_L = 300;

/** What decides success with this animal comes first, what applies to any new animal last. */
export function guidesForSpecies(kb: Kb, s: Species): Article[] {
  const has = (flag: Species["flags"][number]): boolean => s.flags.includes(flag);
  return pick(kb, [
    ANIMAL_GROUPS[s.group] ?? false,
    has("not-recommended") && "buying-responsibly",
    has("invasive-regulated") && "rehoming-never-release",
    has("blackwater") && "blackwater-tanks",
    has("cool-water") && "coldwater-tanks",
    has("hard-water") && "hard-water-tanks",
    s.kind === "fish" && s.minGroup >= 5 && "schooling-and-group-size",
    (s.temperament !== "peaceful" || has("territorial")) && "mixing-temperaments",
    s.minTankL <= SMALL_TANK_L && "nano-tanks",
    s.minTankL >= LARGE_TANK_L && "choosing-tank-size",
    has("wild-caught") && "buying-responsibly",
    "acclimation-methods",
    "feeding-amounts-and-schedules",
    "quarantine-tank",
  ]);
}

export function guidesForPlant(kb: Kb, p: Plant): Article[] {
  const demanding = p.co2 === "required" || p.light === "high";
  return pick(kb, [
    demanding ? "high-tech-planted-tank" : "low-tech-planted-tank",
    p.co2 === "required" && "co2-and-drop-checkers",
    p.richSubstrate && "substrate-choices-and-depth",
    p.form !== "floating" && "planting-day",
    "fertilising-and-estimative-index",
    "lighting-and-par",
  ]);
}

const MATERIAL_GUIDES: Readonly<Record<Material["type"], readonly string[]>> = {
  substrate: ["substrate-choices-and-depth"],
  rock: ["hardscape-safety-tests", "composition-and-focal-points"],
  wood: ["hardscape-safety-tests", "composition-and-focal-points"],
  botanical: ["blackwater-tanks"],
  "decor-material": ["hardscape-safety-tests", "decorating-with-antiques-marble-and-wood"],
};

export const guidesForMaterial = (kb: Kb, m: Material): Article[] =>
  pick(kb, [
    m.id === DIRT_ID && "dirted-tank",
    m.tannins !== "none" && "tannins-and-blackwater",
    (m.ph !== "neutral" || m.hardness !== "neutral") && "gh-kh-and-buffering",
    ...MATERIAL_GUIDES[m.type],
    m.nutrientRich && "planting-day",
  ]);

const EQUIPMENT_GUIDES: Readonly<Record<Equipment["category"], readonly string[]>> = {
  tank: ["choosing-tank-size", "choosing-your-first-tank", "floor-load-and-stand-levelling"],
  stand: ["floor-load-and-stand-levelling", "moving-a-tank"],
  lid: ["topping-up-and-evaporation", "temperature-oxygen-and-gas-exchange"],
  filter: ["choosing-a-filter-and-flow", "seeding-a-filter", "weekly-and-monthly-maintenance"],
  heater: ["heaters-and-wattage", "electrical-safety-and-drip-loops"],
  light: ["lighting-and-par", "photoperiod-and-timers"],
  air: ["temperature-oxygen-and-gas-exchange", "electrical-safety-and-drip-loops"],
  co2: ["co2-and-drop-checkers", "high-tech-planted-tank"],
  chiller: ["temperature-oxygen-and-gas-exchange", "coldwater-tanks"],
  sterilizer: ["cloudy-water", "electrical-safety-and-drip-loops"],
  conditioner: ["chlorine-and-chloramine", "water-change-sizing"],
  test: ["reading-test-results", "tds-and-conductivity"],
  fertiliser: ["fertilising-and-estimative-index", "low-tech-planted-tank"],
  food: ["feeding-amounts-and-schedules", "holiday-care"],
  tool: ["weekly-and-monthly-maintenance", "water-change-sizing"],
};

export const guidesForEquipment = (kb: Kb, e: Equipment): Article[] =>
  pick(kb, EQUIPMENT_GUIDES[e.category]);

/** A product with the records of its type and its material, as far as the library has them. */
export interface Sold {
  product: Product;
  type?: Equipment;
  material?: Material;
}

/** A medicine is the last step of what these guides describe. Everything else is read about like its type. */
export function guidesForProduct(kb: Kb, { product, type, material }: Sold): Article[] {
  if (product.kind === "medicine") return pick(kb, GENERAL_GUIDES.disease);
  return type ? guidesForEquipment(kb, type) : material ? guidesForMaterial(kb, material) : [];
}

export const guidesForProblem = (kb: Kb, p: Problem): Article[] =>
  pick(kb, [...(SPECIAL_GUIDES[p.id] ?? []), ...GENERAL_GUIDES[p.category]]);

const GUIDES = ["articles"] as const;

/** The guides of a record, by one of the functions above. They arrive after the page and only add a list at its foot. */
export function useGuides<R>(guidesFor: (kb: Kb, record: R) => Article[], record: R): Article[] {
  const kb = useKb(GUIDES);
  return useMemo(() => (kb ? guidesFor(kb, record) : []), [kb, guidesFor, record]);
}

/** Every guide named here, so that a test can compare them with the library. */
export const NAMED_GUIDES: readonly string[] = [
  ...Object.values(ANIMAL_GROUPS),
  ...Object.values(MATERIAL_GUIDES).flat(),
  ...Object.values(EQUIPMENT_GUIDES).flat(),
  ...Object.values(GENERAL_GUIDES).flat(),
  ...Object.values(SPECIAL_GUIDES).flat(),
];
