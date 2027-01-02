import { useMemo } from "react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { library } from "../../../copy/library";
import type { Kb, Product } from "../../../data";
import { grossLitres } from "../../../domain/geometry";
import { isForTank } from "../../../domain/productFit";
import { useDesign, usePrefs } from "../../../domain/store";
import { fmtVolume } from "../../../domain/units";
import { Band, TextLink, useIsPhone } from "../../../ui";
import { countTitle } from "../lib/count";
import { patched, readOne, useFilterParams } from "../lib/params";
import { marksOf } from "../lib/productFit";
import {
  byPrice,
  bySize,
  IN_CUPBOARD,
  IN_TANK,
  keyFigures,
  ON_BED,
  PRODUCT_ORDER,
  problemName,
  shelvesBy,
  treatedProblems,
  typeName,
} from "../lib/products";
import { libraryPath } from "../lib/paths";
import { moneyRange } from "../lib/text";
import { useRecords } from "../lib/useRecords";
import { facet, order } from "../parts/filterParts";
import { IndexFrame } from "../parts/IndexFrame";
import { ProductPicture } from "../parts/ProductPicture";
import { ProductRow } from "../parts/ProductRow";
import { RowGroup } from "../parts/Rows";
import { useShown } from "../parts/ShowMore";
import { useProductLook } from "../parts/useProductLook";

const copy = library.products;
type ProductKind = Product["kind"];
/** Sold by strength or volume. The others stand in order of their names. */
const SIZED: readonly (ProductKind | null)[] = ["kit", "filter", "heater", "air"];

/** The guide to the tank for treating a fish on its own. */
const QUARANTINE = "quarantine-tank";

/** These look different from one another, so each has its own picture. The others share that of their type. */
const PICTURED: readonly ProductKind[] = ["substrate", "ornament"];

export function ProductIndex({ kb }: { kb: Kb }) {
  const [params, change] = useFilterParams();
  const prefs = usePrefs();
  const design = useDesign();
  const size = fmtVolume(grossLitres(design.tank), prefs);
  const query = params.get("q")?.trim() ?? "";
  const kind = readOne(params, "kind", PRODUCT_ORDER);
  const brands = useMemo(
    () => [...new Set(kb.products.map((p) => p.brand))].sort((a, b) => a.localeCompare(b)),
    [kb],
  );
  const brand = readOne(params, "brand", brands);
  const mine = params.get("size") === "mine";
  const usual = SIZED.includes(kind) ? "size" : "name";
  const sort = params.get("sort") === "price" ? "price" : usual;
  const treated = useMemo(() => treatedProblems(kb), [kb]);
  const medicines = kind === "medicine";
  const treats = medicines
    ? readOne(
        params,
        "treats",
        treated.map(({ problem }) => problem.id),
      )
    : null;

  const all = useRecords(kb, "products", query);
  const ofBrand = all.filter((p) => brand === null || p.brand === brand);
  // Medicines are never called suitable. They only join where somebody asks for medicines.
  const suited = useMemo(
    () =>
      new Set(
        mine
          ? kb.products.filter(
              (p) => (medicines || p.kind !== "medicine") && isForTank(p, design, kb),
            )
          : kb.products,
      ),
    [mine, medicines, design, kb],
  );
  const found = ofBrand.filter((p) => suited.has(p));
  const items = found.filter(
    (p) =>
      (kind === null || p.kind === kind) &&
      (treats === null || (p.treats?.includes(treats) ?? false)),
  );
  const listed = query
    ? items
    : items.toSorted(
        (a, b) =>
          PRODUCT_ORDER.indexOf(a.kind) - PRODUCT_ORDER.indexOf(b.kind) ||
          (sort === "price" ? byPrice : bySize)(a, b),
      );
  const folded = !query && kind === null && brand === null && !mine;
  const problem = treated.find((t) => t.problem.id === treats)?.problem;

  return (
    <IndexFrame
      kb={kb}
      kind="products"
      count={items.length}
      query={query}
      searchPlaceholder={copy.placeholder}
      onChange={change}
      none={
        mine && medicines
          ? {
              title: copy.noneWithoutRisk,
              body: (
                <>
                  {copy.noneWithoutRiskNote}{" "}
                  <TextLink to={libraryPath("articles", QUARANTINE)}>{copy.separateTank}</TextLink>
                </>
              ),
            }
          : undefined
      }
      clear={{ q: null, kind: null, brand: null, size: null, treats: null }}
      parts={[
        facet({
          label: copy.kind,
          words: kind ? copy.kinds[kind] : copy.now.allKinds,
          all: copy.allKinds,
          options: PRODUCT_ORDER,
          labels: copy.kinds,
          count: (k) => found.filter((p) => k === null || p.kind === k).length,
          value: kind,
          onChange: (next) => change({ kind: next, treats: null }),
        }),
        ...(medicines
          ? [
              facet({
                label: copy.treats,
                words: problem ? copy.now.treats(problemName(problem)) : copy.now.anyProblem,
                all: copy.anyProblem,
                options: treated.map((t) => t.problem.id),
                labels: Object.fromEntries(treated.map((t) => [t.problem.id, t.problem.name])),
                count: (id) =>
                  found.filter(
                    (p) => p.kind === "medicine" && (id === null || p.treats?.includes(id)),
                  ).length,
                value: treats,
                onChange: (next) => change({ treats: next }),
              }),
            ]
          : []),
        facet({
          label: copy.brand,
          words: brand ? copy.now.brand(brand) : copy.now.allBrands,
          all: copy.allBrands,
          options: brands,
          labels: Object.fromEntries(brands.map((b) => [b, b])),
          count: (b) =>
            all.filter((p) => (b === null || p.brand === b) && (kind === null || p.kind === kind))
              .length,
          value: brand,
          onChange: (next) => change({ brand: next }),
        }),
        facet({
          label: copy.tank,
          words: mine
            ? medicines
              ? copy.now.mineMedicine
              : copy.now.mine(size)
            : copy.now.anyTank,
          all: copy.anyTank,
          options: ["mine"],
          labels: { mine: medicines ? copy.mineMedicine : copy.mine(size) },
          value: mine ? "mine" : null,
          onChange: (next) => change({ size: next }),
        }),
        ...(folded || query
          ? []
          : [
              order({
                label: library.index.order,
                words: copy.now.sorts[sort],
                options: [usual, "price"],
                labels: copy.sorts,
                value: sort,
                onChange: (next) => change({ sort: next === "price" ? next : null }),
              }),
            ]),
      ]}
      table={() => ({
        heads: [library.kinds.products, copy.kind, copy.facts, copy.price, copy.yourTank],
        rows: listed.map((p) => [
          p.name,
          copy.kindOne[p.kind],
          keyFigures(p, prefs, kb),
          moneyRange(p.priceUsd),
          marksOf(p, design, kb)
            .map(({ text }) => text)
            .join(". "),
        ]),
      })}
      after={
        folded && (
          <>
            <Band kind="air">
              <h2 className="text-4xl max-md:text-3xl">{copy.care}</h2>
              <Ways kb={kb} kinds={IN_CUPBOARD} className="mt-10 max-md:mt-7" />
              <Medicines kb={kb} treated={treated} />
            </Band>
            <Band kind="bed">
              <h2 className="text-4xl max-md:text-3xl">{copy.bed}</h2>
              <Ways kb={kb} kinds={ON_BED} className="mt-10 max-md:mt-7" />
              <p className="mt-20 max-w-[60ch] text-sm text-silt max-md:mt-14">{copy.examples}</p>
            </Band>
          </>
        )
      }
    >
      {folded ? (
        <Ways kb={kb} kinds={IN_TANK} />
      ) : (
        <Listed kb={kb} items={listed} kind={kind} flat={query !== ""} />
      )}
    </IndexFrame>
  );
}

/** One way in for each kind: what it looks like, where a picture can say so, and how many there are. */
function Ways({
  kb,
  kinds,
  className,
}: {
  kb: Kb;
  kinds: readonly ProductKind[];
  className?: string;
}) {
  const [params] = useSearchParams();
  const lookOf = useProductLook(kb);
  const phone = useIsPhone();
  return (
    <ul
      className={`grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-3 md:gap-x-12 md:gap-y-16 xl:grid-cols-4 ${className ?? ""}`}
    >
      {kinds.map((kind) => {
        const own = kb.products.filter((p) => p.kind === kind);
        const look = commonest(own, lookOf);
        return (
          own.length > 0 && (
            <li key={kind}>
              <Link
                to={{ search: patched(params, { kind }).toString() }}
                className="group block rounded-sm outline-offset-6"
              >
                <span className="flex h-44 items-end max-md:h-26">
                  {look && (
                    <ProductPicture
                      look={look}
                      width={phone ? 150 : 230}
                      height={phone ? 104 : 176}
                    />
                  )}
                </span>
                <span className="title mt-4 block text-xl leading-7 decoration-rim decoration-1 underline-offset-4 group-hover:underline max-md:mt-3 max-md:text-lg max-md:leading-6">
                  {copy.kinds[kind]}
                </span>
                <span className="mt-0.5 block text-sm">{countTitle("products", own.length)}</span>
              </Link>
            </li>
          )
        );
      })}
    </ul>
  );
}

/** The look that most of them share. */
function commonest<L extends { url: string }>(
  products: readonly Product[],
  lookOf: (product: Product) => L | null,
): L | null {
  const looks = products.flatMap((p) => lookOf(p) ?? []);
  const often = (look: L): number => looks.filter(({ url }) => url === look.url).length;
  return looks.toSorted((a, b) => often(b) - often(a))[0] ?? null;
}

/** A bottle says nothing about what is in it. Whoever needs one starts from what is wrong with the fish. */
function Medicines({ kb, treated }: { kb: Kb; treated: ReturnType<typeof treatedProblems> }) {
  const count = kb.products.filter((p) => p.kind === "medicine").length;
  return (
    <section className="mt-28 gap-x-16 max-md:mt-20 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className="max-lg:mb-8">
        <h2 className="text-3xl leading-[1.08] max-md:text-2xl">{copy.medicine}</h2>
        <p className="mt-4 max-w-[36ch] text-silt">{copy.medicineNote}</p>
        <p className="mt-3">
          <TextLink to="?kind=medicine">{copy.allMedicines(count)}</TextLink>
        </p>
      </div>
      <ul aria-label={copy.byProblem} className="gap-x-12 sm:columns-2">
        {treated.map(({ problem, count: n }) => (
          <li key={problem.id} className="break-inside-avoid">
            <Link
              to={`?kind=medicine&treats=${problem.id}`}
              className="group flex min-h-11 items-center rounded-sm py-1.5"
            >
              <span className="title text-lg leading-6 decoration-rim decoration-1 underline-offset-4 group-hover:underline">
                {problem.name}
                {"\u00a0"}
                <span className="font-sans text-sm text-silt">{n}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface ListedProps {
  kb: Kb;
  items: readonly Product[];
  kind: ProductKind | null;
  /** Best match first, without headings. */
  flat: boolean;
}

/** The products themselves. One picture stands for each type, and the rows under it are type only. */
function Listed({ kb, items, kind, flat }: ListedProps) {
  const lookOf = useProductLook(kb);
  const { shown, more } = useShown(items);
  const pictured = kind !== null && PICTURED.includes(kind);
  // No room is kept for pictures where nothing has one.
  const figures = (pictured || flat) && shown.some((p) => lookOf(p));
  const row = (p: Product, figure?: ReactNode) => (
    <ProductRow key={p.id} kb={kb} product={p} figure={figure} />
  );
  const shelves = flat
    ? []
    : shelvesBy(shown, (p) => (kind === null ? copy.kinds[p.kind] : typeName(p, kb)));
  const list =
    flat || pictured || shelves.length < 2 ? (
      <RowGroup>
        {shown.map((p) => {
          const look = figures ? lookOf(p) : null;
          return row(
            p,
            figures && (
              <span className="flex h-20 w-26 items-end justify-center max-md:w-20">
                {look && <ProductPicture look={look} width={104} height={80} />}
              </span>
            ),
          );
        })}
      </RowGroup>
    ) : (
      shelves.map(({ title, items: own }) => {
        const look = commonest(own, lookOf);
        return (
          <RowGroup
            key={title}
            title={title}
            figure={look && <ProductPicture look={look} width={160} height={150} />}
          >
            {own.map((p) => row(p))}
          </RowGroup>
        );
      })
    );
  return (
    <>
      {list}
      {more && <div className="mt-14">{more}</div>}
    </>
  );
}
