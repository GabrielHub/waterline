import type { Equipment, Kb } from "../../../data";
import { DEFAULT_PRICE_PER_KWH, heaterYearWatts } from "../../../domain/budget";
import type { TankDesign } from "../../../domain/types";

const HOURS_PER_MONTH = 24 * 30.4;
/** What a kWh costs at home, or a typical US price until the person has entered theirs. */
export const pricePerKwh = (design: TankDesign): number =>
  design.costs?.pricePerKwh ?? DEFAULT_PRICE_PER_KWH;

export interface RunningCost {
  /** USD a month, low and high. */
  usd: readonly [number, number];
  /** What the figure assumes about its use. */
  basis: "always" | "light" | "heater";
}

/** Electricity for one device in this tank. Null when it needs none. */
export function runningCost(
  item: Equipment,
  design: TankDesign,
  kb: Kb | null = null,
): RunningCost | null {
  if (!item.watts || item.watts[1] === 0) return null;
  const perMonth = (watts: number, share = 1): number =>
    (watts / 1000) * HOURS_PER_MONTH * share * pricePerKwh(design);
  if (item.category === "heater") {
    // A heater only replaces what the tank loses, and can never use more than its rating.
    const usd = perMonth(Math.min(heaterYearWatts(design, kb), item.watts[1]));
    return { usd: [usd, usd], basis: "heater" };
  }
  if (item.category === "light") {
    const share = design.equipment.lightHours / 24;
    return {
      usd: [perMonth(item.watts[0], share), perMonth(item.watts[1], share)],
      basis: "light",
    };
  }
  return { usd: [perMonth(item.watts[0]), perMonth(item.watts[1])], basis: "always" };
}
