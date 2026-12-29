import { stockCopy } from "../../../copy/stock";
import type { Species } from "../../../data/schema";
import { titleName } from "../../../domain/names";
import type { Preferences, StockingMethod } from "../../../domain/types";
import { CM_PER_IN, fmtLength, fmtVolume, L_PER_US_GAL } from "../../../domain/units";

/** "Grows to 4 cm, groups of 8 or more" */
export const sizeAndGroup = (species: Species, prefs: Preferences): string =>
  `${stockCopy.species.size(fmtLength(species.sizeCm, prefs))}, ${stockCopy.species.group(species.minGroup)}`;

export const percentText = (n: number): string =>
  stockCopy.level.percent(Math.round(n).toLocaleString("en-US"));

/**
 * A stocking amount in what its method counts. The estimate works in litres throughout, but the two rules of thumb
 * are about the length of the fish, so this undoes the step from length to litres.
 */
export function amountText(litres: number, method: StockingMethod, prefs: Preferences): string {
  switch (method) {
    case "bioload":
      return fmtVolume(litres, prefs);
    case "inch-per-gallon":
      return fmtLength((litres / L_PER_US_GAL) * CM_PER_IN, prefs);
    case "cm-per-litre":
      return fmtLength(litres, prefs);
  }
}

/** The full name for titles and lists. A sentence uses the shorter `lowerName`. */
export const displayName = titleName;
