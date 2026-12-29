import { tank as copy } from "../../../copy/tank";
import type { Kb } from "../../../data/kb";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { shelve } from "./shelves";
import type { CatalogueGroup, CatalogueSection } from "./shelves";

const PLACES: readonly CatalogueSection[] = ["plants", "rocks", "wood", "ornaments", "equipment"];

const plain = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export interface FoundShelf extends Omit<CatalogueGroup, "key"> {
  section: CatalogueSection;
}

/**
 * Pieces of all shelves whose name, kind or other names hold every word of a question, by section. Null as long as
 * there is nothing to look for.
 */
export function findPieces(
  query: string,
  folders: Record<CatalogueSection, ReadonlyMap<string, AssetEntry>>,
  kb: Kb | null,
): FoundShelf[] | null {
  const wanted = plain(query).split(" ").filter(Boolean);
  if (wanted.length === 0) return null;
  return PLACES.flatMap((section) => {
    const items = shelve(section, folders[section], kb).flatMap(({ label, items: all }) =>
      all.filter(({ name, asset, entry }) => {
        const text = ` ${plain([name, asset, label, copy.decorate.section[section], ...(entry.covers ?? [])].join(" "))}`;
        return wanted.every((word) => text.includes(` ${word}`));
      }),
    );
    return items.length ? [{ section, label: copy.decorate.section[section], items }] : [];
  });
}
