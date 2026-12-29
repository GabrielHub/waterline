import type { Field } from "./field.ts";
import type { Herd } from "./herd.ts";
import type { NeighbourGrid } from "./neighbours.ts";
import type { Rng } from "./rng.ts";
import type { Traits } from "./traits.ts";
import type { Food, Pointer } from "./types.ts";

/** One school or loose group: every animal of one stock entry. */
export interface Shoal {
  count: number;
  /** Members currently keeping formation. */
  formed: number;
  /** Middle of the formation and its mean heading. */
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  /** Where the group is heading. */
  gx: number;
  gy: number;
  gz: number;
  /** Travelling together, or hanging about in a loose cloud. */
  travelling: boolean;
  /** Seconds left in the present state and towards the present goal. */
  state: number;
  leg: number;
  pace: number;
  /** Radius of the group when comfortable, metres. */
  spread: number;
  /** Where the group settles to rest. */
  den: Float32Array;
}

/** Everything a mind may look at. Owned and refreshed by LifeSim. */
export interface Scene {
  readonly herd: Herd;
  readonly grid: NeighbourGrid;
  readonly rng: Rng;
  field: Field;
  traits: Traits[];
  shoals: Shoal[];
  /** Longest animal in the tank, metres. */
  longest: number;
  /** 0 full day .. 1 night, following the lamp with a delay. */
  night: number;
  calm: number;
  /** Steps since the start; spreads slow decisions over frames. */
  tick: number;
  food: Food[];
  /** How many animals are after each piece of food. */
  readonly claims: Uint8Array;
  pointer: Pointer | null;
  /** Speed of the pointer, m/s, smoothed. */
  pointerSpeed: number;
  onEat?: (food: number, animal: number) => void;
  onSurface?: (x: number, z: number, strength: number) => void;
}

/** Decisions that can wait are taken this many steps apart per animal. */
export const LAZY = 12;
export const lazyTurn = (sc: Scene, i: number) => (sc.tick + i) % LAZY === 0;
