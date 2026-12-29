import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { library } from "../../../copy/library";
import type { Equipment, Kb } from "../../../data";
import { grossLitres } from "../../../domain/geometry";
import { useDesign, usePrefs } from "../../../domain/store";
import { fmtVolume } from "../../../domain/units";
import { Band, DeviceFigure, useCarried, useIsPhone, useMedia } from "../../../ui";
import { countTitle } from "../lib/count";
import { deviceKey, familiesOf, nameUnder, tankLength } from "../lib/devices";
import type { Family } from "../lib/devices";
import { patched, readOne, useFilterParams } from "../lib/params";
import { libraryPath } from "../lib/paths";
import { moneyRange } from "../lib/text";
import { useRecords } from "../lib/useRecords";
import { facet } from "../parts/filterParts";
import { IndexFrame } from "../parts/IndexFrame";
import { Row, RowGroup } from "../parts/Rows";

const copy = library.equipment;

/** What stands or hangs in the water, and what is in the room around it. Each in the order it is usually bought. */
const INSIDE = ["tank", "filter", "heater", "air", "co2", "sterilizer"] as const;
const AROUND = [
  "light",
  "lid",
  "stand",
  "chiller",
  "conditioner",
  "test",
  "fertiliser",
  "food",
  "tool",
] as const;
const CATEGORIES = [...INSIDE, ...AROUND];

export function EquipmentIndex({ kb }: { kb: Kb }) {
  const [params, change] = useFilterParams();
  const prefs = usePrefs();
  const { tank } = useDesign();
  const litres = grossLitres(tank);
  const query = params.get("q")?.trim() ?? "";
  const category = readOne(params, "category", CATEGORIES);
  const mine = params.get("size") === "mine";
  const found = useRecords(kb, "equipment", query).filter(
    (e) => !mine || (e.forTankL[0] <= litres && litres <= e.forTankL[1]),
  );
  const items = found.filter((e) => category === null || e.category === category);
  // All shelves are 25 screens of a phone. It shows what there is, and one of them at a time.
  const folded = useIsPhone() && !query && category === null;
  const shelves = (categories: readonly Equipment["category"][], level: 2 | 3) => {
    if (folded) return <Overview categories={categories} items={items} />;
    return categories.flatMap((c) => {
      const own = items
        .filter((e) => e.category === c)
        .sort((a, b) => a.forTankL[0] - b.forTankL[0] || a.name.localeCompare(b.name));
      return own.length ? (
        <Shelf key={c} category={c} items={own} all={kb.equipment} level={level} />
      ) : (
        []
      );
    });
  };
  const aroundTank = !query && items.some((e) => AROUND.some((c) => c === e.category));

  return (
    <IndexFrame
      kb={kb}
      kind="equipment"
      count={items.length}
      query={query}
      searchPlaceholder={copy.placeholder}
      onChange={change}
      clear={{ q: null, category: null, size: null }}
      parts={[
        facet({
          label: copy.category,
          words: category ? copy.categories[category] : copy.now.allCategories,
          all: copy.allCategories,
          options: CATEGORIES,
          labels: copy.categories,
          count: (c) => found.filter((e) => c === null || e.category === c).length,
          value: category,
          onChange: (next) => change({ category: next }),
        }),
        facet({
          label: copy.size,
          words: mine ? copy.now.mine(fmtVolume(litres, prefs)) : copy.now.any,
          all: copy.anySize,
          options: ["mine"],
          labels: { mine: copy.mine(fmtVolume(litres, prefs)) },
          value: mine ? "mine" : null,
          onChange: (size) => change({ size }),
        }),
      ]}
      table={() => ({
        heads: [library.kinds.equipment, copy.category, copy.price],
        rows: items
          .toSorted((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category))
          .map((e) => [e.name, copy.categories[e.category], moneyRange(e.priceUsd)]),
      })}
      above={!query && !category && <Lamp />}
      after={
        aroundTank && (
          <Band kind="air">
            <h2 className="text-4xl max-md:text-3xl">{copy.around}</h2>
            {shelves(AROUND, 3)}
          </Band>
        )
      }
    >
      {query ? (
        <RowGroup>
          {items.map((e) => (
            <Row
              key={e.id}
              to={libraryPath("equipment", e.id)}
              title={e.name}
              figure={
                <span className="flex h-20 w-26 justify-center max-md:w-18">
                  <DeviceFigure id={e.id} className="h-full max-w-full" />
                </span>
              }
              detail={e.summary}
              meta={<span className="font-medium">{moneyRange(e.priceUsd)}</span>}
            />
          ))}
        </RowGroup>
      ) : (
        shelves(INSIDE, 2)
      )}
    </IndexFrame>
  );
}

/** Hangs from the header down to the water, and leads to the others. */
const Lamp = () => (
  <a
    href="#light"
    className="group absolute -top-30 right-[10%] flex flex-col items-center outline-offset-4 max-xl:hidden print:hidden"
  >
    <DeviceFigure
      id="light-pendant"
      className="w-34 origin-top transition-[rotate] duration-900 ease-float group-hover:rotate-2"
    />
    <span className="mt-1.5 text-sm font-medium decoration-rim underline-offset-4 group-hover:underline">
      {copy.categories.light}
    </span>
  </a>
);

/** One thing from each shelf, and how many more there are. Each leads to its shelf. */
function Overview({
  categories,
  items,
}: {
  categories: readonly Equipment["category"][];
  items: readonly Equipment[];
}) {
  const [params] = useSearchParams();
  return (
    <ul className="mt-6 grid grid-cols-2 gap-x-5 gap-y-9 first:mt-0">
      {categories.map((category) => {
        const own = items.filter((e) => e.category === category);
        return (
          own.length > 0 && (
            <li key={category}>
              <Link
                to={{ search: patched(params, { category }).toString() }}
                className="group block rounded-sm outline-offset-6"
              >
                <span className="flex h-26 items-end">
                  <DeviceFigure id={own[0].id} className="max-h-full w-auto max-w-full" />
                </span>
                <span className="title mt-3 block text-lg leading-6 decoration-rim decoration-1 underline-offset-4 group-hover:underline">
                  {copy.categories[category]}
                </span>
                <span className="mt-0.5 block text-sm">{countTitle("equipment", own.length)}</span>
              </Link>
            </li>
          )
        );
      })}
    </ul>
  );
}

interface ShelfProps {
  category: Equipment["category"];
  items: readonly Equipment[];
  all: readonly Equipment[];
  /** Of its heading. */
  level: 2 | 3;
}

/** Everything of one category, each thing as it looks. */
function Shelf({ category, items, all, level }: ShelfProps) {
  const title = copy.categories[category];
  const [Title, FamilyTitle] = level === 2 ? (["h2", "h3"] as const) : (["h3", "h4"] as const);
  return (
    <section id={category} className="mt-24 first:mt-0 max-md:mt-16">
      <Title className="text-2xl max-md:text-xl">{title}</Title>
      {category === "tank" ? (
        <Tanks tanks={items} />
      ) : (
        <ul className="mt-8 grid gap-x-16 gap-y-14 max-md:mt-6 max-md:gap-y-10 xl:grid-cols-2">
          {familiesOf(items, all).map((family) => (
            <FamilyCell
              key={family.id}
              family={family}
              heading={
                // Where the shelf holds nothing else, it has said this already.
                family.about &&
                family.about.title !== title && (
                  <FamilyTitle className="text-xl max-md:text-lg">{family.about.title}</FamilyTitle>
                )
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Px for each cm of a tank. */
const SCALE = { phone: 0.78, narrow: 1.5, wide: 2.1 };

/** All sizes at one scale, as they would stand beside each other in a shop. */
function Tanks({ tanks }: { tanks: readonly Equipment[] }) {
  const phone = useIsPhone();
  const wide = useMedia("(width >= 80rem)");
  const scale = SCALE[phone ? "phone" : wide ? "wide" : "narrow"];
  return (
    <>
      <p className="mt-2 text-silt">{copy.scale}</p>
      <ul className="mt-10 flex flex-wrap items-end gap-x-10 gap-y-10 max-md:mt-6 max-md:grid max-md:grid-cols-2 max-md:gap-x-5">
        {tanks.map((e) => (
          <TankCell key={e.id} tank={e} width={tankLength(e) * scale} />
        ))}
      </ul>
    </>
  );
}

function TankCell({ tank: e, width }: { tank: Equipment; width: number }) {
  const [params] = useSearchParams();
  const picture = useCarried<HTMLSpanElement>(deviceKey(e));
  return (
    <li className="max-md:w-auto! md:min-w-42" style={{ width }}>
      <Link
        to={libraryPath("equipment", e.id)}
        state={{ from: params.toString() }}
        className="group block rounded-sm outline-offset-6"
      >
        <span ref={picture} className="block" style={{ width }}>
          <DeviceFigure id={e.id} className="w-full" />
        </span>
        {/* As high as the longest name, so that all tanks stand on one level. */}
        <span className="mt-3 block min-h-25">
          <span className="title block text-base leading-6 text-balance decoration-rim decoration-1 underline-offset-4 group-hover:underline">
            {e.name}
          </span>
          <span className="mt-0.5 block text-sm">{moneyRange(e.priceUsd)}</span>
        </span>
      </Link>
    </li>
  );
}

/** One thing with the sizes it comes in, or several that look the same. */
function FamilyCell({ family: { about, items }, heading }: { family: Family; heading: ReactNode }) {
  const [params] = useSearchParams();
  const picture = useCarried<HTMLDivElement>(deviceKey(items[0]));
  return (
    <li className="grid grid-cols-[11rem_minmax(0,1fr)] items-start gap-x-10 max-md:grid-cols-[5rem_minmax(0,1fr)] max-md:gap-x-5">
      <div ref={picture} className="flex justify-center">
        <DeviceFigure id={items[0].id} className="max-h-44 w-auto max-w-full max-md:max-h-28" />
      </div>
      <div>
        {about && (
          <>
            {heading}
            <p className="mt-1 max-w-[52ch] text-silt">{about.text}</p>
          </>
        )}
        <ul className={about ? "mt-3" : "space-y-6"}>
          {items.map((e) => (
            <li key={e.id}>
              <Link
                to={libraryPath("equipment", e.id)}
                state={{ from: params.toString() }}
                className="group block rounded-sm outline-offset-4"
              >
                {about ? (
                  <span className="flex min-h-9 max-w-[52ch] items-baseline justify-between gap-x-6 py-1.5 max-md:min-h-11 max-md:py-2">
                    <span className="font-medium decoration-rim underline-offset-4 group-hover:underline">
                      {nameUnder(about.title, e.name)}
                    </span>
                    <span className="shrink-0 text-sm">{moneyRange(e.priceUsd)}</span>
                  </span>
                ) : (
                  <>
                    <span className="title block text-lg leading-6 decoration-rim decoration-1 underline-offset-4 group-hover:underline">
                      {e.name}
                    </span>
                    <span className="mt-1 block max-w-[52ch] text-silt">{e.summary}</span>
                    <span className="mt-1 block text-sm">{moneyRange(e.priceUsd)}</span>
                  </>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}
