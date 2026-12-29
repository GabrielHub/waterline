import type { Subject } from "./builds";
import type { Paper } from "./burin";
import { fishPlate } from "./fish";
import { plantPlate } from "./plants";
import type { PlantPlate, PlantSubject } from "./plants";
import { shellPlate } from "./shells";
import { walkerPlate } from "./walkers";

/** An engraving ready to be printed at any size. */
export interface Plate {
  /** What it covers in its own units: left, top, right, bottom. */
  box: readonly [number, number, number, number];
  /** Prints it on a canvas whose unit is the unit of the plate. `scale` is the pixels in one unit, so that small prints get fewer lines. */
  print: (c: Paper, scale: number) => void;
}

/** Something the generator can engrave: an animal or a plant of the library. */
export type Sitter = Subject | PlantSubject;

const WALKERS: ReadonlySet<Subject["group"]> = new Set(["ray", "turtle", "amphibian"]);
const SHELLS: ReadonlySet<Subject["group"]> = new Set([
  "snail",
  "crab",
  "crayfish",
  "clam",
  "shrimp",
]);

const animals = new WeakMap<Subject, Plate>();
const plants = new WeakMap<PlantSubject, PlantPlate>();

function kept<K extends object, V>(plates: WeakMap<K, V>, key: K, cut: (key: K) => V): V {
  const known = plates.get(key);
  if (known) return known;
  const plate = cut(key);
  plates.set(key, plate);
  return plate;
}

export const speciesPlate = (species: Subject): Plate =>
  kept(
    animals,
    species,
    WALKERS.has(species.group) ? walkerPlate : SHELLS.has(species.group) ? shellPlate : fishPlate,
  );

/** The plate of a plant also knows how large the drawn plant is in the tank. */
export const platedPlant = (plant: PlantSubject): PlantPlate => kept(plants, plant, plantPlate);

export const plateOf = (sitter: Sitter): Plate =>
  "form" in sitter ? platedPlant(sitter) : speciesPlate(sitter);

/** Width over height. */
export function plateAspect({ box: [left, top, right, bottom] }: Plate): number {
  return (right - left) / (bottom - top);
}

/** Prints a plate `width` pixels wide. The margin keeps lines on the edge whole. */
export function pull(plate: Plate, width: number): OffscreenCanvas {
  const [left, top, right, bottom] = plate.box;
  const canvas = new OffscreenCanvas(
    Math.max(2, Math.round(width)),
    Math.max(2, Math.round(width / plateAspect(plate))),
  );
  const c = canvas.getContext("2d");
  if (!c) return canvas;
  const edge = Math.min(2, width * 0.01);
  const scale = (canvas.width - edge * 2) / (right - left);
  c.setTransform(
    scale,
    0,
    0,
    scale,
    edge - left * scale,
    canvas.height / 2 - ((top + bottom) / 2) * scale,
  );
  plate.print(c, scale);
  return canvas;
}

/** Prints an animal or a plant and packs the print as a picture file. */
export async function printPlate(sitter: Sitter, width: number): Promise<Blob> {
  return pull(plateOf(sitter), width).convertToBlob({ type: "image/webp", quality: 0.93 });
}
