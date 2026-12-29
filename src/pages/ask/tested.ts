import type { TankDesign, WaterValue } from "../../domain/types";
import { measuredWater, WATER_VALUES } from "../../domain/water";

export interface Tested {
  /** "unclear" when the design calls its water measured but nothing says which values were. */
  state: "tested" | "partly" | "unclear" | "estimated";
  tested: WaterValue[];
  /** Values that nobody has measured. */
  rest: WaterValue[];
}

/** Which of the values on show were measured. One reading must not vouch for the others. */
export function testedWater(
  design: TankDesign,
  shown: readonly WaterValue[] = WATER_VALUES,
): Tested {
  const { known, unclear } = measuredWater(design);
  const tested = shown.filter((key) => known.includes(key));
  const rest = shown.filter((key) => !known.includes(key));
  if (tested.length) return { state: rest.length ? "partly" : "tested", tested, rest };
  return { state: unclear ? "unclear" : "estimated", tested, rest };
}
