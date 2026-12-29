import { bedHeight } from "../../../ui/cutaway/layout";
import { soilDepth } from "../../../domain/substrate";
import type { SceneSpec } from "../../../domain/types";

/** The tank bottom in section, from the front glass on the left to the back glass on the right. */

/** Room for the deepest bed, px. */
export const BANK_PX = 184;
/** How fast it fills that room. Shallow beds are to scale among each other, and deep ones never outgrow it. */
const PX_PER_CM = 14;
const COLUMNS = 8;

const drawn = (cm: number): number =>
  cm <= 0 ? 0 : BANK_PX * (1 - Math.exp((-cm * PX_PER_CM) / BANK_PX));

/** Height of the bed in px at a place between the front glass (0) and the back glass (1), averaged over the length. */
export function bankAt(bed: SceneSpec["substrate"], t: number, soil = false): number {
  let sum = 0;
  for (let i = 0; i < COLUMNS; i++) sum += bedHeight(bed, (i + 0.5) / COLUMNS, 1 - t);
  const depth = sum / COLUMNS;
  return drawn(soil ? soilDepth(depth) : depth);
}

const POINTS = 48;
/** Low dunes, so that nobody takes it for a ramp. */
const dune = (t: number): number => Math.sin(t * 23 + 0.4) * 2.2 + Math.sin(t * 57) * 1.1;

/** A clip-path with the bed below its upper edge. Always of the same number of points, so that it can move. */
export function bankShape(bed: SceneSpec["substrate"], soil = false): string {
  const edge = Array.from({ length: POINTS + 1 }, (_, i) => {
    const t = i / POINTS;
    const height = bankAt(bed, t, soil);
    const y = height && height + dune(t);
    return `${(t * 100).toFixed(2)}% calc(100% - ${Math.max(0, y).toFixed(1)}px)`;
  });
  return `polygon(${edge.join(", ")}, 100% 100%, 0% 100%)`;
}
