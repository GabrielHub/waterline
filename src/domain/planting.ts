import type { Kb } from "../data/kb";
import type { Plant } from "../data/schema";
import { surfaceAreaCm2 } from "./geometry";
import type { PlantLevel, TankDesign, TankSpec } from "./types";

/** Percent of the floor at which each level begins. */
const STARTS: readonly (readonly [PlantLevel, number])[] = [
  ["heavy", 55],
  ["moderate", 25],
  ["light", 5],
];

/** Percent of the floor that one plant covers once grown in. */
export function coverOf(plant: Plant, tank: TankSpec): number {
  const width = (plant.widthCm[0] + plant.widthCm[1]) / 2;
  return ((Math.PI / 4) * width * width * 100) / surfaceAreaCm2(tank);
}

/** The plant level that a cover comes closest to. */
export const levelOfCover = (percent: number): PlantLevel =>
  STARTS.find(([, start]) => percent >= start)?.[0] ?? "none";

/** The level that the plants of a design reach once grown in. */
export const levelOfPlants = ({ plants, tank }: Pick<TankDesign, "plants" | "tank">, kb: Kb) =>
  levelOfCover(
    plants.reduce((sum, { plantId, count }) => {
      const plant = kb.plantsById.get(plantId);
      return sum + (plant ? count * coverOf(plant, tank) : 0);
    }, 0),
  );

/**
 * Whether a plant lives with its leaves under water. Shops also sell house plants for tanks, which drown there, and some
 * that grow with only their roots in it. No page offers or plans those as plants under water.
 */
export const growsUnderWater = ({ underwater }: Pick<Plant, "underwater">): boolean => !underwater;

interface Pots {
  plant: Plant;
  count: number;
}

/** Percent of the floor that a new plan aims for: well inside the band of its level. */
const AIMS: Record<PlantLevel, readonly [number, number]> = {
  none: [0, 0],
  light: [8, 22],
  moderate: [30, 50],
  heavy: [62, 110],
};

/** Widest cover that a plan of this level aims for, in percent of the floor. */
export const mostCover = (level: PlantLevel): number => AIMS[level][1];

/** Nobody buys more of one plant than this to fill a floor on its own. */
const MOST_OF_ONE = 12;

/** Adds and takes away plants until they cover as much of the floor as the level promises, where that is sensible. */
export function fillFloor(
  wanted: readonly Pots[],
  level: PlantLevel,
  tank: TankSpec,
): readonly Pots[] {
  const [least, most] = AIMS[level];
  let rows = wanted.map((r) => ({ ...r, each: coverOf(r.plant, tank) }));
  const cover = (): number => rows.reduce((sum, r) => sum + r.count * r.each, 0);
  while (cover() > most) {
    const [widest] = rows
      .filter((r) => r.count > 1)
      .toSorted((a, b) => b.count * b.each - a.count * a.each);
    if (widest) widest.count -= 1;
    else if (rows.length > 1) {
      const [broadest] = rows.toSorted((a, b) => b.each - a.each);
      rows = rows.filter((r) => r !== broadest);
    } else break;
  }
  const limit = 2 * wanted.reduce((sum, r) => sum + r.count, 0);
  while (cover() < least && rows.reduce((sum, r) => sum + r.count, 0) < limit) {
    const room = most - cover();
    const [next] = rows
      .filter(
        (r) =>
          r.plant.form !== "floating" &&
          r.each <= room &&
          (rows.length > 1 || r.count < MOST_OF_ONE),
      )
      .toSorted((a, b) => a.count - b.count || b.each - a.each);
    if (!next) break;
    next.count += 1;
  }
  return rows.map(({ plant, count }) => ({ plant, count }));
}
