import { useApp } from "../../domain/store";
import { assetIndex } from "../figures/assetIndex";
import { loadImage } from "../figures/loadImage";
import { FOLDER, thingsOf } from "./things";
import type { ThingIndex } from "./things";

/**
 * Fetches the pictures of what stands in the open tank, once the lists of them are here. A page that draws the tank
 * then opens with all of it, and not with an empty one.
 */
export async function fetchThingsAhead(): Promise<void> {
  const { designs, activeId } = useApp.getState();
  const index = Object.fromEntries(
    Object.values(FOLDER).map((folder) => [folder, assetIndex(folder)]),
  ) as ThingIndex;
  await Promise.allSettled(thingsOf(designs[activeId], index).map(({ url }) => loadImage(url)));
}
