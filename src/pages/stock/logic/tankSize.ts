import { grossLitres } from "../../../domain/geometry";
import type { TankDesign } from "../../../domain/types";
import { CM_PER_IN, L_PER_US_GAL } from "../../../domain/units";

export interface TankDims {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export interface QuickSize extends TankDims {
  id: string;
  /** The size on the label, litres. */
  litres: number;
}

const inches = (gallons: number, length: number, width: number, height: number): QuickSize => ({
  id: `${gallons}-gal`,
  litres: gallons * L_PER_US_GAL,
  lengthCm: length * CM_PER_IN,
  widthCm: width * CM_PER_IN,
  heightCm: height * CM_PER_IN,
});
const metric = (
  litres: number,
  lengthCm: number,
  widthCm: number,
  heightCm: number,
): QuickSize => ({ id: `${litres}-l`, litres, lengthCm, widthCm, heightCm });

/** The same six numbers in each unit, in the proportions that tanks of that size are sold in. */
export const QUICK_SIZES: Record<"gal" | "L", readonly QuickSize[]> = {
  gal: [
    inches(10, 20, 10, 12),
    inches(25, 24, 12, 20),
    inches(50, 36, 18, 18),
    inches(100, 72, 18, 18),
    inches(200, 84, 24, 23),
    inches(300, 96, 24, 30),
  ],
  L: [
    metric(10, 25, 20, 20),
    metric(25, 40, 25, 25),
    metric(50, 50, 30, 33.33),
    metric(100, 80, 35, 35.71),
    metric(200, 100, 40, 50),
    metric(300, 120, 50, 50),
  ],
};

export const TANK_LIMITS = {
  lengthCm: [15, 400],
  widthCm: [10, 150],
  heightCm: [12, 120],
  litres: [2, 5000],
} as const;

const clamp = (v: number, [low, high]: readonly [number, number]): number =>
  Math.min(high, Math.max(low, v));

/** The same proportions at another volume, to the nearest half centimetre. */
export function dimsForVolume(from: TankDims, litres: number): TankDims {
  const now = (from.lengthCm * from.widthCm * from.heightCm) / 1000;
  const k = Math.cbrt(litres / now);
  const scaled = (cm: number, limits: readonly [number, number]): number =>
    clamp(Math.round(cm * k * 2) / 2, limits);
  const lengthCm = scaled(from.lengthCm, TANK_LIMITS.lengthCm);
  const widthCm = scaled(from.widthCm, TANK_LIMITS.widthCm);
  // Height takes up the rounding, so the volume that was asked for is the volume that is shown.
  const heightCm = clamp(
    Math.round((litres * 1e5) / (lengthCm * widthCm)) / 100,
    TANK_LIMITS.heightCm,
  );
  return { lengthCm, widthCm, heightCm };
}

export const sameSize = (a: TankDims, b: TankDims): boolean =>
  (["lengthCm", "widthCm", "heightCm"] as const).every((k) => Math.abs(a[k] - b[k]) < 0.3);

/**
 * Changes the size of the tank and moves the plants, stones and equipment with it, so nothing ends up
 * outside the glass. The depth of the bed is kept, but never more than a third of the new height.
 */
export function resizeTank(design: TankDesign, dims: TankDims): Pick<TankDesign, "tank" | "scene"> {
  const { tank, scene } = design;
  const kx = dims.lengthCm / tank.lengthCm;
  const kz = dims.widthCm / tank.widthCm;
  const deepest = dims.heightCm / 3;
  const next = { ...tank, ...dims };
  const cube = dims.lengthCm === dims.widthCm && dims.widthCm === dims.heightCm;
  return {
    tank: {
      ...next,
      shape: cube ? "cube" : "rectangle",
      waterGapCm: Math.min(tank.waterGapCm, dims.heightCm / 4),
    },
    scene: {
      ...scene,
      substrate: {
        ...scene.substrate,
        frontCm: Math.min(scene.substrate.frontCm, deepest),
        backCm: Math.min(scene.substrate.backCm, deepest),
      },
      items: scene.items.map((item) => ({ ...item, x: item.x * kx, z: item.z * kz })),
    },
  };
}

export const litresOf = (dims: TankDims): number =>
  (dims.lengthCm * dims.widthCm * dims.heightCm) / 1000;

/** The quick size the tank has now, if any. */
export const currentQuickSize = (design: TankDesign, unit: "gal" | "L"): QuickSize | undefined => {
  const litres = grossLitres(design.tank);
  return QUICK_SIZES[unit].find(
    (s) => sameSize(s, design.tank) || Math.abs(litresOf(s) - litres) < litres * 0.002,
  );
};
