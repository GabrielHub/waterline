import { useMemo } from "react";
import type { Kb } from "../../../data";
import { useDesign } from "../../../domain/store";
import type { TankDesign } from "../../../domain/types";
import { withKnownBed } from "../logic/bed";

/** The open tank, ready for the rules. */
export function usePlannedTank(kb: Kb): TankDesign {
  const design = useDesign();
  return useMemo(() => withKnownBed(design, kb), [design, kb]);
}
