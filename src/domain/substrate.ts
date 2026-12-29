import type { Material } from "../data/schema";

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
