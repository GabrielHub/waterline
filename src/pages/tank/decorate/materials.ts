import { useMemo } from "react";
import { useAssetIndex } from "../../../ui/figures/assetIndex";
import type { AssetEntry } from "../../../ui/figures/assetIndex";

/** Materials that make sense for furniture, in the order they are offered. Rugs and brick walls are not among them. */
export const FURNITURE = [
  "walnut",
  "oak",
  "mahogany-antique",
  "reclaimed-pine",
  "bamboo-culm",
  "carrara-marble",
  "nero-marquina-marble",
  "verde-marble",
  "travertine",
  "terrazzo",
  "slate",
  "concrete",
  "aged-brass",
  "verdigris-bronze",
  "blackened-steel",
  "rusted-iron",
] as const;

export const FITTINGS = [
  "aged-brass",
  "verdigris-bronze",
  "blackened-steel",
  "rusted-iron",
  "carrara-marble",
  "nero-marquina-marble",
  "walnut",
  "oak",
] as const;

/** Panels that look right behind water. */
export const BACKDROPS = [
  "slate",
  "dragon-stone",
  "lava-rock",
  "mossy-stone",
  "sandstone",
  "holey-limestone",
  "nero-marquina-marble",
  "verde-marble",
  "old-brick",
  "concrete",
  "driftwood",
  "bamboo-culm",
] as const;

export const SUBSTRATES = [
  "aqua-soil",
  "natural-sand",
  "black-sand",
  "river-gravel",
  "white-aragonite",
] as const;

/** Those of `ids` that this version ships, in the given order. */
export function useMaterials(ids: readonly string[]): AssetEntry[] {
  const index = useAssetIndex("materials");
  return useMemo(() => ids.flatMap((id) => index.get(id) ?? []), [index, ids]);
}

/** The texture that goes on the furniture, small. */
export const materialPicture = (id: string): string =>
  `${import.meta.env.BASE_URL}assets/materials/${id}/thumb.webp`;
