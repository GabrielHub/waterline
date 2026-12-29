import { library } from "../../../copy/library";
import type { Species } from "../../../data";
import type { Preferences, WaterSpec } from "../../../domain/types";
import { fmt, fmtRange, toDisplay, unitLabel } from "../../../domain/units";

export type WaterKey = "tempC" | "ph" | "gh";
export type WaterNeeds = Pick<Species, WaterKey>;

interface Measure {
  quantity: "temp" | "ph" | "gh";
  label: string;
  /** Ends of the drawn scale: what tap water and home aquariums cover. */
  scale: readonly [number, number];
  /** Upper ends of the first two of three plain words. */
  steps: readonly [number, number];
  words: readonly string[];
}

export const MEASURES: Readonly<Record<WaterKey, Measure>> = {
  tempC: {
    quantity: "temp",
    label: library.water.temperature,
    scale: [10, 34],
    steps: [21, 28],
    words: library.water.tempWords,
  },
  ph: {
    quantity: "ph",
    label: library.water.ph,
    scale: [4, 9.5],
    steps: [6.7, 7.4],
    words: library.water.phWords,
  },
  gh: {
    quantity: "gh",
    label: library.water.gh,
    scale: [0, 30],
    steps: [7, 12],
    words: library.water.ghWords,
  },
};
export const WATER_KEYS: readonly WaterKey[] = ["tempC", "ph", "gh"];

const wordFor = ({ steps, words }: Measure, value: number): string =>
  words[value <= steps[0] ? 0 : value <= steps[1] ? 1 : 2];

/** "soft to medium", or one word when both ends read the same. */
export function wordsFor(key: WaterKey, [low, high]: readonly [number, number]): string {
  const [a, b] = [wordFor(MEASURES[key], low), wordFor(MEASURES[key], high)];
  return a === b ? a : library.span(a, b.toLowerCase());
}

/** "6.5 to 7.5" from "pH 6.5 to 7.5", for places where a label beside it already says pH. */
export const beside = (value: string): string => value.replace(/^pH /, "");

export interface WaterReading {
  key: WaterKey;
  label: string;
  /** "4 to 12 dGH" */
  range: string;
  /** "Soft to medium" */
  words: string;
  /** Where the tank stands: "Your 6 dGH is inside this range." */
  yours: string;
  inside: boolean;
  /** Positions on the scale, 0 to 1. */
  from: number;
  to: number;
  at: number;
}

/** Compares what an animal or plant needs with the water in the tank. */
export function readWater(needs: WaterNeeds, water: WaterSpec, prefs: Preferences): WaterReading[] {
  return WATER_KEYS.map((key) => {
    const measure = MEASURES[key];
    const { quantity } = measure;
    const [low, high] = needs[key];
    const mine = water[key];
    const min = Math.min(measure.scale[0], low, mine);
    const max = Math.max(measure.scale[1], high, mine);
    const place = (v: number): number => (v - min) / (max - min);
    const value = fmt(quantity, mine, prefs);
    const gap = (limit: number): string => {
      const by = Math.abs(toDisplay(quantity, mine, prefs) - toDisplay(quantity, limit, prefs));
      const amount = String(Math.round(by * 10) / 10);
      return quantity === "ph" ? amount : `${amount} ${unitLabel(quantity, prefs)}`;
    };
    return {
      key,
      label: measure.label,
      range: beside(fmtRange(quantity, needs[key], prefs)),
      words: wordsFor(key, needs[key]),
      yours:
        mine < low
          ? library.water.below(value, gap(low))
          : mine > high
            ? library.water.above(value, gap(high))
            : library.water.inside(value),
      inside: mine >= low && mine <= high,
      from: place(low),
      to: place(high),
      at: place(mine),
    };
  });
}
