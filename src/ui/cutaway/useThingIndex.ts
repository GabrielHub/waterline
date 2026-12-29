import { useMemo } from "react";
import { useAssetIndex } from "../figures/assetIndex";
import type { ThingIndex } from "./things";

/** Everything that can stand in a tank. Empty until loaded. */
export function useThingIndex(): ThingIndex {
  const plants = useAssetIndex("plants");
  const hardscape = useAssetIndex("hardscape");
  const decor = useAssetIndex("decor");
  const equipment = useAssetIndex("equipment");
  return useMemo(
    () => ({ plants, hardscape, decor, equipment }),
    [plants, hardscape, decor, equipment],
  );
}
