import type { Kb } from "../../../data";
import type { Material } from "../../../data/schema";
import { substrateOf } from "../../../domain/chemistry";
import { hasBed } from "../../../domain/geometry";
import type { TankDesign } from "../../../domain/types";

/** The bed in the plan. Tanks saved early on name it in general words, "aqua-soil", which no product is called. */
export function bedMaterial(design: TankDesign, kb: Kb): Material | undefined {
  if (!hasBed(design)) return undefined;
  const words = design.substrateId.split("-");
  return (
    substrateOf(design, kb) ??
    kb.materials.find((m) => {
      const parts = m.id.split("-");
      return m.type === "substrate" && words.every((word) => parts.includes(word));
    })
  );
}

/**
 * The tank with its bed under the id of a real record. The rules, the budget and the jobs look the bed up by id,
 * and would otherwise take a rich soil for bare gravel.
 */
export function withKnownBed(design: TankDesign, kb: Kb): TankDesign {
  const material = bedMaterial(design, kb);
  return !material || material.id === design.substrateId
    ? design
    : { ...design, substrateId: material.id };
}
