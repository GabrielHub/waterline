import { CM_PER_IN, KG_PER_LB, L_PER_US_GAL } from "../../domain/units";
import type { Preferences } from "../../domain/types";

/** Two or three meaningful digits: 0.63, 4.2, 38, 1,460. */
export function digits(value: number): string {
  const size = Math.abs(value);
  const places = size === 0 || size >= 20 ? 0 : size >= 2 ? 1 : 2;
  return value.toLocaleString("en-US", { maximumFractionDigits: places });
}

/** For converters, where the person may need the exact figure. */
export const precise = (value: number): string =>
  value.toLocaleString("en-US", { maximumSignificantDigits: Math.abs(value) >= 1000 ? 6 : 4 });

/** Keeps a number on the same line as the short word after it, which is nearly always its unit. */
export const holdUnits = (text: string): string =>
  text.replace(/(\d) (?=°|[A-Za-z]{1,3}\b)/g, "$1\u00a0");

/** To a tenth, because half a degree matters to the person converting it: 25.5, 78. */
export const tenths = (value: number): string => precise(Number(value.toFixed(1)));

/** One decimal as on a test kit, two when a meter gave them. */
export const phText = (ph: number): string => ph.toFixed(2).replace(/0$/, "");

export const grams = (g: number): string =>
  g >= 1000 ? `${digits(g / 1000)} kg` : `${digits(g)} g`;
export const millilitres = (ml: number): string =>
  ml >= 1000 ? `${digits(ml / 1000)} L` : `${digits(ml)} ml`;
export const watts = (w: number): string => `${digits(Math.round(w))} W`;
export const percent = (share: number): string => {
  const value = share * 100;
  return `${value > 0 && value < 1 ? value.toFixed(1) : digits(Math.round(value))}%`;
};
/** Lengths of a few millimetres, which fmtLength would round away. */
export const thin = (mm: number, prefs: Preferences): string =>
  prefs.length === "in" ? `${digits(mm / 10 / CM_PER_IN)} in` : `${digits(mm)} mm`;
/** Flow and tank turnover are rounded the way filters are labelled. */
export const flow = (litresPerHour: number, prefs: Preferences): string => {
  const [value, unit] =
    prefs.volume === "gal" ? [litresPerHour / L_PER_US_GAL, "gph"] : [litresPerHour, "L/h"];
  const step = value >= 200 ? 10 : 5;
  return `${(Math.round(value / step) * step).toLocaleString("en-US")} ${unit}`;
};
export const flowRange = (range: readonly [number, number], prefs: Preferences): string =>
  `${flow(range[0], prefs).split(" ")[0]} to ${flow(range[1], prefs)}`;

/** Weights follow the length unit, as fmtWeight does. */
export const usesPounds = (prefs: Preferences): boolean => prefs.length === "in";
export const kgToShown = (kg: number, prefs: Preferences): number =>
  usesPounds(prefs) ? kg / KG_PER_LB : kg;
export const shownToKg = (value: number, prefs: Preferences): number =>
  usesPounds(prefs) ? value * KG_PER_LB : value;
