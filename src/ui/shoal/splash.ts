import { disturb } from "../surface/surface";

/** An animal this long, in px, moves as much water as the surface can take. */
const HEAVIEST = 150;

/**
 * An animal goes through the surface of the page at `x`, in px from the left of the window. `length` is its length on
 * the screen in px, negative when it comes out of the water. `share` is below 1 for one of many.
 */
export function splash(x: number, length: number, share = 1): void {
  const size = Math.min(HEAVIEST, Math.abs(length));
  disturb(x, Math.sign(length) * (170 + size * 1.4) * share, 10 + Math.abs(length) * 0.2);
}
