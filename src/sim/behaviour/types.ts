import type { Species } from "../../data/schema.ts";
import type { FishProfile } from "../life/spine.ts";

/** Tank space in metres: origin at the floor centre, y up, +z towards the viewer. */
export interface World {
  halfLength: number;
  halfWidth: number;
  waterY: number;
  /** Height of the substrate surface. */
  floor(x: number, z: number): number;
  /** Solid things to swim around: x, y, z, r repeated. */
  colliders: Float32Array;
  /** Velocity of the water at a point, written to out[0..2]. */
  flow(x: number, y: number, z: number, out: Float32Array): void;
  /** Plants and caves that count as shelter: x, y, z, r repeated. */
  cover: Float32Array;
}

export type Locomotion = "fish" | "shrimp" | "snail" | "crab" | "frog" | "axolotl" | "turtle";

export interface StockEntry {
  species: Species;
  count: number;
  /** Id of the 3D model. Passed through for the renderer, not used here. */
  model: string;
  /** Measured from the loaded mesh when it uses the articulated fish rig. */
  profile?: FishProfile;
  locomotion: Locomotion;
}

/**
 * A piece of food drifting in the tank. The renderer moves it; animals shrink `size` (metres) while
 * they nibble and set `alive` to false when the piece is gone.
 */
export interface Food {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  kind: number;
  alive: boolean;
}

export interface Pointer {
  x: number;
  y: number;
  z: number;
  /** 0 hovering near the glass, 1 a tap or a hand in the water. */
  strength: number;
}

export interface Environment {
  /** 0 dark .. 1 full tank light. Decides who sleeps. */
  light: number;
  /** Seconds since the simulator started. */
  time: number;
  food: Food[];
  pointer: Pointer | null;
  /** 0 normal .. 1 relax mode: slower swimming, fewer chases. */
  calm: number;
}
