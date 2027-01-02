import { tank as copy } from "../../../copy/tank";
import type { Kb } from "../../../data/kb";
import { materialOfPiece, pieceOf } from "../../../domain/pieces";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { shelve } from "./shelves";
import type { CatalogueGroup, CatalogueItem, CatalogueSection } from "./shelves";

const PLACES: readonly CatalogueSection[] = ["plants", "rocks", "wood", "ornaments", "equipment"];

const plain = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** "Caves" finds a cave. */
const single = (word: string): string =>
  /[^s]s$/.test(word) && word.length > 3 ? word.slice(0, -1) : word;

/** What people call a piece that has another name here. */
const ALSO: Readonly<Record<string, string>> = {
  "amphora-broken": "greek roman vase urn jar pot",
  "amphora-whole": "greek vase urn jar pot",
  "barnacle-barrel": "pirate keg cask",
  "betta-log": "floating tunnel",
  "bogwood-stump": "log tree root",
  "bonsai-tree-wood": "tree",
  "brass-diving-helmet": "diver scuba",
  "broken-marble-column": "greek roman ruins pillar marble",
  "ceramic-cave": "pleco breeding",
  "cholla-wood": "log tunnel",
  "cichlid-stone": "rock hole",
  "hollow-log": "tunnel driftwood tree trunk wood",
  "leaf-hammock": "betta bed leaf suction cup",
  "malaysian-driftwood-a": "log",
  "malaysian-driftwood-b": "log",
  "marble-arch-ruin": "greek roman ruins marble",
  "moai-head": "easter island statue tiki",
  "mopani-root": "log",
  "moss-bridge": "japanese",
  "pleco-tube": "breeding tunnel pipe catfish",
  "resin-castle": "tower fortress palace",
  "rock-cave": "stone tunnel",
  "ship-bow-wreck": "sunken boat pirate wreck",
  "ships-wheel": "pirate steering",
  "shrimp-tubes": "breeding pipe tunnel",
  "silk-plant-bunch": "fake plastic artificial",
  "skull-cave": "head skeleton pirate",
  "stone-lantern": "japanese asian",
  "stone-pagoda": "japanese asian temple",
  "sunken-chest": "pirate sunken box",
  "terracotta-pot-tipped": "flower clay breeding",
  "travertine-temple-ruin": "greek roman ruins columns",
};
/** What people look for when they want a place to hide. */
const HIDE = "cave hide hideout hiding place shelter";
/**
 * Everything that a piece is known by. The other names of resin are those of its shapes, such as "aquarium castle", and
 * would turn every ornament into one.
 */
function namesOf(asset: string, { category, covers = [] }: AssetEntry, kb: Kb | null): string[] {
  const material = kb && materialOfPiece(asset, kb);
  return [
    ...covers,
    ...(ALSO[asset] ? [ALSO[asset]] : []),
    ...(pieceOf(asset)?.openingCm ? [HIDE] : []),
    ...(category === "wood" && asset !== "bamboo-canes" ? ["driftwood"] : []),
    ...(material ? [material.name] : []),
    ...(material && material.id !== "resin-ornament" ? material.aliases : []),
  ];
}

export interface FoundShelf extends Omit<CatalogueGroup, "key"> {
  section: CatalogueSection;
}

/**
 * Pieces of all shelves whose name, kind, material or other names hold every word of a question, by section. Those that
 * are called so come first: whoever looks for a cave means a cave, and then a stone with a hole in it. Null as long as
 * there is nothing to look for.
 */
export function findPieces(
  query: string,
  folders: Record<CatalogueSection, ReadonlyMap<string, AssetEntry>>,
  kb: Kb | null,
): FoundShelf[] | null {
  const wanted = plain(query).split(" ").filter(Boolean).map(single);
  if (wanted.length === 0) return null;
  const holds = (names: readonly string[]): boolean => {
    const text = ` ${plain(names.join(" "))}`;
    return wanted.every((word) => text.includes(` ${word}`));
  };
  const called = ({ name }: CatalogueItem): boolean => holds([name]);
  const found = PLACES.flatMap((section) => {
    const items = shelve(section, folders[section], kb).flatMap(({ label, items: all }) =>
      all.filter(({ name, asset, entry }) =>
        holds([name, asset, label, copy.decorate.section[section], ...namesOf(asset, entry, kb)]),
      ),
    );
    return items.length
      ? [
          {
            section,
            label: copy.decorate.section[section],
            items: items.toSorted((a, b) => Number(called(b)) - Number(called(a))),
          },
        ]
      : [];
  });
  return found.toSorted((a, b) => Number(b.items.some(called)) - Number(a.items.some(called)));
}
