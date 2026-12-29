import type { Material, Species } from "../data/schema";
import type { TankSpec } from "./types";

/** Waterline's example, not a universal recipe. The saved depth is always the two layers together. */
export const DIRT_ID = "dirted-potting-soil";
export const CAP_ID = "quartz-sand";
export const SOIL_CM = 2;
export const CAP_CM = 2;
export const WALSTAD_BED = {
  id: DIRT_ID,
  asset: "natural-sand",
  frontCm: SOIL_CM + CAP_CM,
  backCm: SOIL_CM + CAP_CM,
} as const;

/** A thinner bed scales both layers. Extra depth, including sculpted hills, is sand. */
export const soilDepth = (depthCm: number) =>
  Math.min(SOIL_CM, (depthCm * SOIL_CM) / (SOIL_CM + CAP_CM));

export function splitBed(id: string, litres: number, tank: TankSpec) {
  const litresPerCm = (tank.lengthCm * tank.widthCm) / 1000;
  const baseL =
    id === DIRT_ID && litresPerCm > 0 ? soilDepth(litres / litresPerCm) * litresPerCm : litres;
  return { baseL, capL: litres - baseL };
}

export const disturbsCap = (s: Species): boolean =>
  s.flags.includes("digger") || s.flags.includes("burrower");

/**
 * Tanks saved early on, or before the library had loaded, name the bed after the surface it is drawn with.
 * These are the records those names stand for.
 */
const GENERAL_BEDS: ReadonlyMap<string, string> = new Map([
  ["aqua-soil", "ada-aqua-soil-amazonia"],
  ["natural-sand", "quartz-sand"],
  ["black-sand", "black-aquarium-sand"],
  ["river-gravel", "natural-gravel-fine"],
  ["white-aragonite", "aragonite-sand"],
]);

/** The tank with its bed under the id of a real record. The same object when nothing has to change. */
export function withKnownSubstrate<T extends { substrateId: string }>(design: T): T {
  const known = GENERAL_BEDS.get(design.substrateId);
  return known ? { ...design, substrateId: known } : design;
}

/** The substrate record for an id, or for a general name of two words or more that only fits part of one. */
export function findSubstrate(
  id: string,
  materials: ReadonlyMap<string, Material>,
): Material | undefined {
  const direct = materials.get(id) ?? materials.get(GENERAL_BEDS.get(id) ?? id);
  if (direct) return direct;
  const words = id.split("-");
  if (words.length < 2) return undefined;
  for (const m of materials.values()) {
    const parts = m.id.split("-");
    if (m.type === "substrate" && words.every((word) => parts.includes(word))) return m;
  }
  return undefined;
}
