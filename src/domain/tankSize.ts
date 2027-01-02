import { names } from "../copy/names";
import { tankOf } from "../copy/stocking";
import { grossLitres, waterLitres } from "./geometry";
import type { Preferences, TankDesign, TankSpec } from "./types";
import { CM_PER_IN, fmtVolume, fmtWater } from "./units";

/*
 * A tank has two sizes. Its name is what the shop calls it, or else its outer volume. What it holds is less, because
 * substrate, stones and the gap at the top take room, and that is what counts for everything that is dosed or changed.
 */

export interface ShopTank {
  /** Length, depth and height, inches. */
  inches: readonly [number, number, number];
  gallons: string;
  kind: "plain" | "long" | "high" | "breeder";
}
const { sizes } = names;
/**
 * North American tanks are sold by a round number of gallons that is not quite their volume. Small to large. The sides
 * are the nominal ones. Frames add up to half an inch, as in the chart of a large maker, "Critical dimensions for all
 * aquariums": https://www.aqueon.com/-/media/project/oneweb/aqueon/files/us/set-up-guides/criticaldimensions2023.pdf
 */
export const SHOP_TANKS: readonly ShopTank[] = [
  { inches: [16, 8, 10], gallons: "5.5", kind: "plain" },
  { inches: [20, 10, 12], gallons: "10", kind: "plain" },
  { inches: [24, 12, 12], gallons: "15", kind: "plain" },
  { inches: [30, 12, 12], gallons: "20", kind: "long" },
  { inches: [24, 12, 16], gallons: "20", kind: "high" },
  { inches: [30, 12, 18], gallons: "29", kind: "plain" },
  { inches: [36, 18, 16], gallons: "40", kind: "breeder" },
  { inches: [48, 13, 21], gallons: "55", kind: "plain" },
  { inches: [36, 18, 24], gallons: "65", kind: "plain" },
  { inches: [48, 18, 21], gallons: "75", kind: "plain" },
  { inches: [48, 18, 24], gallons: "90", kind: "plain" },
  { inches: [72, 18, 21], gallons: "125", kind: "plain" },
];
export const shopName = ({ gallons, kind }: ShopTank): string => sizes[kind](gallons);

/** Glass tanks differ by a few millimetres from maker to maker. */
const SAME_CM = 1;

function shopTank({ lengthCm, widthCm, heightCm }: TankSpec, prefs: Preferences) {
  if (prefs.volume !== "gal") return undefined;
  const own = [lengthCm, widthCm, heightCm];
  return SHOP_TANKS.find(({ inches }) =>
    inches.every((side, i) => Math.abs(side * CM_PER_IN - own[i]) <= SAME_CM),
  );
}

/** What to call the size of a tank everywhere: "20-gallon long", or "48 gal" for one that no shop has a name for. */
export function tankSizeName(tank: TankSpec, prefs: Preferences): string {
  const shop = shopTank(tank, prefs);
  return shop ? shopName(shop) : fmtVolume(grossLitres(tank), prefs);
}

/** The same with its article, for a sentence: "a 20-gallon long tank", "an 80 L tank". */
export function tankInSentence(tank: TankSpec, prefs: Preferences): string {
  const shop = shopTank(tank, prefs);
  return shop ? sizes.inTank(shop.gallons, shop.kind) : tankOf(fmtVolume(grossLitres(tank), prefs));
}

/** "15.4 gal of water": what the tank holds. */
export const waterHeld = (design: TankDesign, prefs: Preferences): string =>
  names.water(fmtWater(waterLitres(design), prefs));

/** Part of that water, for a change or a refill: "7.7 gal". */
export const waterShare = (design: TankDesign, percent: number, prefs: Preferences): string =>
  fmtWater((waterLitres(design) * percent) / 100, prefs);
