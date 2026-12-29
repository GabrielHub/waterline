import type { Measure } from "../../../domain/readings";
import { RANGE_MARGIN } from "../../../domain/limits";
import type { RangeKey, SharedRange } from "../../../domain/limits";

/**
 * The scales of the water values. Each is bent so that what suits the tank lies at the same height in all of them:
 * one layer runs through every scale, and a reading outside it stands out at once. Places run from 0 at the foot of
 * a scale to 1 at its top.
 */
export const LAYER = { low: 0.32, high: 0.68 } as const;
const DEPTH = LAYER.high - LAYER.low;
const MIDDLE = (LAYER.low + LAYER.high) / 2;

/** What the layer means on a scale: a range that suits all, one that suits nobody, or nothing known yet. */
export type Layer = "suits" | "clash" | "none";

export interface Gauge {
  layer: Layer;
  /** The values at the lower and the upper edge of the layer. Null where it has no such limit. */
  low: number | null;
  high: number | null;
  /** Ids of the animal or plant that sets each edge. */
  lowFrom?: string;
  highFrom?: string;
  /** Where a value stands. Far outside the layer the scale gets denser, so nothing ever leaves it. */
  at: (value: number) => number;
  /** Values that get a mark. */
  ticks: readonly number[];
}

/** 0 at 0, close to 1 far out. */
const fade = (x: number): number => x / (x + 1);

/** Even inside [low, high], denser and denser outside, without a kink at the edges. */
function bent(low: number, high: number, least: number): (value: number) => number {
  const span = Math.max(high - low, least);
  const reach = (LAYER.low * span) / DEPTH;
  return (value) => {
    if (value < low) return LAYER.low * (1 - fade((low - value) / reach));
    if (value > high) return LAYER.high + (1 - LAYER.high) * fade((value - high) / reach);
    return LAYER.low + (high > low ? (DEPTH * (value - low)) / (high - low) : DEPTH / 2);
  };
}

const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50] as const;
/** Closer than this, two marks run into each other. */
const CLOSEST = 0.014;

function ticksFor(low: number, high: number, at: (value: number) => number, floor = 0): number[] {
  const step = STEPS.findLast((s) => s <= (high - low) / 3.9) ?? STEPS[0];
  const ticks: number[] = [];
  for (let n = Math.ceil(floor / step); n * step < high + 40 * step; n++) {
    const value = Math.round(n * step * 100) / 100;
    const last = ticks.at(-1);
    if (last === undefined || at(value) - at(last) >= CLOSEST) ticks.push(value);
    else if (value > high) break;
    // Low down the marks lie too close at first, and the later one is nearer to what matters.
    else ticks[ticks.length - 1] = value;
  }
  return ticks;
}

/** Any trace is too much, so zero alone lies in the layer. */
function zero(): Gauge {
  const at = (value: number): number =>
    value <= 0 ? MIDDLE : LAYER.high + 0.04 + (0.96 - LAYER.high) * fade(value / 0.7);
  return { layer: "suits", low: 0, high: null, at, ticks: [0, 0.25, 0.5, 1, 2, 4, 8] };
}

const LEAST: Record<RangeKey, number> = {
  tempC: RANGE_MARGIN.tempC * 2,
  ph: RANGE_MARGIN.ph,
  gh: RANGE_MARGIN.gh,
};

function shared(measure: RangeKey, range: SharedRange | null): Gauge {
  if (!range) {
    const wide = { tempC: [20, 28], ph: [6, 8], gh: [2, 16] }[measure];
    const at = bent(wide[0], wide[1], 1);
    return { layer: "none", low: null, high: null, at, ticks: ticksFor(wide[0], wide[1], at) };
  }
  const { overlaps, lowFrom, highFrom } = range;
  // Without a shared range the highest minimum lies above the lowest maximum: between them nobody is well.
  const [low, high] = overlaps ? [range.low, range.high] : [range.high, range.low];
  const at = bent(low, high, LEAST[measure]);
  return {
    layer: overlaps ? "suits" : "clash",
    low,
    high,
    lowFrom: overlaps ? lowFrom : highFrom,
    highFrom: overlaps ? highFrom : lowFrom,
    at,
    ticks: ticksFor(low, high, at),
  };
}

/** Carbonate hardness has a least value and no upper limit. */
const LEAST_KH = 3;

export function gaugeFor(
  measure: Measure,
  window: Readonly<Record<RangeKey, SharedRange | null>>,
  nitrateTarget: number,
): Gauge {
  switch (measure) {
    case "ammonia":
    case "nitrite":
      return zero();
    case "nitrate": {
      const at = bent(0, nitrateTarget, nitrateTarget);
      return {
        layer: "suits",
        low: 0,
        high: nitrateTarget,
        at,
        ticks: ticksFor(0, nitrateTarget, at),
      };
    }
    case "kh": {
      const at = (value: number): number =>
        value < LEAST_KH
          ? LAYER.low - (LEAST_KH - Math.max(0, value)) * 0.085
          : LAYER.low + DEPTH * fade((value - LEAST_KH) / 5);
      return {
        layer: "suits",
        low: LEAST_KH,
        high: null,
        at,
        ticks: [0, 1, 2, 3, 4, 5, 6, 8, 10, 15, 20],
      };
    }
    default:
      return shared(measure, window[measure]);
  }
}
