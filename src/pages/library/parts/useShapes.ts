import { useCallback } from "react";
import type { Material, Plant, Species } from "../../../data";
import { engravedAspect, modelFor } from "../../../ui";
import { cutoutUrl, useAssetIndex, useAssetStatus } from "../../../ui/figures/assetIndex";
import { plantPhoto } from "../../../ui/figures/plantPhoto";
import { pieceOf } from "../lib/materialPictures";
import type { Piece } from "../lib/materialPictures";
import type { Box } from "./packRows";

export interface Shape {
  /** Address of the photo, or null where there is only a drawing. */
  url: string | null;
  /** Width over height. */
  aspect: number;
}

/** What the picture of an animal looks like before it is there, for whoever sets many of them. */
export function useShapes(): { shapeOf: (species: Species) => Shape; ready: boolean } {
  const fish = useAssetIndex("fish");
  const critters = useAssetIndex("critters");
  const known = [useAssetStatus("fish"), useAssetStatus("critters")];
  const shapeOf = useCallback(
    (species: Species): Shape => {
      const model = modelFor(species);
      const aspect = model && { fish, critters }[model.folder].get(model.asset)?.aspect;
      return aspect
        ? { url: cutoutUrl(model.folder, model.asset), aspect }
        : { url: null, aspect: engravedAspect(species) };
    },
    [fish, critters],
  );
  return { shapeOf, ready: !known.includes("loading") };
}

/** Width over height of the picture of a plant, and whether it is known yet which plants have a photo. */
export function usePlantAspect(): { aspectOf: (plant: Plant) => number; ready: boolean } {
  const pictures = useAssetIndex("plants");
  const ready = useAssetStatus("plants") !== "loading";
  const aspectOf = useCallback(
    (plant: Plant) => {
      const entry = pictures.get(plantPhoto(plant)?.asset ?? "");
      if (entry?.thumb && entry.aspect) return entry.aspect;
      return engravedAspect(plant);
    },
    [pictures],
  );
  return { aspectOf, ready };
}

/** The stone, branch or heap that shows a material. Null where there is no picture of it. */
export function usePieces(): (material: Material) => Piece | null {
  const hardscape = useAssetIndex("hardscape");
  const decor = useAssetIndex("decor");
  return useCallback(
    (material: Material) => pieceOf(material, { hardscape, decor }),
    [hardscape, decor],
  );
}

/** The largest size of a shape within a width and a height. */
export function fitted(aspect: number, width: number, height: number): Box {
  const wide = Math.min(width, height * aspect);
  return { width: wide, height: wide / aspect };
}
