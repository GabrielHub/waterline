import clsx from "clsx";
import { Copy, Printer } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { planCopy } from "../../copy/plan";
import type { Kb } from "../../data";
import type { BudgetResult } from "../../domain/budget";
import { ownedAfter, shoppingText } from "../../domain/shopping";
import type { ShoppingItem, ShoppingList, ShoppingTrip } from "../../domain/shopping";
import { useApp } from "../../domain/store";
import type { TankDesign } from "../../domain/types";
import { fmtMoneyRange } from "../../domain/units";
import {
  Button,
  Checkbox,
  DeviceFigure,
  Disclosure,
  PlantFigure,
  Rolling,
  SpeciesFigure,
  TextLink,
  toast,
  useAssetIndex,
} from "../../ui";
import { pieceOf } from "../library/lib/materialPictures";
import { libraryPath } from "../library/lib/paths";
import { Savings, SetupLimit } from "./CostsSection";
import { examplesOf, isBought, nextTrip } from "./logic/shopping";
import type { ShopProducts } from "./logic/shopping";
import { costsOf } from "./logic/sizing";
import { Section } from "./shared/Section";

const copy = planCopy.shopping;

/** What was put into the basket, or what has been at home all along. */
const tick = (kb: Kb, { id }: ShoppingItem, has: boolean): void =>
  useApp.getState().update((design) => ({
    costs: { ...costsOf(design), owned: ownedAfter(design, kb, id, has) },
  }));

async function copyList(list: ShoppingList): Promise<void> {
  try {
    await navigator.clipboard.writeText(shoppingText(list));
    toast({ text: copy.copied, tone: "fern" });
  } catch {
    toast({ text: copy.copyFailed, tone: "amber" });
  }
}

const look = "max-h-full w-auto max-w-full object-contain";

/** A piece of the stone or wood, or a heap of the substrate. */
function MaterialPicture({ id }: { id: string }) {
  const hardscape = useAssetIndex("hardscape");
  const decor = useAssetIndex("decor");
  const piece = pieceOf({ id }, { hardscape, decor });
  return piece && <img src={piece.url} alt="" loading="lazy" decoding="async" className={look} />;
}

/** An ornament by itself. What it is made of looks the same for a castle and a skull. */
function OrnamentPicture({ id }: { id: string }) {
  const thumb = useAssetIndex("decor").get(id)?.thumb;
  const url = `${import.meta.env.BASE_URL}assets/decor/${thumb}`;
  return thumb && <img src={url} alt="" loading="lazy" decoding="async" className={look} />;
}

/** What the thing looks like, so that it is found on the shelf. */
function ItemPicture({ item, kb }: { item: ShoppingItem; kb: Kb }): ReactNode {
  const { ref } = item;
  if (item.lineId === "ornaments") return <OrnamentPicture id={item.id.split("/")[1]} />;
  switch (ref?.kind) {
    case "equipment":
      return <DeviceFigure id={ref.id} className={look} />;
    case "plants": {
      const plant = kb.plantsById.get(ref.id);
      return plant ? <PlantFigure plant={plant} decorative className={look} /> : null;
    }
    case "species": {
      const species = kb.speciesById.get(ref.id);
      return species ? <SpeciesFigure species={species} decorative className={look} /> : null;
    }
    case "materials":
      return <MaterialPicture id={ref.id} />;
    default:
      return null;
  }
}

/** Products that would do, each with its page in the library. A phone has one line, which names the better of them. */
function Products({ item, products }: { item: ShoppingItem; products: ShopProducts }) {
  const named = examplesOf(item, products);
  if (!named.length) return null;
  return (
    <p className="pb-2 pl-9 text-sm text-silt">
      {copy.products}{" "}
      {named.map(({ id, name }, i) => (
        <span key={id} className={i ? "max-md:hidden" : undefined}>
          {i > 0 && copy.or}
          <TextLink to={libraryPath("products", id)} className="max-md:py-2">
            {name}
          </TextLink>
        </span>
      ))}
    </p>
  );
}

interface ShelfProps {
  kb: Kb;
  products: ShopProducts;
}

/** One thing to buy. All of the row but its picture sets the tick, so that a thumb finds it. */
function ItemRow({ item, kb, products }: { item: ShoppingItem } & ShelfProps) {
  const { label, detail, low, high, owned, ref } = item;
  return (
    <li className="flex items-start gap-x-3 max-md:gap-x-2">
      {/* What is there steps back, but keeps its height, so that the next row stays under the thumb. */}
      <div className={clsx("min-w-0 flex-1", owned && "[--ink:var(--silt)]")}>
        <Checkbox
          // The words take the rest of the row, with the price at its end.
          className={clsx(
            "items-start! py-2.5 max-md:py-2 [&>span:last-child]:grow",
            !item.products.length && "min-h-14",
          )}
          checked={owned}
          onChange={(has) => tick(kb, item, has)}
          label={
            <span
              className={clsx(
                "flex flex-wrap justify-between gap-x-4 max-md:gap-x-3",
                owned && "text-silt line-through decoration-1",
              )}
            >
              <span className="title flex-[1_1_9rem] text-lg max-md:text-base">{label}</span>
              <span className="shrink-0">{fmtMoneyRange(low, high)}</span>
            </span>
          }
          hint={detail}
        />
        <Products item={item} products={products} />
      </div>
      {ref ? (
        <Link
          to={libraryPath(ref.kind, ref.id)}
          aria-label={copy.about(label)}
          className={clsx(
            "give flex h-14 w-16 shrink-0 items-center justify-center rounded-sm py-1 max-md:w-12",
            owned && "opacity-50",
          )}
        >
          <ItemPicture item={item} kb={kb} />
        </Link>
      ) : (
        <span aria-hidden className="w-16 shrink-0 max-md:w-12" />
      )}
    </li>
  );
}

function Trip({ trip, open, ...shelf }: { trip: ShoppingTrip; open: boolean } & ShelfProps) {
  const { title, note, items, low, high } = trip;
  const has = items.filter((item) => item.owned).length;
  return (
    <li>
      <Disclosure
        look="heading"
        lazy
        open={open}
        summary={
          <>
            <h3 className="text-xl">{title}</h3>
            <span className="block font-sans text-base font-normal tracking-normal text-silt">
              {isBought(trip) ? (
                copy.complete
              ) : (
                <>
                  <span className="text-ink">
                    <Rolling>{fmtMoneyRange(low, high)}</Rolling>
                  </span>
                  {has > 0 && `, ${copy.has(has, items.length)}`}
                </>
              )}
            </span>
          </>
        }
      >
        <div className="pl-5.5 max-md:pl-0">
          {note && <p className="max-w-[62ch]">{note}</p>}
          <ul className="mt-3 grid gap-x-16 gap-y-1 lg:grid-cols-2">
            {items.map((item) => (
              <ItemRow key={item.id} item={item} {...shelf} />
            ))}
          </ul>
          {/* The total at the top is out of sight by now. */}
          <p className="title mt-3 text-lg">
            {isBought(trip) ? (
              copy.complete
            ) : (
              <>
                <Rolling>{fmtMoneyRange(low, high)}</Rolling> {copy.left}
              </>
            )}
          </p>
        </div>
      </Disclosure>
    </li>
  );
}

/** The trips in their order. The one that comes next is open from the start, and no tick ever closes it. */
function Trips({ list, ...shelf }: { list: ShoppingList } & ShelfProps) {
  const [next] = useState(() => nextTrip(list)?.id);
  return (
    <ul className="space-y-4">
      {list.trips.map((trip) => (
        <Trip key={trip.id} trip={trip} {...shelf} open={trip.id === next} />
      ))}
    </ul>
  );
}

interface ShoppingProps extends ShelfProps {
  list: ShoppingList;
  onPrint: () => void;
}

/** Ways to take the list along. */
function TakeAlong({ list, onPrint }: Pick<ShoppingProps, "list" | "onPrint">) {
  return (
    <div className="flex flex-wrap gap-2.5">
      <Button icon={Copy} onClick={() => void copyList(list)}>
        {copy.copy}
      </Button>
      <Button icon={Printer} onClick={onPrint}>
        {copy.print}
      </Button>
    </div>
  );
}

/** What to buy for a tank that is planned, what of it is there, and what is left to pay. */
export function ShoppingSection({
  design,
  costs,
  ...shopping
}: ShoppingProps & { design: TankDesign; costs: BudgetResult }) {
  const { list, kb, products } = shopping;
  const left = list.high > 0;
  const bought = list.trips.some((trip) => trip.items.some((item) => item.owned));
  return (
    <Section
      id="shopping"
      headline={left ? copy.title : copy.nothing}
      detail={
        left && (
          <>
            <p className="title text-xl">
              <Rolling>{fmtMoneyRange(list.low, list.high)}</Rolling> {copy.left}
            </p>
            {/* What is ticked leaves the sum, so with something bought nobody can say that the limit was kept. */}
            {(costs.setup.over > 0 || !bought) && <SetupLimit total={costs.setup} />}
          </>
        )
      }
      aside={left && <TakeAlong {...shopping} />}
    >
      <div className="mt-6">
        <Trips key={design.id} list={list} kb={kb} products={products} />
      </div>
      {costs.swaps.length > 0 && (
        <Disclosure look="heading" lazy className="mt-4" summary={<h3>{planCopy.costs.save}</h3>}>
          <Savings swaps={costs.swaps} design={design} kb={kb} />
        </Disclosure>
      )}
      <p className="mt-4 max-w-[68ch] text-sm text-silt">{planCopy.costs.note}</p>
    </Section>
  );
}

/** What is missing in a tank that holds water, folded away. */
export function ShoppingFolded({ id, ...shopping }: ShoppingProps & { id: string }) {
  const { list, kb, products } = shopping;
  const { hash } = useLocation();
  if (!list.trips.length) return null;
  return (
    <section
      id="shopping"
      tabIndex={-1}
      aria-label={planCopy.sections.shopping}
      className="scroll-mt-[calc(var(--page-bar)+1.25rem)] outline-none"
    >
      <Disclosure
        look="heading"
        lazy
        open={hash === "#shopping"}
        summary={
          <>
            <h3 className="text-2xl">{copy.title}</h3>
            <span className="block font-sans text-base font-normal tracking-normal text-silt">
              {list.high > 0 ? (
                <>
                  <Rolling>{fmtMoneyRange(list.low, list.high)}</Rolling> {copy.left}
                </>
              ) : (
                copy.nothing
              )}
            </span>
          </>
        }
      >
        <div className="space-y-6 pt-2">
          {list.high > 0 && <TakeAlong {...shopping} />}
          <Trips key={id} list={list} kb={kb} products={products} />
        </div>
      </Disclosure>
    </section>
  );
}
