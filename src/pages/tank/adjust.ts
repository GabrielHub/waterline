import type { PlacedItem } from "../../domain/types";
import { useTank } from "./store";

type Pose = Partial<Pick<PlacedItem, "rotY" | "scale" | "y" | "tiltX" | "tiltZ">>;

export const LIMITS = {
  scale: [0.3, 3],
  y: [-0.12, 0.6],
  tilt: [-1.4, 1.4],
} as const;

const between = (v: number, [low, high]: readonly [number, number]): number =>
  Math.min(high, Math.max(low, v));
const TURN = Math.PI * 2;
/** Same direction, written as -180 to 180 degrees. */
export const wrapped = (angle: number): number => angle - TURN * Math.round(angle / TURN);

/** Turns, scales, raises or tilts the selected item, within what still looks like a tank. */
export function adjust(change: (item: PlacedItem) => Pose): void {
  const { sim, selection } = useTank.getState();
  if (!sim || !selection) return;
  const pose = change(selection.item);
  sim.transformSelected({
    ...(pose.rotY === undefined ? {} : { rotY: wrapped(pose.rotY) }),
    ...(pose.scale === undefined ? {} : { scale: between(pose.scale, LIMITS.scale) }),
    ...(pose.y === undefined ? {} : { y: between(pose.y, LIMITS.y) }),
    ...(pose.tiltX === undefined ? {} : { tiltX: between(pose.tiltX, LIMITS.tilt) }),
    ...(pose.tiltZ === undefined ? {} : { tiltZ: between(pose.tiltZ, LIMITS.tilt) }),
  });
}

/** One press of a key. */
export const STEP = { turn: Math.PI / 24, scale: 1.05, y: 0.005, tilt: Math.PI / 60 } as const;
