import { useCallback } from "react";
import type { Kb, Product } from "../../../data";
import { devicePicture, useAssetIndex } from "../../../ui";
import type { CutPicture } from "../../../ui";
import { usePieces } from "./useShapes";

export interface ProductLook extends CutPicture {
  /** What the picture stands for: a type of device, a piece that looks like it, or the material it is made of. */
  shows: "type" | "piece" | "material";
}

/**
 * A picture that honestly stands for a product: the piece that looks most like it, its type of device, or the material
 * in the bag. There are no photos of the products themselves, so bottles and boxes have none.
 */
export function useProductLook(kb: Kb): (product: Product) => ProductLook | null {
  const decor = useAssetIndex("decor");
  const hardscape = useAssetIndex("hardscape");
  const pieceOf = usePieces();
  return useCallback(
    ({ kind, asset = "", equipmentId, materialId = "" }: Product) => {
      const folder = decor.has(asset) ? "decor" : "hardscape";
      const entry = { decor, hardscape }[folder].get(asset);
      if (entry?.thumb && entry.aspect)
        return {
          url: `${import.meta.env.BASE_URL}assets/${folder}/${entry.thumb}`,
          aspect: entry.aspect,
          shows: "piece",
        };
      // A bottle or a tub says nothing about what is in it, and a heap of resin nothing about a castle.
      const device = equipmentId && devicePicture(equipmentId);
      if (device) return { ...device, shows: "type" };
      const material = kind === "substrate" && kb.materialsById.get(materialId);
      const piece = material && pieceOf(material);
      return piece ? { url: piece.url, aspect: piece.aspect, shows: "material" } : null;
    },
    [kb, decor, hardscape, pieceOf],
  );
}
