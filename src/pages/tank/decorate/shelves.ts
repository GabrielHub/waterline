import { tank as copy } from "../../../copy/tank";
import type { Kb } from "../../../data/kb";
import { sentence, titleName } from "../../../domain/names";
import type { PlacedItem, TankDesign } from "../../../domain/types";
import type { AssetEntry, AssetFolder } from "../../../ui/figures/assetIndex";
import { plantFor, plantOf } from "./planOffer";

export type CatalogueSection = "plants" | "rocks" | "wood" | "ornaments" | "equipment";

interface Shelf {
  kind: PlacedItem["kind"];
  folder: Extract<AssetFolder, "plants" | "hardscape" | "decor" | "equipment">;
  accepts: (entry: AssetEntry) => boolean;
}

const all = () => true;
const isTimber = ({ category }: AssetEntry): boolean =>
  category === "wood" || category === "botanical";
/** The lamp and the lid are chosen in their own sections. Nets, scrapers and feeding rings do not stand in a tank. */
const IN_WATER: ReadonlySet<string | undefined> = new Set([
  "filter",
  "heater",
  "air",
  "co2",
  "test",
]);

export const SHELVES: Record<CatalogueSection, Shelf> = {
  plants: { kind: "plant", folder: "plants", accepts: all },
  rocks: { kind: "hardscape", folder: "hardscape", accepts: (e) => !isTimber(e) },
  wood: { kind: "hardscape", folder: "hardscape", accepts: isTimber },
  ornaments: { kind: "decor", folder: "decor", accepts: all },
  equipment: { kind: "equipment", folder: "equipment", accepts: (e) => IN_WATER.has(e.category) },
};

export const FOLDER_OF: Record<PlacedItem["kind"], Shelf["folder"]> = {
  plant: "plants",
  hardscape: "hardscape",
  decor: "decor",
  equipment: "equipment",
};

type GroupKey = keyof typeof copy.decorate.catalogue.groups;

export interface CatalogueItem {
  asset: string;
  /** The plant it stands for. */
  plantId?: string;
  name: string;
  entry: AssetEntry;
  /** Centimetres. Carpets and flat stones are known by their width, the rest by their height. */
  size: { cm: number; side: "tall" | "wide" };
}

export interface CatalogueGroup {
  key: GroupKey;
  label: string;
  items: CatalogueItem[];
}

/** From what somebody needs to what only looks good. What is in no list comes after those that are. */
const ORDER: readonly GroupKey[] = [
  "front",
  "middle",
  "back",
  "attached",
  "floating",
  "shelter",
  "plants",
  "nautical",
  "ruins",
  "garden",
  "vessels",
  "treasure",
  "figures",
];
/** Nobody sells these for a tank, and old tanks still have them. */
const LAST: readonly GroupKey[] = ["other", "display"];
const isGroup = (key: string): key is GroupKey => key in copy.decorate.catalogue.groups;

function groupOf(section: CatalogueSection, entry: AssetEntry): GroupKey {
  if (section !== "plants") {
    const key = entry.category ?? "";
    return isGroup(key) ? key : "other";
  }
  const height = entry.height ?? 0.1;
  if (entry.kind === "floating") return "floating";
  if (entry.kind === "epiphyte" || entry.kind === "moss") return "attached";
  if (entry.kind === "carpet" || height < 0.07) return "front";
  return entry.kind === "stem" || height >= 0.2 ? "back" : "middle";
}

export function sizeOf(entry: AssetEntry, scale = 1): CatalogueItem["size"] {
  const tall = entry.height ?? entry.size?.[1] ?? 0.1;
  const wide = entry.spread ?? entry.size?.[0] ?? tall;
  return wide > tall * 1.6
    ? { cm: wide * 100 * scale, side: "wide" }
    : { cm: tall * 100 * scale, side: "tall" };
}

/** Name of a model: its own, the plant it stands for, or its id as words. */
export function nameOf(
  kind: PlacedItem["kind"],
  asset: string,
  entry: AssetEntry | undefined,
  kb: Kb | null,
): string {
  if (entry?.name) return kind === "plant" ? titleName(entry.name) : entry.name;
  const plant = kind === "plant" && kb ? plantFor(asset, entry, kb) : null;
  return plant ? titleName(plant.name) : sentence(asset.replaceAll("-", " "));
}

/** What a thing in the tank is called, and whether its model belongs to another plant that looks like it. */
export function namedItem(
  { kind, asset, plantId }: Pick<PlacedItem, "kind" | "asset" | "plantId">,
  design: TankDesign,
  entry: AssetEntry | undefined,
  kb: Kb | null,
): { name: string; similar: boolean } {
  const model = nameOf(kind, asset, entry, kb);
  const plant = kind === "plant" && kb ? plantOf({ asset, plantId }, design, entry, kb) : null;
  if (!plant || !kb) return { name: model, similar: false };
  const own = plantFor(asset, entry, kb);
  return plant.id === own?.id
    ? { name: model, similar: false }
    : { name: titleName(plant.name), similar: true };
}

/** The models of one shelf in the order someone would plant or build with them. */
export function shelve(
  section: CatalogueSection,
  index: ReadonlyMap<string, AssetEntry>,
  kb: Kb | null,
): CatalogueGroup[] {
  const { kind, accepts } = SHELVES[section];
  const groups = new Map<GroupKey, CatalogueItem[]>();
  for (const entry of index.values()) {
    if (!accepts(entry)) continue;
    const key = groupOf(section, entry);
    const item = {
      asset: entry.id,
      plantId: (section === "plants" && kb && plantFor(entry.id, entry, kb)?.id) || undefined,
      name: nameOf(kind, entry.id, entry, kb),
      entry,
      size: sizeOf(entry),
    };
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const order = (key: GroupKey): number =>
    LAST.includes(key) ? 100 + LAST.indexOf(key) : ORDER.includes(key) ? ORDER.indexOf(key) : 50;
  return [...groups]
    .sort(([a], [b]) => order(a) - order(b))
    .map(([key, items]) => ({
      key,
      label: copy.decorate.catalogue.groups[key],
      items: items.sort((a, b) => a.name.localeCompare(b.name, "en")),
    }));
}
