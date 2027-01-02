import { library } from "../../../copy/library";
import type { Kb, Product, Species } from "../../../data";
import { listNames, pluralName } from "../../../domain/names";
import { productFit } from "../../../domain/productFit";
import type { ProductFit } from "../../../domain/productFit";
import { animalsIn, harmsOf, toldBeside, unprovenFor, worstOf } from "../../../domain/productRisks";
import type { TankDesign } from "../../../domain/types";
import type { FitLevel } from "./fit";
import { clashTitle } from "./materials";
import { harmLine } from "./risks";

/* The words for whether a product suits the open tank. The rule is in domain/productFit.ts. */

const copy = library.products.fit;

/** In a few words, for a row and as the headline of its page. */
export function fitText({ reason, heaters, clash, harms = [] }: ProductFit): string {
  switch (reason) {
    case "harm":
      return harmLine(harms) ?? copy.harm;
    case "clash":
      return clash ? clashTitle(clash) : copy.harm;
    case "heat":
    case "weakHeat":
      return copy[reason](heaters?.count ?? 1);
    case "anyPower":
      return copy.anyPower(heaters?.eachW ?? 0);
    default:
      return copy[reason];
  }
}

export interface Mark {
  level: FitLevel;
  text: string;
}

/** What a list says beside a product: whether it suits the tank, or for a medicine everybody it may harm. */
export function marksOf(p: Product, design: TankDesign, kb: Kb): Mark[] {
  if (p.kind !== "medicine") {
    const fit = productFit(p, design, kb);
    return fit ? [{ level: fit.level, text: fitText(fit) }] : [];
  }
  const harms = harmsOf(p, design, kb);
  const level = worstOf(harms);
  const line = harmLine(harms);
  const unproven = unprovenFor(harms, design, kb);
  // "Read the notes on your shrimp" says no more than "Not proven safe for your shrimp".
  const named = animalsIn(harms);
  const twice =
    harms.every((h) => h.mentioned || h.level === "info") &&
    named.length > 0 &&
    named.every((s) => unproven.includes(s));
  const told = toldBeside(harms).filter((s) => !unproven.includes(s));
  const { unproven: unprovenLine, readFirst } = library.products.medicinePage;
  const namesOf = (animals: readonly Species[]): string =>
    listNames(animals.map((s) => pluralName(s.name)));
  return [
    ...(level !== "info" && line && !twice ? [{ level, text: line } satisfies Mark] : []),
    ...(told.length ? [{ level: "maybe", text: readFirst(namesOf(told)) } satisfies Mark] : []),
    ...(unproven.length
      ? [{ level: "maybe", text: unprovenLine(namesOf(unproven)) } satisfies Mark]
      : []),
  ];
}
