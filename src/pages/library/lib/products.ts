import { library } from "../../../copy/library";
import type { Kb, Problem, Product } from "../../../data";
import { sentence } from "../../../domain/names";
import { productFit } from "../../../domain/productFit";
import type { ProductFit } from "../../../domain/productFit";
import type { Preferences, TankDesign } from "../../../domain/types";
import { fmtRange, fmtVolume, numberFor, unitLabel } from "../../../domain/units";
import { familiesOf } from "./devices";

const copy = library.products;
type ProductKind = Product["kind"];

/* The products in the order in which somebody would look for them. */

/** What stands in the water, or hangs over it. */
export const IN_TANK = ["kit", "filter", "heater", "light", "air", "co2"] as const;
/** What is used up, or kept in the cupboard. */
export const IN_CUPBOARD = [
  "conditioner",
  "bacteria",
  "test",
  "water-additive",
  "media",
  "fertiliser",
  "food",
  "tool",
] as const;
export const ON_BED = ["substrate", "ornament", "plastic-plant"] as const;
export const PRODUCT_ORDER: readonly ProductKind[] = [
  ...IN_TANK,
  ...IN_CUPBOARD,
  "medicine",
  ...ON_BED,
];

/** The tank sizes on a box. No lower end means "up to". */
export const makerTank = (
  [low, high]: NonNullable<Product["makerTankL"]>,
  prefs: Preferences,
): string =>
  low > 1 || low === high
    ? fmtRange("volume", [low, high], prefs)
    : copy.upTo(fmtVolume(high, prefs));

/** "18 x 12 x 15 cm". */
export const sizeText = (sizeCm: NonNullable<Product["sizeCm"]>, prefs: Preferences): string =>
  `${sizeCm.map((cm) => numberFor("length", cm, prefs)).join(" × ")} ${unitLabel("length", prefs)}`;

/** The figures that tell one from the next in a list. */
export function keyFigures(p: Product, prefs: Preferences, kb: Kb): string {
  const flow = p.ratedLph && copy.flowValue(fmtVolume(p.ratedLph, prefs));
  const watts = p.kind === "heater" && p.watts && copy.wattsValue(p.watts);
  const size = p.sizeCm && ON_BED.some((kind) => kind === p.kind) && sizeText(p.sizeCm, prefs);
  const tank = p.makerTankL && copy.forTanks(makerTank(p.makerTankL, prefs));
  const figures = [flow || watts || size, p.pack ?? tank].filter(Boolean);
  if (figures.length) return sentence(figures.join(", "));
  return (
    kb.equipmentById.get(p.equipmentId ?? "")?.name ??
    kb.materialsById.get(p.materialId ?? "")?.name ??
    copy.kindOne[p.kind]
  );
}

/** "January 2027". */
export const monthOf = (checked: string): string =>
  new Date(`${checked}-15`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

const sizeOf = (p: Product): number => p.ratedLph ?? p.watts ?? p.makerTankL?.[1] ?? 0;
/** From small to large where they have a size, then by name. */
export const bySize = (a: Product, b: Product): number =>
  sizeOf(a) - sizeOf(b) || a.name.localeCompare(b.name);
export const byPrice = (a: Product, b: Product): number =>
  a.priceUsd[0] - b.priceUsd[0] || a.name.localeCompare(b.name);

/** What its type is called, for a heading: "Hang-on-back filters". Null where the library has no record of it. */
export function typeName({ equipmentId }: Product, kb: Kb): string | null {
  const type = kb.equipmentById.get(equipmentId ?? "");
  if (!type) return null;
  return familiesOf([type], kb.equipment)[0].about?.title ?? type.name.replace(/(,| \().*$/, "");
}

export interface Shelf {
  title: string;
  items: Product[];
}

/** Puts a list under headings. Everything without one comes last. */
export function shelvesBy(
  products: readonly Product[],
  titleOf: (product: Product) => string | null,
): Shelf[] {
  const shelves = new Map<string | null, Product[]>();
  for (const p of products) {
    const title = titleOf(p);
    shelves.set(title, [...(shelves.get(title) ?? []), p]);
  }
  const named = [...shelves].flatMap(([title, items]) => (title === null ? [] : { title, items }));
  const others = shelves.get(null);
  return others ? [...named, { title: copy.others, items: others }] : named;
}

export interface Judged {
  product: Product;
  fit: ProductFit | null;
}

/** With whether each suits the tank, the best first. */
export const bestFirst = (products: readonly Product[], design: TankDesign, kb: Kb): Judged[] =>
  products
    .map((product) => ({ product, fit: productFit(product, design, kb) }))
    .toSorted((a, b) => (a.fit?.away ?? 1) - (b.fit?.away ?? 1) || byPrice(a.product, b.product));

/** Genus names keep their capital: "Camallanus red worms". */
const GENUS = /^(Camallanus|Capillaria|Costia|Hexamita|Streptococcus|Trichodina)\b/;
/** The name of a problem for the middle of a sentence: "ich (white spot)". */
export const problemName = ({ name }: Pick<Problem, "name">): string =>
  GENUS.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);

/** Problems that some medicine is sold for, with how many, the most first. */
export function treatedProblems(kb: Kb): { problem: Problem; count: number }[] {
  const counts = new Map<string, number>();
  for (const id of kb.products.flatMap((p) => (p.kind === "medicine" ? (p.treats ?? []) : [])))
    counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts]
    .flatMap(([id, count]) => {
      const problem = kb.problemsById.get(id);
      return problem ? { problem, count } : [];
    })
    .toSorted((a, b) => b.count - a.count || a.problem.name.localeCompare(b.problem.name));
}

export const problemList = (ids: readonly string[] | undefined, kb: Kb): Problem[] =>
  (ids ?? []).flatMap((id) => kb.problemsById.get(id) ?? []);

export const treatsText = (p: Product, kb: Kb): string =>
  sentence(problemList(p.treats, kb).map(problemName).join(", "));
