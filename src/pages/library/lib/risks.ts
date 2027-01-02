import { library } from "../../../copy/library";
import type { Product, Species } from "../../../data";
import { listNames, pluralName } from "../../../domain/names";
import { animalsIn, worstOf } from "../../../domain/productRisks";
import type { Harm } from "../../../domain/productRisks";

/* The words for what a product may harm. Who that is comes from domain/productRisks.ts. */

/** Who a product may harm, in one line. The animals come first, then what else lives in the tank. */
export function harmLine(harms: readonly Harm[]): string | null {
  const say = library.products.medicinePage;
  if (harms[0]?.risk === "ammonia" && harms[0].level === "no") return say.poison;
  const animals = animalsIn(harms.filter((h) => !h.mentioned));
  if (animals.length) return say.danger(listNames(animals.map((s) => pluralName(s.name))));
  const namesOf = (species: readonly Species[]): string =>
    listNames(species.map((s) => pluralName(s.name)));
  // A label that speaks of stingrays or goldfish means them, and that matters more to their keeper than the filter.
  const named = harms.find((h) => h.risk === "named");
  if (named) return say.readFirst(namesOf(named.animals));
  const first = harms.find((h) => h.level !== "info" && !h.mentioned);
  if (first) {
    if (first.risk === "plants") return say.plants;
    if (first.risk === "lowers-oxygen") return say.air;
    if (first.risk === "filter-bacteria") return say.filter;
  }
  const told = animalsIn(harms);
  if (told.length) return say.readFirst(namesOf(told));
  return worstOf(harms) === "info" ? null : say.readNotes;
}

/** Whether the record sends the reader to a vet. */
export const wantsVet = ({ goodFor, watchOut }: Pick<Product, "goodFor" | "watchOut">): boolean =>
  /\b(vets?|veterinar\w*)\b/i.test(`${goodFor} ${watchOut}`);
