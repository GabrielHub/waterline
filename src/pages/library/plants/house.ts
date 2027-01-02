import type { Article, Kb, Plant } from "../../../data";
import { growsUnderWater } from "../../../domain/planting";

/** A plant that shops sell for tanks and that does not live under water. */
export type HousePlant = Plant & { underwater: NonNullable<Plant["underwater"]> };
export const isHousePlant = (plant: Plant): plant is HousePlant => !growsUnderWater(plant);

export const HOUSE_PLANT_GUIDE = "shop-plants-that-are-not-water-plants";
/** How to grow plants in a tank would be the wrong advice here. */
export const housePlantGuide = (kb: Kb): Article[] => {
  const guide = kb.articlesById.get(HOUSE_PLANT_GUIDE);
  return guide ? [guide] : [];
};
