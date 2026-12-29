import type { Material } from "../data/schema";
import { splitBed } from "./substrate";
import type { TankDesign, TankSpec } from "./types";

export type TankShape =
  | "rectangle"
  | "cube"
  | "cylinder"
  | "half-cylinder"
  | "bow-front"
  | "hexagon"
  | "corner"
  | "l-shape"
  | "sphere";

export type ShapeDim =
  | "lengthCm"
  | "widthCm"
  | "heightCm"
  | "diameterCm"
  /** One edge of a cube, or one side of a regular hexagon. */
  | "sideCm"
  /** Both straight sides of a quarter-round corner tank. */
  | "radiusCm"
  /** How far a bowed front bulges past the ends. */
  | "bowCm"
  /** The rectangle missing from an L-shaped tank. */
  | "cutLengthCm"
  | "cutWidthCm";

export type ShapeDims = Partial<Record<ShapeDim, number>>;

/** Which measurements each shape needs, in the order a form should ask for them. */
export const SHAPE_DIMS: Record<TankShape, readonly ShapeDim[]> = {
  rectangle: ["lengthCm", "widthCm", "heightCm"],
  cube: ["sideCm"],
  cylinder: ["diameterCm", "heightCm"],
  "half-cylinder": ["diameterCm", "heightCm"],
  "bow-front": ["lengthCm", "widthCm", "bowCm", "heightCm"],
  hexagon: ["sideCm", "heightCm"],
  corner: ["radiusCm", "heightCm"],
  "l-shape": ["lengthCm", "widthCm", "cutLengthCm", "cutWidthCm", "heightCm"],
  sphere: ["diameterCm"],
};

const CM3_PER_L = 1000;

/** Area between a chord and the arc that bulges `bow` beyond it. */
function circularSegment(chord: number, bow: number): number {
  if (chord <= 0 || bow <= 0) return 0;
  const r = (chord * chord) / (8 * bow) + bow / 2;
  const cosHalf = Math.min(1, Math.max(-1, (r - bow) / r));
  return r * r * Math.acos(cosHalf) - (r - bow) * Math.sqrt(Math.max(0, 2 * r * bow - bow * bow));
}

/** Volume in litres from inside dimensions. Missing or negative dimensions count as zero. */
export function volumeOf(shape: TankShape, dims: ShapeDims): number {
  const d = (key: ShapeDim): number => {
    const v = dims[key];
    return v !== undefined && Number.isFinite(v) && v > 0 ? v : 0;
  };
  const cm3 = (): number => {
    switch (shape) {
      case "rectangle":
        return d("lengthCm") * d("widthCm") * d("heightCm");
      case "cube":
        return d("sideCm") ** 3;
      case "cylinder":
        return Math.PI * (d("diameterCm") / 2) ** 2 * d("heightCm");
      case "half-cylinder":
        return (Math.PI / 2) * (d("diameterCm") / 2) ** 2 * d("heightCm");
      case "bow-front":
        return (
          (d("lengthCm") * d("widthCm") + circularSegment(d("lengthCm"), d("bowCm"))) *
          d("heightCm")
        );
      case "hexagon":
        return ((3 * Math.sqrt(3)) / 2) * d("sideCm") ** 2 * d("heightCm");
      case "corner":
        return (Math.PI / 4) * d("radiusCm") ** 2 * d("heightCm");
      case "l-shape": {
        const cut =
          Math.min(d("cutLengthCm"), d("lengthCm")) * Math.min(d("cutWidthCm"), d("widthCm"));
        return (d("lengthCm") * d("widthCm") - cut) * d("heightCm");
      }
      case "sphere":
        return (Math.PI / 6) * d("diameterCm") ** 3;
    }
  };
  return cm3() / CM3_PER_L;
}

/** Volume filled to the rim. This is the size a shop would put on the label. */
export const grossLitres = (tank: TankSpec): number =>
  (tank.lengthCm * tank.widthCm * tank.heightCm) / CM3_PER_L;

export const surfaceAreaCm2 = (tank: TankSpec): number => tank.lengthCm * tank.widthCm;

/** Bulk litres of substrate for a bed that slopes evenly from front to back. */
export const substrateLitres = (tank: TankSpec, frontCm: number, backCm: number): number =>
  (surfaceAreaCm2(tank) * (Math.max(0, frontCm) + Math.max(0, backCm))) / 2 / CM3_PER_L;

/** Less than half a litre of substrate is a bare bottom, whatever the design still names. */
export const hasBed = ({ tank, scene }: TankDesign): boolean =>
  substrateLitres(tank, scene.substrate.frontCm, scene.substrate.backCm) >= 0.5;

/**
 * Share of a bed of grains that is solid. Loosely packed sand, gravel and soil all hold about
 * 40 percent of their bulk volume as water between the grains.
 */
const SOLID_FRACTION = 0.6;

/** Typical solid volume of one piece at scale 1. Models are drawn at real size, so volume follows scale cubed. */
const PIECE_LITRES = { hardscape: 0.6, decor: 0.5, equipment: 0.15, plant: 0 } as const;
/** Between wet driftwood (about 1.1) and stone (about 2.6), in kg per litre. */
const PIECE_DENSITY = 1.9;

function pieceLitres(design: TankDesign): number {
  let total = 0;
  for (const item of design.scene.items) total += PIECE_LITRES[item.kind] * item.scale ** 3;
  return total;
}

/** Bulk litres of substrate in this design, including hills the user has sculpted. */
export function bedLitres(design: TankDesign): number {
  const { frontCm, backCm, sculpt } = design.scene.substrate;
  const slope = substrateLitres(design.tank, frontCm, backCm);
  if (!sculpt.length) return slope;
  const mean = sculpt.reduce((a, b) => a + b, 0) / sculpt.length;
  return Math.max(0, slope + (surfaceAreaCm2(design.tank) * mean) / CM3_PER_L);
}

const positive = (value: number): number => (Number.isFinite(value) ? Math.max(0, value) : 0);

/** Water left beside a bed and the pieces on it, in litres. */
function waterAround(floorCm2: number, depthCm: number, bedL: number, piecesL: number): number {
  const filled = (floorCm2 * positive(depthCm)) / CM3_PER_L;
  // A sample or half-finished layout can hold more rock than a tiny tank would; water never drops below 40 percent.
  return Math.max(filled * 0.4, filled - bedL * SOLID_FRACTION - piecesL);
}

/** Litres of water actually in the tank, after the gap at the rim, the substrate and the hardscape. */
export const waterLitres = (design: TankDesign): number =>
  waterAround(
    surfaceAreaCm2(design.tank),
    design.tank.heightCm - design.tank.waterGapCm,
    bedLitres(design),
    pieceLitres(design),
  );

/** Bending factor of a side pane by its length divided by the water depth. */
const BENDING: readonly (readonly [number, number])[] = [
  [0.5, 0.085],
  [1, 0.16],
  [1.5, 0.26],
  [2, 0.32],
  [2.5, 0.35],
  [3, 0.37],
];
/** Short-term design strength of annealed float glass, MPa. The safety factor covers a load that never lets up. */
const GLASS_STRENGTH_MPA = 19;
/** Weight of water, N per cubic millimetre. */
const WATER_N_PER_MM3 = 1e-5;
export const GLASS_SHEETS_MM = [4, 5, 6, 8, 10, 12, 15, 19, 25] as const;
/**
 * The bending factors hold for a pane with four supported edges. A rimless tank has a free top edge and needs more.
 * calculators.test.ts compares both with published sizes: a glass maker's table for braced panes (120, 140 and
 * 160 cm long, 40 to 95 cm high) and the rimless tanks of one brand. Neither is in the knowledge base.
 */
export const GLASS_SAFETY = { braced: 3.8, rimless: 5 } as const;
export type GlassEdge = keyof typeof GLASS_SAFETY;
/** Thinnest sheet with a free top edge, mm. The formula alone would allow less on a very small tank. */
const RIMLESS_MIN_MM = 5;
/** Tallest pane without support along the top, from the same glass maker's table. */
export const RIMLESS_MAX_CM = 70;

function bendingFactor(ratio: number): number {
  const last = BENDING[BENDING.length - 1];
  if (ratio >= last[0]) return last[1];
  if (ratio <= BENDING[0][0]) return BENDING[0][1];
  const i = BENDING.findIndex(([r]) => r >= ratio);
  const [r0, b0] = BENDING[i - 1];
  const [r1, b1] = BENDING[i];
  return b0 + ((ratio - r0) / (r1 - r0)) * (b1 - b0);
}

export interface GlassResult {
  /** Exact result of the formula. */
  neededMm: number;
  /** Next standard sheet. Null when none is thick enough. */
  sheetMm: number | null;
  /** The safety factor that sheet actually gives. */
  actualSafety: number;
  /** Total push of the water on this pane, expressed as a weight. */
  pushKg: number;
}

/**
 * Thickness of a side pane, filled to the rim. t = sqrt(beta x H^3 x water weight / allowable stress).
 * A safety factor as high as the rimless one is taken to mean a free top edge.
 */
export function glassPane(lengthCm: number, heightCm: number, safety: number): GlassResult {
  const h = positive(heightCm) * 10;
  const beta = h > 0 ? bendingFactor((positive(lengthCm) * 10) / h) : 0;
  const load = beta * h ** 3 * WATER_N_PER_MM3;
  const neededMm = Math.sqrt((load * safety) / GLASS_STRENGTH_MPA);
  const least = safety >= GLASS_SAFETY.rimless ? RIMLESS_MIN_MM : 0;
  const sheetMm = GLASS_SHEETS_MM.find((mm) => mm >= Math.max(least, neededMm - 1e-9)) ?? null;
  return {
    neededMm,
    sheetMm,
    actualSafety: load > 0 && sheetMm ? (sheetMm ** 2 * GLASS_STRENGTH_MPA) / load : 0,
    pushKg: (positive(heightCm) ** 2 * positive(lengthCm)) / 2 / 1000,
  };
}

/** Glass thickness of a tank in mm, for its longest pane, by the same sum as the glass calculator. */
export function glassThicknessMm(tank: TankSpec): number {
  const safety = GLASS_SAFETY[tank.frame === "rimless" ? "rimless" : "braced"];
  const { sheetMm } = glassPane(Math.max(tank.lengthCm, tank.widthCm), tank.heightCm, safety);
  return sheetMm ?? GLASS_SHEETS_MM[GLASS_SHEETS_MM.length - 1];
}

/* ---------------------------------------------------------------- weight */

const GLASS_KG_PER_L = 2.5;
const ACRYLIC_KG_PER_L = 1.19;
/** Used when the substrate is not in the knowledge base. Typical of gravel and sand. */
export const DEFAULT_SUBSTRATE_KG_PER_L = 1.5;

type Density = Pick<Material, "densityKgPerL">;

/** Dry masses of the two layers. An ordinary bed has a single material and no cap. */
export function bedMass(
  tank: TankSpec,
  id: string,
  litres: number,
  material: Density | undefined,
  cap?: Density,
) {
  const { baseL, capL } = splitBed(id, litres, tank);
  const baseKg = baseL * (material?.densityKgPerL ?? DEFAULT_SUBSTRATE_KG_PER_L);
  const capKg = capL * (cap?.densityKgPerL ?? DEFAULT_SUBSTRATE_KG_PER_L);
  const kg = baseKg + capKg;
  return { baseL, capL, baseKg, capKg, kg, kgPerL: litres > 0 ? kg / litres : 0 };
}

export interface WeightInput {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  gapCm: number;
  paneMm: number;
  acrylic: boolean;
  /** Average depth. */
  bedCm: number;
  bedKgPerL: number;
  /** Dry weight of rock, wood and ornaments. */
  rockKg: number;
  standKg: number;
}

export interface WeightResult {
  waterKg: number;
  tankKg: number;
  bedKg: number;
  rockKg: number;
  /** The filled tank without its stand: all of the above. What furniture has to carry. */
  filledKg: number;
  standKg: number;
  /** The filled tank and its stand. What the floor has to carry. */
  totalKg: number;
  /** Spread over the footprint of the tank. */
  kgPerM2: number;
}

/** What a tank weighs, from its measurements. The only sum of this kind: designs go through `tankWeight`. */
export function setupWeight(input: WeightInput): WeightResult {
  const { lengthCm, widthCm, heightCm, gapCm, paneMm, acrylic, bedKgPerL } = input;
  const footprint = positive(lengthCm) * positive(widthCm);
  const panesCm2 = footprint + 2 * positive(heightCm) * (lengthCm + widthCm);
  const paneL = (panesCm2 * paneMm) / 10 / CM3_PER_L;
  const bedL = (footprint * positive(input.bedCm)) / CM3_PER_L;
  const rockKg = positive(input.rockKg);
  const standKg = positive(input.standKg);
  const tankKg = paneL * (acrylic ? ACRYLIC_KG_PER_L : GLASS_KG_PER_L);
  const waterKg = waterAround(footprint, heightCm - positive(gapCm), bedL, rockKg / PIECE_DENSITY);
  const bedKg = bedL * bedKgPerL;
  const filledKg = waterKg + tankKg + bedKg + rockKg;
  const totalKg = filledKg + standKg;
  return {
    waterKg,
    tankKg,
    bedKg,
    rockKg,
    filledKg,
    standKg,
    totalKg,
    kgPerM2: footprint > 0 ? totalKg / (footprint / 1e4) : 0,
  };
}

/** Rough weight of a stand, kg. Nobody enters it, and it runs from a light frame to a heavy cabinet. */
export const standWeightKg = (tank: TankSpec): number =>
  Math.round(Math.min(80, Math.max(20, grossLitres(tank) * 0.2)) / 5) * 5;

/** The measurements of a saved tank, with an estimated stand. */
export function weightInput(
  design: TankDesign,
  material: Density | undefined,
  cap?: Density,
): WeightInput {
  const { tank } = design;
  const { lengthCm, widthCm, heightCm } = tank;
  const floorCm2 = surfaceAreaCm2(tank);
  const litres = bedLitres(design);
  return {
    lengthCm,
    widthCm,
    heightCm,
    gapCm: tank.waterGapCm,
    paneMm: glassThicknessMm(tank),
    acrylic: tank.glass === "acrylic",
    bedCm: floorCm2 > 0 ? (litres * CM3_PER_L) / floorCm2 : 0,
    bedKgPerL: bedMass(tank, design.substrateId, litres, material, cap).kgPerL,
    rockKg: pieceLitres(design) * PIECE_DENSITY,
    standKg: standWeightKg(tank),
  };
}

/** What a saved tank weighs, with and without an estimated stand. */
export const tankWeight = (
  design: TankDesign,
  material: Density | undefined,
  cap?: Density,
): WeightResult => setupWeight(weightInput(design, material, cap));

/** Weight of the filled tank without its stand: panes, water, substrate and hardscape. */
export const filledWeightKg = (
  design: TankDesign,
  material: Density | undefined,
  cap?: Density,
): number => tankWeight(design, material, cap).filledKg;
