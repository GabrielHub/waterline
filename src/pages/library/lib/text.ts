import type { Species } from "../../../data";
import { countName, lowerName, pluralName, titleName } from "../../../domain/names";
import { fmtMoneyRange } from "../../../domain/units";

/** The full name for headings and lists. A sentence uses the shorter `lowerName`. */
export const displayName = titleName;

export const countOf = (species: Pick<Species, "name">, count: number): string =>
  countName(species, count);

/** For the middle of a sentence about a number of animals: "one betta" reads better than "1 betta". */
export const someOf = (species: Pick<Species, "name">, count: number): string =>
  count === 1 ? `one ${lowerName(species.name)}` : `${count} ${pluralName(species.name)}`;

/** "Koi angelfish" under Freshwater angelfish is just "Koi". Repeating the animal in every name hides the difference. */
export function varietyName(variety: string, animal: string): string {
  const words = animal.toLowerCase().split(" ");
  for (let i = 0; i < words.length; i++) {
    const ending = ` ${words.slice(i).join(" ")}`;
    if (variety.toLowerCase().endsWith(ending)) return variety.slice(0, -ending.length);
  }
  return variety;
}

/** "$3 to $5", or one figure when both ends read the same. */
export const moneyRange = (range: readonly [number, number]): string => fmtMoneyRange(...range);

/**
 * Width of a picture in a list, as a share of its cell. Grows with the logarithm of the animal's length, so a shrimp
 * reads as small and an oscar as large while both stay recognisable.
 */
export function pictureShare(sizeCm: number): number {
  const steps = Math.log(Math.max(1.5, sizeCm) / 1.5) / Math.log(60 / 1.5);
  return 0.42 + 0.58 * Math.min(1, steps);
}

/** The same for plants, as a share of the height of the cell. */
export function plantShare(heightCm: number): number {
  const steps = Math.log(Math.max(2, heightCm) / 2) / Math.log(100 / 2);
  return 0.3 + 0.7 * Math.min(1, steps);
}
