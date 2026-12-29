import type { Plant, Species } from "../../data/schema";

/** What pages know about an engraving before it is printed. The drawing code itself stays with the presses. */

/** An animal or a plant as it can be engraved. */
export type Sitter = Species | Plant;

/** Records made by hand, as in tests, have no size of their own. */
const USUAL_ASPECT = 2.4;

/** How wide and how tall the engraved plant is in the tank. */
export const engravedCm = ({ engravedCm: size, widthCm, heightCm }: Plant): [number, number] =>
  size ?? [Math.max(widthCm[1], 0.5), Math.max(heightCm[1], 0.5)];

/** Width over height of the engraving of an animal or a plant. */
export function engravedAspect(sitter: Sitter): number {
  if (!("form" in sitter)) return sitter.engravedAspect ?? USUAL_ASPECT;
  const [width, height] = engravedCm(sitter);
  return width / height;
}
