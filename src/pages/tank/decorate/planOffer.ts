import { tank as copy } from "../../../copy/tank";
import type { Kb } from "../../../data/kb";
import type { Material, Plant } from "../../../data/schema";
import { plannedWaterChange } from "../../../domain/chemistry";
import { waterLitres } from "../../../domain/geometry";
import { plantAsset } from "../../../domain/layout";
import { listNames, sentence, titleName } from "../../../domain/names";
import { DIRT_ID } from "../../../domain/substrate";
import type { EquipmentSpec, PlacedItem, TankDesign } from "../../../domain/types";
import { fmt, METRIC } from "../../../domain/units";
import { isMeasured, WATER_VALUES } from "../../../domain/water";
import type { AssetEntry } from "../../../ui/figures/assetIndex";

/** Something in the 3D tank that the plan does not know about yet. */
export interface PlanOffer {
  /** One offer per thing: placing a second stone of the same kind replaces the first offer. */
  id: string;
  text: string;
  detail: string | null;
  /** Null when there is nothing the app should change on its own. */
  apply: ((design: TankDesign) => Partial<TankDesign>) | null;
  /** What either answer does, where the question alone does not tell. */
  effect?: string;
}

/** A placed model with its record in the asset index. */
export interface Piece extends Pick<PlacedItem, "kind" | "asset" | "plantId"> {
  entry: AssetEntry | undefined;
}

const words = copy.decorate.offer;

/** Carbonate hardness one limestone adds per day, as in the forecast (src/domain/chemistry.ts). */
const KH_PER_STONE_PER_DAY = 0.01;
/** Limestone stops dissolving near this hardness. */
const KH_CEILING = 14;
/** Tint from one piece of wood in a 160 L tank, on the 0 to 1 scale of `scene.tannins`. */
const TINT_PER_PIECE: Record<Material["tannins"], number> = { none: 0, light: 0.04, heavy: 0.1 };
const TINT_LITRES = 160;
/** Tint of a full blackwater tank, which is what the pH parameters describe. */
const BLACKWATER_TINT = 0.6;

const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));
const round = (v: number, digits: number): number => Number(v.toFixed(digits));

/** Knowledge base record behind a stone, wood or ornament model. */
function materialOf(asset: string, entry: AssetEntry | undefined, kb: Kb): Material | null {
  const name = asset.replace(/-[a-z]$/, "").replaceAll("-", " ");
  return (
    kb.findMaterial(name)?.item ??
    (entry?.materialNote
      ? (kb.findMaterial(entry.materialNote.split(/[.,]/)[0])?.item ?? null)
      : null)
  );
}

type WaterValues = Pick<TankDesign["water"], "ph" | "gh" | "kh"> & { tannins: number };

/** Where hardness and pH settle once limestone and the usual water changes balance out. */
function withLimestone(design: TankDesign, kb: Kb, pieces: number): WaterValues {
  const { ph, gh, kh } = design.water;
  const change = plannedWaterChange(design, kb);
  const perDay = KH_PER_STONE_PER_DAY * pieces * Math.max(0, 1 - kh / KH_CEILING);
  const rise = (perDay * change.everyDays) / clamp(change.percent / 100, 0.05, 1);
  const risen = Math.max(kh, 0.1) + rise;
  return {
    gh: round(gh + rise, 1),
    kh: round(kh + rise, 1),
    // At the same carbon dioxide level, pH follows the logarithm of carbonate hardness.
    ph: round(ph + Math.log10(risen / Math.max(kh, 0.1)), 2),
    tannins: design.scene.tannins,
  };
}

/** Tannins tint the water and, with little carbonate hardness to hold it, let pH slip. */
function withWood(design: TankDesign, kb: Kb, pieces: readonly Piece[]): WaterValues {
  const { ph, gh, kh } = design.water;
  const dilution = clamp(TINT_LITRES / Math.max(1, waterLitres(design)), 0.3, 3);
  const added = pieces.reduce(
    (sum, { asset, entry }) =>
      sum + TINT_PER_PIECE[materialOf(asset, entry, kb)?.tannins ?? "light"],
    0,
  );
  const tint = clamp(design.scene.tannins + added * dilution, 0, 1);
  const soft = kb.parametersById.get("tannin-ph-drop-soft-water")?.value ?? 0;
  const buffered = kb.parametersById.get("tannin-ph-drop-buffered")?.value ?? 0;
  const fullDrop = soft + (buffered - soft) * clamp((kh - 2) / 2, 0, 1);
  const drop = (fullDrop * (tint - design.scene.tannins)) / BLACKWATER_TINT;
  return { ph: round(ph - drop, 2), gh, kh, tannins: round(tint, 3) };
}

function changesText(design: TankDesign, next: WaterValues): string {
  const { change } = words;
  const parts = (["ph", "gh", "kh"] as const).flatMap((key) => {
    const digits = 1;
    const from = design.water[key].toFixed(digits);
    const to = next[key].toFixed(digits);
    if (from === to) return [];
    return change[key](from, key === "ph" ? to : fmt(key, next[key], METRIC));
  });
  if (next.tannins > design.scene.tannins + 0.01) parts.push(change.tint);
  return parts.length ? words.estimate(listNames(parts)) : words.small;
}

function waterOffer(design: TankDesign, kb: Kb, pieces: readonly Piece[]): PlanOffer | null {
  const [{ asset, entry }] = pieces;
  if (!entry?.affectsWater || entry.affectsWater === "neutral") return null;
  const name = entry.name ?? sentence(asset.replaceAll("-", " "));
  const several = pieces.some((piece) => piece.asset !== asset);
  const raises = entry.affectsWater === "raises";
  // A measured value stays as the test found it. Only the estimates follow the decoration.
  const free = WATER_VALUES.filter((key) => !isMeasured(design, key));
  const measured = !free.length;
  const next = (d: TankDesign): WaterValues => {
    const after = raises ? withLimestone(d, kb, pieces.length) : withWood(d, kb, pieces);
    const { ph, gh, kh } = d.water;
    const kept = { ph, gh, kh, tannins: after.tannins };
    for (const key of free) kept[key] = after[key];
    return kept;
  };
  return {
    id: `water:${entry.affectsWater}`,
    text: raises
      ? several
        ? words.raisesTogether
        : words.raises(name)
      : several
        ? words.lowersTogether
        : words.lowers(name),
    detail: measured ? words.measured : changesText(design, next(design)),
    apply: measured
      ? null
      : (d) => {
          const { tannins: tint, ...water } = next(d);
          return { water: { ...d.water, ...water }, scene: { ...d.scene, tannins: tint } };
        },
  };
}

/** The plant record a model stands for: one that is already in the plan if possible. */
export function plantFor(asset: string, entry: AssetEntry | undefined, kb: Kb): Plant | null {
  const names = [asset.replaceAll("-", " "), ...(entry?.covers ?? [])];
  for (const name of names) {
    const plant = kb.findPlant(name)?.item;
    if (plant && plantAsset(plant).asset === asset) return plant;
  }
  return kb.plants.find((plant) => plantAsset(plant).asset === asset) ?? null;
}

/** What stands in the tank as a plant: the one it was placed as, else one from the plan with this model. */
export function plantOf(
  { asset, plantId }: Pick<PlacedItem, "asset" | "plantId">,
  design: TankDesign,
  entry: AssetEntry | undefined,
  kb: Kb,
): Plant | null {
  const own = plantId && kb.plantsById.get(plantId);
  if (own) return own;
  const planned = design.plants.flatMap((row) => kb.plantsById.get(row.plantId) ?? []);
  return planned.find((plant) => plantAsset(plant).asset === asset) ?? plantFor(asset, entry, kb);
}

/** The same question for every plant from the shelf, whether the plan has some of it or not. */
function plantOffer(design: TankDesign, kb: Kb, pieces: readonly Piece[]): PlanOffer | null {
  const plant = plantOf(pieces[0], design, pieces[0].entry, kb);
  if (!plant) return null;
  const have = (d: TankDesign) => d.plants.find(({ plantId }) => plantId === plant.id)?.count ?? 0;
  const name = titleName(plant.name);
  return {
    id: `plant:${plant.id}`,
    text: have(design) ? words.plantMore(name, pieces.length) : words.plant(name, pieces.length),
    detail: null,
    effect: words.plantEffect,
    apply: (d) => ({
      plants: [
        ...d.plants.filter((row) => row.plantId !== plant.id),
        { plantId: plant.id, count: have(d) + pieces.length },
      ],
      plantLevel: d.plantLevel === "none" ? "light" : d.plantLevel,
    }),
  };
}

/** The kind of filter that a model shows. */
export const FILTERS: readonly (readonly [RegExp, EquipmentSpec["filterType"]])[] = [
  [/^canister/, "canister"],
  [/^sponge/, "sponge"],
  [/^hob/, "hob"],
  [/^internal/, "internal"],
  [/^matten/, "matten"],
];

function gearOffer(
  design: TankDesign,
  asset: string,
  entry: AssetEntry | undefined,
): PlanOffer | null {
  const set = (id: string, text: string, patch: Partial<EquipmentSpec>): PlanOffer => ({
    id,
    text,
    detail: null,
    effect: words.gearEffect,
    apply: (d) => ({ equipment: { ...d.equipment, ...patch } }),
  });
  if (/heater/.test(asset))
    return design.equipment.heater ? null : set("gear:heater", words.heater, { heater: true });
  if (/^air-/.test(asset))
    return design.equipment.airStone ? null : set("gear:air", words.airStone, { airStone: true });
  const filterType = FILTERS.find(([match]) => match.test(asset))?.[1];
  if (!filterType || filterType === design.equipment.filterType) return null;
  const name = (entry?.name ?? asset.replaceAll("-", " ")).toLowerCase();
  const offer = set("gear:filter", words.filter(name), { filterType, filterId: null });
  return {
    ...offer,
    apply: (d) => ({
      ...offer.apply?.(d),
      // The new filter takes the place of the old one, so its model leaves the tank.
      scene: {
        ...d.scene,
        items: d.scene.items.filter(
          (item) =>
            item.kind !== "equipment" ||
            item.asset === asset ||
            !FILTERS.some(([match]) => match.test(item.asset)),
        ),
      },
    }),
  };
}

/** What the plan could take over from pieces of one model, or from pieces that do the same to the water. */
export function offerForPieces(
  design: TankDesign,
  kb: Kb,
  pieces: readonly Piece[],
): PlanOffer | null {
  const [{ kind, asset, entry }] = pieces;
  if (kind === "plant") return plantOffer(design, kb, pieces);
  if (kind === "equipment") return gearOffer(design, asset, entry);
  return waterOffer(design, kb, pieces);
}

/** Substrate records a texture can stand for, best first. */
const SUBSTRATES: Record<string, readonly string[]> = {
  "aqua-soil": [
    "aqua-soil",
    "ada-aqua-soil-amazonia",
    "tropica-aquarium-soil",
    "fluval-stratum",
    "uns-controsoil",
    "akadama",
  ],
  "natural-sand": ["pool-filter-sand", "quartz-sand", "play-sand", "natural-sand", DIRT_ID],
  "black-sand": ["black-aquarium-sand", "black-diamond-blasting-sand", "black-sand"],
  "river-gravel": ["natural-gravel-fine", "pea-gravel", "river-gravel"],
  "white-aragonite": ["aragonite-sand", "cichlid-sand-mix", "crushed-coral"],
};

export function offerForSubstrate(
  design: TankDesign,
  kb: Kb,
  asset: string,
  name: string,
): PlanOffer | null {
  const options = SUBSTRATES[asset] ?? [asset];
  if (options.includes(design.substrateId)) return null;
  const material = options.map((id) => kb.materialsById.get(id)).find((m) => m !== undefined);
  if (!material) return null;
  const text =
    material.hardness === "lowers"
      ? words.soilLowers(name)
      : material.hardness === "raises"
        ? words.sandRaises(name)
        : words.substrate(name.toLowerCase());
  return {
    id: "substrate",
    text,
    detail: null,
    apply: () => ({ substrateId: material.id }),
  };
}

/** The question about the substrate in the tank, when the plan has a different one. */
export function offerForGround(design: TankDesign, kb: Kb): PlanOffer | null {
  const { asset } = design.scene.substrate;
  const names: Readonly<Record<string, string>> = copy.decorate.ground.names;
  return offerForSubstrate(design, kb, asset, names[asset] ?? asset);
}
