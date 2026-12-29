/**
 * Animal behaviour for the 3D tank. No three.js and no DOM in here.
 *
 *   const life = new LifeSim(world, seed);
 *   life.setStock(entries);
 *   each frame: life.update(dt, { light, time, food, pointer, calm });
 *
 * then draw `life.count` animals from the typed arrays on the instance. They keep their identity for
 * the life of the object, so views and instanced attributes may wrap them once.
 */
export { LifeSim } from "./life-sim.ts";
export { CAPACITY as MAX_ANIMALS } from "./herd.ts";
export type { Environment, Food, Locomotion, Pointer, StockEntry, World } from "./types.ts";
