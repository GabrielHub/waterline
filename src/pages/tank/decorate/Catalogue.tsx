import { useCallback, useMemo } from "react";
import { tank as copy } from "../../../copy/tank";
import { useKb } from "../../../data";
import { useDesign, usePrefs } from "../../../domain/store";
import { fmtLength } from "../../../domain/units";
import { fetchAgain, useAssetIndex, useAssetStatus } from "../../../ui/figures/assetIndex";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { startPlacing, useTank } from "../store";
import { carry } from "./carry";
import { rememberChoice } from "./lastChoice";
import { ListNote } from "./ListNote";
import { findPieces } from "./search";
import { Shelf, ShelfGroup, Thing } from "./Shelf";
import { shelfHeight } from "./shelfHeight";
import { shelve, SHELVES } from "./shelves";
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

interface ItemProps {
  item: CatalogueItem;
  section: CatalogueSection;
  /** The plan has it, and only the tank does not. */
  planned?: boolean;
}

function Item({ item, section, planned = false }: ItemProps) {
  const prefs = usePrefs();
  const { kind, folder } = SHELVES[section];
  const chosen = useTank(
    ({ placing }) =>
      placing?.kind === kind &&
      placing.asset === item.asset &&
      placing.plantId === item.plantId &&
      Boolean(placing.planned) === planned,
  );
  const size = words[item.size.side](fmtLength(item.size.cm, prefs));
  const { asset, plantId, name } = item;
  const thing = { kind, asset, plantId, name, planned };
  return (
    <Thing
      chosen={chosen}
      aria-label={words.place(item.name, size)}
      name={item.name}
      detail={size}
      picture={
        <span data-picture className="block">
          <Thumb folder={folder} entry={item.entry} style={standing(item.entry, item.size.cm)} />
        </span>
      }
      // Sideways the finger moves the shelf. Upwards it takes the piece along.
      className="touch-pan-x"
      onPointerDown={(event) => carry(event, thing)}
      onClick={(event) => {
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
