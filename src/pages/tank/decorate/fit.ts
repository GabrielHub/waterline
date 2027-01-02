import { tank as copy } from "../../../copy/tank";
import type { KbFacts } from "../../../data/kb";
import type { Species } from "../../../data/schema";
import { lowerName, pluralName } from "../../../domain/names";
import { largestScale, PANE_GAP, pieceOf } from "../../../domain/pieces";
import type { PlacedItem, TankDesign } from "../../../domain/types";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { LIMITS } from "../adjust";

const words = copy.decorate.catalogue.fit;

type Side = keyof typeof words.over;

export interface Fit {
  /** The largest scale that stands in this tank, and never more than the piece in the shop. */
  scale: number;
  /** What is too much of it at full size. */
  over: Side | null;
}

/**
 * Half the size of an ornament is another ornament. Stone and wood come in every size, so they may shrink as far as the
 * handles let them.
 */
const SMALLEST: Partial<Record<PlacedItem["kind"], number>> = {
  decor: 0.5,
  hardscape: LIMITS.scale[0],
};

/** Shops sell most ornaments in two or three sizes, the largest about twice as long as the smallest. */
const LARGEST_ORNAMENT = 2;

/** Length, height and depth that the tank has for a piece, metres. Wood and stone may rise out of the water. */
function roomFor(
  kind: PlacedItem["kind"],
  { tank, scene }: Pick<TankDesign, "tank" | "scene">,
): [number, number, number] {
  const bedCm = (scene.substrate.frontCm + scene.substrate.backCm) / 2;
  const waterCm = tank.heightCm - tank.waterGapCm - bedCm;
  return [
    tank.lengthCm / 100 - 2 * PANE_GAP,
    kind === "decor" ? Math.max(0, waterCm) / 100 : Infinity,
    tank.widthCm / 100 - 2 * PANE_GAP,
  ];
}

/** How a piece fits between the panes and under the water, turned by `rotY`. Plants bend and equipment sees to itself. */
export function fitOf(
  kind: PlacedItem["kind"],
  { size }: Pick<AssetEntry, "size">,
  design: Pick<TankDesign, "tank" | "scene">,
  rotY = 0,
): Fit {
  if (!size || SMALLEST[kind] === undefined) return { scale: 1, over: null };
  const [long, tall, deep] = roomFor(kind, design);
  const scale = largestScale(size, rotY, [long, tall, deep]);
  if (scale >= 1) return { scale: 1, over: null };
  const over = (["long", "tall", "deep"] as const).reduce((worst, side) => {
    const by = { long: size[0] / long, tall: size[1] / tall, deep: size[2] / deep };
    return by[side] > by[worst] ? side : worst;
  });
  return { scale, over };
}

/**
 * How far a piece in the tank can be enlarged before it meets the glass or the surface, in steps of a hundredth. An
 * ornament stops at the largest size that shops have, unless it was made larger before there was such a limit.
 */
export const mostOf = (
  { kind, rotY, scale = 1 }: Pick<PlacedItem, "kind" | "rotY"> & Partial<PlacedItem>,
  { size }: Pick<AssetEntry, "size">,
  design: Pick<TankDesign, "tank" | "scene">,
): number => {
  const [least, widest] = LIMITS.scale;
  const limit = kind === "decor" ? Math.max(LARGEST_ORNAMENT, Math.min(widest, scale)) : widest;
  if (!size || SMALLEST[kind] === undefined) return limit;
  const most = largestScale(size, rotY, roomFor(kind, design));
  return Math.min(limit, Math.max(least, Math.floor(most * 100) / 100));
};

/** Whether a piece can go in at all. */
export const canPlace = (kind: PlacedItem["kind"], { scale }: Fit): boolean =>
  scale >= (SMALLEST[kind] ?? 0);

/** The size and turn of a piece that has just been put in, when what it has does not fit. */
export function fitted(
  { kind, rotY, scale }: Pick<PlacedItem, "kind" | "rotY" | "scale">,
  entry: Pick<AssetEntry, "size">,
  design: Pick<TankDesign, "tank" | "scene">,
): Pick<PlacedItem, "rotY" | "scale"> | null {
  const most = fitOf(kind, entry, design, rotY).scale;
  if (scale <= most + 1e-3 || scale > 1) return null;
  // Along the tank there is more room than across it, so a long branch is turned before it is cut.
  const along = Math.round(rotY / Math.PI) * Math.PI;
  const turned = fitOf(kind, entry, design, along).scale;
  return turned > most + 1e-3
    ? { rotY: along, scale: Math.min(scale, turned) }
    : { rotY, scale: most };
}

/**
 * Thickness of an animal at its thickest, as a share of its length. Estimates by build: the library does not say how
 * deep or wide a body is.
 */
const GIRTH: Readonly<Record<Species["bodyShape"], number>> = {
  eel: 0.1,
  slender: 0.2,
  flat: 0.25,
  stocky: 0.3,
  standard: 0.32,
  deep: 0.5,
  invert: 0.35,
};
/** An opening this much wider than the animal lets it in and out again. */
const EASE = 1.1;
/** Most of the animal has to be inside. */
const SHOWS = 1.2;

const has = ({ flags }: Species, flag: Species["flags"][number]): boolean => flags.includes(flag);

/** Shoals that go down to the bottom as well and still hide among plants, not in a cave. */
const AMONG_PLANTS: ReadonlySet<Species["group"]> = new Set([
  "barb",
  "tetra",
  "danio-minnow",
  "livebearer",
]);

/**
 * Uses a cave: it wants cover and looks for it on the bottom. A betta rests in a log, also in one that floats, where no
 * catfish comes.
 */
const wantsHide = (s: Species, afloat: boolean): boolean =>
  has(s, "needs-cover") &&
  s.kind !== "turtle" &&
  !AMONG_PLANTS.has(s.group) &&
  (s.group === "betta" || (!afloat && s.levels.includes("bottom")));

/** Crabs are measured across, which is how they go in. */
const girthCm = (s: Species): number => s.sizeCm * (s.kind === "crab" ? 1 : GIRTH[s.bodyShape]);

/** Skin without scales and barbels on the bottom, or fins that tear. */
const isTender = (s: Species): boolean =>
  s.kind === "fish" &&
  ((s.levels.includes("bottom") &&
    (has(s, "scaleless") || s.group === "corydoras" || s.group === "loach")) ||
    has(s, "long-fins") ||
    s.look.fins === "long" ||
    s.look.fins === "flowing");

interface Animals {
  species: Species;
  count: number;
}

/** The animals of a tank, the largest group first, because a line has room for one name. */
const animalsIn = (design: TankDesign, kb: Pick<KbFacts, "speciesById">): Animals[] =>
  design.livestock
    .flatMap(({ speciesId, count }) => {
      const species = count > 0 && kb.speciesById.get(speciesId);
      return species ? [{ species, count }] : [];
    })
    .toSorted((a, b) => b.count - a.count);

const nameOf = ({ species, count }: Animals): string =>
  count === 1 ? lowerName(species.name) : pluralName(species.name);

/**
 * What a piece of this size means for the animals in the tank, in one line: first what would hurt them, then what it
 * hides. Null when there is nothing to say.
 */
export function animalLine(
  asset: string,
  { size, category, mount }: Pick<AssetEntry, "size" | "category" | "mount">,
  scale: number,
  design: TankDesign,
  kb: Pick<KbFacts, "speciesById">,
): { text: string; harms: boolean } | null {
  const piece = pieceOf(asset);
  if (!piece) return null;
  const animals = animalsIn(design, kb);
  const trait = piece.traits?.[0];
  const hurt = trait && animals.find(({ species }) => isTender(species));
  if (hurt) return { text: words[trait](nameOf(hurt)), harms: true };
  if (!piece.openingCm) return null;
  const opening = piece.openingCm * scale;
  const inside = Math.max(...(size ?? [Infinity])) * 100 * scale;
  const shy = animals.filter(({ species }) => wantsHide(species, mount !== undefined));
  const fits = ({ species: s }: Animals) =>
    girthCm(s) * EASE <= opening && (s.bodyShape === "eel" || s.sizeCm <= inside * SHOWS);
  // What takes a catfish takes the shrimp as well, so the line names the largest.
  const [hidden] = shy.filter(fits).toSorted((a, b) => b.species.sizeCm - a.species.sizeCm);
  if (hidden) return { text: words.hides(nameOf(hidden)), harms: false };
  // Somebody who picks a cave for a fish wants to hear that it is the wrong one. Of a pile of slate nobody asks that.
  return shy.length && category === "shelter"
    ? { text: words.small(nameOf(shy[0])), harms: false }
    : null;
}
