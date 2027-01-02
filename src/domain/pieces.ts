/**
 * What the rules need to know about the things that are placed in a tank: what each is made of, how much room it takes,
 * what one costs, and what it means for animals. The pictures and outer sizes stand in public/assets/<folder>/index.json,
 * which the rules do not read. Every asset of decor and hardscape has a line here: pieces.test.ts finds what is missing.
 */
import type { KbFacts } from "../data/kb";
import type { Material } from "../data/schema";
import type { PlacedItem } from "./types";

type Range = readonly [number, number];

/** How a piece treats soft bodies and long fins. */
export type PieceTrait = "sharp" | "rough";

export interface Piece {
  /** Record in the library. A replica counts as the resin it is cast in, whatever it looks like. */
  materialId: string;
  /** Solid volume at scale 1, L: the volume of the model, which is drawn at real size. */
  litres: number;
  /**
   * USD for one of this size in a US shop, from the listings in research/out/products-ornaments.json. Without it the piece
   * is sold by weight, at the price of its material.
   */
  priceUsd?: Range;
  /** The widest opening that an animal can use as a way in, cm. An arch that is open all round hides nothing, so it has none. */
  openingCm?: number;
  traits?: readonly PieceTrait[];
}

const resin = (
  litres: number,
  priceUsd: Range,
  more: Omit<Piece, "materialId" | "litres" | "priceUsd"> = {},
): Piece => ({ materialId: "resin-ornament", litres, priceUsd, ...more });
const of = (
  materialId: string,
  litres: number,
  more: Omit<Piece, "materialId" | "litres"> = {},
) => ({
  materialId,
  litres,
  ...more,
});

export const PIECES: Readonly<Record<string, Piece>> = {
  // Rock, by weight
  "seiryu-a": of("seiryu-stone", 1.38, { traits: ["sharp"] }),
  "seiryu-b": of("seiryu-stone", 1.63, { traits: ["sharp"] }),
  "seiryu-c": of("seiryu-stone", 0.31, { traits: ["sharp"] }),
  "dragon-a": of("dragon-stone", 1.18, { traits: ["rough"] }),
  "dragon-b": of("dragon-stone", 1.14, { traits: ["rough"] }),
  "lava-a": of("lava-rock", 1.29, { traits: ["rough"] }),
  "lava-b": of("lava-rock", 0.44, { traits: ["rough"] }),
  "slate-stack": of("slate", 0.8, { openingCm: 5 }),
  "slate-shard": of("slate", 0.86, { traits: ["sharp"] }),
  "river-stones": of("river-stone", 0.56),
  "river-boulder": of("river-stone", 2.72),
  "petrified-wood-a": of("petrified-wood", 1.53, { traits: ["sharp"] }),
  "sandstone-ledge": of("sandstone", 3.13),
  "quartz-a": of("quartz", 0.72, { traits: ["sharp"] }),
  "texas-holey-rock": of("texas-holey-rock", 2.18, { openingCm: 4 }),
  // Wood and leaves, by the piece or the pack
  "malaysian-driftwood-a": of("malaysian-driftwood", 1.19, { priceUsd: [12, 30] }),
  "malaysian-driftwood-b": of("malaysian-driftwood", 1.04, { priceUsd: [12, 30] }),
  "spider-wood-a": of("spider-wood", 0.28, { priceUsd: [12, 32] }),
  "spider-wood-b": of("spider-wood", 0.29, { priceUsd: [12, 32] }),
  "manzanita-branch": of("manzanita", 0.21, { priceUsd: [18, 45] }),
  "cholla-wood": of("cholla-wood", 0.14, { priceUsd: [3, 8], openingCm: 2 }),
  "bogwood-stump": of("bogwood", 1.67, { priceUsd: [20, 45] }),
  "bonsai-tree-wood": of("bonsai-driftwood", 0.34, { priceUsd: [30, 90] }),
  "bamboo-canes": of("bamboo", 0.45, { priceUsd: [6, 18] }),
  "mopani-root": of("mopani", 1.06, { priceUsd: [12, 32] }),
  "almond-leaves": of("indian-almond-leaves", 0.02, { priceUsd: [2, 6] }),
  "alder-cones": of("alder-cones", 0.01, { priceUsd: [1, 4] }),
  "oak-leaves": of("oak-leaves", 0.01, { priceUsd: [2, 6] }),
  "seed-pods": of("seed-pods", 0.18, { priceUsd: [5, 14] }),
  // Hides
  "resin-castle": resin(0.57, [15, 32], { openingCm: 4 }),
  "skull-cave": resin(0.62, [12, 24], { openingCm: 3 }),
  "hollow-log": resin(0.58, [18, 40], { openingCm: 5.5 }),
  "rock-cave": resin(1.23, [12, 25], { openingCm: 6 }),
  "barnacle-barrel": resin(0.24, [10, 17], { openingCm: 6 }),
  "pleco-tube": of("terracotta", 0.15, { priceUsd: [8, 15], openingCm: 3.6 }),
  "shrimp-tubes": of("terracotta", 0.12, { priceUsd: [8, 16], openingCm: 1.4 }),
  "cichlid-stone": of("glazed-ceramic", 0.24, { priceUsd: [6, 13], openingCm: 4.6 }),
  "ceramic-cave": of("glazed-ceramic", 0.16, { priceUsd: [7, 18], openingCm: 5 }),
  "coconut-hide": of("coconut-shell", 0.11, { priceUsd: [5, 12], openingCm: 5 }),
  "terracotta-pot-tipped": of("terracotta", 0.16, { priceUsd: [2, 6], openingCm: 9 }),
  // At the glass and the surface
  "leaf-hammock": of("artificial-plants", 0.01, { priceUsd: [3, 8] }),
  "betta-log": resin(0.13, [8, 15], { openingCm: 3.8 }),
  "silk-plant-bunch": of("artificial-plants", 0.04, { priceUsd: [5, 10] }),
  // Ornaments
  "amphora-broken": of("terracotta", 0.11, { priceUsd: [8, 22], openingCm: 5, traits: ["sharp"] }),
  "amphora-whole": of("terracotta", 0.13, { priceUsd: [8, 22], openingCm: 3 }),
  "antique-key-and-coins": resin(0.02, [5, 15]),
  "brass-diving-helmet": resin(0.94, [10, 25], { openingCm: 5 }),
  "broken-marble-column": resin(0.84, [10, 25]),
  "bronze-lion-head-spout": resin(1.52, [20, 50]),
  "celadon-vase": of("glazed-ceramic", 0.15, { priceUsd: [10, 30] }),
  "glass-floats": of("glass", 0.55, { priceUsd: [10, 30] }),
  "marble-arch-ruin": resin(1.2, [18, 45]),
  "marble-steps": resin(1, [15, 35]),
  "moai-head": resin(0.8, [10, 25]),
  "moss-bridge": resin(0.8, [15, 35], { openingCm: 6 }),
  "old-anchor": resin(0.08, [10, 15]),
  "ship-bow-wreck": resin(0.48, [20, 40], { openingCm: 8 }),
  "ships-wheel": resin(0.22, [8, 20]),
  "stone-lantern": resin(0.53, [12, 30]),
  "stone-pagoda": resin(0.86, [20, 35]),
  "stone-well": resin(0.66, [12, 30]),
  "sunken-chest": resin(0.52, [10, 20]),
  "travertine-temple-ruin": resin(1.3, [20, 45]),
  "victorian-iron-gate-piece": resin(0.65, [15, 35]),
};

/** What stands for a piece that is not in the list, by its kind. Plants hold next to nothing, and devices little. */
const USUAL_LITRES: Readonly<Record<PlacedItem["kind"], number>> = {
  hardscape: 0.6,
  decor: 0.5,
  equipment: 0.15,
  plant: 0,
};
/** Between wet driftwood (about 1.1) and stone (about 2.6), kg per litre. */
export const PIECE_DENSITY = 1.9;
/** Solid kg per litre of what ornaments are made of, where the library gives a looser figure or the record is not here. */
const DENSITY: Readonly<Record<string, number>> = {
  "resin-ornament": 1.6,
  "indian-almond-leaves": 1,
  "oak-leaves": 1,
  "alder-cones": 1,
  "seed-pods": 1,
  "seiryu-stone": 2.6,
  "dragon-stone": 2,
  "lava-rock": 1.4,
  slate: 2.75,
  "river-stone": 2.6,
  "petrified-wood": 2.55,
  sandstone: 2.3,
  quartz: 2.65,
  "texas-holey-rock": 2.3,
  "glazed-ceramic": 2.3,
  terracotta: 1.9,
  glass: 2.5,
};
/** Wood that lies in a tank is soaked. */
const WET_WOOD = 1.1;

/** Plants and devices are not in the list, and every sum about the water asks for them again. */
const likes = new Map<string, Piece | undefined>();

/** A name from before this list, or of a shape that is not in it, still finds its stone: "seiryu-d". */
export const pieceOf = (asset: string): Piece | undefined => {
  if (Object.hasOwn(PIECES, asset)) return PIECES[asset];
  if (!likes.has(asset)) {
    const base = asset.replace(/-([a-z]|\d+)$/, "");
    const like = Object.keys(PIECES).find(
      (id) => id === base || id.replace(/-[a-z]$/, "") === base,
    );
    likes.set(asset, like ? PIECES[like] : undefined);
  }
  return likes.get(asset);
};

/** The record of what a placed thing is made of. */
export const materialOfPiece = (
  asset: string,
  kb: Pick<KbFacts, "materialsById">,
): Material | undefined => kb.materialsById.get(pieceOf(asset)?.materialId ?? asset);

/** Free space between a piece and the pane beside it, metres. */
export const PANE_GAP = 0.006;

/**
 * The largest scale at which a piece of this length, height and depth still stands between the panes while it is turned
 * by `rotY`. The room is what there is for it in the same order. Any unit will do, as long as it is one.
 */
export function largestScale(
  [long, tall, deep]: readonly number[],
  rotY: number,
  [roomLong, roomTall, roomDeep]: readonly [number, number, number],
): number {
  const [cos, sin] = [Math.abs(Math.cos(rotY)), Math.abs(Math.sin(rotY))];
  return Math.max(
    0,
    Math.min(
      roomLong / (cos * long + sin * deep),
      roomTall / tall,
      roomDeep / (sin * long + cos * deep),
    ),
  );
}

type Sized = Pick<PlacedItem, "kind" | "asset" | "scale">;

/** Models are drawn at real size, so volume follows scale cubed. */
export const pieceLitres = ({ kind, asset, scale }: Sized): number =>
  (pieceOf(asset)?.litres ?? USUAL_LITRES[kind]) * scale ** 3;

export function pieceKg(item: Sized): number {
  const material = pieceOf(item.asset)?.materialId;
  const density = material === undefined ? PIECE_DENSITY : (DENSITY[material] ?? WET_WOOD);
  return pieceLitres(item) * density;
}

/** What one costs in a shop, USD. Null where neither the list nor the library knows. */
export function piecePrice(item: Sized, kb: Pick<KbFacts, "materialsById">): Range | null {
  const piece = pieceOf(item.asset);
  // A piece twice as long costs about three times as much.
  const size = item.scale ** 1.5;
  if (piece?.priceUsd) return [piece.priceUsd[0] * size, piece.priceUsd[1] * size];
  const material = materialOfPiece(item.asset, kb);
  if (!material) return null;
  const kg = pieceKg(item);
  return [material.priceUsdPerKg[0] * kg, material.priceUsdPerKg[1] * kg];
}
