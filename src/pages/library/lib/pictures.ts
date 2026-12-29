import type { Plant, Species } from "../../../data";
import { engravedAspect, modelFor, pictureOf } from "../../../ui";
import { cutoutUrl, useAssetIndex, useAssetStatus } from "../../../ui/figures/assetIndex";

/** What the picture shows when it is not the animal itself. */
export const usePictureNote = (species: Species): string | null => pictureOf(species).note;

export const usePlantNote = (plant: Plant): string | null => pictureOf(plant).note;

export interface Cutout {
  /** Address of the photo, or null where there is an engraving. */
  url: string | null;
  /** Width over height. */
  aspect: number;
  /** Whether it is known which of the two it is. */
  ready: boolean;
}

/** The picture `SpeciesFigure` shows, for pages that move it. */
export function useCutout(species: Species): Cutout {
  const model = modelFor(species);
  const folder = model?.folder ?? "fish";
  const aspect = useAssetIndex(folder).get(model?.asset ?? "")?.aspect;
  const ready = useAssetStatus(folder) !== "loading";
  return model && aspect
    ? { url: cutoutUrl(model.folder, model.asset), aspect, ready }
    : { url: null, aspect: engravedAspect(species), ready };
}

/** Varieties that have a picture of their own, different from the one the species uses. */
export function usePicturedVarieties(species: Species): string[] {
  const pictures = { fish: useAssetIndex("fish"), critters: useAssetIndex("critters") };
  const seen = new Set([modelFor(species)?.asset]);
  return species.varieties.filter((variety) => {
    const model = modelFor(species, variety);
    if (!model?.exact || seen.has(model.asset) || !pictures[model.folder].get(model.asset)?.aspect)
      return false;
    seen.add(model.asset);
    return true;
  });
}
