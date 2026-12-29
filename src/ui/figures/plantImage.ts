import type { Plant } from "../../data/schema";
import { useAssetIndex, type AssetEntry } from "./assetIndex";
import { engravedCm } from "./engraved";
import { plantPhoto, type PlantPhoto } from "./plantPhoto";

export interface PlantImage extends PlantPhoto {
  url: string;
  /** Width over height. */
  aspect: number;
}

function plantImage(plant: Plant, pictures: ReadonlyMap<string, AssetEntry>): PlantImage | null {
  const photo = plantPhoto(plant);
  const entry = photo && pictures.get(photo.asset);
  if (!photo || !entry?.thumb || !entry.aspect) return null;
  const url = `${import.meta.env.BASE_URL}assets/plants/${entry.thumb}`;
  return { ...photo, url, aspect: entry.aspect };
}

/** The photo of a plant or of a close relative, once it is known to exist. Null means an engraving. */
export const usePlantImage = (plant: Plant): PlantImage | null =>
  plantImage(plant, useAssetIndex("plants"));

/** Duckweeds are measured by the leaf, and their photo shows a patch with this many side by side. */
const LEAVES = 16;

export interface PlantExtent {
  widthCm: number;
  heightCm: number;
}

/** Gives the space the figure of a plant takes up when it stands beside something at the same scale. */
export function usePlantExtent(): (plant: Plant) => PlantExtent {
  const pictures = useAssetIndex("plants");
  return (plant) => {
    const [widthCm, heightCm] = engravedCm(plant);
    const photo = plantImage(plant, pictures);
    if (!photo) return { widthCm, heightCm };
    // Floating plants are measured across the patch, all others from the ground up.
    if (plant.form === "floating") {
      const across = photo.asset === "duckweed" ? plant.widthCm[1] * LEAVES : widthCm;
      return { widthCm: across, heightCm: across / photo.aspect };
    }
    const tall = plant.heightCm[1];
    return { widthCm: tall * photo.aspect, heightCm: tall };
  };
}
