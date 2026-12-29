import type { Material } from "../../../data";
import { useAssetIndex, useAssetStatus } from "../../../ui/figures/assetIndex";
import { pictureFor, pieceOf } from "./materialPictures";

export interface MaterialShow {
  /** A whole piece, or the surface of the stuff. */
  url: string;
  /** Width over height of a piece. Null for a surface. */
  aspect: number | null;
}

/** What there is to show of a material. Null when there is no picture, undefined until that is known. */
export function useMaterialShow(material: Material): MaterialShow | null | undefined {
  const hardscape = useAssetIndex("hardscape");
  const decor = useAssetIndex("decor");
  const materials = useAssetIndex("materials");
  const waits = [
    useAssetStatus("hardscape"),
    useAssetStatus("decor"),
    useAssetStatus("materials"),
  ].includes("loading");
  if (waits) return undefined;
  const piece = pieceOf(material, { hardscape, decor });
  if (piece) return piece;
  const id = pictureFor(material, materials);
  return id
    ? { url: `${import.meta.env.BASE_URL}assets/materials/${id}/albedo.webp`, aspect: null }
    : null;
}
