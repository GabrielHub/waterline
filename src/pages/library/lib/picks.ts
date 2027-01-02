import type { Article, Kb, Material, Plant, Problem, Species } from "../../../data";
import { getAlong } from "../../../domain/additions";
import { growsUnderWater } from "../../../domain/planting";
import { tankFit } from "../../../domain/stocking";
import type { TankDesign } from "../../../domain/types";
import { pictureOf } from "../../../ui";
import { plantPhoto } from "../../../ui/figures/plantPhoto";
import { sortAnimals } from "./animalFilters";
import { varied } from "./companions";
import { keptCount } from "./fit";
import type { Fit } from "./fit";
import { sortPlants } from "./plantFilters";

/* What the front page of the library shows. The choice follows the tank where it can. */

const LINE_UP = 11;
/** From here on a line-up does without animals that are only drawn. */
const ENOUGH = 5;
/** Enough to find a varied line-up, few enough to check in a moment. */
const POOL = 70;
const LARGEST_CM = 16;

const pictured = (s: Species): boolean => pictureOf(s).kind === "own";

/** Animals worth showing in the line-up: they swim, are easy to keep and small enough to draw. Those with a picture lead. */
const swimmers = (kb: Kb): Species[] => {
  const easy = sortAnimals(
    kb.species.filter(
      (s) =>
        (s.kind === "fish" || s.kind === "shrimp") &&
        s.sizeCm <= LARGEST_CM &&
        s.difficulty !== "advanced" &&
        !s.flags.includes("semi-aquatic") &&
        !s.flags.includes("not-recommended"),
    ),
    "easy",
  );
  return [...easy.filter(pictured), ...easy.filter((s) => !pictured(s))];
};

/** Those of them worth checking: new to this tank, with room enough in it. */
export const animalPool = (kb: Kb, design: TankDesign): Species[] =>
  swimmers(kb)
    .filter((s) => !keptCount(design, s.id) && tankFit(design, s).ratio >= 1)
    .slice(0, POOL);

const smallestFirst = (animals: readonly Species[]): Species[] =>
  animals.toSorted((a, b) => a.sizeCm - b.sizeCm);

type FitOf = (id: string) => Fit | undefined;

/** The best of the pool, smallest first: each suits the tank as it is, and all of them get on with each other. */
export function lineUp(pool: readonly Species[], fitOf: FitOf, design: TankDesign): Species[] {
  const friends: Species[] = [];
  for (const s of pool)
    if (fitOf(s.id)?.level === "yes" && friends.every((f) => getAlong(f, s, design)))
      friends.push(s);
  const known = friends.filter(pictured);
  return smallestFirst(varied(known.length >= ENOUGH ? known : friends, LINE_UP));
}

/** Easy animals for whatever tank, for when nothing more fits this one. */
export const easyAnimals = (kb: Kb): Species[] =>
  smallestFirst(varied(swimmers(kb).filter(pictured), LINE_UP));

const PLANT_ROW = 8;
/** Taller plants would leave the rest of the row looking like moss. */
const TALLEST_CM = 50;

/** Easy plants of different kinds that have a photo of their own, shortest first. */
export function plantRow(kb: Kb): Plant[] {
  const picks: Plant[] = [];
  const easy = sortPlants(
    kb.plants.filter(
      (p) =>
        growsUnderWater(p) &&
        p.difficulty === "easy" &&
        p.form !== "floating" &&
        p.heightCm[1] <= TALLEST_CM &&
        plantPhoto(p)?.exact,
    ),
    "easy",
  );
  for (let perForm = 1; perForm <= PLANT_ROW && picks.length < PLANT_ROW; perForm++)
    for (const plant of easy) {
      if (picks.length === PLANT_ROW) break;
      const same = picks.filter((p) => p.form === plant.form).length;
      if (same < perForm && !picks.includes(plant)) picks.push(plant);
    }
  return picks.sort((a, b) => a.heightCm[1] - b.heightCm[1]);
}

const byIds = <T>(ids: readonly string[], get: (id: string) => T | undefined): T[] =>
  ids.flatMap((id) => get(id) ?? []);

/** What people most often notice first, from urgent to harmless. */
const COMMON_SIGNS = [
  "ich",
  "gasping-at-surface",
  "new-fish-dying",
  "fin-rot",
  "bacterial-bloom",
  "clamped-fins",
  "black-beard-algae",
  "diatoms-brown-algae",
];
export const commonProblems = (kb: Kb): Problem[] =>
  byIds(COMMON_SIGNS, (id) => kb.problemsById.get(id));

const FIRST_GUIDES = [
  "choosing-tank-size",
  "nitrogen-cycle",
  "fishless-cycling",
  "community-tank-plans",
  "stocking-order",
  "what-a-tank-really-costs",
];
export const firstGuides = (kb: Kb): Article[] =>
  byIds(FIRST_GUIDES, (id) => kb.articlesById.get(id));

const SAMPLES = [
  "ada-aqua-soil-amazonia",
  "play-sand",
  "lava-rock",
  "seiryu-stone",
  "dragon-stone",
  "spider-wood",
  "malaysian-driftwood",
  "marble",
];
export const sampleBoard = (kb: Kb): Material[] => byIds(SAMPLES, (id) => kb.materialsById.get(id));
