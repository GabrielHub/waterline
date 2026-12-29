import type { ShapeDims, TankShape } from "../../../domain/geometry";
import { tankHeightCm } from "../../../domain/calculators";

/** Outline of a tank in cm, seen from above and from the front. The viewer stands below the plan. */
export interface ShapeOutline {
  plan: string;
  /** Extent of the plan: left to right, and back to front. */
  across: number;
  deep: number;
  height: number;
  /** The front view is a circle, not a box. */
  round: boolean;
}

const size = (value: number | undefined): number => Math.max(0.1, value ?? 0);

export function outlineOf(shape: TankShape, dims: ShapeDims): ShapeOutline {
  const l = size(dims.lengthCm);
  const w = size(dims.widthCm);
  const d = size(dims.diameterCm);
  const s = size(dims.sideCm);
  const height = Math.max(0.1, tankHeightCm(shape, dims));
  const box = { height, round: false };
  switch (shape) {
    case "rectangle":
      return { ...box, plan: `M0 0H${l}V${w}H0Z`, across: l, deep: w };
    case "cube":
      return { ...box, plan: `M0 0H${s}V${s}H0Z`, across: s, deep: s };
    case "cylinder":
    case "sphere": {
      const r = d / 2;
      const plan = `M0 ${r}A${r} ${r} 0 0 1 ${d} ${r}A${r} ${r} 0 0 1 0 ${r}Z`;
      return { height, round: shape === "sphere", plan, across: d, deep: d };
    }
    case "half-cylinder":
      return { ...box, plan: `M0 0H${d}A${d / 2} ${d / 2} 0 0 1 0 0Z`, across: d, deep: d / 2 };
    case "bow-front": {
      const bow = Math.min(size(dims.bowCm), l / 2);
      const r = (l * l) / (8 * bow) + bow / 2;
      return { ...box, plan: `M0 0H${l}V${w}A${r} ${r} 0 0 1 0 ${w}Z`, across: l, deep: w + bow };
    }
    case "hexagon": {
      const h = s * Math.sqrt(3);
      return {
        ...box,
        plan: `M${s / 2} 0H${s * 1.5}L${s * 2} ${h / 2}L${s * 1.5} ${h}H${s / 2}L0 ${h / 2}Z`,
        across: s * 2,
        deep: h,
      };
    }
    case "corner": {
      const r = size(dims.radiusCm);
      return { ...box, plan: `M0 0H${r}A${r} ${r} 0 0 1 0 ${r}Z`, across: r, deep: r };
    }
    case "l-shape": {
      const cutL = Math.min(size(dims.cutLengthCm), l);
      const cutW = Math.min(size(dims.cutWidthCm), w);
      return {
        ...box,
        plan: `M0 0H${l}V${w - cutW}H${l - cutL}V${w}H0Z`,
        across: l,
        deep: w,
      };
    }
  }
}
