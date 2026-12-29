import type { Kb } from "../../../data/kb";
import type { Plant } from "../../../data/schema";
import { FILTER_ASSET, plantAsset } from "../../../domain/layout";
import { titleName } from "../../../domain/names";
import type { TankDesign } from "../../../domain/types";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { FILTERS, plantOf } from "./planOffer";
import { sizeOf } from "./shelves";
import type { CatalogueItem, CatalogueSection } from "./shelves";

const filterOf = (asset: string) => FILTERS.find(([match]) => match.test(asset))?.[1];

/** What the plan asks for and nobody has put in the tank yet: its model, and for a plant which one it is. */
function missing(
  section: CatalogueSection,
  design: TankDesign,
  kb: Kb,
  index: ReadonlyMap<string, AssetEntry>,
): { asset: string; plant?: Plant }[] {
  const { items } = design.scene;
  const has = (kind: string, fits: (asset: string) => boolean) =>
    items.some((item) => item.kind === kind && fits(item.asset));
  if (section === "plants") {
    const placed = new Set(
      items.flatMap((item) =>
        item.kind === "plant" ? (plantOf(item, design, index.get(item.asset), kb)?.id ?? []) : [],
      ),
    );
    return design.plants.flatMap(({ plantId, count }) => {
      const plant = count > 0 && !placed.has(plantId) && kb.plantsById.get(plantId);
      return plant ? [{ asset: plantAsset(plant).asset, plant }] : [];
    });
  }
  if (section !== "equipment") return [];
  const { filterType, heater, airStone } = design.equipment;
  const filter = FILTER_ASSET[filterType];
  return [
    ...(filter && !has("equipment", (placed) => filterOf(placed) === filterOf(filter))
      ? [filter]
      : []),
    ...(heater && !has("equipment", (placed) => placed.includes("heater")) ? ["heater-rod"] : []),
    // A sponge filter bubbles by itself, so the ready-made layouts leave the stone out as well.
    ...(airStone &&
    filterType !== "sponge" &&
    !has("equipment", (placed) => placed.startsWith("air-"))
      ? ["air-stone"]
      : []),
  ].map((asset) => ({ asset }));
}

/** The first group of a shelf: what is in the plan but not in the 3D tank. */
export function unplaced(
  section: CatalogueSection,
  design: TankDesign,
  kb: Kb,
  index: ReadonlyMap<string, AssetEntry>,
): CatalogueItem[] {
  return missing(section, design, kb, index).flatMap(({ asset, plant }) => {
    const entry = index.get(asset);
    if (!entry) return [];
    const name = plant ? titleName(plant.name) : (entry.name ?? asset.replaceAll("-", " "));
    return [{ asset, plantId: plant?.id, name, entry, size: sizeOf(entry) }];
  });
}
