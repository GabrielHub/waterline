import type { Preferences } from "./types";

export const L_PER_US_GAL = 3.785411784;
export const L_PER_UK_GAL = 4.54609;
export const CM_PER_IN = 2.54;
export const KG_PER_LB = 0.45359237;

/** The kinds of number the interface shows. */
export type Quantity = "volume" | "length" | "temp" | "ph" | "gh" | "kh" | "money";

export const METRIC: Preferences = { volume: "L", length: "cm", temp: "C", currency: "USD" };

const round = (value: number, digits: number): number => {
  const f = 10 ** digits;
  const r = Math.round((value + Number.EPSILON) * f) / f;
  return Object.is(r, -0) ? 0 : r;
};

/** Kept, because making one takes a hundred times as long as using it, and lists format thousands of numbers. */
const FORMATS = [0, 1].map(
  (maximumFractionDigits) => new Intl.NumberFormat("en-US", { maximumFractionDigits }),
);
const grouped = (value: number, digits: 0 | 1): string =>
  FORMATS[digits].format(round(value, digits));

/**
 * Metric value to the unit the user reads, rounded to what an input field should show.
 * Rounding keeps a 90 cm tank from appearing as 35.43307086614173 in.
 */
export function toDisplay(kind: Quantity, value: number, prefs: Preferences): number {
  switch (kind) {
    case "volume":
      return round(prefs.volume === "gal" ? value / L_PER_US_GAL : value, 2);
    case "length":
      return round(prefs.length === "in" ? value / CM_PER_IN : value, 2);
    case "temp":
      return round(prefs.temp === "F" ? value * 1.8 + 32 : value, 1);
    case "money":
      // Prices of small units, such as $0.186 per kWh, go below a cent.
      return round(value, 4);
    default:
      return round(value, 2);
  }
}

/** The inverse of toDisplay, at full precision. */
export function fromDisplay(kind: Quantity, value: number, prefs: Preferences): number {
  switch (kind) {
    case "volume":
      return prefs.volume === "gal" ? value * L_PER_US_GAL : value;
    case "length":
      return prefs.length === "in" ? value * CM_PER_IN : value;
    case "temp":
      return prefs.temp === "F" ? (value - 32) / 1.8 : value;
    default:
      return value;
  }
}

export function unitLabel(kind: Quantity, prefs: Preferences): string {
  switch (kind) {
    case "volume":
      return prefs.volume;
    case "length":
      return prefs.length;
    case "temp":
      return prefs.temp === "F" ? "°F" : "°C";
    case "gh":
      return "dGH";
    case "kh":
      return "dKH";
    case "ph":
      return "pH";
    case "money":
      return "USD";
  }
}

/** The figure alone, rounded the way the app shows it everywhere. */
export function numberFor(kind: Quantity, value: number, prefs: Preferences): string {
  switch (kind) {
    case "volume": {
      const v = prefs.volume === "gal" ? value / L_PER_US_GAL : value;
      return grouped(v, Math.abs(v) < 10 ? 1 : 0);
    }
    case "length": {
      const v = prefs.length === "in" ? value / CM_PER_IN : value;
      return grouped(v, Math.abs(v) < 10 ? 1 : 0);
    }
    case "temp":
      return prefs.temp === "F" ? grouped(value * 1.8 + 32, 0) : grouped(value, 1);
    case "ph":
      return round(value, 1).toFixed(1);
    case "gh":
    case "kh":
      return grouped(value, Math.abs(value) < 10 ? 1 : 0);
    case "money":
      return fmtMoney(value);
  }
}

const withUnit = (kind: Quantity, text: string, prefs: Preferences): string => {
  if (kind === "money") return text;
  return kind === "ph" ? `pH ${text}` : `${text} ${unitLabel(kind, prefs)}`;
};

/** Any single quantity with its unit, for example "25 °C" or "pH 6.8". */
export const fmt = (kind: Quantity, value: number, prefs: Preferences): string =>
  withUnit(kind, numberFor(kind, value, prefs), prefs);

export const fmtVolume = (litres: number, prefs: Preferences): string =>
  fmt("volume", litres, prefs);
/**
 * Water that is dosed, changed or topped up, always to a tenth of a gallon or a whole litre. The size of a tank goes
 * through `fmtVolume`, because the number on its label is a round one anyway.
 */
export const fmtWater = (litres: number, prefs: Preferences): string => {
  const inGallons = prefs.volume === "gal";
  const v = inGallons ? litres / L_PER_US_GAL : litres;
  return withUnit("volume", grouped(v, Math.abs(v) < (inGallons ? 100 : 10) ? 1 : 0), prefs);
};
export const fmtLength = (cm: number, prefs: Preferences): string => fmt("length", cm, prefs);
export const fmtTemp = (celsius: number, prefs: Preferences): string => fmt("temp", celsius, prefs);

/**
 * A temperature difference, such as "2 °C" for "no more than 2 °C a day". In Fahrenheit it has no 32 degree offset.
 * `atMost` rounds a limit down, so that the reader's figure never allows more than the metric one.
 */
export function fmtTempStep(
  celsius: number,
  prefs: Preferences,
  { atMost = false }: { atMost?: boolean } = {},
): string {
  const step = prefs.temp === "F" ? celsius * 1.8 : celsius;
  const digits = prefs.temp === "F" && Math.abs(step) >= 1 ? 0 : 1;
  const f = 10 ** digits;
  return withUnit("temp", grouped(atMost ? Math.floor(step * f + 1e-9) / f : step, digits), prefs);
}

/** "22 to 26 °C". Collapses to a single figure when both ends read the same. */
export function fmtRange(
  kind: Quantity,
  [low, high]: readonly [number, number],
  prefs: Preferences,
): string {
  if (kind === "money") return fmtMoneyRange(low, high);
  const a = numberFor(kind, low, prefs);
  const b = numberFor(kind, high, prefs);
  return withUnit(kind, a === b ? a : `${a} to ${b}`, prefs);
}

const withDigits = (digits: number): Intl.NumberFormat =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const DOLLARS = withDigits(0);
const CENTS = withDigits(2);

/** Prices are estimates, so they come in whole dollars, and in cents only below one. */
export function fmtMoney(usd: number): string {
  const cents = Math.abs(usd) < 0.995 && Math.abs(usd) >= 0.005;
  const text = (cents ? CENTS : DOLLARS).format(Math.abs(usd));
  return usd < 0 && text !== "0" ? `-$${text}` : `$${text}`;
}

/** "$3 to $5". Both ends are whole dollars, unless both are under one: "$0.40 to $0.90". */
export function fmtMoneyRange(low: number, high: number): string {
  const from = high < 1 ? low : Math.round(low);
  const [a, b] = [fmtMoney(from), fmtMoney(high)];
  if (a === b) return a;
  return from === 0 ? `up to ${b}` : `${a} to ${b}`;
}

/** Weight follows the length preference, so people who measure in inches read pounds. */
export const fmtWeight = (kg: number, prefs: Preferences): string =>
  prefs.length === "in"
    ? `${grouped(kg / KG_PER_LB, kg < 4 ? 1 : 0)} lb`
    : `${grouped(kg, kg < 10 ? 1 : 0)} kg`;
