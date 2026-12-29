import { pull, SPRING } from "./motion";
import type { Moving } from "./motion";

/** Edges of a box in px, all from the left and the top of the same place. */
export interface Edges {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A drop on glass: every edge moves by itself, so it is long while it runs. */
export type Drop = { [Edge in keyof Edges]: Moving };

/* The edge in front runs ahead of the clock and the one behind it hangs back. */
const AHEAD = 2.5;
const BEHIND = 1.1;

const still = (value: number): Moving => ({ value, speed: 0 });

export const dropAt = (at: Edges): Drop => ({
  left: still(at.left),
  right: still(at.right),
  top: still(at.top),
  bottom: still(at.bottom),
});

/** Moves the drop towards `to` for `seconds`. False once it has arrived and stands still. */
export function pullDrop(drop: Drop, to: Edges, seconds: number): boolean {
  let moving = false;
  for (const edge of ["left", "right", "top", "bottom"] as const) {
    const state = drop[edge];
    const way = to[edge] - state.value;
    const outward = edge === "right" || edge === "bottom" ? way > 0 : way < 0;
    pull(state, to[edge], SPRING.settle, seconds * (outward ? AHEAD : BEHIND));
    if (Math.abs(to[edge] - state.value) > 0.2 || Math.abs(state.speed) > 4) moving = true;
  }
  return moving;
}
