import type { Plant } from "../../../data";

/** Under this share of the room a plant is too small to be recognised, and is shown larger than the tank around it. */
const LEAST = 0.34;
const ENLARGED = 0.46;
/** What hangs from the surface may take more of the water below it. */
const ENLARGED_RAFT = 0.62;
/** Its ruler and its words stand under it, clear of the ground, px. */
const RAFT_WORDS = 130;

interface Room {
  /** From the ground to the surface, and across, in px. */
  high: number;
  wide: number;
  /** Depth of the reader's water. */
  depthCm: number;
}

export interface PlantScale {
  pxPerCm: number;
  /** The picture has its own scale and the water around it does not. */
  enlarged: boolean;
}

/** Shows a plant against the depth of the water wherever it can be: the surface over it is the surface of the tank. */
export function plantScale(
  { high, wide, depthCm }: Room,
  plant: { heightCm: number; widthCm: number },
  floats = false,
): PlantScale {
  const most = floats ? high - RAFT_WORDS : high;
  const fits = Math.min(wide / plant.widthCm, most / plant.heightCm);
  const real = Math.min(high / Math.max(depthCm, plant.heightCm), fits);
  if (plant.heightCm * real >= high * LEAST) return { pxPerCm: real, enlarged: false };
  const larger = Math.min((high * (floats ? ENLARGED_RAFT : ENLARGED)) / plant.heightCm, fits);
  return larger > real * 1.15
    ? { pxPerCm: larger, enlarged: true }
    : { pxPerCm: real, enlarged: false };
}

/** Grows as a lawn, so one tuft of it would show nothing of how it looks. */
export const isLawn = ({ form }: Pick<Plant, "form">): boolean => form === "carpet";

/** How much of the picture of a floating plant is above the water. Most lie flat on it, and only their roots hang down. */
const DRY = 0.15;
const DRY_OF: Record<string, number> = {
  azolla: 0.6,
  "floating-antler-fern": 0.6,
  riccia: 0.35,
  "star-duckweed": 0,
  "water-hyacinth": 0.41,
  "water-lettuce": 0.22,
  watermeal: 0.6,
};
export const dryShare = ({ id }: Pick<Plant, "id">): number => DRY_OF[id] ?? DRY;

/** Lives on stone and wood and rots when it is buried. */
export const isEpiphyte = ({ form, placement }: Pick<Plant, "form" | "placement">): boolean =>
  form === "epiphyte" || (form === "fern" && placement.includes("hardscape"));

const GOLDEN = 0.618034;

/** Places from 0 to 1 for the ones already planted: spread out, and never behind the large one in the middle. */
export function placesBeside(count: number, middle: number): number[] {
  const [from, to] = [0.5 - middle / 2, 0.5 + middle / 2];
  const free = Math.max(0.1, 1 - middle);
  return Array.from({ length: count }, (_, i) => {
    const at = (((i + 1) * GOLDEN) % 1) * free;
    return at < from ? at : Math.min(1, at + (to - from));
  });
}
