import clsx from "clsx";
import { useCallback, useMemo } from "react";
import { tank as copy } from "../../../copy/tank";
import { useKb } from "../../../data";
import type { Kb } from "../../../data";
import { piecePrice } from "../../../domain/pieces";
import { useDesign, usePrefs } from "../../../domain/store";
import type { Preferences, TankDesign } from "../../../domain/types";
import { fmtLength, fmtMoneyRange } from "../../../domain/units";
import { fetchAgain, useAssetIndex, useAssetStatus } from "../../../ui/figures/assetIndex";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { startPlacing, useTank } from "../store";
import { carry } from "./carry";
import { animalLine, canPlace, fitOf } from "./fit";
import { rememberChoice } from "./lastChoice";
import { ListNote } from "./ListNote";
import { findPieces } from "./search";
import { Shelf, ShelfGroup, Thing } from "./Shelf";
import { shelfHeight } from "./shelfHeight";
import { shelve, SHELVES, sizeOf } from "./shelves";
import type { CatalogueItem, CatalogueSection } from "./shelves";
import { Thumb } from "./Thumb";
import { unplaced } from "./unplaced";

const words = copy.decorate.catalogue;

/** A piece this large fills the shelf, cm. */
const LARGE_CM = 38;
const SMALLEST = 0.38;
/** Something wide may be this much wider than the shelf is high. */
const WIDEST = 1.35;

/** Width over height of the picture. Until it is known, that of the piece seen a little from the side. */
const aspectOf = ({ aspect, size }: AssetEntry): number =>
  aspect ?? (size ? Math.min(2.8, Math.max(0.3, (size[0] + size[2] * 0.4) / (size[1] || 0.1))) : 1);

/**
 * A large piece is larger than a small one, though not by as much as in the tank: next to a root, an air stone would
 * be too small to recognise.
 */
function standing(entry: AssetEntry, cm: number) {
  const aspect = aspectOf(entry);
  const large = Math.min(1, Math.max(SMALLEST, Math.sqrt(cm / LARGE_CM)));
  return shelfHeight(Math.min(1, aspect > 1 ? (large * WIDEST) / aspect : large), aspect);
}

/** What one costs in a shop, or something much like it. The budget counts the same. */
function priceOf(
  { asset, plantId }: CatalogueItem,
  section: CatalogueSection,
  kb: Kb | null,
): string | null {
  if (!kb) return null;
  const { kind } = SHELVES[section];
  const plant = plantId && kb.plantsById.get(plantId);
  const range = plant ? plant.priceUsd : piecePrice({ kind, asset, scale: 1 }, kb);
  return range && fmtMoneyRange(...range);
}

/** How a piece suits the tank and the animals in it, and whether it goes in at all. */
function suits(
  item: CatalogueItem,
  section: CatalogueSection,
  design: TankDesign,
  kb: Kb | null,
  prefs: Preferences,
): { possible: boolean; note: { text: string; caution: boolean } | null } {
  const { kind } = SHELVES[section];
  const { asset, entry } = item;
  const fit = fitOf(kind, entry, design);
  const possible = canPlace(kind, fit);
  if (fit.over) {
    const { cm, side } = sizeOf(entry, fit.scale);
    const [full, less] = [item.size.cm, cm].map((l) => fmtLength(l, prefs));
    // What is a finger too deep has the same width once it is rounded.
    const smaller = full === less ? words.fit.bitSmaller : words.fit.smaller(words[side](less));
    const over = words.fit.over[fit.over];
    return { possible, note: { text: possible ? `${over}. ${smaller}` : over, caution: true } };
  }
  const line = kb && animalLine(asset, entry, fit.scale, design, kb);
  return { possible, note: line && { text: line.text, caution: line.harms } };
}

interface ItemProps {
  item: CatalogueItem;
  section: CatalogueSection;
  /** The plan has it, and only the tank does not. */
  planned?: boolean;
}

function Item({ item, section, planned = false }: ItemProps) {
  const prefs = usePrefs();
  const kb = useKb();
  const design = useDesign();
  const { kind, folder } = SHELVES[section];
  const chosen = useTank(
    ({ placing }) =>
      placing?.kind === kind &&
      placing.asset === item.asset &&
      placing.plantId === item.plantId &&
      Boolean(placing.planned) === planned,
  );
  const size = words[item.size.side](fmtLength(item.size.cm, prefs));
  const price = priceOf(item, section, kb);
  const { possible, note } = suits(item, section, design, kb, prefs);
  const facts = [size, ...(price ? [price] : [])];
  const { asset, plantId, name } = item;
  const thing = { kind, asset, plantId, name, planned };
  return (
    <Thing
      chosen={chosen}
      aria-label={words.place(item.name, ...facts, ...(note ? [note.text] : []))}
      aria-disabled={!possible || undefined}
      name={item.name}
      detail={facts.join(", ")}
      shop
      note={note}
      picture={
        <span data-picture className={clsx("block", !possible && "opacity-50")}>
          <Thumb folder={folder} entry={item.entry} style={standing(item.entry, item.size.cm)} />
        </span>
      }
      // Sideways the finger moves the shelf. Upwards it takes the piece along.
      className={clsx("touch-pan-x", !possible && "cursor-not-allowed")}
      onPointerDown={(event) => possible && carry(event, thing)}
      onClick={(event) => {
        if (!possible) return;
        rememberChoice(event.currentTarget);
        startPlacing(chosen ? null : thing);
      }}
    />
  );
}

/** Everything of one kind that can stand in the tank, on its shelf. */
export function Catalogue({ section }: { section: CatalogueSection }) {
  const kb = useKb();
  const { folder } = SHELVES[section];
  const index = useAssetIndex(folder);
  const status = useAssetStatus(folder);
  const retry = useCallback(() => fetchAgain(folder), [folder]);
  const design = useDesign();
  const groups = useMemo(() => shelve(section, index, kb), [section, index, kb]);
  const planned = useMemo(
    () => (kb ? unplaced(section, design, kb, index) : []),
    [section, design, kb, index],
  );
  if (status === "failed") return <ListNote onRetry={retry}>{words.failed}</ListNote>;
  if (groups.length === 0)
    return <ListNote>{status === "loading" ? words.loading : words.empty}</ListNote>;
  const all = [
    ...(planned.length ? [{ key: "planned", label: words.planned, items: planned }] : []),
    ...groups,
  ];
  return (
    <Shelf>
      {all.map(({ key, label, items }) => (
        // One group needs no name: the section above already says it.
        <ShelfGroup key={key} label={label} hideLabel={all.length === 1}>
          {items.map((item) => (
            <Item
              key={item.plantId ?? item.asset}
              item={item}
              section={section}
              planned={key === "planned"}
            />
          ))}
        </ShelfGroup>
      ))}
    </Shelf>
  );
}

/** The pieces of all shelves that fit what is being looked for. */
export function Found({ query }: { query: string }) {
  const kb = useKb();
  const plants = useAssetIndex("plants");
  const hardscape = useAssetIndex("hardscape");
  const ornaments = useAssetIndex("decor");
  const equipment = useAssetIndex("equipment");
  const found = useMemo(
    () =>
      findPieces(query, { plants, rocks: hardscape, wood: hardscape, ornaments, equipment }, kb) ??
      [],
    [query, plants, hardscape, ornaments, equipment, kb],
  );
  const count = found.reduce((sum, { items }) => sum + items.length, 0);
  return (
    <>
      <p role="status" className={count ? "sr-only" : "px-6 pt-2 text-lg @max-3xl:px-5"}>
        {count ? words.found(count) : words.none(query.trim())}
      </p>
      {count > 0 && (
        // A new question starts at the beginning of the shelf.
        <Shelf key={query}>
          {found.map(({ section, label, items }) => (
            <ShelfGroup key={section} label={label}>
              {items.map((item) => (
                <Item key={item.asset} item={item} section={section} />
              ))}
            </ShelfGroup>
          ))}
        </Shelf>
      )}
    </>
  );
}
