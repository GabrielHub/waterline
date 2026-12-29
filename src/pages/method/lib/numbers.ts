import { method } from "../../../copy/method";
import type { Preferences } from "../../../domain/types";
import { fmtVolume, toDisplay, unitLabel } from "../../../domain/units";

/** Three figures at most, so 1.098 and 2729.92 both read well. */
export const figure = (value: number): string =>
  Math.abs(value) >= 100
    ? Math.round(value).toLocaleString("en-US")
    : value.toLocaleString("en-US", { maximumSignificantDigits: 3 });

/** Null for fixed constants, whose two ends read the same. */
export function rangeOf(low: number, high: number): string | null {
  const [from, to] = [figure(low), figure(high)];
  return from === to ? null : method.research.parameterRange(from, to);
}

/** A concentration as a test kit would give it. */
export const reading = (value: number): string =>
  value.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Shares under one litre keep two decimals, so that ten times "each" still matches "together". */
export function share(litres: number, prefs: Preferences): string {
  const shown = toDisplay("volume", litres, prefs);
  return shown < 1 ? `${shown} ${unitLabel("volume", prefs)}` : fmtVolume(litres, prefs);
}

export const whole = (value: number): string => value.toLocaleString("en-US");
