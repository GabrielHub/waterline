import type { Material } from "../../../data";
import { heapPicture } from "../../../ui";
import type { AssetEntry } from "../../../ui/figures/assetIndex";

/** Textures of the simulator that show the same stuff as a knowledge base record. Close look-alikes are left out. */
const PICTURES: Readonly<Record<string, string>> = {
  "ada-aqua-soil-amazonia": "aqua-soil",
  "aragonite-sand": "white-aragonite",
  bamboo: "bamboo-culm",
  "black-aquarium-sand": "black-sand",
  "black-diamond-blasting-sand": "black-sand",
  bogwood: "driftwood",
  brass: "aged-brass",
  bronze: "verdigris-bronze",
  "cosmetic-sand": "natural-sand",
  "fluval-stratum": "aqua-soil",
  "glazed-ceramic": "celadon-glaze",
  "iron-mild-steel": "rusted-iron",
  "malaysian-driftwood": "driftwood",
  marble: "carrara-marble",
  "natural-gravel-fine": "river-gravel",
  "pea-gravel": "river-gravel",
  "play-sand": "natural-sand",
  "pool-filter-sand": "natural-sand",
  quartz: "milky-quartz",
  "quartz-sand": "natural-sand",
  "ryuoh-stone": "seiryu-stone",
  "texas-holey-rock": "holey-limestone",
  "tropica-aquarium-soil": "aqua-soil",
  "uns-controsoil": "aqua-soil",
};

/** Id of the texture for a material: from the table, or because both use the same id. */
export const pictureFor = (
  material: Pick<Material, "id">,
  available: ReadonlyMap<string, unknown>,
): string | null => {
  const id = PICTURES[material.id] ?? material.id;
  return available.has(id) ? id : null;
};

/**
 * Whole pieces made of a material: a stone or a branch says more than a close-up of its surface. Ornaments that only
 * look like marble, brass or iron are cast resin, so they stand for none of those.
 */
const PIECES: Readonly<Record<string, readonly ["hardscape" | "decor", string]>> = {
  "alder-cones": ["hardscape", "alder-cones"],
  "artificial-plants": ["decor", "silk-plant-bunch"],
  bamboo: ["hardscape", "bamboo-canes"],
  bogwood: ["hardscape", "bogwood-stump"],
  "bonsai-driftwood": ["hardscape", "bonsai-tree-wood"],
  "cholla-wood": ["hardscape", "cholla-wood"],
  "coconut-shell": ["decor", "coconut-hide"],
  "dragon-stone": ["hardscape", "dragon-a"],
  glass: ["decor", "glass-floats"],
  "glazed-ceramic": ["decor", "ceramic-cave"],
  "indian-almond-leaves": ["hardscape", "almond-leaves"],
  "lava-rock": ["hardscape", "lava-a"],
  "malaysian-driftwood": ["hardscape", "malaysian-driftwood-a"],
  manzanita: ["hardscape", "manzanita-branch"],
  mopani: ["hardscape", "mopani-root"],
  "oak-leaves": ["hardscape", "oak-leaves"],
  "petrified-wood": ["hardscape", "petrified-wood-a"],
  quartz: ["hardscape", "quartz-a"],
  "resin-ornament": ["decor", "rock-cave"],
  "river-stone": ["hardscape", "river-stones"],
  "ryuoh-stone": ["hardscape", "seiryu-a"],
  sandstone: ["hardscape", "sandstone-ledge"],
  "seed-pods": ["hardscape", "seed-pods"],
  "seiryu-stone": ["hardscape", "seiryu-c"],
  slate: ["hardscape", "slate-stack"],
  "spider-wood": ["hardscape", "spider-wood-a"],
  terracotta: ["decor", "terracotta-pot-tipped"],
  "texas-holey-rock": ["hardscape", "texas-holey-rock"],
};

export interface Piece {
  url: string;
  /** Width over height. */
  aspect: number;
  widthCm: number;
}

/** The picture of a piece made of this material, once the lists of both folders say that it exists. */
export function pieceOf(
  material: Pick<Material, "id">,
  available: Record<"hardscape" | "decor", ReadonlyMap<string, AssetEntry>>,
): Piece | null {
  const heap = heapPicture(material);
  // About a double handful, however much of it there was in the picture.
  if (heap) return { url: heap.url, aspect: heap.aspect, widthCm: 24 };
  const own = PIECES[material.id];
  const entry = own && available[own[0]].get(own[1]);
  if (!entry?.thumb || !entry.aspect) return null;
  return {
    url: `${import.meta.env.BASE_URL}assets/${own[0]}/${entry.thumb}`,
    aspect: entry.aspect,
    widthCm: (entry.size?.[0] ?? 0.18) * 100,
  };
}

/** For the test: every table entry has to point at a record of the library. */
export const PICTURED: readonly string[] = [...Object.keys(PICTURES), ...Object.keys(PIECES)];
export const PIECE_ASSETS: readonly (readonly ["hardscape" | "decor", string])[] =
  Object.values(PIECES);
